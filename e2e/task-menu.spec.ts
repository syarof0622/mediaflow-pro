import { expect, test, type Page } from '@playwright/test';

async function demoMode(page: Page) {
  await page.addInitScript(() => {
    localStorage.setItem('mfp_language', 'off');
    localStorage.setItem(
      'mfp_setup_config',
      JSON.stringify({ SUPABASE_URL: '', SUPABASE_ANON_KEY: '', DISTRIBUTION_MODE: 'development', APP_ID: 'mediaflow-pro', APP_VERSION: '1.0.0' }),
    );
  });
  await page.route('**/config/runtime-config.json', (route) =>
    route.fulfill({ status: 404, contentType: 'application/json', body: JSON.stringify({ error: 'Not configured' }) }),
  );
}

async function openFirstTask(page: Page) {
  await page.goto('/my-tasks', { waitUntil: 'domcontentloaded' });
  await page.getByText('Write Instagram carousel caption').first().click();
  await expect(page.getByTitle('More actions')).toBeVisible({ timeout: 15_000 });
}

test.describe('Task detail "..." menu and date picker', () => {
  test.beforeEach(async ({ page }) => {
    await demoMode(page);
    await openFirstTask(page);
  });

  test('every menu entry opens something real', async ({ page }) => {
    const openMenu = async () => {
      await page.getByTitle('More actions').click();
      await expect(page.getByText('Add subtask')).toBeVisible();
    };

    // Tags dialog: add a tag, save, and see it on the task.
    await openMenu();
    await page.getByRole('button', { name: /Add tags/ }).click();
    const tagsDialog = page.getByRole('dialog', { name: 'Tags' });
    await expect(tagsDialog).toBeVisible();
    await tagsDialog.getByPlaceholder(/Ketik tag/).fill('QaCheck');
    await tagsDialog.getByRole('button', { name: 'Simpan' }).click();
    await expect(tagsDialog).toBeHidden();
    await expect(page.getByText('#QaCheck').first()).toBeVisible();

    // Dependencies dialog.
    await openMenu();
    await page.getByRole('button', { name: /Add dependencies/ }).click();
    await expect(page.getByRole('dialog', { name: 'Dependencies' })).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.getByRole('dialog', { name: 'Dependencies' })).toBeHidden();

    // Merge dialog.
    await openMenu();
    await page.getByRole('button', { name: /Merge duplicate tasks/ }).click();
    await expect(page.getByRole('dialog', { name: 'Gabungkan task duplikat' })).toBeVisible();
    await page.getByRole('dialog', { name: 'Gabungkan task duplikat' }).getByRole('button', { name: 'Tutup' }).click();

    // The fake "Make public" entry is gone; the project entry is honest about moving.
    await openMenu();
    await expect(page.getByText('Make public to My Workspace')).toHaveCount(0);
    await expect(page.getByText('Move to another project')).toBeVisible();
  });

  test('date picker clock and repeat buttons work', async ({ page }) => {
    await page.getByText(/No due date|, 20\d\d/).first().click();
    await page.getByRole('button', { name: 'Atur jam' }).click();
    const time = page.locator('input[type="time"]');
    await expect(time).toBeVisible();
    await time.fill('09:30');
    await expect(page.getByText(/· 09:30/)).toBeVisible();
    await expect(page.getByRole('button', { name: 'Atur jam' })).toContainText('09:30');

    await page.getByRole('button', { name: 'Atur pengulangan' }).click();
    await expect(page.getByText('Tidak berulang')).toBeVisible();
    await page.getByRole('button', { name: 'Setiap minggu' }).click();
    await expect(page.getByRole('button', { name: 'Atur pengulangan' })).toContainText('minggu');
  });

  test('Tab then S focuses the subtask field', async ({ page }) => {
    await page.keyboard.press('Tab');
    await page.keyboard.press('s');
    await expect(page.locator('#new-subtask-input')).toBeFocused();
  });
});
