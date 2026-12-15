import { test, expect, type Page } from '@playwright/test'
import { readFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { unzipSync, strFromU8 } from 'fflate'
import { inspectUrl } from '../../src/toolbox/urlRules'
import { amountCents, incidentTasks } from '../../src/toolbox/incidentRules'

const entry=process.env.SHIJU_OFFLINE_URL || '/'
const qrFile=resolve('tests/fixtures/pickup-qr.png')
async function openTool(page:Page,name:string) { await page.getByRole('navigation',{name:'实用工具'}).getByRole('button',{name:new RegExp(name==='二维码与链接预览'?'陌生内容安全预检':name)}).click() }
async function inspect(page:Page,value:string) { await page.getByRole('tab',{name:'网址链接',exact:true}).click(); await page.getByLabel('或粘贴链接').fill(value); await page.getByRole('button',{name:'预览内容'}).click() }
async function imageInput(page:Page,kind:'drop'|'paste',bytes:number[],name='test.png',type='image/png') {
  await page.locator('.qr-preview, .privacy-editor').evaluate((panel,{kind,bytes,name,type})=>{
    const transfer=new DataTransfer(); transfer.items.add(new File([new Uint8Array(bytes)],name,{type}))
    panel.dispatchEvent(kind==='drop'?new DragEvent('drop',{bubbles:true,cancelable:true,dataTransfer:transfer}):new ClipboardEvent('paste',{bubbles:true,cancelable:true,clipboardData:transfer}))
  },{kind,bytes,name,type})
}
async function draw(page:Page,x:number,y:number,w:number,h:number) {
  const canvas=page.locator('.mask-board'); await canvas.scrollIntoViewIfNeeded()
  const rect=(await canvas.boundingBox())!
  const natural=await canvas.evaluate(c=>({w:(c as HTMLCanvasElement).width,h:(c as HTMLCanvasElement).height}))
  const sx=rect.width/natural.w,sy=rect.height/natural.h
  await page.mouse.move(rect.x+x*sx,rect.y+y*sy); await page.mouse.down()
  await page.mouse.move(rect.x+(x+w)*sx,rect.y+(y+h)*sy); await page.mouse.up()
}
async function download(page:Page,button:string) {
  const pending=page.waitForEvent('download'); await page.getByRole('button',{name:button,exact:true}).click()
  return readFile((await (await pending).path())!)
}

test.beforeEach(async ({page,context})=>{
  if (process.env.SHIJU_OFFLINE_URL) await context.setOffline(true)
  await page.goto(entry)
  await page.getByRole('navigation',{name:'主导航'}).getByRole('button',{name:'反诈工具箱',exact:true}).click()
})

test('URL API 解析及独立规则覆盖，金额规则不接受无效数字',()=>{
  expect(inspectUrl('https://bank.example@evil.invalid:8443/p?token=secret')?.host).toBe('evil.invalid')
  expect(inspectUrl('http://0x7f000001/')?.features.map(f=>f.id)).toEqual(['http','ip'])
  expect(inspectUrl('https://[::1]/')?.features.some(f=>f.id==='ip')).toBe(true)
  expect(inspectUrl('https://例子.测试/')?.features.some(f=>f.id==='idn')).toBe(true)
  expect(inspectUrl('https://example.org:443/')?.features).toEqual([])
  expect(inspectUrl('example.org:8080/a')?.host).toBe('example.org')
  expect(inspectUrl('https://bit.ly.evil.invalid/')?.features.some(f=>f.id==='short')).toBe(false)
  expect(inspectUrl('https://t.cn./a')?.features.some(f=>f.id==='short')).toBe(true)
  expect(inspectUrl('https://[')).toBeNull()
  expect(amountCents('')).toBeNull(); expect(amountCents('0')).toBe(0)
  for (const invalid of ['abc','NaN','Infinity','-1','1.001','1e2','9999999999999']) expect(Number.isNaN(amountCents(invalid))).toBe(true)
  expect(amountCents('0.10')!+amountCents('0.20')!).toBe(30)
  const tasks=incidentTasks(['payment','unauthorized','code'])
  expect(tasks[0].id).toBe('police'); expect(new Set(tasks.map(t=>t.id)).size).toBe(tasks.length)
})

test('网址结构、敏感内容折叠和特殊协议，全程无请求或可点击目标',async ({page})=>{
  await openTool(page,'二维码与链接预览')
  const requests:string[]=[]; page.on('request',r=>requests.push(r.url()))
  await inspect(page,'https://alice:password@evil.invalid:8443/path?token=topsecret&view=list#private')
  await expect(page.locator('.host')).toHaveText('evil.invalid')
  await page.getByText('网址结构与参数',{exact:true}).click()
  await expect(page.locator('.tool-result dl')).toContainText('8443')
  await expect(page.locator('.tool-result dl')).toContainText('已隐藏')
  await expect(page.locator('.tool-result pre')).not.toBeVisible()
  expect(await page.locator('.tool-result').innerText()).not.toContain('topsecret')
  await page.getByText('原始内容',{exact:true}).click()
  await expect(page.locator('.tool-result pre')).toContainText('topsecret')
  for (const [url,feature] of [['http://127.0.0.1:9000/','使用 IP 地址'],['https://bit.ly/abc','常见短链接服务'],['https://例子.测试/','国际化域名编码'],['javascript:alert(document.cookie)','非 HTTP/HTTPS 协议'],['customapp://pay?code=secret','非 HTTP/HTTPS 协议']]) {
    await inspect(page,url); await expect(page.getByText(feature,{exact:true})).toBeVisible()
    await expect(page.locator('.tool-result a')).toHaveCount(0)
  }
  await inspect(page,'https://example.org/a')
  await expect(page.getByText('当前规则未发现上述特征，不能据此认定链接安全。')).toBeVisible()
  await page.getByRole('button',{name:'清空输入和结果'}).click()
  await expect(page.locator('.tool-result')).toHaveCount(0)
  await expect(page.getByLabel('或粘贴链接')).toHaveValue('')
  expect(requests).toEqual([])
})

test('二维码拖拽、粘贴、无二维码、损坏格式及大小限制',async ({page})=>{
  await openTool(page,'二维码与链接预览')
  const bytes=Array.from(await readFile(qrFile))
  for (const kind of ['drop','paste'] as const) {
    await imageInput(page,kind,bytes)
    await page.getByText('原始内容',{exact:true}).click()
    await expect(page.locator('.tool-result pre')).toHaveText('PICKUP-4762')
    await page.getByRole('button',{name:'清空输入和结果'}).click()
  }
  const blank=await page.evaluate(()=>{const c=document.createElement('canvas');c.width=100;c.height=100;const ctx=c.getContext('2d')!;ctx.fillStyle='#fff';ctx.fillRect(0,0,100,100);return Array.from(atob(c.toDataURL().split(',')[1]),v=>v.charCodeAt(0))})
  await imageInput(page,'drop',blank)
  await expect(page.getByRole('status')).toContainText('没有读到二维码')
  await imageInput(page,'paste',[1,2,3])
  await expect(page.getByRole('status')).toContainText('图片无法读取')
  await imageInput(page,'drop',bytes,'test.svg','image/svg+xml')
  await expect(page.getByRole('status')).toContainText('请选择 PNG')
  await page.locator('.qr-preview, .privacy-editor').evaluate(panel=>{const dt=new DataTransfer();dt.items.add(new File([new Uint8Array(16*1024*1024+1)],'big.png',{type:'image/png'}));panel.dispatchEvent(new DragEvent('drop',{bubbles:true,dataTransfer:dt}))})
  await expect(page.getByRole('status')).toContainText('超过 16 MB')
})

test('清空或切换输入后，过期图片解码不恢复旧结果',async ({page})=>{
  await openTool(page,'二维码与链接预览')
  await page.evaluate(()=>{
    const decode=HTMLImageElement.prototype.decode
    HTMLImageElement.prototype.decode=function() { return decode.call(this).then(()=>new Promise<void>(resolve=>{(window as any).releaseDecode=resolve})) }
  })
  await page.getByLabel('二维码图片').setInputFiles(qrFile)
  await expect.poll(()=>page.evaluate(()=>typeof (window as any).releaseDecode)).toBe('function')
  await inspect(page,'https://new.example/')
  await page.evaluate(()=>{(window as any).releaseDecode()})
  await expect(page.locator('.host')).toHaveText('new.example')
  await expect(page.getByRole('status')).toHaveCount(0)
})

test('遮挡缩放及滚动后坐标准确，支持点击取消、撤销、重做与 PNG 固化',async ({page})=>{
  await openTool(page,'截图隐私处理')
  await imageInput(page,'paste',Array.from(await readFile(qrFile)))
  await expect(page.locator('.mask-board')).toBeVisible()
  await draw(page,5,5,25,25)
  for (let i=0;i<7;i++) await page.getByRole('button',{name:'放大',exact:true}).click()
  await page.locator('.image-viewport').evaluate(e=>{e.scrollLeft=20;e.scrollTop=20})
  await draw(page,40,40,20,20)
  await expect(page.getByText('已遮挡 2 处')).toBeVisible()
  // 原地点一下（不拖动）就是取消这个黑框
  await draw(page,15,15,0,0)
  await expect(page.getByText('已遮挡 1 处')).toBeVisible()
  await page.getByRole('button',{name:'撤销',exact:true}).click()
  await expect(page.getByText('已遮挡 2 处')).toBeVisible()
  await page.getByRole('button',{name:'重做',exact:true}).click()
  await expect(page.getByText('已遮挡 1 处')).toBeVisible()
  await page.getByRole('button',{name:'撤销',exact:true}).click()
  await page.getByRole('button',{name:'默认大小'}).click()
  const bytes=await download(page,'导出遮挡副本')
  const sample=await page.evaluate(async base64=>{
    const img=new Image();img.src='data:image/png;base64,'+base64;await img.decode()
    const c=document.createElement('canvas');c.width=img.width;c.height=img.height
    const ctx=c.getContext('2d')!;ctx.drawImage(img,0,0)
    return [img.width,img.height,...ctx.getImageData(10,10,1,1).data,...ctx.getImageData(50,50,1,1).data,...ctx.getImageData(1,100,1,1).data]
  },bytes.toString('base64'))
  // 导出副本只有纯色块，框上的类型名不会画进去
  expect(sample).toEqual([174,174,25,30,36,255,25,30,36,255,255,255,255,255])
  await page.getByRole('button',{name:'清除全部遮挡'}).click()
  await expect(page.getByRole('button',{name:'导出遮挡副本'})).toBeDisabled()
  await page.getByRole('button',{name:'撤销',exact:true}).click()
  await expect(page.getByRole('button',{name:'导出遮挡副本'})).toBeEnabled()
  await page.getByRole('button',{name:'清空',exact:true}).click()
  await expect(page.locator('.mask-board')).toHaveCount(0)
})

test('手机触屏和高设备像素比下可遮挡，拖入坏图反馈明确',async ({browser})=>{
  const context=await browser.newContext({viewport:{width:390,height:844},deviceScaleFactor:3,hasTouch:true,isMobile:true,offline:!!process.env.SHIJU_OFFLINE_URL})
  const page=await context.newPage(); await page.goto(process.env.SHIJU_OFFLINE_URL || 'http://127.0.0.1:18766/')
  await page.getByRole('navigation',{name:'主导航'}).getByRole('button',{name:'反诈工具箱',exact:true}).click()
  await openTool(page,'截图隐私处理')
  await imageInput(page,'drop',Array.from(await readFile(qrFile)))
  const canvas=page.locator('.mask-board'); await expect(canvas).toBeVisible();await canvas.scrollIntoViewIfNeeded()
  const rect=(await canvas.boundingBox())!
  const cdp=await context.newCDPSession(page)
  await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x:rect.x+5,y:rect.y+5}]})
  await cdp.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{x:rect.x+30,y:rect.y+30}]})
  await cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]})
  await expect(page.getByText('已遮挡 1 处')).toBeVisible()
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true)
  await page.screenshot({path:'qa/toolbox-safety-mobile.png',fullPage:true})
  await imageInput(page,'drop',[1,2,3]);await expect(page.getByRole('status')).toContainText('图片无法读取')
  await expect(page.locator('.mask-board')).toHaveCount(0)
  await context.close()
})

test('应急任务按紧急程度去重，保留共同任务状态并清除失效状态',async ({page})=>{
  await openTool(page,'受骗应急与材料整理')
  await page.getByLabel('安装过陌生软件',{exact:true}).check()
  await page.getByLabel('账户出现异常登录',{exact:true}).check()
  await page.getByLabel('发现未经本人授权的交易',{exact:true}).check()
  await page.getByRole('button',{name:'查看应急处置',exact:true}).click()
  const tasks=page.locator('ol.tool-result > li')
  await expect(tasks.first()).toContainText('110')
  const secure=page.getByRole('checkbox',{name:/通过可信设备上的官方应用/})
  await secure.check()
  await page.getByRole('button',{name:'1. 确认情况',exact:true}).click()
  await page.getByLabel('账户出现异常登录',{exact:true}).uncheck()
  await page.getByRole('button',{name:'2. 应急处置',exact:true}).click()
  await expect(secure).toBeChecked()
  await page.getByRole('checkbox',{name:/在中国大陆请立即/}).check()
  await expect(page.locator('.task-progress')).toContainText('已完成 2 /')
  await page.getByRole('button',{name:'1. 确认情况',exact:true}).click()
  await page.getByLabel('发现未经本人授权的交易',{exact:true}).uncheck()
  await page.getByLabel('发现未经本人授权的交易',{exact:true}).check()
  await page.getByRole('button',{name:'2. 应急处置',exact:true}).click()
  await expect(page.getByRole('checkbox',{name:/在中国大陆请立即/})).not.toBeChecked()
  await expect(secure).toBeChecked()
  await page.getByRole('button',{name:'1. 确认情况',exact:true}).click()
  await page.getByLabel('已经转账或发生扣款',{exact:true}).check()
  await page.getByRole('button',{name:'2. 应急处置',exact:true}).click()
  await expect(page.getByRole('checkbox',{name:/在中国大陆请立即/})).toHaveCount(1)
})

test('金额、重复记录、时间线及 ZIP 新清单和原件字节',async ({page})=>{
  await openTool(page,'受骗应急与材料整理')
  await page.getByRole('button',{name:'1. 确认情况',exact:true}).click()
  await page.getByLabel('已经转账或发生扣款',{exact:true}).check()
  await page.getByRole('button',{name:'2. 应急处置',exact:true}).click()
  await page.getByRole('checkbox',{name:/在中国大陆请立即/}).check()
  await page.getByRole('button',{name:'3. 证据整理与导出',exact:true}).click()
  await page.getByRole('checkbox',{name:'转账凭证、交易订单号及收款方信息',exact:true}).check()
  await page.getByLabel('事情经过').fill('后发生')
  await expect(page.getByText('待补充：发生时间')).toBeVisible()
  await page.getByLabel('发生时间').fill('2026-11-20T18:00')
  for (const invalid of ['abc','-1','1.234']) { await page.getByLabel('涉及金额').fill(invalid);await expect(page.getByRole('button',{name:'导出材料包'})).toBeDisabled() }
  await page.getByLabel('涉及金额').fill('0.10')
  await page.getByRole('button',{name:'添加一条事件'}).click()
  await page.getByLabel('事情经过').nth(1).fill('先发生')
  await page.getByLabel('发生时间').nth(1).fill('2026-11-20T16:00')
  await page.getByLabel('涉及金额').nth(1).fill('0.20')
  const original=Buffer.from([0,1,2,3,255,128,10,13])
  await page.getByLabel('添加凭证').nth(1).setInputFiles([{name:'raw:proof?.bin',mimeType:'application/octet-stream',buffer:original},{name:'raw:proof?.bin',mimeType:'application/octet-stream',buffer:original}])
  await expect(page.locator('.incident-stats')).toContainText('0.30 元 · 附件 2 个')
  await expect(page.locator('.timeline li').first()).toContainText('先发生')
  await page.getByRole('button',{name:'添加一条事件'}).click()
  await page.getByLabel('事情经过').nth(2).fill('后发生')
  await page.getByLabel('发生时间').nth(2).fill('2026-11-20T18:00')
  await page.getByLabel('涉及金额').nth(2).fill('0.10')
  await expect(page.getByRole('alert')).toContainText('疑似重复')
  await page.locator('.record').nth(2).getByRole('button',{name:'移除这条'}).click()
  await page.getByRole('button',{name:'添加一条事件'}).click()
  await page.getByLabel('涉及金额').nth(2).fill('0')
  const bundle=unzipSync(await download(page,'导出材料包'))
  const note=strFromU8(bundle['事件经过.txt'])
  expect(note.indexOf('先发生')).toBeLessThan(note.indexOf('后发生'))
  expect(note).toContain('涉及金额：0.00 元');expect(note).toContain('时间待补充');expect(note).toContain('经过待补充')
  expect(strFromU8(bundle['应急处置记录.txt'])).toContain('[已完成] 紧急处置：在中国大陆')
  expect(strFromU8(bundle['证据清单.txt'])).toContain('[已收集] 转账凭证')
  expect(strFromU8(bundle['证据清单.txt'])).toContain('[待补充] 事件日期、时刻')
  expect(Buffer.from(bundle['凭证/1-1_raw_proof_.bin'])).toEqual(original)
  expect(Buffer.from(bundle['凭证/1-2_raw_proof_.bin'])).toEqual(original)
  await page.screenshot({path:'qa/toolbox-safety-desktop.png',fullPage:true})
})

test('工具切换保留内容，返回首页清空三个工具敏感状态',async ({page})=>{
  const errors:string[]=[];page.on('pageerror',e=>errors.push(e.message))
  await openTool(page,'二维码与链接预览');await inspect(page,'https://private.example/')
  await openTool(page,'截图隐私处理');await page.getByLabel('选择原图').setInputFiles(qrFile);await draw(page,5,5,20,20)
  await openTool(page,'受骗应急与材料整理');await page.getByRole('button',{name:'3. 证据整理与导出',exact:true}).click();await page.getByLabel('事情经过').fill('私人事件')
  await openTool(page,'二维码与链接预览');await page.getByRole('tab',{name:'网址链接',exact:true}).click();await expect(page.locator('.host')).toHaveText('private.example')
  await openTool(page,'截图隐私处理');await expect(page.getByText('已遮挡 1 处')).toBeVisible()
  await openTool(page,'受骗应急与材料整理');await expect(page.getByLabel('事情经过')).toHaveValue('私人事件')
  await page.getByRole('button',{name:'返回情境首页'}).click()
  await page.getByRole('navigation',{name:'主导航'}).getByRole('button',{name:'反诈工具箱',exact:true}).click()
  await openTool(page,'二维码与链接预览');await page.getByRole('tab',{name:'网址链接',exact:true}).click();await expect(page.getByLabel('或粘贴链接')).toHaveValue('');await expect(page.locator('.tool-result')).toHaveCount(0)
  await openTool(page,'截图隐私处理');await expect(page.locator('.mask-board')).toHaveCount(0)
  await openTool(page,'受骗应急与材料整理');await expect(page.getByLabel('事情经过')).toHaveValue('')
  expect(errors).toEqual([])
})

test('图片像素上限与材料总大小上限保留',async ({page})=>{
  await openTool(page,'截图隐私处理')
  await page.locator('.qr-preview, .privacy-editor').evaluate(async panel=>{
    const c=document.createElement('canvas');c.width=5000;c.height=5000
    const blob=await new Promise<Blob>(resolve=>c.toBlob(b=>resolve(b!)))
    const dt=new DataTransfer();dt.items.add(new File([blob],'huge.png',{type:'image/png'}))
    panel.dispatchEvent(new DragEvent('drop',{bubbles:true,dataTransfer:dt}))
  })
  await expect(page.getByRole('status')).toContainText('图片尺寸过大')
  await expect(page.locator('.mask-board')).toHaveCount(0)
  await openTool(page,'受骗应急与材料整理')
  await page.getByRole('button',{name:'3. 证据整理与导出',exact:true}).click()
  await page.getByLabel('添加凭证').evaluate(input=>{
    const dt=new DataTransfer();dt.items.add(new File([new Uint8Array(32*1024*1024+1)],'big.bin'))
    ;(input as HTMLInputElement).files=dt.files;input.dispatchEvent(new Event('change',{bubbles:true}))
  })
  await expect(page.getByRole('status')).toContainText('附件合计上限为 32 MB')
  await expect(page.locator('.incident-stats')).toContainText('附件 0 个')
})
