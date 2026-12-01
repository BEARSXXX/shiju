import { test, expect } from '@playwright/test'

test('脚本缺失时显示恢复说明而不是白屏', async ({ page }) => {
  await page.route('**/assets/*.js', route => route.fulfill({ status: 404, body: 'missing' }))
  await page.goto('/')
  await expect(page.locator('#boot-title')).toHaveText('页面没有成功打开')
  await expect(page.locator('#boot-message')).toContainText('网页资源未能加载')
  await page.getByText('查看诊断信息', { exact: true }).click()
  await expect(page.locator('#boot-detail')).toContainText('/assets/')
  await page.unroute('**/assets/*.js')
  await page.getByRole('button', { name: '重新加载', exact: true }).click()
  await expect(page.getByRole('button', { name: '进入这段经历', exact: true }).first()).toBeVisible()
  await expect(page.locator('#boot-screen')).toHaveCount(0)
})

test('脚本启动异常时保留可读错误', async ({ page }) => {
  await page.route('**/assets/*.js', route => route.fulfill({
    contentType: 'text/javascript',
    body: 'throw new Error("测试启动失败")'
  }))
  await page.goto('/')
  await expect(page.locator('#boot-message')).toContainText('测试启动失败')
  await expect(page.getByRole('button', { name: '重新加载', exact: true })).toBeVisible()
})

test('禁用脚本时也有明确说明', async ({ browser }) => {
  const context = await browser.newContext({ javaScriptEnabled: false })
  const page = await context.newPage()
  await page.goto('http://127.0.0.1:18766')
  await expect(page.locator('noscript')).toBeVisible()
  // Playwright's text matcher intentionally skips noscript; read the rendered text directly.
  expect(await page.locator('noscript').innerText()).toContain('浏览器没有启用 JavaScript')
  await context.close()
})
