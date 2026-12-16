import { BinaryReader, FILE_LIMITS, identifyBinary, type DetectedFormat } from './fileBinary'
import { inspectZip, type ZipDirectory } from './zipDirectory'
export { FILE_LIMITS } from './fileBinary'

export interface FileFinding { id:string; level:'alert'|'limited'|'info'; title:string; evidence:string; advice:string }
export interface FileInspection {
  name:string; size:number; extension:string; mime:string; format:DetectedFormat|null
  findings:FileFinding[]; zip:ZipDirectory|null; summary:string; sha256:string; hashNote:string; bytesRead:number
}
const executable=new Set('exe dll com scr cpl sys ocx efi msi msp mst bat cmd ps1 psm1 psd1 js jse vbs vbe wsf wsh hta sh bash py pyw rb pl lnk url scf reg desktop app apk jar iso img dmg deb rpm html htm svg'.split(' '))
const archives=new Set('zip rar 7z tar gz tgz bz bz2 tbz2 xz txz cab zst lz lzh ace'.split(' '))
const macro=new Set('docm dotm xlsm xltm xlam pptm potm ppsm ppam'.split(' '))
const word=['docx','docm','dotx','dotm'], excel=['xlsx','xlsm','xltx','xltm','xlam'], powerpoint=['pptx','pptm','potx','potm','ppsx','ppsm','ppam']
const office=new Set([...word,...excel,...powerpoint,'xlsb'])
const familiar=new Set('pdf png jpg jpeg jpe jfif gif webp bmp tif tiff txt csv json xml md doc dot xls xlt ppt pot pps msg vsd pub odt ods odp mp3 mp4 wav avi mov wmv wma flac rtf'.split(' '))
const known=new Set([...executable,...archives,...macro,...office,...familiar,'elf','so','o','bin'])
const invisible=/[\u0000-\u001f\u007f-\u009f\u00ad\u061c\u200b-\u200f\u202a-\u202e\u2060-\u206f\ufeff]/u
const inspectAdvice='不要直接打开或运行；通过独立渠道核实发送者身份和文件用途，再使用可信安全软件进一步检查。'
export function visibleFileName(name:string) { return Array.from(name,ch=>invisible.test(ch)?`⟦U+${ch.codePointAt(0)!.toString(16).toUpperCase().padStart(4,'0')}⟧`:ch).join('') }
export function fileExtension(name:string) { const leaf=name.split(/[\\/]/).pop()!.replace(/[ .]+$/g,'');const dot=leaf.lastIndexOf('.');return dot>0?leaf.slice(dot+1).toLowerCase():'' }
export function entryType(name:string) { const ext=fileExtension(name);return name.endsWith('/')?'目录':executable.has(ext)?'需核实的可执行/脚本/快捷方式类型（按后缀）':archives.has(ext)?'压缩包（按后缀）':macro.has(ext)?'支持宏的格式（按后缀）':ext?ext.toUpperCase()+'（按后缀）':'无后缀' }
export function inspectFileName(name:string):FileFinding[] {
  const findings:FileFinding[]=[]
  const add=(id:string,level:FileFinding['level'],title:string,evidence:string,advice=inspectAdvice)=>findings.push({id,level,title,evidence,advice})
  const ext=fileExtension(name), parts=name.replace(/[ .]+$/g,'').toLowerCase().split('.')
  if (executable.has(ext)) add('name-executable','alert','需要额外核实的文件类型',`后缀 .${ext} 可用于程序、脚本、快捷方式、安装包或带活动内容的文件。这是后缀提示，不是恶意内容识别结果。`)
  if (executable.has(ext) && parts.length>=3 && (familiar.has(parts[parts.length-2]) || archives.has(parts[parts.length-2]) || office.has(parts[parts.length-2]))) add('double-extension','alert','容易误认的双重后缀',`末尾为 .${parts[parts.length-2]}.${ext}，显示在前面的类型不是最终扩展名。`)
  if (invisible.test(name)) add('invisible-name','alert','不可见或双向文本控制字符','名称中的异常字符已显示为 U+ 编号；这类字符可能改变文件名显示顺序或隐藏后缀。')
  if (/^[\s\u3000]|[\s.]$|[ \t\u3000]{3,}|[\u00a0\u2000-\u200a\u202f\u205f]/u.test(name)) add('spacing-name','alert','异常空格或末尾点号','发现首尾空白、连续三个以上空格、不常见空白字符或末尾点号，部分系统可能以不同方式显示名称。')
  if (!ext) add('missing-extension','limited','文件没有可识别的扩展名','名称没有常规扩展名；后续以读取到的结构为依据。','向可信发送方确认格式及用途，不要自行改后缀尝试运行。')
  else if (!known.has(ext)) add('unknown-extension','limited','扩展名不在当前规则范围内',`后缀 .${visibleFileName(ext)} 未被当前规则收录，不等于恶意。`,'先向可信来源确认格式；不要把改后缀当作安全处理。')
  if (macro.has(ext)) add('macro-extension','alert','扩展名表示支持宏的格式',`.${ext} 是支持宏的 Office 格式名称；尚未验证文档内的内容类型声明，支持宏不等于含有宏，更不等于宏恶意。`,'不要启用陌生文档的宏或“启用内容”；先核实来源。')
  return findings
}

export async function fileFingerprint(file:Blob,cancelled:()=>boolean=()=>false):Promise<{sha256:string;hashNote:string}> {
  if (file.size>FILE_LIMITS.hash) return {sha256:'',hashNote:'文件超过 32 MiB，未计算 SHA-256；其他静态检查不受影响。'}
  if (!globalThis.crypto?.subtle) return {sha256:'',hashNote:'当前环境不支持 Web Crypto，未生成指纹；其他静态检查不受影响。'}
  if (cancelled()) throw new DOMException('检查已取消','AbortError')
  let timer:ReturnType<typeof setTimeout>|undefined
  try {
    const bytes=await Promise.race([file.arrayBuffer(),new Promise<never>((_,reject)=>{timer=setTimeout(()=>reject(new Error('Hash read timeout')),10000)})])
    if (cancelled()) throw new DOMException('检查已取消','AbortError')
    const hash=await globalThis.crypto.subtle.digest('SHA-256',bytes)
    if (cancelled()) throw new DOMException('检查已取消','AbortError')
    return {sha256:Array.from(new Uint8Array(hash),b=>b.toString(16).padStart(2,'0')).join(''),hashNote:'指纹用于与可信来源核对文件是否一致；单独获得 SHA-256 不代表文件安全。'}
  } catch (e) {
    if (e instanceof Error && e.name==='AbortError') throw e
    return {sha256:'',hashNote:'无法读取完整文件或浏览器未完成 SHA-256 计算，没有生成指纹。'}
  } finally { clearTimeout(timer) }
}

export async function inspectFile(file:File,cancelled:()=>boolean=()=>false):Promise<FileInspection> {
  const result:FileInspection={name:visibleFileName(file.name),size:file.size,extension:fileExtension(file.name),mime:file.type||'浏览器未提供',format:null,findings:inspectFileName(file.name),zip:null,summary:'',sha256:'',hashNote:'',bytesRead:0}
  const add=(id:string,level:FileFinding['level'],title:string,evidence:string,advice=inspectAdvice)=>result.findings.push({id,level,title,evidence,advice})
  const finish=()=>{
    result.summary=result.findings.some(f=>f.level==='alert')?'发现需要警惕的特征':result.findings.some(f=>f.level==='limited')?'存在尚未核实或无法检查的内容':'在当前检查范围内未发现明确异常'
    return result
  }
  if (file.size>FILE_LIMITS.file) {
    add('file-limit','limited','文件超过检查上限','文件超过 256 MiB，未读取文件数据。','请向可信来源核实，使用可信安全软件本地检查。')
    result.hashNote='超出文件检查上限，未计算 SHA-256。';return finish()
  }
  if (!file.size) add('empty','limited','文件为空','文件大小为 0 字节，无法识别实际格式。','请向发送者核实是否传输完整。')
  const reader=new BinaryReader(file,cancelled)
  try {
    if (file.size) {
      const identified=await identifyBinary(reader)
      if (identified.zip) {
        result.zip=await inspectZip(reader)
        const zip=result.zip
        if (zip.confirmed) result.format={id:'zip',name:'ZIP 容器',evidence:'ZIP 起始标记、中央目录范围与结束记录相符；不等于内部内容已验证。',extensions:['zip','jar','apk',...office,'odt','ods','odp','epub']}
        for (const [i,item] of zip.issues.entries()) add('zip-issue-'+i,item.level,'压缩包结构检查',item.text)
        const nonDirectories=zip.entries.filter(e=>!e.directory)
        const names=new Set(nonDirectories.map(e=>e.name))
        if (zip.complete && names.has('AndroidManifest.xml') && (names.has('classes.dex') || names.has('resources.arsc') || result.extension === 'apk')) {
          result.format = { id: 'apk', name: 'Android 安装包（APK）', evidence: 'ZIP 目录含 AndroidManifest.xml，属于安卓应用程序安装包。', extensions: ['apk'] }
          add('apk-package', 'alert', '检测到 Android 应用程序安装包（APK）', '包内包含 AndroidManifest.xml（安卓应用清单），无论文件名伪装成什么，它本质都是可安装运行的手机程序。', '切勿安装聊天、短信或网页下载的陌生 APK（常见假冒“银联会议”“国家反诈”远控木马），安装应用务必走手机自带应用商店。')
        } else if (zip.complete && names.has('[Content_Types].xml') && names.has('_rels/.rels')) {
          const families=[{part:'word/document.xml',id:'word',name:'Word',extensions:word},{part:'xl/workbook.xml',id:'excel',name:'Excel',extensions:excel},{part:'ppt/presentation.xml',id:'powerpoint',name:'PowerPoint',extensions:powerpoint}].filter(f=>names.has(f.part))
          if (families.length===1) {
            const family=families[0]
            result.format={id:family.id,name:`Office Open XML ${family.name}（目录特征）`,evidence:`目录含 [Content_Types].xml、_rels/.rels 和 ${family.part}；未解压验证 XML 正文。`,extensions:[...family.extensions,'zip']}
            add('office-scope','limited','Office 检查范围','仅以必要目录条目辅助识别文档种类；未验证内容类型声明、宏代码、嵌入对象、外链或文档完整性。','不要启用陌生文档的宏或活动内容，向可信发送者核实。')
          } else if (families.length>1) add('office-ambiguous','limited','Office 类型无法确定','同时存在多类 Office 主文档条目，不能确认具体文档种类。')
        }
        if (office.has(result.extension) && result.format?.id==='zip') add('office-incomplete','limited','未确认 Office 文档结构','只识别到 ZIP 容器；未找到完整、唯一且可核对的 Office 必要目录结构，不能将后缀当成文档类型证据。')
        const vba=nonDirectories.filter(e=>/(?:^|\/)vbaProject\.bin$/i.test(e.name))
        if (vba.length) add('vba-entry','alert','检测到宏相关文件条目',vba.slice(0,5).map(e=>visibleFileName(e.name)).join('、')+'。只识别条目名称，未读取宏代码，无法判断宏是否恶意。','不要启用宏；让可信来源解释用途，并用可信安全软件进一步检查。')
        const risky=nonDirectories.filter(e=>executable.has(fileExtension(e.name)))
        if (risky.length) add('zip-executable','alert','包内存在需核实的文件类型',`危险！包内藏有可直接执行系统命令的脚本或程序：${risky.slice(0,5).map(e=>visibleFileName(e.name)).join('、')}。这类文件绝不是普通文档或理赔单，双击后会静默运行指令（常见于暗中下载远控木马、窃取信息或写入开机自启）。`,'切勿解压或双击运行！直接看上方隔离区已标红的危险代码原句，或点「一键查微步权威病毒库」复核。')
        const nested=nonDirectories.filter(e=>archives.has(fileExtension(e.name)))
        if (nested.length) add('zip-nested','limited','包内存在嵌套压缩包后缀',`包内“套娃”藏了 ${nested.length} 个二级压缩包（${nested.slice(0,5).map(e=>visibleFileName(e.name)).join('、')}）。木马和诈骗文件常通过多层压缩来躲避邮箱和杀毒软件拦截；本机隔离区已自动往深层递归探测（最多 3 层、带防压缩包炸弹熔断），请查看上方深扫结果。`,'陌生人发来的多层套娃压缩包风险极高，切勿直接解压到本地硬盘，先在上方隔离深扫中查看内层内容，必要时用微步病毒库复核。')
        const suspectNames=nonDirectories.filter(e=>inspectFileName(e.name).some(f=>['double-extension','invisible-name','spacing-name'].includes(f.id)))
        if (suspectNames.length) add('zip-name','alert','包内文件名存在误认特征',`${suspectNames.length} 个条目含双重后缀、异常空白或不可见字符：${suspectNames.slice(0,5).map(e=>visibleFileName(e.name)).join('、')}，这是典型伪装成文档诱骗双击的木马手法。`,'正常办公文件极少使用双后缀或隐藏字符，高度疑似木马伪装，切勿直接运行。')
        const macroNames=nonDirectories.filter(e=>macro.has(fileExtension(e.name)))
        if (macroNames.length) add('zip-macro','alert','包内存在支持宏的格式后缀',`危险！发现可携带“宏病毒”代码的 Office 文件（${macroNames.slice(0,5).map(e=>visibleFileName(e.name)).join('、')}）。骗子常借 .xlsm/.docm 表格诱导受害者点击「启用内容」，一旦启用就会暗中执行恶意程序。`,'切勿点击顶部黄色「启用宏 / 启用内容」按钮！未核实来源前不要在电脑上打开。')
      } else if (identified.format) result.format=identified.format
      else add('unconfirmed','limited','无法确认实际格式',identified.reason||'必要的结构证据不足。')
      if (result.format) {
        add('identified','info','实际格式识别依据',result.format.evidence,'格式相符不等于安全；还需独立核实来源与用途。')
        if (result.extension && !result.format.extensions.includes(result.extension)) add('mismatch','alert','扩展名与检测格式不一致',`文件后缀为 .${visibleFileName(result.extension)}，读取到的结构为 ${result.format.name}。可能因误改名称、传输或伪装造成。`)
        if (['pe','elf'].includes(result.format.id)) add('binary-program','alert','识别到程序或二进制结构',result.format.evidence)
        if (['rar','7z'].includes(result.format.id)) add('archive-unsupported','limited','未检查压缩包内部','当前仅识别 RAR / 7z 外层格式，未解析目录、加密状态或内部文件，不能声称内部没有异常。')
        if (result.format.id==='ole') add('ole-scope','limited','未检查 OLE 内部及宏','OLE 可用于旧版 Office、加密 Office 和其他文件；没有解析内部流、宏或嵌入对象，不能声称没有宏风险。')
        if (result.format.id==='pdf') {
          const sampleLen = Math.min(file.size, 512 * 1024)
          const pdfSample = await reader.read(0, sampleLen)
          const pdfText = new TextDecoder('latin1').decode(pdfSample)
          const activeHits: string[] = []
          if (/\/JavaScript\b|\/JS\b/.test(pdfText)) activeHits.push('内嵌 JavaScript 脚本')
          if (/\/Launch\b/.test(pdfText)) activeHits.push('外部程序启动指令 (/Launch)')
          if (/\/OpenAction\b|\/AA\b/.test(pdfText)) activeHits.push('打开即自动执行动作 (/OpenAction)')
          if (activeHits.length) {
            add('pdf-active', 'alert', 'PDF 包含脚本或自动执行动作', `静态扫描前 ${Math.round(sampleLen / 1024)} KiB 发现：${activeHits.join('、')}。正常账单、合同与通知 PDF 一般不需要这类主动动作。`, '不要在支持脚本的桌面阅读器中直接信任运行，请通过独立官方渠道核实文件来源。')
          }
          const uriCount = (pdfText.match(/\/URI\s*\(/g) ?? []).length
          if (uriCount > 0) {
            add('pdf-uri', 'limited', `PDF 内含 ${uriCount} 处外部跳转链接`, '文档内部嵌入了 /URI 网页跳转动作，诈骗红头文件/假电子回单常在正文中暗藏钓鱼按钮。', '即使打开阅读，也绝不要点击 PDF 里的“立即核验/下载”链接。')
          }
        }
      }
    }
  } catch(e) {
    if (e instanceof Error && e.name==='AbortError') throw e
    add('read-error','limited','静态检查未完成',e instanceof Error?e.message:'文件读取失败。','重新选择本机文件；如果仍失败，请使用可信安全软件检查。')
  }
  result.bytesRead=reader.used
  Object.assign(result,await fileFingerprint(file,cancelled))
  return finish()
}

export function inspectionReport(result:FileInspection) {
  const lines=['识局 · 陌生文件静态检查','文件：'+result.name,'大小：'+result.size+' 字节','扩展名：'+(result.extension||'无'),'浏览器 MIME（仅参考）：'+result.mime,'实际格式：'+(result.format?.name||'无法确认实际格式'),'摘要：'+result.summary,'本工具不是杀毒软件，不进行恶意软件查杀，无法保证文件安全。','']
  for (const finding of result.findings) lines.push(finding.title,'依据：'+finding.evidence,'建议：'+finding.advice,'')
  if (result.zip) { lines.push(`ZIP 声明条目 ${result.zip.declaredCount??'未知'}；已列出 ${result.zip.entries.length}；目录检查${result.zip.complete?'已完成限定遍历':'未完成'}。未解压或扫描条目正文。`); for (const e of result.zip.entries) lines.push(`${visibleFileName(e.name)} | ${entryType(e.name)} | 声明大小 ${e.size} | ${e.encrypted?'加密':'未标记加密（非解密验证）'}`) }
  lines.push('',result.sha256?'SHA-256：'+result.sha256:'SHA-256：未生成',result.hashNote,'检查不包含查杀、数字签名验证、完整内容校验或外部信誉查询。',inspectAdvice)
  return lines.join('\n')
}
