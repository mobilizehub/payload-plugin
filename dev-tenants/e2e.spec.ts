import { expect, test } from '@playwright/test'

import { SEED_TENANTS } from './seed.js'

test('each organisation has its own petition at the same slug', async ({ page }) => {
  for (const { name, slug } of SEED_TENANTS) {
    await page.goto(`/${slug}/petitions/save-the-park`)

    await expect(page.getByRole('heading', { level: 1 })).toHaveText(`${name}: save the park`)
  }
})

test("an organisation's admin only sees its own petitions", async ({ page }) => {
  const [forest, river] = SEED_TENANTS

  await page.goto('/admin')
  await page.fill('#field-email', forest.admin)
  await page.fill('#field-password', 'test')
  await page.click('.form-submit button')
  await expect(page).toHaveTitle(/Dashboard/)

  await page.goto('/admin/collections/petitions')

  await expect(page.getByText('Save the park').first()).toBeVisible()
  await expect(page.getByText(river.name)).toHaveCount(0)
})
