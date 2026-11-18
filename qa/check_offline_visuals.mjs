import { chromium, expect } from '@playwright/test'
import { copyFileSync, mkdirSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
mkdirSync('qa/standalone-isolation',{recursive:true})
copyFileSync('../../03_课堂演示/识局-单文件离线版.html','qa/standalone-isolation/only.html')
const file=pathToFileURL(resolve('qa/standalone-isolation/only.html')).href
const reports=[]
for(const viewport of [{width:1366,height:900},{width:390,height:844}]){
 const browser=await chromium.launch({channel:'msedge',headless:true})
 try {
  const snapshots=[]
  for(const [kind,url] of [['server','http://127.0.0.1:18766'],['file',file]]){
   const context=await browser.newContext({viewport,offline:kind==='file'})
   const page=await context.newPage(), requests=[], errors=[]
   page.on('request',r=>requests.push(r.url()))
   page.on('pageerror',e=>errors.push(e.message))
   if(kind==='file')await page.route('**/*',r=>r.request().url()===file?r.continue():r.abort())
   const buffers={}
   const snap=async name=>{
    await page.evaluate(()=>document.fonts.ready)
    buffers[name]=await page.screenshot({path:'qa/offline-'+kind+'-'+viewport.width+'-'+name+'.png',fullPage:true,animations:'disabled',caret:'hide'})
   }
   const choose=async(...names)=>{for(const name of names)await page.getByRole('button',{name,exact:true}).click()}
   await page.goto(url)
   await expect(page.getByRole('button',{name:'进入这段经历',exact:true})).toBeVisible()
   await snap('home')
   await choose('进入这段经历','我已了解，进入情境','打开买家留言')
   await expect(page.getByRole('button',{name:'还在，是道浅划痕。亮屏看字的时候不明显。',exact:true})).toBeVisible()
   await snap('phone')
   await choose('还在，是道浅划痕。亮屏看字的时候不明显。','在，原盒和充电线都给你。','今天可以自提，不过我五点才方便下楼。','单元门外有排自行车，在那儿等我就行。','可以','可以，我找一下收款卡。','发送收款名片 · 尾号 0427','把手机和原盒装进纸袋','到玄关换鞋','拿上手机，下楼见面','你好，是山禾请你来取手机的吗？')
   await snap('courtyard')
   await choose('嗯，手机带下来了。','都装好了，给你。','行，那七百我现在转给你。')
   await expect(page.locator('.score-value')).toContainText('0 / 100')
   await snap('result')
   expect(errors).toEqual([])
   if(kind==='file')expect(requests).toEqual([file])
   snapshots.push(buffers)
   await context.close()
  }
  const comparisons=Object.keys(snapshots[0]).map(stage=>({stage,identicalPNG:snapshots[0][stage].equals(snapshots[1][stage])}))
  reports.push({viewport,comparisons})
 } finally {await browser.close()}
}
writeFileSync('qa/offline-visual-results.json',JSON.stringify(reports,null,2))
console.log(JSON.stringify(reports))
