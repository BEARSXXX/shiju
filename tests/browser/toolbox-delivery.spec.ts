import { test, expect, type Page } from '@playwright/test'
import { readFile, writeFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { unzipSync, strFromU8 } from 'fflate'
import { toolDestination } from '../../src/toolbox/safetyNavigation'
import { situations, incidentTasks } from '../../src/toolbox/incidentRules'
import { incidentGuidance } from '../../src/toolbox/incidentGuidance'

const offline=!!process.env.SHIJU_OFFLINE_URL
const root=resolve('demo/toolbox'), capture=process.env.SHIJU_CAPTURE_DEMO==='1' && !offline
const open=async(page:Page,name:string)=>page.getByRole('navigation',{name:'实用工具'}).getByRole('button',{name:new RegExp(name)}).click()
const stage=async(page:Page,n:number)=>page.getByRole('navigation',{name:'应急整理阶段'}).getByRole('button').nth(n-1).click()
async function draw(page:Page,box:number[]) {
  const canvas=page.locator('.mask-board');await canvas.scrollIntoViewIfNeeded()
  const rect=(await canvas.boundingBox())!,size=await canvas.evaluate((c:HTMLCanvasElement)=>[c.width,c.height])
  const [x,y,w,h]=box,sx=rect.width/size[0],sy=rect.height/size[1]
  await page.mouse.move(rect.x+x*sx,rect.y+y*sy);await page.mouse.down()
  await page.mouse.move(rect.x+(x+w)*sx,rect.y+(y+h)*sy);await page.mouse.up()
}
async function download(page:Page,button:string) {
  const pending=page.waitForEvent('download');await page.getByRole('button',{name:button,exact:true}).click()
  return readFile((await (await pending).path())!)
}
async function screenshot(page:Page,name:string) {
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true)
  if(capture) await page.locator('.panel-wrap').screenshot({path:resolve(root,'results',name+'.png')})
}
test.beforeEach(async({page,context})=>{
  if(offline)await context.setOffline(true)
  await page.goto(process.env.SHIJU_OFFLINE_URL||'/')
  await page.getByRole('navigation',{name:'主导航'}).getByRole('button',{name:'反诈工具箱',exact:true}).click()
})

test('旧工具 ID 映射、任务说明完整且保持紧急优先',()=>{
  for(const id of ['qr','url','file'])expect(toolDestination(id)).toEqual({id:'safety',tab:id})
  expect(toolDestination('channel')).toEqual({id:'channel'})
  for(const task of incidentTasks(situations.map(s=>s.id))) {
    expect(incidentGuidance[task.id].actions.length).toBeGreaterThan(1)
    expect(incidentGuidance[task.id].sources.length).toBeGreaterThan(0)
  }
  expect(incidentTasks(['payment','software'])[0].id).toBe('police')
})

test('课堂二维码与网址全部实测，单入口及三个标签保留各自输入且零请求',async({page})=>{
  await open(page,'陌生内容安全预检')
  await expect(page.getByRole('navigation',{name:'实用工具'}).getByRole('button',{name:/陌生内容安全预检/})).toHaveCount(1)
  const requests:string[]=[];page.on('request',r=>{if(/^https?:/.test(r.url()))requests.push(r.url())})
  for(const [file,host] of [['01-text',''],['02-url','example.com'],['03-host','desk.invalid']]) {
    await page.getByLabel('二维码图片').setInputFiles(resolve(root,'qr',file+'.png'))
    await expect(page.locator('.tool-result')).toBeVisible()
    if(host)await expect(page.locator('.host')).toHaveText(host)
    else {await page.getByText('原始内容',{exact:true}).click();await expect(page.locator('pre')).toHaveText('SHIJU-CLASSROOM-TEXT')}
  }
  await page.getByRole('tab',{name:'网址链接',exact:true}).click()
  for(const value of (await readFile(resolve(root,'urls.txt'),'utf8')).split(/\r?\n/)) {
    await page.getByLabel('或粘贴链接').fill(value);await page.getByRole('button',{name:'预览内容',exact:true}).click()
    await expect(page.locator('.tool-result')).toBeVisible()
    await expect(page.locator('.tool-result a,.tool-result iframe')).toHaveCount(0)
  }
  await page.getByRole('tab',{name:'陌生文件',exact:true}).click()
  await page.getByLabel('选择待检查文件').setInputFiles(resolve(root,'files/normal.png'))
  await expect(page.locator('.detected-format')).toHaveText('PNG 图片')
  await page.getByRole('tab',{name:'二维码',exact:true}).click();await expect(page.locator('.host')).toHaveText('desk.invalid')
  await page.getByRole('tab',{name:'网址链接',exact:true}).click();await expect(page.getByLabel('或粘贴链接')).toHaveValue('https://xn--fsqu00a.xn--0zwm56d/')
  expect(requests).toEqual([])
})

test('课堂文件正反样例均可实际导入且结果符合范围',async({page})=>{
  await open(page,'陌生内容安全预检');await page.getByRole('tab',{name:'陌生文件',exact:true}).click()
  const samples=[['normal.png','PNG 图片',''],['normal.pdf','PDF',''],['normal.docx','Office Open XML Word','Office 检查范围'],['mismatch.pdf','PNG 图片','扩展名与检测格式不一致'],['refund.pdf.exe','无法确认实际格式','容易误认的双重后缀'],['suspicious-names.zip','ZIP 容器','包内存在需核实的文件类型'],['nested.zip','ZIP 容器','包内存在嵌套压缩包后缀'],['broken.zip','无法确认实际格式','压缩包结构检查']]
  for(const [file,format,feature] of samples) {
    await page.getByLabel('选择待检查文件').setInputFiles(resolve(root,'files',file))
    await expect(page.locator('.file-summary')).toBeVisible()
    await expect(page.locator('.detected-format')).toContainText(format)
    if(feature)await expect(page.getByRole('heading',{name:feature,exact:true})).toBeVisible()
    if(file.startsWith('normal.'))await expect(page.locator('.findings [data-level=alert]')).toHaveCount(0)
  }
})

test('真实 RapidOCR 或离线限制、分类与手动框共存、导出像素及原图保持',async({page})=>{
  test.setTimeout(180000)
  await open(page,'截图隐私处理')
  const manifests=JSON.parse(await readFile(resolve(root,'privacy/expected.json'),'utf8'))
  const observed:any[]=[]
  const requests:string[]=[];page.on('request',r=>{if(/^https?:/.test(r.url()))requests.push(r.url())})
  for(const sample of manifests) {
    const original=await readFile(resolve(root,sample.file))
    await page.getByLabel('选择原图',{exact:true}).setInputFiles(resolve(root,sample.file))
    await expect(page.locator('.mask-board')).toBeVisible()
    const response=offline?null:page.waitForResponse(r=>r.url().endsWith('/api/tools/sensitive-text'))
    await page.getByRole('button',{name:'自动识别',exact:true}).click()
    if(response) {
      const res=await response;expect(res.status()).toBe(200)
      const items=(await res.json()).items
      const expected=sample.file.includes('01-')?6:sample.file.includes('02-')?0:sample.file.includes('03-')?1:3
      expect(items).toHaveLength(expected)
      observed.push({file:sample.file,items})
    } else await expect(page.getByRole('status')).toContainText('不提供文字 OCR')
    await expect(page.getByRole('button',{name:'重新识别',exact:true})).toBeEnabled()
    if(sample.file.includes('01-') && !offline) {
      await expect(page.locator('.image-tools strong')).toHaveText('已遮挡 6 处')
      const phone=page.locator('.privacy-types').getByLabel('电话号码')
      await phone.uncheck();await expect(page.locator('.image-tools strong')).toHaveText('已遮挡 5 处')
      await page.getByRole('button',{name:'撤销',exact:true}).click();await expect(phone).toBeChecked()
      await page.getByRole('button',{name:'重做',exact:true}).click();await expect(phone).not.toBeChecked();await phone.check()
    }
    if(sample.file.includes('02-') || sample.file.includes('03-'))await expect(page.getByRole('button',{name:'导出遮挡副本'})).toBeDisabled()
    // Add complete expected glyph rectangles, covering known OCR edge misses as a human would.
    for(const item of sample.expected) {const [x,y,w,h]=item.box;await draw(page,[x-4,y-4,w+8,h+8])}
    if(sample.expected.length) {
      const before=await page.locator('.image-tools strong').innerText()
      await page.getByRole('button',{name:'重新识别',exact:true}).click()
      await expect(page.getByRole('button',{name:'重新识别',exact:true})).toBeEnabled()
      await expect(page.locator('.image-tools strong')).toHaveText(before)
      await page.getByRole('button',{name:'预览遮挡效果',exact:true}).click()
      const bytes=await download(page,'导出遮挡副本')
      const stats=await page.evaluate(async({base64,boxes})=>{
        const image=new Image();image.src='data:image/png;base64,'+base64;await image.decode()
        const c=document.createElement('canvas');c.width=image.width;c.height=image.height;const ctx=c.getContext('2d')!;ctx.drawImage(image,0,0)
        return {width:c.width,height:c.height,masked:boxes.every((b:number[])=>{const p=ctx.getImageData(...b as [number,number,number,number]).data;for(let i=0;i<p.length;i+=4)if(p[i]!==25||p[i+1]!==30||p[i+2]!==36||p[i+3]!==255)return false;return true})}
      },{base64:bytes.toString('base64'),boxes:sample.expected.map((e:any)=>e.box)})
      expect(stats).toEqual({width:1100,height:648,masked:true})
      if(capture)await writeFile(resolve(root,'results',sample.file.split('/')[1].replace('.png','-reviewed.png')),bytes)
    }
    expect(await readFile(resolve(root,sample.file))).toEqual(original)
  }
  expect(requests.filter(url=>!url.startsWith('http://127.0.0.1:18766/api/tools/sensitive-text'))).toEqual([])
  if(offline)expect(requests).toEqual([])
  if(capture)await writeFile(resolve(root,'results/ocr-browser-actual.json'),JSON.stringify(observed,null,2))
})

test('OCR 失败仍保留二维码和手动遮挡，撤销重做及清空正常',async({page})=>{
  await open(page,'截图隐私处理')
  if(!offline)await page.route('**/api/tools/sensitive-text',route=>route.fulfill({status:503,contentType:'application/json',body:JSON.stringify({detail:'测试模拟 OCR 不可用'})}))
  await page.getByLabel('选择原图',{exact:true}).setInputFiles(resolve(root,'qr/01-text.png'))
  await expect(page.locator('.mask-board')).toBeVisible();await draw(page,[2,2,12,12])
  await page.getByRole('button',{name:'自动识别',exact:true}).click()
  await expect(page.getByRole('button',{name:'重新识别',exact:true})).toBeEnabled()
  await expect(page.locator('.image-tools strong')).toHaveText('已遮挡 2 处')
  await page.getByRole('button',{name:'撤销',exact:true}).click();await expect(page.locator('.image-tools strong')).toHaveText('已遮挡 1 处')
  await page.getByRole('button',{name:'重做',exact:true}).click();await expect(page.locator('.image-tools strong')).toHaveText('已遮挡 2 处')
  await page.getByRole('button',{name:'清空',exact:true}).click();await expect(page.locator('.mask-board')).toHaveCount(0)
})

test('四个课堂应急场景：阶段、详情、任务顺序及 ZIP 原件字节',async({page})=>{
  const scenarios=JSON.parse(await readFile(resolve(root,'incident/scenarios.json'),'utf8'))
  for(const scenario of scenarios) {
    await open(page,'受骗应急与材料整理')
    for(const id of scenario.selected)await page.getByLabel(situations.find(s=>s.id===id)!.name,{exact:true}).check()
    await stage(page,2)
    expect(await page.locator('ol.tool-result > li').evaluateAll(items=>items.map(i=>i.getAttribute('data-task')))).toEqual(scenario.tasks)
    const first=page.locator('ol.tool-result > li').first()
    await first.locator('summary').click();await expect(first.getByText('可信渠道：',{exact:true})).toBeVisible();await first.locator('summary').click()
    await first.getByRole('checkbox').check()
    await expect(page.locator('.task-progress')).toContainText('已完成 1 /')
    await stage(page,3);await expect(page.locator('.urgent')).toBeVisible()
    await page.getByLabel('发生时间').fill('2026-12-15T10:05');await page.getByLabel('事情经过').fill(scenario.what);await page.getByLabel('涉及金额').fill(scenario.amount)
    await page.getByLabel('添加凭证').setInputFiles([resolve(root,'incident/chat.png'),resolve(root,'incident/receipt.png')])
    const bytes=await download(page,'导出材料包'), bundle=unzipSync(bytes)
    expect(strFromU8(bundle['应急处置记录.txt'])).toContain('[已完成]')
    expect(strFromU8(bundle['事件经过.txt'])).toContain(scenario.what)
    expect(bundle['证据清单.txt']).toBeDefined()
    expect(Buffer.from(bundle['凭证/1-1_chat.png'])).toEqual(await readFile(resolve(root,'incident/chat.png')))
    expect(Buffer.from(bundle['凭证/1-2_receipt.png'])).toEqual(await readFile(resolve(root,'incident/receipt.png')))
    if(capture)await writeFile(resolve(root,'results',scenario.id+'-materials.zip'),bytes)
    await page.getByRole('button',{name:'返回情境首页'}).click();await page.getByRole('navigation',{name:'主导航'}).getByRole('button',{name:'反诈工具箱',exact:true}).click()
  }
})

for(const width of [1366,390])test(`三个工具实际页面与操作，无横向溢出：${width}`,async({page})=>{
  await page.setViewportSize({width,height:900})
  const errors:string[]=[];page.on('pageerror',e=>errors.push(e.message))
  await open(page,'截图隐私处理');await page.getByLabel('选择原图',{exact:true}).setInputFiles(resolve(root,'privacy/01-sensitive.png'))
  await expect(page.locator('.mask-board')).toBeVisible();await draw(page,[125,144,130,35]);await screenshot(page,`ui-${width}-privacy`)
  await open(page,'陌生内容安全预检');await page.getByRole('tab',{name:'网址链接',exact:true}).click()
  await page.getByLabel('或粘贴链接').fill('https://shop.example@desk.invalid');await page.getByRole('button',{name:'预览内容'}).click();await expect(page.locator('.host')).toHaveText('desk.invalid');await screenshot(page,`ui-${width}-safety`)
  await open(page,'受骗应急与材料整理');await page.getByLabel('已经转账或发生扣款',{exact:true}).check();await stage(page,2)
  await page.locator('ol.tool-result > li').first().locator('summary').click();await screenshot(page,`ui-${width}-incident`)
  expect(errors).toEqual([])
})
