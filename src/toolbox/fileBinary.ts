// All reads are bounded and never create an executable URL or decode a document.
export const FILE_LIMITS = { file:256*1024*1024, hash:32*1024*1024, reads:4*1024*1024, head:65536, directory:2*1024*1024, entries:512, name:2048 }
export class BinaryReader {
  used=0
  constructor(public file:Blob, private cancelled:()=>boolean=()=>false) {}
  check() { if (this.cancelled()) throw new DOMException('检查已取消','AbortError') }
  async read(offset:number,length:number) {
    this.check()
    if (!Number.isSafeInteger(offset) || !Number.isSafeInteger(length) || offset<0 || length<0 || offset+length>this.file.size) throw new Error('结构字段指向文件范围之外，可能已损坏或被截断。')
    if (this.used+length>FILE_LIMITS.reads) throw new Error('已达到 4 MiB 静态解析读取上限，剩余内容未检查。')
    this.used+=length
    let timer:ReturnType<typeof setTimeout>|undefined
    try {
      const buffer=await Promise.race([this.file.slice(offset,offset+length).arrayBuffer(),new Promise<never>((_,reject)=>{timer=setTimeout(()=>reject(new Error('文件读取超时，请重新选择本机文件。')),10000)})])
      this.check()
      if (buffer.byteLength!==length) throw new Error('文件读取不完整，请重新选择文件。')
      return new Uint8Array(buffer)
    } finally { clearTimeout(timer) }
  }
}
export function view(bytes:Uint8Array) { return new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength) }
export function ascii(bytes:Uint8Array,start=0,end=bytes.length) { return new TextDecoder('latin1').decode(bytes.subarray(start,end)) }
export function signature(bytes:Uint8Array,expected:number[],offset=0) { return offset>=0 && offset+expected.length<=bytes.length && expected.every((b,i)=>bytes[offset+i]===b) }
export function crc32(bytes:Uint8Array) {
  let crc=0xffffffff
  for (const b of bytes) { crc^=b; for (let i=0;i<8;i++) crc=(crc>>>1)^((crc&1)?0xedb88320:0) }
  return (crc^0xffffffff)>>>0
}
export interface DetectedFormat { id:string; name:string; evidence:string; extensions:string[] }
const format=(id:string,name:string,evidence:string,extensions:string[]):DetectedFormat=>({id,name,evidence,extensions})
const oleExtensions=['doc','dot','xls','xlt','ppt','pot','pps','msg','msi','msp','vsd','pub','docx','docm','xlsx','xlsm','pptx','pptm']

// References: Microsoft PE/COFF and MS-CFB; W3C PNG; Google WebP RIFF;
// RAR 5 technote; 7-Zip Start Header; System V ELF ABI. This is identification,
// not full conformance validation, signature verification, or malware detection.
export async function identifyBinary(reader:BinaryReader):Promise<{format?:DetectedFormat; reason?:string; zip?:boolean}> {
  const size=reader.file.size
  const head=await reader.read(0,Math.min(size,FILE_LIMITS.head)), d=view(head)
  const invalid=(name:string)=>({reason:`发现 ${name} 的部分标记，但必要字段缺失、超出检查范围或结构不一致，无法确认实际格式。`})
  if (signature(head,[0x50,0x4b,3,4]) || signature(head,[0x50,0x4b,5,6]) || signature(head,[0x50,0x4b,6,6])) return {zip:true}
  if (ascii(head,0,5)==='%PDF-') {
    if (!/^%PDF-(1\.[0-7]|2\.0)(?:\r|\n|\s)/.test(ascii(head,0,12))) return invalid('PDF')
    const tail=await reader.read(Math.max(0,size-65536),Math.min(size,65536))
    const matches=[...ascii(tail).matchAll(/startxref\s+(\d+)\s+%%EOF\s*$/g)]
    const offset=matches.length?Number(matches[matches.length-1][1]):-1
    if (!Number.isSafeInteger(offset) || offset<0 || offset>=size) return invalid('PDF')
    const xref=ascii(await reader.read(offset,Math.min(1024,size-offset)))
    if (!/^xref\s/.test(xref) && !(/^\d+\s+\d+\s+obj\b/.test(xref) && /\/Type\s*\/XRef\b/.test(xref))) return invalid('PDF')
    return {format:format('pdf','PDF','PDF 版本头、结尾标记及交叉引用位置相符；未解析页面、脚本或附件。',['pdf'])}
  }
  if (signature(head,[137,80,78,71,13,10,26,10])) {
    if (size<45 || d.getUint32(8)!==13 || ascii(head,12,16)!=='IHDR' || !d.getUint32(16) || !d.getUint32(20)) return invalid('PNG')
    const depths:Record<number,number[]>={0:[1,2,4,8,16],2:[8,16],3:[1,2,4,8],4:[8,16],6:[8,16]}
    const end=await reader.read(size-12,12)
    if (!depths[head[25]]?.includes(head[24]) || head[26]!==0 || head[27]!==0 || head[28]>1 || crc32(head.subarray(12,29))!==d.getUint32(29) || view(end).getUint32(0)!==0 || ascii(end,4,8)!=='IEND' || crc32(end.subarray(4,8))!==view(end).getUint32(8)) return invalid('PNG')
    let position=33, hasData=false, ended=false
    for (let i=0;i<512 && position+12<=size;i++) {
      const chunk=await reader.read(position,8), length=view(chunk).getUint32(0), type=ascii(chunk,4,8)
      if (length>0x7fffffff || position+12+length>size || !/^[A-Za-z]{4}$/.test(type)) return invalid('PNG')
      if (type==='IDAT') hasData=true
      if (type==='IEND') { ended=length===0 && position+12===size;break }
      if (type==='IHDR') return invalid('PNG')
      position+=12+length
    }
    if (!hasData || !ended) return invalid('PNG')
    return {format:format('png','PNG 图片','PNG 签名、IHDR 尺寸与校验和、图像块范围及 IEND 相符；未解码像素或验证所有块的 CRC。',['png'])}
  }
  if (signature(head,[255,216,255])) {
    let p=2, frame=false, scan=false
    for (let count=0;count<512 && p+4<=head.length;count++) {
      if (head[p++]!==255) break
      while (p<head.length && head[p]===255) p++
      const marker=head[p++]
      if (marker===217) break
      if (marker===1 || marker>=208 && marker<=215) continue
      if (p+2>head.length) break
      const length=d.getUint16(p)
      if (length<2 || p+length>head.length) break
      if ([192,193,194,195,197,198,199,201,202,203,205,206,207].includes(marker)) {
        frame=length>=11 && [8,12,16].includes(head[p+2]) && d.getUint16(p+3)>0 && d.getUint16(p+5)>0 && head[p+7]>0 && head[p+7]<=4 && length===8+3*head[p+7]
      }
      if (marker===218) { scan=length>=8 && length===6+2*head[p+2]; break }
      p+=length
    }
    if (!frame || !scan || !signature(await reader.read(size-2,2),[255,217])) return invalid('JPEG')
    return {format:format('jpeg','JPEG 图片','SOI、帧尺寸与扫描头、EOI 结束标记相符；未解码像素。',['jpg','jpeg','jpe','jfif'])}
  }
  if (/^GIF8[79]a$/.test(ascii(head,0,6))) {
    if (size<14 || !d.getUint16(6,true) || !d.getUint16(8,true)) return invalid('GIF')
    const first=13+((head[10]&128)?3*2**((head[10]&7)+1):0)
    if (first>=head.length || ![0x21,0x2c].includes(head[first]) || (await reader.read(size-1,1))[0]!==0x3b) return invalid('GIF')
    return {format:format('gif','GIF 图片','GIF 版本、逻辑屏幕尺寸、首块和结束标记相符。',['gif'])}
  }
  if (ascii(head,0,4)==='RIFF' && ascii(head,8,12)==='WEBP') {
    if (size<25 || d.getUint32(4,true)+8!==size) return invalid('WebP')
    const tag=ascii(head,12,16), length=d.getUint32(16,true)
    const payload=tag==='VP8 ' ? length>=10 && signature(head,[157,1,42],23) : tag==='VP8L' ? length>=5 && head[20]===47 : tag==='VP8X' ? length===10 : false
    if (!payload || 20+length+(length%2)>size) return invalid('WebP')
    return {format:format('webp','WebP 图片','RIFF / WEBP 标记、容器长度及图像块结构相符。',['webp'])}
  }
  if (signature(head,[0x4d,0x5a])) {
    if (size<64) return invalid('MZ / PE')
    const offset=d.getUint32(60,true)
    if (offset<64 || offset+24>size) return invalid('MZ / PE')
    const coff=await reader.read(offset,24), c=view(coff)
    if (!signature(coff,[80,69,0,0])) return invalid('MZ / PE')
    const sections=c.getUint16(6,true), optional=c.getUint16(20,true)
    if (!c.getUint16(4,true) || !(c.getUint16(22,true)&2) || !sections || sections>96 || optional<96 || optional>4096 || offset+24+optional+40*sections>size) return invalid('PE')
    const fields=await reader.read(offset+24,optional+40*sections), f=view(fields)
    if (![0x10b,0x20b].includes(f.getUint16(0,true)) || f.getUint16(0,true)===0x20b && optional<112 || !f.getUint32(56,true) || f.getUint32(60,true)<offset+24+optional+40*sections || f.getUint32(60,true)>size) return invalid('PE')
    for (let i=0;i<sections;i++) { const p=optional+i*40, length=f.getUint32(p+16,true), start=f.getUint32(p+20,true); if (length && (start<f.getUint32(60,true) || start+length>size)) return invalid('PE') }
    return {format:format('pe','Windows PE 程序','MZ 的 e_lfanew 指向有效 PE 签名，COFF、可选头及节表范围相符；不是仅凭 MZ 判断。',['exe','dll','scr','cpl','sys','ocx','efi'])}
  }
  if (signature(head,[127,69,76,70])) {
    if (size<52 || ![1,2].includes(head[4]) || ![1,2].includes(head[5]) || head[6]!==1) return invalid('ELF')
    const wide=head[4]===2, little=head[5]===1, required=wide?64:52
    if (size<required || d.getUint16(wide?52:40,little)!==required || ![1,2,3,4].includes(d.getUint16(16,little)) || !d.getUint16(18,little) || d.getUint32(20,little)!==1) return invalid('ELF')
    const at=(p:number)=>wide?Number(d.getBigUint64(p,little)):d.getUint32(p,little)
    for (const [offset,entrySize,count,expected] of [[at(wide?32:28),d.getUint16(wide?54:42,little),d.getUint16(wide?56:44,little),wide?56:32],[at(wide?40:32),d.getUint16(wide?58:46,little),d.getUint16(wide?60:48,little),wide?64:40]]) {
      if (!Number.isSafeInteger(offset) || offset>size || count && (entrySize!==expected || offset<required || count>4096 || offset+entrySize*count>size)) return invalid('ELF')
    }
    return {format:format('elf','ELF 二进制文件','ELF 标记、位数、字节序、版本和头表范围相符，可能为程序、共享库或目标文件。',['elf','so','o','bin',''])}
  }
  if (signature(head,[208,207,17,224,161,177,26,225])) {
    if (size<512) return invalid('OLE')
    const version=d.getUint16(26,true), shift=d.getUint16(30,true), sector=2**shift
    if (d.getUint16(28,true)!==0xfffe || !((version===3 && shift===9) || (version===4 && shift===12)) || d.getUint16(32,true)!==6 || size<sector*3 || size%sector || !d.getUint32(44,true) || d.getUint32(44,true)>size/sector-1 || (d.getUint32(48,true)+2)*sector>size || (d.getUint32(76,true)+2)*sector>size) return invalid('OLE')
    return {format:format('ole','OLE 复合文件','OLE 签名、版本、扇区大小及初始目录/FAT 位置相符；不能据此区分旧版 Office、加密 Office 或其他容器。',oleExtensions)}
  }
  if (signature(head,[55,122,188,175,39,28])) {
    if (size<32 || head[6]!==0 || crc32(head.subarray(12,32))!==d.getUint32(8,true)) return invalid('7z')
    const offset=Number(d.getBigUint64(12,true)), length=Number(d.getBigUint64(20,true))
    if (!Number.isSafeInteger(offset) || !Number.isSafeInteger(length) || 32+offset+length>size) return invalid('7z')
    return {format:format('7z','7z 压缩包','7z 签名、起始头 CRC 及下一头范围相符；未读取内部目录。',['7z'])}
  }
  if (signature(head,[82,97,114,33,26,7,0])) {
    if (size<20 || head[9]!==0x73 || d.getUint16(12,true)<13 || 7+d.getUint16(12,true)>head.length || (crc32(head.subarray(9,7+d.getUint16(12,true)))&0xffff)!==d.getUint16(7,true)) return invalid('RAR')
    return {format:format('rar','RAR 压缩包','RAR 4 签名及主头类型、长度相符；未读取内部目录。',['rar'])}
  }
  if (signature(head,[82,97,114,33,26,7,1,0])) {
    if (size<16) return invalid('RAR')
    let p=12, length=0, factor=1, ended=false
    for (let i=0;i<8 && p<head.length;i++) { const b=head[p++];length+=(b&127)*factor; if (!(b&128)) { ended=true;break };factor*=128 }
    if (!ended || !Number.isSafeInteger(length) || length<2 || p+length>head.length || ![1,4].includes(head[p]) || crc32(head.subarray(12,p+length))!==d.getUint32(8,true)) return invalid('RAR')
    return {format:format('rar','RAR 压缩包','RAR 5 签名、主头/加密头类型、长度及头 CRC 相符；未读取内部目录。',['rar'])}
  }
  return {reason:'现有规则未获得足够的格式证据；文本、脚本、快捷方式等不能仅凭名称或 MIME 确认真实类型。'}
}
