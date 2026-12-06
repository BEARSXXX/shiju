import { test, expect } from '@playwright/test'
import { inspectFile, inspectFileName, fileFingerprint, visibleFileName, FILE_LIMITS } from '../../src/toolbox/fileRules'
import { BinaryReader } from '../../src/toolbox/fileBinary'
import { pdfBytes, imageBytes, gifBytes, peBytes, elfBytes, oleBytes, sevenZipBytes, rarBytes, zipBytes, officeBytes, centralOffset, encryptedZip, text } from '../fixtures/fileSamples'

const file=(bytes:Uint8Array,name:string,mime='')=>new File([Uint8Array.from(bytes)],name,{type:mime})
const alerts=(result:Awaited<ReturnType<typeof inspectFile>>)=>result.findings.filter(f=>f.level==='alert')
const check=(bytes:Uint8Array,name:string)=>inspectFile(file(bytes,name))

for (const [name,id,bytes] of [
  ['退款说明.pdf','pdf',pdfBytes()],['照片.png','png',imageBytes('png')],['照片.jpg','jpeg',imageBytes('jpg')],['照片.gif','gif',gifBytes()],['照片.webp','webp',imageBytes('webp')]
] as const) test('正常文件识别且无明确异常：'+name,async()=>{const result=await check(bytes,name);expect(result.format?.id).toBe(id);expect(alerts(result)).toEqual([]);expect(result.summary).toBe('在当前检查范围内未发现明确异常')})

for (const [name,id,bytes] of [['sample.exe','pe',peBytes()],['sample.elf','elf',elfBytes()],['sample.doc','ole',oleBytes()],['sample.7z','7z',sevenZipBytes()],['v4.rar','rar',rarBytes(4)],['v5.rar','rar',rarBytes(5)]] as const) test('无害人工结构识别：'+name,async()=>{const result=await check(bytes,name);expect(result.format?.id).toBe(id);expect(result.summary).not.toBe('在当前检查范围内未发现明确异常')})

test('正常中文、多段文件名、复合后缀和普通空格不误报',()=>{
  for (const name of ['会议纪要.pdf','report.final.v2.pdf','backup.tar.gz','报告 终稿.pdf','photo.2026.11.jpg','package.v1.2.exe']) expect(inspectFileName(name).filter(f=>['double-extension','spacing-name','invisible-name'].includes(f.id))).toEqual([])
  for (const name of ['退款申请.pdf.exe','通知.jpg.lnk']) expect(inspectFileName(name).some(f=>f.id==='double-extension')).toBe(true)
  for (const name of ['invoice\u202Efdp.exe','doc\u200b.pdf','doc   .exe','doc.exe ']) expect(inspectFileName(name).some(f=>f.level==='alert')).toBe(true)
  expect(visibleFileName('abc\u202E.txt')).toContain('U+202E')
})
test('MIME 不作为内容依据，伪装扩展名被指出',async()=>{
  const result=await inspectFile(file(peBytes(),'退款申请.pdf','application/pdf'))
  expect(result.format?.id).toBe('pe');expect(result.findings.some(f=>f.id==='mismatch')).toBe(true)
  expect((await inspectFile(file(text('hello'),'a.pdf','application/pdf'))).format).toBeNull()
})
for (const [kind,extension] of [['word','docx'],['excel','xlsx'],['powerpoint','pptx']] as const) test('Office 目录辅助识别，无 ZIP 伪装误报：'+extension,async()=>{
  const result=await check(officeBytes(kind),'文件.'+extension)
  expect(result.format?.id).toBe(kind);expect(alerts(result)).toEqual([]);expect(result.findings.some(f=>f.id==='office-scope')).toBe(true)
})
test('宏格式、VBA 条目和恶意性判断明确分开',async()=>{
  const result=await check(officeBytes('word',true),'模板.docm')
  expect(result.findings.some(f=>f.id==='macro-extension')).toBe(true)
  expect(result.findings.find(f=>f.id==='vba-entry')?.evidence).toContain('无法判断宏是否恶意')
  expect(result.findings.some(f=>f.id==='mismatch')).toBe(false)
  const noVba=await check(officeBytes('word'),'模板.docm')
  expect(noVba.findings.some(f=>f.id==='macro-extension')).toBe(true);expect(noVba.findings.some(f=>f.id==='vba-entry')).toBe(false)
  expect((await check(oleBytes(),'加密文档.docx')).findings.some(f=>f.id==='mismatch')).toBe(false)
})
test('ZIP 目录、可疑类型、嵌套包和不安全路径',async()=>{
  const result=await check(zipBytes(['说明.txt','refund.pdf.exe','nested.zip','../outside.txt','folder\u202e/name.txt']),'files.zip')
  expect(result.zip?.entries).toHaveLength(5);expect(result.zip?.complete).toBe(true)
  expect(result.findings.some(f=>f.id==='zip-executable')).toBe(true);expect(result.findings.some(f=>f.id==='zip-nested')).toBe(true)
  expect(result.findings.some(f=>f.evidence.includes('上级目录'))).toBe(true)
})
test('普通 ZIP、空 ZIP 和中文条目不误报',async()=>{
  for (const names of [[],['会议说明.txt','report.v2.pdf','backup.tar.gz']]) {
    const result=await check(zipBytes(names),'普通资料.zip')
    expect(result.format?.id).toBe('zip');expect(result.zip?.complete).toBe(true);expect(alerts(result)).toEqual([])
  }
})
test('加密、不支持的压缩方法和 ZIP64 不显示检查通过',async()=>{
  const encrypted=await check(encryptedZip(),'encrypted.zip')
  expect(encrypted.zip?.entries[0].encrypted).toBe(true);expect(encrypted.summary).toBe('存在尚未核实或无法检查的内容')
  const unsupported=zipBytes(['a.txt']),u=new DataView(unsupported.buffer);u.setUint16(8,99,true);u.setUint16(centralOffset(unsupported)+10,99,true)
  expect((await check(unsupported,'x.zip')).findings.some(f=>f.evidence.includes('未支持的压缩方法'))).toBe(true)
  const zip64=zipBytes(['a.txt']);new DataView(zip64.buffer).setUint16(zip64.length-12,0xffff,true)
  const result=await check(zip64,'x.zip');expect(result.zip?.complete).toBe(false);expect(result.findings.some(f=>f.evidence.includes('ZIP64'))).toBe(true)
})
test('局部头名称、范围、目录截断及记录数限制',async()=>{
  const corruptions=[(b:Uint8Array)=>{b[30]^=1},(b:Uint8Array)=>{new DataView(b.buffer).setUint32(centralOffset(b)+42,b.length+1,true)},(b:Uint8Array)=>{new DataView(b.buffer).setUint16(centralOffset(b)+28,65535,true)},(b:Uint8Array)=>{b[centralOffset(b)]=0}]
  for (const corrupt of corruptions) {const b=zipBytes(['a.txt']);corrupt(b);const result=await check(b,'x.zip');expect(result.zip?.complete).toBe(false);expect(result.summary).not.toBe('在当前检查范围内未发现明确异常')}
  const result=await check(zipBytes(Array.from({length:513},(_,i)=>`${i}.txt`)),'many.zip')
  expect(result.zip?.entries).toHaveLength(0);expect(result.findings.some(f=>f.evidence.includes('512'))).toBe(true)
})
test('高解压大小、重名和符号链接条目给出依据',async()=>{
  const bomb=zipBytes(['a.txt']),d=new DataView(bomb.buffer),p=centralOffset(bomb);d.setUint32(p+24,0x40000000,true);d.setUint32(22,0x40000000,true)
  expect((await check(bomb,'x.zip')).findings.some(f=>f.evidence.includes('解压大小'))).toBe(true)
  expect((await check(zipBytes(['A.txt','a.txt']),'x.zip')).findings.some(f=>f.evidence.includes('重名'))).toBe(true)
  const link=zipBytes(['link']),l=new DataView(link.buffer);l.setUint32(centralOffset(link)+38,0xa0000000,true)
  expect((await check(link,'x.zip')).findings.some(f=>f.evidence.includes('符号链接'))).toBe(true)
})
test('仅 MZ、损坏头和截断文件不会伪造格式',async()=>{
  const badPe=peBytes();new DataView(badPe.buffer).setUint32(60,0xfffffff0,true)
  const badPng=imageBytes('png');badPng[29]^=1
  const badWebp=imageBytes('webp');badWebp[4]^=1
  const bad7z=sevenZipBytes();bad7z[8]^=1
  for (const bytes of [text('MZ'),badPe,badPng,badWebp,bad7z,pdfBytes().slice(0,20),imageBytes('jpg').slice(0,30),oleBytes().slice(0,512),text('PK\x03\x04')]) expect((await check(bytes,'broken.bin')).format).toBeNull()
})
test('空、未知及超限文件不崩溃，超限不读取',async()=>{
  expect((await check(new Uint8Array(),'empty')).format).toBeNull()
  expect((await check(text('plain text'),'unknown.xyz')).summary).toBe('存在尚未核实或无法检查的内容')
  const tooLarge={name:'large.bin',size:FILE_LIMITS.file+1,type:'',slice:()=>{throw Error('Must not read')},arrayBuffer:()=>{throw Error('Must not hash')}} as unknown as File
  const result=await inspectFile(tooLarge);expect(result.bytesRead).toBe(0);expect(result.sha256).toBe('');expect(result.summary).toContain('无法检查')
})
test('SHA-256 标准向量与哈希上限',async()=>{
  expect((await fileFingerprint(new Blob([text('abc')]))).sha256).toBe('ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad')
  expect((await fileFingerprint(new Blob([]))).sha256).toBe('e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855')
  const large={size:FILE_LIMITS.hash+1,arrayBuffer:()=>{throw Error('Must not read')}} as unknown as Blob
  expect((await fileFingerprint(large)).hashNote).toContain('超过 32 MiB')
})
test('过期读取和越界读取会停止',async()=>{
  await expect(inspectFile(file(pdfBytes(),'x.pdf'),()=>true)).rejects.toHaveProperty('name','AbortError')
  const reader=new BinaryReader(new Blob([text('abc')]))
  await expect(reader.read(1,3)).rejects.toThrow('范围之外')
  await expect(reader.read(-1,1)).rejects.toThrow('范围之外')
})
test('确定性损坏输入批次保持有界且不抛出解析异常',async()=>{
  let value=0x12345678
  for (let i=0;i<80;i++) {
    const b=new Uint8Array(i*13)
    for (let j=0;j<b.length;j++) {value=(Math.imul(value,1664525)+1013904223)>>>0;b[j]=value&255}
    if (i%4===0 && b.length>4) b.set([80,75,3,4])
    const result=await check(b,'fuzz.dat');expect(result.bytesRead).toBeLessThanOrEqual(FILE_LIMITS.reads);expect(result.sha256).toHaveLength(64)
  }
})

test('目录、名称和总体读取资源限制在读取前生效',async()=>{
  const directorySize=FILE_LIMITS.directory+1,b=new Uint8Array(30+directorySize+22),d=new DataView(b.buffer),e=b.length-22
  b.set([80,75,3,4]);d.setUint32(e,0x06054b50,true);d.setUint16(e+8,1,true);d.setUint16(e+10,1,true);d.setUint32(e+12,directorySize,true);d.setUint32(e+16,30,true)
  const large=await check(b,'large-directory.zip')
  expect(large.findings.some(f=>f.evidence.includes('中央目录超过 2 MiB'))).toBe(true)
  expect(large.bytesRead).toBeLessThan(150000)
  const longName=await check(zipBytes(['a'.repeat(2049)]),'long-name.zip')
  expect(longName.zip?.complete).toBe(false)
  const reader=new BinaryReader({size:FILE_LIMITS.reads+1,slice:()=>{throw Error('Must not read')}} as unknown as Blob)
  await expect(reader.read(0,FILE_LIMITS.reads+1)).rejects.toThrow('读取上限')
})
test('正常文档超过哈希上限仍可识别，不产生虚假指纹',async()=>{
  const bytes=pdfBytes(),actual=file(bytes,'document.pdf')
  // Sparse view of a 33 MiB file: preserve a valid header, xref and final EOF.
  const sparse={name:actual.name,type:actual.type,size:33*1024*1024,slice(start:number,end:number){
    const out=new Uint8Array(end-start)
    for(let i=start;i<end;i++) {if(i<bytes.length) out[i-start]=bytes[i]; else if(i>=this.size-bytes.length) out[i-start]=bytes[i-(this.size-bytes.length)]}
    return new Blob([out])
  },arrayBuffer:()=>{throw Error('Must not hash')}} as unknown as File
  const result=await inspectFile(sparse)
  expect(result.format?.id).toBe('pdf');expect(result.sha256).toBe('');expect(result.hashNote).toContain('超过 32 MiB')
})
test('PNG 缺少图像块、RAR 校验损坏及各类截断都不确认格式',async()=>{
  const png=imageBytes('png'),missingData=new Uint8Array(45);missingData.set(png.subarray(0,33));missingData.set(png.subarray(png.length-12),33)
  const badRar=rarBytes(4);badRar[7]^=1
  for(const b of [missingData,badRar]) expect((await check(b,'broken.bin')).format).toBeNull()
  for(const sample of [peBytes(),elfBytes(),oleBytes(),sevenZipBytes(),rarBytes()]) {
    for(const length of [0,1,4,8,12,20,31].filter(n=>n<sample.length)) expect((await check(sample.slice(0,length),'truncated.bin')).format).toBeNull()
  }
})
