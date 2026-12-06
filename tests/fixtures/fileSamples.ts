import { zipSync, strToU8 } from 'fflate'
import { readFileSync } from 'node:fs'
import { crc32 } from '../../src/toolbox/fileBinary'

export const text=(value:string)=>new TextEncoder().encode(value)
export const imageBytes=(extension:string)=>new Uint8Array(readFileSync(`tests/fixtures/file-check/normal.${extension}`))
export function pdfBytes() {
  const objects=['<< /Type /Catalog /Pages 2 0 R >>','<< /Type /Pages /Kids [3 0 R] /Count 1 >>','<< /Type /Page /Parent 2 0 R /MediaBox [0 0 100 100] /Contents 4 0 R >>','<< /Length 3 >>\nstream\nq Q\nendstream']
  let source='%PDF-1.7\n';const positions=[0]
  for (const [i,body] of objects.entries()) { positions.push(source.length);source+=`${i+1} 0 obj\n${body}\nendobj\n` }
  const xref=source.length
  source+=`xref\n0 ${objects.length+1}\n0000000000 65535 f \n`+positions.slice(1).map(p=>`${String(p).padStart(10,'0')} 00000 n \n`).join('')
  return text(source+`trailer\n<< /Size 5 /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`)
}
export const gifBytes=()=>new Uint8Array(Buffer.from('R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7','base64'))
export function peBytes() {
  const b=new Uint8Array(1024),d=new DataView(b.buffer);b.set([77,90]);d.setUint32(60,128,true);b.set([80,69,0,0],128)
  d.setUint16(132,0x14c,true);d.setUint16(134,1,true);d.setUint16(148,224,true);d.setUint16(150,0x102,true)
  d.setUint16(152,0x10b,true);d.setUint32(208,8192,true);d.setUint32(212,512,true)
  b.set(text('.text'),376);d.setUint32(392,512,true);d.setUint32(396,512,true)
  return b // inert, synthetic structure: contains no program instructions
}
export function elfBytes() {
  const b=new Uint8Array(120),d=new DataView(b.buffer);b.set([127,69,76,70,2,1,1]);d.setUint16(16,2,true);d.setUint16(18,62,true);d.setUint32(20,1,true)
  d.setBigUint64(32,64n,true);d.setUint16(52,64,true);d.setUint16(54,56,true);d.setUint16(56,1,true)
  return b
}
export function oleBytes() {
  const b=new Uint8Array(1536),d=new DataView(b.buffer);b.set([208,207,17,224,161,177,26,225]);d.setUint16(24,0x3e,true);d.setUint16(26,3,true);d.setUint16(28,0xfffe,true);d.setUint16(30,9,true);d.setUint16(32,6,true);d.setUint32(44,1,true);d.setUint32(48,1,true);d.setUint32(76,0,true)
  return b
}
export function sevenZipBytes() {
  const b=new Uint8Array(32),d=new DataView(b.buffer);b.set([55,122,188,175,39,28,0,4]);d.setUint32(8,crc32(b.subarray(12,32)),true);return b
}
export function rarBytes(version=5) {
  if (version===4) { const b=new Uint8Array(20),d=new DataView(b.buffer);b.set([82,97,114,33,26,7,0]);b[9]=0x73;d.setUint16(12,13,true);d.setUint16(7,crc32(b.subarray(9))&0xffff,true);return b }
  const b=new Uint8Array(16),d=new DataView(b.buffer);b.set([82,97,114,33,26,7,1,0]);b.set([3,1,0,0],12);d.setUint32(8,crc32(b.subarray(12)),true);return b
}
export function zipBytes(names:string[],level:0|6=0) { return zipSync(Object.fromEntries(names.map(name=>[name,strToU8(name.endsWith('/')?'':'inert fixture')])),{level}) }
export function officeBytes(kind:'word'|'excel'|'powerpoint'='word',vba=false) {
  const main=kind==='word'?'word/document.xml':kind==='excel'?'xl/workbook.xml':'ppt/presentation.xml'
  const contentType=kind==='word'?(vba?'application/vnd.ms-word.document.macroEnabled.main+xml':'application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml'):kind==='excel'?(vba?'application/vnd.ms-excel.sheet.macroEnabled.main+xml':'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml'):(vba?'application/vnd.ms-powerpoint.presentation.macroEnabled.main+xml':'application/vnd.openxmlformats-officedocument.presentationml.presentation.main+xml')
  const files:Record<string,Uint8Array>={
    '[Content_Types].xml':text(`<?xml version="1.0"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/${main}" ContentType="${contentType}"/></Types>`),
    '_rels/.rels':text(`<?xml version="1.0"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="${main}"/></Relationships>`),
    [main]:text(kind==='word'?'<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body/></w:document>':kind==='excel'?'<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"/>':'<p:presentation xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main"/>')
  }
  if (vba) files[main.split('/')[0]+'/vbaProject.bin']=text('inert placeholder, not a macro')
  return zipSync(files,{level:6})
}
export function centralOffset(bytes:Uint8Array) { const d=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength);for (let i=0;i+4<=bytes.length;i++) if (d.getUint32(i,true)===0x02014b50) return i;throw new Error('Missing test central directory') }
export function encryptedZip() { const b=zipBytes(['invoice.pdf']),d=new DataView(b.buffer);d.setUint16(6,1,true);d.setUint16(centralOffset(b)+8,1,true);return b }
