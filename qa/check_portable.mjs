// Run against a freshly extracted classroom package using its bundled Python.
// node qa/check_portable.mjs http://127.0.0.1:18785
import { chromium, expect } from '@playwright/test'
import { writeFileSync } from 'node:fs'

const url = process.argv[2] || 'http://127.0.0.1:18785'
const results = []
for (const channel of ['msedge', 'chrome']) {
  const browser = await chromium.launch({ channel, headless: true })
  try {
    const page = await browser.newPage({ viewport: { width: 1366, height: 900 } })
    const errors = [], assets = []
    page.on('pageerror', e => errors.push(e.message))
    page.on('response', r => {
      if (r.url().includes('/assets/')) assets.push({ url: r.url(), status: r.status(), type: r.headers()['content-type'] })
    })
    await page.route('**/*', route => new URL(route.request().url()).origin === new URL(url).origin ? route.continue() : route.abort())
    const response = await page.goto(url)
    const choose = async (...names) => {
      for (const name of names) await page.getByRole('button', { name, exact: true }).click()
    }
    await expect(page.getByRole('button', { name: '进入这段经历', exact: true })).toBeVisible()
    await expect(page.locator('#boot-screen')).toHaveCount(0)
    await page.screenshot({ path: 'qa/portable-fixed-' + channel + '.png' })
    await choose('进入这段经历', '我已了解，进入情境', '打开买家留言',
      '还在，是道浅划痕。亮屏看字的时候不明显。', '在，原盒和充电线都给你。',
      '今天可以自提，不过我五点才方便下楼。', '单元门外有排自行车，在那儿等我就行。', '可以',
      '可以，我找一下收款卡。', '发送收款名片 · 尾号 0427', '把手机和原盒装进纸袋', '到玄关换鞋',
      '拿上手机，下楼见面', '你好，是山禾请你来取手机的吗？', '嗯，手机带下来了。',
      '都装好了，给你。', '行，那七百我现在转给你。')
    await expect(page.locator('.score-value')).toContainText('0 / 100')
    await expect(page.locator('.review-hero')).toContainText('手机和700元都已交出')
    expect(errors).toEqual([])
    expect(assets.every(a => a.status === 200)).toBe(true)
    expect(assets.some(a => a.url.endsWith('.js') && a.type.startsWith('text/javascript'))).toBe(true)
    await page.screenshot({ path: 'qa/portable-result-' + channel + '.png', fullPage: true })
    results.push({ channel, browserVersion: browser.version(), externalNetworkBlocked: true,
      entry: response.status(), cacheControl: response.headers()['cache-control'], assets, errors,
      journey: '首页 → 手机聊天 → 楼下交接 → 结局和分数' })
  } finally { await browser.close() }
}
writeFileSync('qa/portable-compat-results.json', JSON.stringify(results, null, 2))
console.log(JSON.stringify(results))
