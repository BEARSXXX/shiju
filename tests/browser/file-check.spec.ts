import { test, expect, type Page } from '@playwright/test'
import { pdfBytes, imageBytes, officeBytes, zipBytes, encryptedZip, rarBytes, peBytes, text } from '../fixtures/fileSamples'
const entry=process.env.SHIJU_OFFLINE_URL || '/'
const open=async(page:Page,name='这个文件能不能打开')=>{await page.getByRole('navigation',{name:'实用工具'}).getByRole('button',{name:new RegExp(name==='这个文件能不能打开'?'陌生内容安全预检':name)}).click();if(name==='这个文件能不能打开')await page.getByRole('tab',{name:'陌生文件',exact:true}).click()}
async function upload(page:Page,bytes:Uint8Array,name:string,mimeType='application/octet-stream') {
  await page.getByLabel('选择待检查文件').setInputFiles({name,mimeType,buffer:Buffer.from(bytes)})
  await expect(page.locator('.file-summary')).toBeVisible()
  await expect(page.locator('.file-check').getByRole('status').first()).toContainText('检查结束')
  await page.getByText('文件指纹 · SHA-256',{exact:true}).click()
  if(await page.locator('.zip-structure').count())await page.locator('.zip-structure > summary').click()
}
test.beforeEach(async({page,context})=>{
  if (process.env.SHIJU_OFFLINE_URL) await context.setOffline(true)
  await page.goto(entry)
  await page.getByRole('navigation',{name:'主导航'}).getByRole('button',{name:'反诈工具箱',exact:true}).click()
  await open(page)
})

test('正常 PDF 与图片实际识别，不依赖 MIME 或正常多段中文文件名',async({page})=>{
  for (const [bytes,name,format] of [[pdfBytes(),'会议说明.v2.pdf','PDF'],[imageBytes('png'),'照片.最终.png','PNG 图片'],[imageBytes('jpg'),'照片 终稿.jpg','JPEG 图片']] as const) {
    await upload(page,bytes,name,'application/x-wrong-mime')
    await expect(page.locator('.detected-format')).toHaveText(format)
    await expect(page.locator('.file-summary')).toContainText('在当前检查范围内未发现明确异常')
    await expect(page.locator('.findings [data-level=alert]')).toHaveCount(0)
    await expect(page.locator('.file-info')).toContainText('仅供参考，不用于判断真实格式')
  }
  await page.screenshot({path:'qa/file-check-desktop.png',fullPage:true})
})

test('双后缀、伪装程序和双向字符有依据，内容不执行且无外部请求',async({page})=>{
  const requests:string[]=[],errors:string[]=[]
  page.on('request',r=>requests.push(r.url()));page.on('pageerror',e=>errors.push(e.message))
  await upload(page,peBytes(),'退款申请.pdf.exe')
  await expect(page.getByRole('heading',{name:'容易误认的双重后缀'})).toBeVisible()
  await expect(page.locator('.detected-format')).toHaveText('Windows PE 程序')
  await upload(page,peBytes(),'退款申请.pdf','application/pdf')
  await expect(page.getByRole('heading',{name:'扩展名与检测格式不一致'})).toBeVisible()
  await upload(page,pdfBytes(),'发票\u202Efdp.pdf')
  await expect(page.locator('.file-name')).toContainText('U+202E')
  await upload(page,text('<script>window.__fileExecuted=true;fetch("https://example.invalid/never")</script>'),'test.html','text/html')
  await expect(page.locator('.detected-format')).toHaveText('无法确认实际格式')
  await upload(page,pdfBytes(),'<svg onload=alert(1)>.pdf')
  await expect(page.locator('.file-name')).toHaveText('<svg onload=alert(1)>.pdf')
  expect(await page.evaluate(()=>(window as any).__fileExecuted)).toBeUndefined()
  await expect(page.locator('.file-check iframe,.file-check object,.file-check img,.file-check a,.file-name svg')).toHaveCount(0)
  expect(requests).toEqual([]);expect(errors).toEqual([])
})

test('合法 Office 结构不误报 ZIP 伪装，宏能力与 VBA 条目分开说明',async({page})=>{
  await upload(page,officeBytes('word'),'会议纪要.docx')
  await expect(page.locator('.detected-format')).toContainText('Office Open XML Word')
  await expect(page.locator('.findings [data-level=alert]')).toHaveCount(0)
  await expect(page.getByRole('heading',{name:'Office 检查范围'})).toBeVisible()
  await upload(page,officeBytes('excel',true),'财务模板.xlsm')
  await expect(page.getByRole('heading',{name:'扩展名表示支持宏的格式'})).toBeVisible()
  await expect(page.getByRole('heading',{name:'检测到宏相关文件条目'})).toBeVisible()
  await expect(page.locator('.findings')).toContainText('无法判断宏是否恶意')
  await expect(page.getByRole('heading',{name:'扩展名与检测格式不一致'})).toHaveCount(0)
})

test('ZIP 可疑条目、嵌套包、加密和 RAR 检查局限',async({page})=>{
  await upload(page,zipBytes(['说明.txt','run.cmd','inner.zip','../outside.txt']),'资料.zip')
  await expect(page.locator('.zip-entries li')).toHaveCount(4)
  await expect(page.getByRole('heading',{name:'包内存在需核实的文件类型'})).toBeVisible()
  await expect(page.getByRole('heading',{name:'包内存在嵌套压缩包后缀'})).toBeVisible()
  await expect(page.locator('.findings')).toContainText('上级目录')
  await upload(page,encryptedZip(),'encrypted.zip')
  await expect(page.locator('.file-summary')).toContainText('存在尚未核实或无法检查的内容')
  await expect(page.locator('.zip-entries')).toContainText('加密条目')
  await upload(page,rarBytes(),'files.rar')
  await expect(page.locator('.detected-format')).toHaveText('RAR 压缩包')
  await expect(page.getByRole('heading',{name:'未检查压缩包内部'})).toBeVisible()
  await expect(page.locator('.zip-entries')).toHaveCount(0)
})

test('空、未知、截断及模拟超限文件不会崩溃',async({page})=>{
  const errors:string[]=[];page.on('pageerror',e=>errors.push(e.message))
  for (const [bytes,name] of [[new Uint8Array(),'empty'],[text('hello'),'unknown.bin'],[text('MZ'),'broken.exe'],[zipBytes(['a.txt']).slice(0,20),'broken.zip']] as const) {
    await upload(page,bytes,name)
    await expect(page.locator('.detected-format')).toHaveText('无法确认实际格式')
    await expect(page.locator('.file-summary')).not.toContainText('在当前检查范围内未发现明确异常')
  }
  // Override metadata instead of allocating a 257 MiB test buffer.
  await page.evaluate(()=>{const getter=Object.getOwnPropertyDescriptor(Blob.prototype,'size')!.get!;Object.defineProperty(File.prototype,'size',{get(){return this.name==='oversized.bin'?257*1024*1024:getter.call(this)}})})
  await upload(page,text('inert'),'oversized.bin')
  await expect(page.getByRole('heading',{name:'文件超过检查上限'})).toBeVisible()
  await expect(page.getByRole('button',{name:'复制 SHA-256'})).toBeDisabled()
  expect(errors).toEqual([])
})

test('Web Crypto SHA-256 标准值、复制指纹和报告，复制失败可手动处理',async({page})=>{
  await page.evaluate(()=>{Object.defineProperty(navigator,'clipboard',{configurable:true,value:{writeText:async(value:string)=>{(window as any).__copied=value}}})})
  await upload(page,text('abc'),'abc.txt')
  const hash='ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad'
  await expect(page.locator('.fingerprint code')).toHaveText(hash)
  await page.getByRole('button',{name:'复制 SHA-256'}).click()
  expect(await page.evaluate(()=>(window as any).__copied)).toBe(hash)
  await page.getByRole('button',{name:'复制检查报告'}).click()
  expect(await page.evaluate(()=>(window as any).__copied)).toContain('单独获得 SHA-256 不代表文件安全')
  await page.evaluate(()=>{Object.defineProperty(navigator,'clipboard',{value:{writeText:async()=>{throw Error('Denied')}}})})
  await page.getByRole('button',{name:'复制 SHA-256'}).click()
  await expect(page.getByLabel('待复制内容')).toHaveValue(hash)
})

test('Web Crypto 不可用不影响格式与风险检查',async({page})=>{
  await page.evaluate(()=>Object.defineProperty(crypto,'subtle',{value:undefined,configurable:true}))
  await upload(page,pdfBytes(),'正常.pdf')
  await expect(page.locator('.detected-format')).toHaveText('PDF')
  await expect(page.locator('.fingerprint')).toContainText('当前环境不支持 Web Crypto')
  await expect(page.getByRole('button',{name:'复制 SHA-256'})).toBeDisabled()
})

test('异步过期、清空、重新检查、切换、返回首页与刷新',async({page})=>{
  await page.evaluate(()=>{const original=Blob.prototype.arrayBuffer;let first=true;Blob.prototype.arrayBuffer=function(){const promise=original.call(this);if(first){first=false;return promise.then(buffer=>new Promise<ArrayBuffer>(resolve=>{(window as any).__releaseFile=()=>resolve(buffer)}))}return promise}})
  await page.getByLabel('选择待检查文件').setInputFiles({name:'旧私人文件.pdf',mimeType:'application/pdf',buffer:Buffer.from(pdfBytes())})
  await expect.poll(()=>page.evaluate(()=>typeof (window as any).__releaseFile)).toBe('function')
  await page.getByRole('button',{name:'清空文件和结果'}).click()
  await upload(page,imageBytes('png'),'新文件.png')
  await page.evaluate(()=>(window as any).__releaseFile())
  await expect(page.locator('.file-name')).toHaveText('新文件.png')
  await page.getByRole('button',{name:'重新检查',exact:true}).click()
  await expect(page.locator('.detected-format')).toHaveText('PNG 图片')
  await open(page,'消息疑点检查');await open(page)
  await expect(page.locator('.file-name')).toHaveText('新文件.png')
  await page.getByRole('button',{name:'返回情境首页'}).click()
  await page.getByRole('navigation',{name:'主导航'}).getByRole('button',{name:'反诈工具箱',exact:true}).click();await open(page)
  await expect(page.locator('.file-summary')).toHaveCount(0)
  await upload(page,pdfBytes(),'刷新前.pdf')
  await page.reload()
  await page.getByRole('navigation',{name:'主导航'}).getByRole('button',{name:'反诈工具箱',exact:true}).click();await open(page)
  await expect(page.locator('.file-summary')).toHaveCount(0)
})

test('手机端拖拽、长文件名及目录分页不撑破布局',async({page})=>{
  await page.setViewportSize({width:390,height:844})
  const bytes=zipBytes(Array.from({length:65},(_,i)=>`资料目录/${i}.txt`))
  await page.locator('.file-check').evaluate((panel,bytes)=>{const dt=new DataTransfer();dt.items.add(new File([new Uint8Array(bytes)],'这是一个较长的中文文件名称用于测试手机端布局.zip'));panel.dispatchEvent(new DragEvent('drop',{bubbles:true,dataTransfer:dt}))},Array.from(bytes))
  await expect(page.locator('.zip-entries li')).toHaveCount(50)
  await page.locator('.zip-structure > summary').click()
  await page.getByRole('button',{name:'再显示 50 个条目'}).click()
  await expect(page.locator('.zip-entries li')).toHaveCount(65)
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true)
  await page.screenshot({path:'qa/file-check-mobile.png',fullPage:true})
  await page.getByRole('button',{name:'清空文件和结果'}).click()
  await expect(page.locator('.file-summary')).toHaveCount(0)
})
