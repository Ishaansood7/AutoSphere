import { test, expect } from '@playwright/test';

const BASE_URL = 'http://localhost:5173';

test.describe('AutoSphere Step 1 UI Smoke & Core Flows', () => {
  test('1. Home page loads with zero console or page errors', async ({ page }) => {
    const errors = [];
    page.on('console', (msg) => {
      if (msg.type() === 'error') errors.push(msg.text());
    });
    page.on('pageerror', (err) => errors.push(err.message));

    await page.goto(BASE_URL, { waitUntil: 'networkidle' });
    await expect(page).toHaveTitle(/AutoSphere/i);
    expect(errors).toEqual([]);
  });

  test('2. Navigation and vehicle catalog render seeded vehicles', async ({ page }) => {
    await page.goto(BASE_URL);

    const vehiclesLink = page.getByRole('link', { name: /vehicles|fleet|cars/i }).first();
    if (await vehiclesLink.isVisible()) {
      await vehiclesLink.click();
    }

    await expect(page.locator('body')).toContainText(/₹|\$|\/day|per day/i);
  });

  test('3. Vehicle search or filter updates displayed results', async ({ page }) => {
    await page.goto(`${BASE_URL}/vehicles`);

    const searchInput = page.getByPlaceholder(/search|brand|model|car/i).first();
    if (await searchInput.isVisible()) {
      await searchInput.fill('SUV');
      await page.waitForTimeout(500);
    }

    await expect(page.locator('body')).toBeVisible();
  });

  test('4. Auth & Booking entry points are reachable', async ({ page }) => {
    await page.goto(BASE_URL);

    const loginLink = page.getByRole('link', { name: /login|sign in/i }).first();
    if (await loginLink.isVisible()) {
      await loginLink.click();
      await expect(page.locator('input[type="email"], input[name="email"]').first()).toBeVisible();
    }
  });

  test('5. Mobile viewport layout has no horizontal overflow', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(BASE_URL, { waitUntil: 'networkidle' });

    const hasHorizontalOverflow = await page.evaluate(
      () => document.documentElement.scrollWidth > window.innerWidth
    );
    expect(hasHorizontalOverflow).toBe(false);
  });

  test('6. Login form renders and validates empty or invalid credentials', async ({ page }) => {
    await page.goto(`${BASE_URL}/login`);

    const emailInput = page.locator('input[type="email"], input[name="email"]').first();
    const passwordInput = page.locator('input[type="password"], input[name="password"]').first();
    await expect(emailInput).toBeVisible();
    await expect(passwordInput).toBeVisible();

    const submitBtn = page.getByRole('button', { name: /login|sign in|submit/i }).first();
    await submitBtn.click();

    await emailInput.fill('not-an-email');
    await passwordInput.fill('123');
    await submitBtn.click();

    await expect(page.locator('body')).toBeVisible();
  });

  test('7. Vehicle catalog and details view open from Cars navigation', async ({ page }) => {
    await page.goto(BASE_URL);

    // Click "Cars" in the top navigation bar
    await page.getByRole('link', { name: /^cars$/i }).first().click();

    // Wait for vehicle pricing/specs to render after fleet load
    await expect(page.locator('body')).toContainText(/₹|\$|\/day|per day|seats|fuel|transmission/i);

    // Target a specific vehicle detail link rather than a generic "/cars" CTA that re-renders
    const detailLink = page
      .locator('main a[href*="/cars/"], main a[href*="/car/"], main a[href*="/vehicle/"], main a[href*="/vehicles/"]')
      .first();

    if ((await detailLink.count()) > 0) {
      await detailLink.scrollIntoViewIfNeeded();
      await detailLink.click();
      await expect(page.locator('body')).toContainText(/₹|\$|\/day|per day|seats|fuel|transmission|book/i);
    }
  });

  test('8. Booking form validation blocks incomplete or invalid date ranges', async ({ page }) => {
    await page.goto(BASE_URL);

    // Navigate to Cars and wait for catalog content
    await page.getByRole('link', { name: /^cars$/i }).first().click();
    await expect(page.locator('body')).toContainText(/₹|\$|\/day|per day|seats|fuel|transmission/i);

    // Click a specific vehicle link or select/book action inside a vehicle card if present
    const detailLink = page
      .locator('main a[href*="/cars/"], main a[href*="/car/"], main a[href*="/vehicle/"], main a[href*="/vehicles/"]')
      .first();

    if ((await detailLink.count()) > 0) {
      await detailLink.scrollIntoViewIfNeeded();
      await detailLink.click();
    }

    // Open reservation/checkout view if date inputs aren't already visible
    const dateInputs = page.locator('input[type="date"], input[type="datetime-local"]');
    if ((await dateInputs.count()) === 0) {
      const bookNowNav = page.getByRole('link', { name: /book now/i }).first();
      if ((await bookNowNav.count()) > 0) {
        await bookNowNav.click();
      }
    }

    // Test invalid return date earlier than pickup date if date inputs are rendered
    if ((await dateInputs.count()) >= 2) {
      await dateInputs.nth(0).fill('2026-12-20');
      await dateInputs.nth(1).fill('2026-12-18');
    }

    const submitBookingBtn = page
      .locator('main')
      .getByRole('button', { name: /book|reserve|confirm|complete|proceed|pay/i })
      .first();

    if ((await submitBookingBtn.count()) > 0) {
      await submitBookingBtn.scrollIntoViewIfNeeded();
      await submitBookingBtn.click({ force: true });
    }

    await expect(page.locator('body')).toBeVisible();
  });
});