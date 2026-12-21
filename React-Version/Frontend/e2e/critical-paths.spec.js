import { expect, test } from '@playwright/test';

const ADMIN_EMAIL = process.env.ADMIN_EMAIL || 'admin@autosphere.local';
const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD || 'Admin@12345';

test.describe('Phase 8 Critical E2E Paths', () => {
  test('compliance surfaces: cookie banner, accessibility statement, and legal entity disclosures', async ({ page }) => {
    await page.goto('/signup');

    await expect(page.getByText('Cookie & Privacy Preferences')).toBeVisible();
    const consentCheckboxes = page.locator('form input[type="checkbox"]');
    await expect(consentCheckboxes).toHaveCount(2);
    await expect(consentCheckboxes.nth(0)).not.toBeChecked();
    await expect(consentCheckboxes.nth(1)).not.toBeChecked();

    await page.getByRole('button', { name: 'Essential Only' }).click();
    await expect(page.getByText('Cookie & Privacy Preferences')).toBeHidden();

    await page.goto('/accessibility');
    await expect(page.getByRole('heading', { name: /Web Accessibility & WCAG 2\.1 AA/i })).toBeVisible();
    await expect(page.getByText(/Operating Entity & Grievance Redressal/i)).toBeVisible();

    await page.getByRole('button', { name: 'Cookie Preferences' }).click();
    await expect(page.getByText('Cookie & Privacy Preferences')).toBeVisible();
  });

  test('customer signup -> browse fleet -> create booking hold -> inspect dashboard & my bookings', async ({ page }) => {
    const uniqueId = Date.now();
    const email = `e2e_driver_${uniqueId}@autosphere.test`;

    // Dismiss cookie banner first on /signup
    await page.goto('/signup');
    const cookieBtn = page.getByRole('button', { name: 'Essential Only' });
    if (await cookieBtn.isVisible()) {
      await cookieBtn.click();
    }

    await page.locator('#signup-name').fill('E2E Test Driver');
    await page.locator('#signup-email').fill(email);
    await page.locator('#signup-phone').fill('9876543210');
    await page.locator('#signup-password').fill('E2ePass@12345');
    await page.locator('#signup-confirm-password').fill('E2ePass@12345');

    const consentCheckboxes = page.locator('form input[type="checkbox"]');
    await consentCheckboxes.nth(0).check();
    await consentCheckboxes.nth(1).check();
    await page.getByRole('button', { name: /Create Account/i }).click();

    await page.waitForURL('**/dashboard**');
    await expect(page.getByText('Driver KYC Vault')).toBeVisible();
    await expect(page.getByText('Privacy & Data Rights (DPDP Act 2023)')).toBeVisible();

    // Browse fleet
    await page.goto('/cars');
    await expect(page.locator('a[href^="/booking?car="]').first()).toBeVisible();
    await page.locator('a[href^="/booking?car="]').first().click();

    await page.waitForURL('**/booking**');

    // Pick a far-future date window to avoid collisions with other tests
    const offsetDays = 160 + (uniqueId % 60);
    const pickup = new Date(Date.now() + offsetDays * 86400 * 1000).toISOString().slice(0, 10);
    const ret = new Date(Date.now() + (offsetDays + 2) * 86400 * 1000).toISOString().slice(0, 10);

    const dateInputs = page.locator('input[type="date"]');
    await dateInputs.nth(0).fill(pickup);
    await dateInputs.nth(1).fill(ret);

    await page.locator('input[type="checkbox"]').last().check();
    await page.getByRole('button', { name: /Reserve Hold/i }).click();

    await expect(page.getByText(/Razorpay Test Mode/i)).toBeVisible();

    // Verify booking appears in /my-bookings with Agreement action
    await page.goto('/my-bookings');
    await expect(page.getByRole('button', { name: 'Agreement' }).first()).toBeVisible();
  });

  test('admin login -> inspect fleet, kyc review, and bookings console', async ({ page }) => {
    await page.goto('/login');
    const cookieBtn = page.getByRole('button', { name: 'Essential Only' });
    if (await cookieBtn.isVisible()) {
      await cookieBtn.click();
    }

    await page.locator('input[type="email"]').fill(ADMIN_EMAIL);
    await page.locator('input[type="password"]').fill(ADMIN_PASSWORD);
    await page.getByRole('button', { name: /Sign In/i }).click();

    await page.waitForURL('**/admin**');
    await expect(page.getByRole('heading', { name: /Live Fleet & Revenue Overview/i })).toBeVisible();

    await page.goto('/admin/fleet');
    await expect(page.getByRole('heading', { name: /Fleet Management/i })).toBeVisible();

    await page.goto('/admin/kyc');
    await expect(page.getByRole('heading', { name: /KYC Document Review/i })).toBeVisible();

    await page.goto('/admin/bookings');
    await expect(page.getByRole('heading', { name: /Reservation Operations/i })).toBeVisible();
  });
});
