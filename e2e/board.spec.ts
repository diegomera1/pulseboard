import { AxeBuilder } from '@axe-core/playwright'
import { expect, type Page, test } from '@playwright/test'

const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true })
const card = (p: Page, title: string) => p.locator('.card-main').filter({ hasText: title })
async function enter(p: Page, name: string) {
  await p.goto('/')
  await p.locator('.person').filter({ hasText: name }).click()
  await expect(p.locator('.network')).toHaveText('Live')
  await expect(p.locator('.card').first()).toBeVisible()
}
async function create(p: Page, title: string) {
  await button(p, 'Add card').click()
  await p.getByLabel('Title').fill(title)
  await button(p, 'Create card').click()
  await expect(card(p, title)).toBeVisible()
}
async function rename(p: Page, from: string, title: string) {
  await card(p, from).click()
  await p.getByLabel('Title').fill(title)
  await button(p, 'Save changes').click()
}
async function axe(p: Page) {
  const report = await new AxeBuilder({ page: p })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
    .analyze()
  expect(
    report.violations.map((v) => [v.id, v.nodes.slice(0, 2).map((n) => [n.target, n.failureSummary])]),
  ).toEqual([])
}
test('two browsers converge through a conflict, a reload and a network outage', async ({
  page: a,
  browser,
  baseURL,
}) => {
  const b = await browser.newPage({ baseURL })
  try {
    await enter(a, 'Ivy Novak')
    await enter(b, 'Luca Reyes')
    await expect(a.locator('.presence')).toContainText('2 connected')
    await create(a, 'Operator rehearsal')
    await expect(card(b, 'Operator rehearsal')).toBeVisible()
    await button(b, 'Pause sync').click()
    await rename(b, 'Operator rehearsal', 'Offline proposal')
    await expect(b.getByText(/1 pending/)).toBeVisible()
    await rename(a, 'Operator rehearsal', 'Server edit')
    await expect(a.locator('.card.pending')).toHaveCount(0)
    await button(b, 'Resume sync').click()
    await expect(b.getByRole('dialog')).toContainText('Offline proposal')
    await expect(b.getByRole('dialog')).toContainText('Server edit')
    await button(b, 'Apply my edit').click()
    await expect(card(a, 'Offline proposal')).toBeVisible()
    await expect(b.locator('.card.pending')).toHaveCount(0)
    await button(b, 'Pause sync').click()
    await create(b, 'Survives reload')
    await b.reload()
    await expect(card(a, 'Survives reload')).toHaveCount(1)
    await expect(card(b, 'Survives reload')).toHaveCount(1)
    await expect(b.locator('.card.pending')).toHaveCount(0)
    await b.context().setOffline(true)
    await expect(b.locator('.network')).toHaveText('Offline')
    await create(b, 'Physical network simulation')
    await b.context().setOffline(false)
    await expect(card(a, 'Physical network simulation')).toHaveCount(1)
    await expect(b.locator('.network')).toHaveText('Live')
    await expect(a.locator('.version')).toHaveText(await b.locator('.version').innerText())
    await button(a, 'Activity').click()
    await expect(a.locator('.activity')).toContainText('Physical network simulation', { timeout: 12000 })
  } finally {
    await b.close()
  }
})
test('viewer has no editing controls and switching boards clears the view', async ({ page: p }) => {
  await enter(p, 'Noel Fox')
  await expect(button(p, 'Add card')).toHaveCount(0)
  await expect(button(p, 'Export')).toHaveCount(0)
  await p.getByLabel('Switch board').selectOption('festival')
  await expect(card(p, 'Confirm festival schedule')).toBeVisible()
  await expect(card(p, 'Offline proposal')).toHaveCount(0)
  await button(p, 'Switch operator').click()
  await expect(p.locator('.profiles')).toBeVisible()
  await p.locator('.person').filter({ hasText: 'Arina Soto' }).click()
  await expect(card(p, 'Install gallery placards')).toBeVisible()
  await expect(card(p, 'Confirm festival schedule')).toHaveCount(0)
})

test('drag a card, export a snapshot, and use keyboard controls at desktop and mobile sizes', async ({
  page: p,
}) => {
  await p.goto('/')
  await axe(p)
  await enter(p, 'Arina Soto')
  await axe(p)
  const target = card(p, 'Set entrance projection')
  await target.dragTo(p.locator('.lane.active'))
  await expect(p.locator('.lane.active')).toContainText('Set entrance projection')
  await expect(p.locator('.card.pending')).toHaveCount(0)
  const [file] = await Promise.all([p.waitForEvent('download'), button(p, 'Export').click()])
  expect(file.suggestedFilename()).toMatch(/^pulse-gallery-[0-9]+.json$/)
  expect(await file.failure()).toBeNull()
  await button(p, 'Add card').click()
  await axe(p)
  await p.keyboard.press('Escape')
  await expect(p.getByRole('dialog')).toHaveCount(0)
  await p.setViewportSize({ width: 390, height: 844 })
  await p.getByLabel('Jump to column').selectOption('done')
  await expect(p.locator('.lane.done')).toBeInViewport()
  expect(await p.evaluate(() => document.documentElement.scrollWidth)).toBe(390)
  await axe(p)
})
