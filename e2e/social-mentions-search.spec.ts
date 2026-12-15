import { expect, test } from '@playwright/test';

test.describe('Social mentions keyword search', () => {
  test.beforeEach(async ({ page }) => {
    await page.addInitScript(() => {
    localStorage.setItem('mfp_language', 'off');
      localStorage.setItem('mfp_setup_config', JSON.stringify({ SUPABASE_URL: '', SUPABASE_ANON_KEY: '', DISTRIBUTION_MODE: 'development', APP_ID: 'mediaflow-pro', APP_VERSION: '1.0.0' }));
    });
    await page.route('**/config/runtime-config.json', (r) => r.fulfill({ status: 404, contentType: 'application/json', body: '{}' }));
    await page.goto('/social-monitoring', { waitUntil: 'domcontentloaded' });
    await page.getByRole('button', { name: /Audience & Mentions/ }).click();
  });

  test('filters comments by keyword, highlights it, and can be cleared', async ({ page }) => {
    const search = page.getByLabel('Cari komentar berdasarkan kata kunci');
    await expect(search).toBeVisible();
    // The first view is the last 30 days, and comments follow the period selector.
    await expect(page.getByRole('status').filter({ hasText: 'Periode:' })).toContainText('30 hari terakhir');
    const rows = page.locator('[role="button"]').filter({ hasText: /Create task|Lihat Task/ });
    const before = await rows.count();
    expect(before).toBeGreaterThan(1);

    // Typing alone must not filter yet: the list only updates after a short pause (or Enter).
    await search.fill('belum bisa');
    await expect(rows).toHaveCount(before);
    await expect(page.getByText('Mencari…')).toBeVisible();
    await expect(page.getByRole('status').filter({ hasText: 'Menampilkan' })).toContainText('Menampilkan 1 dari');
    await expect(rows).toHaveCount(1);
    await expect(page.locator('mark').filter({ hasText: /belum/i }).first()).toBeVisible();

    await search.fill('kata-yang-tidak-ada-xyz');
    await expect(page.getByText('Tidak ada komentar yang cocok')).toBeVisible();

    await page.getByRole('button', { name: 'Hapus pencarian' }).first().click();
    await expect(rows).toHaveCount(before);
  });
});
