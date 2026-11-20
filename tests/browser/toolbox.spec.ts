import { test, expect, type Page } from '@playwright/test'
import { readFile } from 'node:fs/promises'
import { unzipSync, strFromU8 } from 'fflate'
import { resolve } from 'node:path'

const entry = process.env.SHIJU_OFFLINE_URL || '/'
const qrFile = resolve('tests/fixtures/pickup-qr.png')
async function openTool(page:Page, tool:string) {
  await page.getByRole('navigation',{name:'实用工具'}).getByRole('button',{name:new RegExp(tool)}).click()
}
test.beforeEach(async ({page,context})=>{
  if (process.env.SHIJU_OFFLINE_URL) await context.setOffline(true)
  await page.goto(entry)
  await page.getByRole('navigation',{name:'主导航'}).getByRole('button',{name:'反诈工具箱',exact:true}).click()
})
test('消息按原句给出依据；离开后清空',async ({page})=>{
  const input=page.getByLabel('消息原文')
  await input.fill('快递放到门卫了。请把验证码告诉我。')
  await page.getByRole('button',{name:'检查这段消息'}).click()
  await expect(page.locator('blockquote')).toHaveText(['请把验证码告诉我'])
  await input.fill('验证码不要告诉任何人。你的快递到了。')
  await page.getByRole('button',{name:'检查这段消息'}).click()
  await expect(page.getByText('当前规则未发现明确的风险请求')).toBeVisible()
  await openTool(page,'二维码与链接预览')
  await openTool(page,'消息疑点检查')
  await expect(input).toHaveValue(/快递到了/)
  await page.getByRole('button',{name:'返回情境首页'}).click()
  await page.getByRole('navigation',{name:'主导航'}).getByRole('button',{name:'反诈工具箱',exact:true}).click()
  await expect(input).toHaveValue('')
})
test('二维码本机读出取件码，链接只显示真实主机名',async ({page})=>{
  const attempts:string[]=[]
  page.on('request',r=>{if (/^https?:/.test(r.url())) attempts.push(r.url())})
  await openTool(page,'二维码与链接预览')
  await page.getByLabel('二维码图片').setInputFiles(qrFile)
  await expect(page.locator('.tool-result pre')).toHaveText('PICKUP-4762')
  await page.getByLabel('或粘贴链接').fill('https://shop.example@desk.invalid/status')
  await page.getByRole('button',{name:'预览内容'}).click()
  await expect(page.locator('.host')).toHaveText('desk.invalid')
  await expect(page.locator('.tool-result a')).toHaveCount(0)
  await page.getByLabel('二维码图片').setInputFiles({name:'broken.png',mimeType:'image/png',buffer:Buffer.from('not an image')})
  await expect(page.getByRole('status')).toContainText('图片无法读取')
  await expect(page.locator('.host')).toHaveCount(0)
  expect(attempts).toEqual([])
})
test('遮挡副本在像素中固化，撤销后无法误导出',async ({page})=>{
  await page.setViewportSize({width:390,height:844})
  await openTool(page,'截图隐私处理')
  await page.getByLabel('选择原图').setInputFiles(qrFile)
  const canvas=page.locator('.mask-board')
  await expect(canvas).toBeVisible()
  await canvas.scrollIntoViewIfNeeded()
  const box=(await canvas.boundingBox())!
  await page.mouse.move(box.x+1,box.y+1)
  await page.mouse.down()
  await page.mouse.move(box.x+18,box.y+18)
  await page.mouse.up()
  const downloading=page.waitForEvent('download')
  await page.getByRole('button',{name:'导出遮挡副本'}).click()
  const bytes=await readFile((await (await downloading).path())!)
  const sample=await page.evaluate(async base64=>{
    const i=new Image();i.src='data:image/png;base64,'+base64;await i.decode()
    const c=document.createElement('canvas');c.width=i.width;c.height=i.height
    const ctx=c.getContext('2d')!;ctx.drawImage(i,0,0)
    return [i.width,i.height,...ctx.getImageData(10,10,1,1).data,...ctx.getImageData(1,100,1,1).data]
  },bytes.toString('base64'))
  expect(sample).toEqual([174,174,25,30,36,255,255,255,255,255])
  await page.getByRole('button',{name:'撤销上次遮挡'}).click()
  await expect(page.getByRole('button',{name:'导出遮挡副本'})).toBeDisabled()
})
test('应急步骤优先，按发生时间导出且保留附件原件',async ({page})=>{
  await openTool(page,'受骗应急与材料整理')
  await page.getByLabel('已经转账或发生扣款').check()
  await expect(page.locator('ol.tool-result')).toContainText('110')
  await page.getByLabel('发生时间').fill('2026-11-20T18:30')
  await page.getByLabel('事情经过').fill('已联系平台')
  await page.getByRole('button',{name:'添加一条事件'}).click()
  await page.getByLabel('发生时间').nth(1).fill('2026-11-20T16:30')
  await page.getByLabel('事情经过').nth(1).fill('收到扣款通知')
  await page.getByLabel('涉及金额').nth(1).fill('23.40')
  await page.getByLabel('添加凭证').nth(1).setInputFiles(qrFile)
  const downloading=page.waitForEvent('download')
  await page.getByRole('button',{name:'导出材料包'}).click()
  const bundle=unzipSync(await readFile((await (await downloading).path())!))
  const note=strFromU8(bundle['事件经过.txt'])
  expect(note.indexOf('收到扣款通知')).toBeLessThan(note.indexOf('已联系平台'))
  expect(note).toContain('23.40 元')
  expect(Buffer.from(bundle['凭证/1-1_pickup-qr.png'])).toEqual(await readFile(qrFile))
})
