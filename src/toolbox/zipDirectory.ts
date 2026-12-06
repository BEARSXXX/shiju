import { BinaryReader, FILE_LIMITS, crc32, signature, view } from './fileBinary'

export interface ZipEntry { name:string; compressed:number; size:number; encrypted:boolean; method:number; directory:boolean; symlink:boolean }
export interface ZipIssue { level:'alert'|'limited'; text:string }
export interface ZipDirectory { confirmed:boolean; complete:boolean; declaredCount:number|null; entries:ZipEntry[]; issues:ZipIssue[] }

// PKWARE APPNOTE 6.3.10: EOCD, central directory and local headers only.
// No inflate/decompression or extraction, even for OOXML. Bounded header/tail
// buffers can overlap payload bytes, but payloads are never interpreted.
export async function inspectZip(reader:BinaryReader):Promise<ZipDirectory> {
  const result:ZipDirectory={confirmed:false,complete:false,declaredCount:null,entries:[],issues:[]}
  const issue=(level:ZipIssue['level'],text:string)=>{ if (!result.issues.some(i=>i.text===text)) result.issues.push({level,text}) }
  const fail=(text:string)=>{ issue('limited',text);return result }
  const size=reader.file.size
  if (size<22) return fail('ZIP 结束记录缺失或被截断，无法检查目录。')
  const tailStart=Math.max(0,size-65557), tail=await reader.read(tailStart,size-tailStart), t=view(tail)
  let eocd=-1
  for (let i=tail.length-22;i>=0;i--) if (t.getUint32(i,true)===0x06054b50 && i+22+t.getUint16(i+20,true)===tail.length) { eocd=i;break }
  if (eocd<0) return fail('没有找到完整 ZIP 结束记录；可能已损坏、含尾随数据或使用了不支持的结构。')
  const position=tailStart+eocd, count=t.getUint16(eocd+10,true), length=t.getUint32(eocd+12,true), offset=t.getUint32(eocd+16,true)
  result.declaredCount=count
  if (count===0xffff || length===0xffffffff || offset===0xffffffff || eocd>=20 && t.getUint32(eocd-20,true)===0x07064b50) return fail('ZIP64 尚未支持，目录和内部内容未完成检查。')
  if (t.getUint16(eocd+4,true)!==0 || t.getUint16(eocd+6,true)!==0 || t.getUint16(eocd+8,true)!==count) return fail('分卷 ZIP 尚未支持，无法完整检查目录。')
  if (offset+length!==position || count===0 && (length!==0 || offset!==0) || count>0 && (!length || offset<30)) return fail('中央目录偏移或大小与结束记录不一致，可能已损坏。')
  result.confirmed=true
  if (count>FILE_LIMITS.entries) return fail(`目录声明 ${count} 个条目，超过 ${FILE_LIMITS.entries} 个的检查上限，未读取条目。`)
  if (length>FILE_LIMITS.directory) return fail('中央目录超过 2 MiB，未读取条目。')
  const central=await reader.read(offset,length), c=view(central)
  const names=new Set<string>(), ranges:{start:number;end:number}[]=[]
  let p=0, totalSize=0
  for (let i=0;i<count;i++) {
    reader.check()
    if (p+46>length || c.getUint32(p,true)!==0x02014b50) return fail('中央目录记录被截断或签名不正确，已列出的条目也仅供参考。')
    const flags=c.getUint16(p+8,true), method=c.getUint16(p+10,true), compressed=c.getUint32(p+20,true), unpacked=c.getUint32(p+24,true)
    const nameLength=c.getUint16(p+28,true), extraLength=c.getUint16(p+30,true), commentLength=c.getUint16(p+32,true), local=c.getUint32(p+42,true)
    const end=p+46+nameLength+extraLength+commentLength
    if (!nameLength || nameLength>FILE_LIMITS.name || end>length) return fail('条目名称长度超限、为空或目录记录不完整。')
    if (c.getUint16(p+34,true)!==0 || [compressed,unpacked,local].includes(0xffffffff)) return fail('条目使用 ZIP64 或分卷字段，剩余目录未检查。')
    const rawName=central.subarray(p+46,p+46+nameLength)
    let name='', unicodeName:string|undefined, unicodeFields=0, extra=p+46+nameLength
    while (extra<end-commentLength) {
      if (extra+4>end-commentLength) return fail('ZIP 扩展字段被截断。')
      const type=c.getUint16(extra,true), n=c.getUint16(extra+2,true), start=extra+4
      if (start+n>end-commentLength) return fail('ZIP 扩展字段长度越界。')
      if (type===1) return fail('条目含 ZIP64 扩展字段，本工具尚未支持。')
      if (type===0x7075) {
        if (++unicodeFields>1) issue('alert','同一条目存在多个 Unicode 文件名扩展，名称解释可能不一致。')
        if (n>FILE_LIMITS.name+5) return fail('Unicode 文件名扩展超过名称检查上限。')
      }
      if (type===0x7075 && n>=5 && central[start]===1 && c.getUint32(start+1,true)===crc32(rawName)) {
        try { unicodeName=new TextDecoder('utf-8',{fatal:true}).decode(central.subarray(start+5,start+n)) } catch { issue('limited','Unicode 文件名扩展无法解码，部分条目名称不能可靠检查。') }
      }
      extra=start+n
    }
    if (flags&0x800) {
      try { name=new TextDecoder('utf-8',{fatal:true}).decode(rawName) } catch { issue('limited','UTF-8 文件名损坏，部分条目名称不能可靠检查。') }
      if (unicodeName!==undefined && unicodeName!==name) issue('alert','同一条目的 UTF-8 文件名与 Unicode 扩展文件名不一致。')
    } else if (unicodeName!==undefined) name=unicodeName
    else if (rawName.every(b=>b<128)) name=new TextDecoder().decode(rawName)
    else issue('limited','存在未声明 UTF-8 的旧编码文件名，名称显示为字节转义，不能完整判断其类型。')
    if (!name) name=Array.from(rawName,b=>b>=32 && b<127?String.fromCharCode(b):`[${b.toString(16).padStart(2,'0')}]`).join('')
    const directory=name.endsWith('/'), encrypted=!!(flags&0x2041), symlink=(c.getUint32(p+38,true)>>>16 & 0xf000)===0xa000
    result.entries.push({name,compressed,size:unpacked,encrypted,method,directory,symlink})
    if (encrypted) issue('limited','存在加密条目，无法检查其内容；目录信息也不等于解密验证。')
    if (![0,8].includes(method)) issue('limited','存在本工具未支持的压缩方法；仅列出目录信息，不验证压缩数据。')
    if (flags&~0x284f) issue('limited','条目使用未支持的通用标志位，不能完整核实结构。')
    if (symlink) issue('alert','存在符号链接条目，解包可能指向目录外部；未读取链接目标。')
    const normalized=name.replace(/\\/g,'/').toLowerCase()
    if (/^[\/\\]|^[a-z]:/i.test(name) || name.includes('\\') || normalized.split('/').includes('..') || /[:\u0000-\u001f\u007f]/.test(name) || normalized.split('/').some(part=>/[ .]$/.test(part))) issue('alert','存在绝对路径、上级目录、控制字符、反斜杠或系统可能歧义解释的文件路径。')
    if (names.has(normalized)) issue('alert','存在重名条目（忽略大小写及分隔符差异后）；解包可能相互覆盖。')
    names.add(normalized)
    totalSize+=unpacked
    if (unpacked>256*1024*1024 || totalSize>512*1024*1024 || unpacked>1024*1024 && unpacked/Math.max(1,compressed)>1000) issue('alert','声明的解压大小或压缩比例异常偏大；本工具不会解压，实际数据未验证。')
    if (!encrypted && method===0 && compressed!==unpacked || directory && unpacked!==0) issue('alert','存储条目的大小字段或目录条目的数据大小不一致。')
    if (local+30>offset) return fail('条目局部头偏移越界，剩余目录未检查。')
    const header=await reader.read(local,30), h=view(header)
    if (!signature(header,[80,75,3,4])) return fail('目录引用的局部文件头签名不正确。')
    const localNameLength=h.getUint16(26,true), localExtra=h.getUint16(28,true), body=local+30+localNameLength+localExtra
    if (localNameLength!==nameLength || body+compressed>offset || h.getUint16(6,true)!==flags || h.getUint16(8,true)!==method) return fail('中央目录与局部文件头不一致或数据范围越界。')
    const localName=await reader.read(local+30,localNameLength)
    if (!rawName.every((b,index)=>localName[index]===b)) return fail('中央目录与局部文件头的名称不一致。')
    if (!(flags&8) && (h.getUint32(14,true)!==c.getUint32(p+16,true) || h.getUint32(18,true)!==compressed || h.getUint32(22,true)!==unpacked)) return fail('中央目录与局部头的 CRC 或大小声明不一致。')
    ranges.push({start:local,end:body+compressed})
    p=end
  }
  if (p!==length) return fail('中央目录含额外或未支持的记录，检查范围受限。')
  ranges.sort((a,b)=>a.start-b.start)
  for (let i=1;i<ranges.length;i++) if (ranges[i].start<ranges[i-1].end) issue('alert','多个条目的局部文件头或数据区域重叠。')
  if (ranges.length && ranges[0].start!==0) issue('limited','ZIP 含未检查的前置数据。')
  result.complete=true
  return result
}
