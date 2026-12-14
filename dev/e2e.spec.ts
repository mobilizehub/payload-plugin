import { expect, test } from '@playwright/test'

import { devUser } from './helpers/credentials.js'

test('logs in and shows the plugin collections in the admin nav', async ({ page }) => {
  await page.goto('/admin')

  // login
  await page.fill('#field-email', devUser.email)
  await page.fill('#field-password', devUser.password)
  await page.click('.form-submit button')

  // should show dashboard, with the plugin's collections registered in the nav
  await expect(page).toHaveTitle(/Dashboard/)
  await expect(
    page.getByRole('navigation').getByRole('link', { name: 'Contacts', exact: true }),
  ).toBeVisible()
})
