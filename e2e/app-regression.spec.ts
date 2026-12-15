import { expect, test, type Page } from '@playwright/test';

async function enableDeterministicDemoMode(page: Page) {
  await page.addInitScript(() => {
    localStorage.setItem('mfp_language', 'off');
    localStorage.setItem(
      'mfp_setup_config',
      JSON.stringify({
        SUPABASE_URL: '',
        SUPABASE_ANON_KEY: '',
        DISTRIBUTION_MODE: 'development',
        APP_ID: 'mediaflow-pro',
        APP_VERSION: '1.0.0',
      }),
    );
  });
  await page.route('**/config/runtime-config.json', (route) =>
    route.fulfill({
      status: 404,
      contentType: 'application/json',
      body: JSON.stringify({ error: 'Not configured' }),
    }),
  );
}

const PUBLIC_ROUTES = ['/', '/login', '/term-of-service', '/privacy-policy', '/help'];

const WORKSPACE_ROUTES = [
  '/dashboard',
  '/projects',
  '/my-tasks',
  '/inbox',
  '/reports',
  '/social-monitoring',
  '/portfolios',
  '/goals',
  '/workload',
  '/automations',
  '/forms',
  '/templates',
  '/brainstorming',
  '/ai',
  '/chat',
  '/settings',
];

test.describe('Cross-Page E2E Regression Suite', () => {
  test.beforeEach(async ({ page }) => {
    await enableDeterministicDemoMode(page);
  });

  test('renders all public & legal routes without console errors or crash boundaries', async ({ page }) => {
    const pageErrors: string[] = [];
    page.on('pageerror', (err) => pageErrors.push(err.message));

    for (const route of PUBLIC_ROUTES) {
      await page.goto(route, { waitUntil: 'domcontentloaded' });
      await page.waitForFunction(() => document.body.innerText.trim().length > 20, { timeout: 15_000 });

      const textLen = await page.evaluate(() => document.body.innerText.trim().length);
      expect(textLen, `Route ${route} rendered empty body`).toBeGreaterThan(20);

      const hasErrorBoundary = await page.locator('text=Something went wrong').count();
      expect(hasErrorBoundary, `ErrorBoundary triggered on ${route}`).toBe(0);
    }

    expect(pageErrors).toEqual([]);
  });

  test('renders all workspace pages on desktop without errors or horizontal overflow', async ({ page }) => {
    const pageErrors: string[] = [];
    page.on('pageerror', (err) => pageErrors.push(err.message));

    for (const route of WORKSPACE_ROUTES) {
      await page.goto(route, { waitUntil: 'domcontentloaded' });
      await page.waitForSelector('main, nav, h1, h2', { timeout: 15_000 });
      await page.waitForTimeout(350);

      const metrics = await page.evaluate(() => ({
        textLen: document.body.innerText.trim().length,
        scrollWidth: document.documentElement.scrollWidth,
        innerWidth: window.innerWidth,
        hasCrash: document.body.innerText.includes('Something went wrong'),
      }));

      expect(metrics.hasCrash, `Crash on ${route}`).toBe(false);
      expect(metrics.textLen, `Empty view on ${route}`).toBeGreaterThan(20);
      expect(
        metrics.scrollWidth,
        `Desktop horizontal overflow on ${route}: ${metrics.scrollWidth} > ${metrics.innerWidth}`,
      ).toBeLessThanOrEqual(metrics.innerWidth + 4);
    }

    expect(pageErrors).toEqual([]);
  });

  test('maintains mobile responsiveness without overflow across key workspace views', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    const mobileRoutes = ['/dashboard', '/projects', '/social-monitoring', '/ai', '/settings'];

    for (const route of mobileRoutes) {
      await page.goto(route, { waitUntil: 'domcontentloaded' });
      await page.waitForSelector('h1, h2, main', { timeout: 15_000 });
      await page.waitForTimeout(350);

      const { scrollWidth, innerWidth } = await page.evaluate(() => ({
        scrollWidth: document.documentElement.scrollWidth,
        innerWidth: window.innerWidth,
      }));
      expect(scrollWidth, `Mobile overflow on ${route}`).toBeLessThanOrEqual(innerWidth + 4);
    }
  });

  test('Social Monitoring shows Built-in Website Tracker (zero Umami) and polished KPI cards', async ({ page }) => {
    await page.goto('/social-monitoring', { waitUntil: 'domcontentloaded' });
    await expect(page.getByText('Reach & Views', { exact: true }).first()).toBeVisible({ timeout: 15_000 });
    await expect(page.getByText('Engagement Rate', { exact: true })).toBeVisible();
    await expect(page.getByText('Website Tracker', { exact: true }).first()).toBeVisible();

    const bodyText = await page.evaluate(() => document.body.innerText.toLowerCase());
    expect(bodyText).not.toContain('umami');

    // Switching top platform filter to Instagram must sync scoped channel count, Connect CTA, and Connected Channels list
    await page.getByRole('button', { name: 'Instagram', exact: true }).click();
    await expect(page.getByRole('button', { name: 'Connect Instagram' })).toBeVisible();
    await expect(page.getByText('1 channel', { exact: true })).toBeVisible();
    await expect(page.getByRole('button', { name: /Website Utama/i })).toBeHidden();
    await page.getByRole('button', { name: 'All Channels', exact: true }).click();
    await expect(page.getByRole('button', { name: /Website Utama/i })).toBeVisible();

    // Open Website Tracker connector modal from Connected Channels card
    await page.getByRole('button', { name: /Website Utama/i }).click();
    await expect(page.getByPlaceholder('https://namadomain.com')).toBeVisible();
    await expect(page.getByText(/Script Pelacak Visitor Real-Time/i)).toBeVisible();
  });

  test('Settings Appearance renders Public Landing Showcase Configuration & supports Dark Mode', async ({ page }) => {
    await page.goto('/settings', { waitUntil: 'domcontentloaded' });
    await page.getByRole('button', { name: /Appearance/i }).click();

    await expect(page.getByText('Public Landing Showcase Configuration')).toBeVisible({ timeout: 15_000 });
    await expect(page.getByRole('button', { name: 'Balanced hero' })).toBeVisible();

    await page.getByRole('button', { name: /^Dark$/i }).click();
    const isDark = await page.evaluate(() => document.documentElement.classList.contains('dark'));
    expect(isDark).toBe(true);
  });

  test('Project calendar fits a phone screen and lists the tapped day', async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 740 });
    await page.goto('/projects', { waitUntil: 'domcontentloaded' });
    await page.getByText('Madrasah Awareness Campaign').first().click();
    const agenda = page.getByTestId('calendar-agenda');
    // The campaign finishes loading after the first paint; retry the tab click until the view switches.
    await expect(async () => {
      await page.getByRole('button', { name: 'Calendar', exact: true }).click({ timeout: 2_000 });
      await expect(agenda).toBeVisible({ timeout: 2_000 });
    }).toPass({ timeout: 20_000 });

    // All seven weekday columns are visible without horizontal scrolling.
    const lastWeekday = page.locator('div.grid.grid-cols-7').first().locator('> div').last();
    await lastWeekday.scrollIntoViewIfNeeded();
    const box = await lastWeekday.boundingBox();
    expect(box!.x + box!.width, 'Saturday column is cut off').toBeLessThanOrEqual(360);

    // Tapping a day shows its agenda under the grid instead of crowding the cell.
    const dayCell = page.locator('div.grid.grid-cols-7 > div.cursor-pointer').nth(10);
    await dayCell.click();
    await expect(agenda.getByRole('button', { name: /^\+?\s*Task$/ })).toBeVisible();

    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    expect(overflow).toBeLessThanOrEqual(1);
  });

  test('AI Assistant stays compact and usable on a phone', async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 700 });
    await page.goto('/ai', { waitUntil: 'domcontentloaded' });
    await expect(page.getByText(/sebaiknya kita mulai dari mana\?/i)).toBeVisible({ timeout: 15_000 });

    // The page title/subtitle duplicate the top bar on phones and are hidden; tabs stay reachable.
    const duplicateSubtitle = await page.getByText(/Draft, preview, and publish structured campaign plans/i).boundingBox();
    expect(duplicateSubtitle?.width ?? 0, 'page subtitle should only exist for screen readers on phones').toBeLessThanOrEqual(2);
    const tabs = page.getByRole('button', { name: /^Runs \(/ });
    await expect(tabs).toBeVisible();
    const tabBox = await tabs.boundingBox();
    expect(tabBox!.x + tabBox!.width, 'Runs tab is cut off').toBeLessThanOrEqual(360);

    // The model list opens as a sheet that fits inside the viewport and above the bottom nav.
    await page.getByRole('button', { name: /Pilih Model AI:/i }).click();
    const list = page.getByRole('listbox', { name: 'Daftar Model AI' });
    await expect(list).toBeVisible();
    const box = await list.boundingBox();
    expect(box!.x).toBeGreaterThanOrEqual(0);
    expect(box!.x + box!.width).toBeLessThanOrEqual(360);
    expect(box!.y + box!.height).toBeLessThanOrEqual(700);
    const topElement = await list.evaluate((el) => {
      const r = el.getBoundingClientRect();
      const hit = document.elementFromPoint(r.left + r.width / 2, r.bottom - 8);
      return !!hit && el.contains(hit);
    });
    expect(topElement, 'model list is covered by another layer').toBe(true);
    await page.getByRole('option', { name: /DeepSeek V4\.1 Flash/i }).click();
    await expect(page.getByRole('button', { name: /Pilih Model AI: DeepSeek V4\.1 Flash/i })).toBeVisible();
  });

  test('AI Assistant defaults to Chat Assistant and switches smoothly to Campaign Builder', async ({ page }) => {
    await page.goto('/ai', { waitUntil: 'domcontentloaded' });
    await expect(page.getByText(/sebaiknya kita mulai dari mana\?/i)).toBeVisible({ timeout: 15_000 });
    const composerInput = page.getByPlaceholder(/Tanya apa saja/i);
    await expect(composerInput).toBeVisible();
    await composerInput.fill('DJha\njkbda\n\ndooheuna\n\njkhd');
    const expandedHeight = await composerInput.evaluate((el) => el.getBoundingClientRect().height);
    expect(expandedHeight).toBeGreaterThan(80);
    await composerInput.fill('');
    await expect(page.getByLabel('Select AI Model')).toHaveCount(0);

    const asideSidebar = page.getByLabel('Sidebar riwayat chat AI');
    await expect(asideSidebar).toBeVisible();
    await expect(asideSidebar.getByText(/0 \/ 1M/i)).toBeVisible();
    const modelPicker = page.getByRole('button', { name: /Pilih Model AI:/i });
    await expect(modelPicker).toBeVisible();
    await modelPicker.click();
    await page.getByRole('option', { name: /DeepSeek V4\.1 Flash/i }).click();
    await expect(page.getByRole('button', { name: /Pilih Model AI: DeepSeek V4\.1 Flash/i })).toBeVisible();
    await expect(asideSidebar.getByText(/0 \/ 128K/i)).toBeVisible();
    await expect(page.getByRole('button', { name: /Live Dictate suara/i })).toBeVisible();

    const webSearchToggle = page.getByRole('button', { name: 'Web Search' });
    await expect(webSearchToggle).toBeVisible();
    await expect(webSearchToggle).toHaveAttribute('aria-pressed', 'true');
    await webSearchToggle.click();
    await expect(webSearchToggle).toHaveAttribute('aria-pressed', 'false');
    await webSearchToggle.click();
    await expect(webSearchToggle).toHaveAttribute('aria-pressed', 'true');

    // Verify AI Skills modal and inline sidebar right-click context menu
    await page.getByRole('button', { name: 'Kelola Skills AI' }).click();
    await expect(page.getByText('AI Agent Skills')).toBeVisible();
    await page.getByRole('button', { name: 'Hapus skill Social Copywriter' }).click();
    await page.getByRole('button', { name: /Katalog \(1\)/i }).click();
    await page.getByRole('button', { name: 'Pasang' }).first().click();
    await page.getByRole('button', { name: 'Tutup modal skills' }).click();

    // Verify Gemini-style inline expandable & hideable Chat History sidebar (no popup modal)
    await expect(asideSidebar.getByRole('button', { name: 'Percakapan baru', exact: true })).toBeVisible();

    const firstHistoryRow = asideSidebar.locator('nav button', { hasText: 'Percakapan Baru' }).first();
    await firstHistoryRow.click({ button: 'right' });
    await expect(page.getByRole('menu')).toBeVisible();
    await page.getByRole('menuitem', { name: 'Ganti nama' }).click();
    const renameInput = asideSidebar.getByLabel('Ubah judul percakapan');
    await renameInput.fill('Strategi Kampanye Q4');
    await renameInput.press('Enter');
    await expect(asideSidebar.getByText('Strategi Kampanye Q4')).toBeVisible();

    await asideSidebar.getByRole('button', { name: 'Kelola atau hapus riwayat chat' }).click();
    await expect(asideSidebar.getByRole('button', { name: /Hapus Semua Riwayat/i })).toBeVisible();
    await asideSidebar.getByRole('button', { name: 'Selesai kelola riwayat' }).click();

    await asideSidebar.getByRole('button', { name: 'Sembunyikan sidebar riwayat chat' }).click();
    await expect(asideSidebar).toBeHidden();
    await page.getByRole('button', { name: 'Tampilkan riwayat chat' }).click();
    await expect(asideSidebar).toBeVisible();

    // Verify Folder/Workspace switcher and Multi-file attachment UI
    await page.getByRole('button', { name: 'Pilih Workspace atau Folder Konteks' }).click();
    await expect(page.getByText(/Pilih Workspace \(/i)).toBeVisible();
    await page.keyboard.press('Escape');

    const fileInput = page.locator('input[type="file"][multiple]').first();
    await fileInput.setInputFiles([
      { name: 'ringkasan.txt', mimeType: 'text/plain', buffer: Buffer.from('Target kampanye Desember 2026') },
      { name: 'metrik.csv', mimeType: 'text/csv', buffer: Buffer.from('Channel,Reach\nInstagram,55000') },
    ]);
    await expect(page.getByText('ringkasan.txt')).toBeVisible();
    await expect(page.getByText('metrik.csv')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Lampirkan banyak file' })).toContainText('2');
    await page.getByRole('button', { name: 'Hapus lampiran ringkasan.txt' }).click();
    await page.getByRole('button', { name: 'Hapus lampiran metrik.csv' }).click();

    await page.getByRole('button', { name: 'Campaign Builder' }).click();
    await expect(page.getByRole('button', { name: 'Chat Assistant' })).toBeVisible();
    await page.getByRole('button', { name: 'Chat Assistant' }).click();
    await expect(page.getByPlaceholder(/Tanya apa saja/i)).toBeVisible();
  });

  test('Media Reports supports PDF/Excel export choices, monthly period & user filter', async ({ page }) => {
    await page.goto('/reports', { waitUntil: 'domcontentloaded' });
    await expect(page.getByRole('button', { name: /Export PDF \/ Excel/i })).toBeVisible({ timeout: 15_000 });
    await page.getByLabel('Date Range').click();
    await page.getByRole('option', { name: 'Periode: Bulanan' }).click();
    await expect(page.getByText('Bulan Laporan:')).toBeVisible();

    await page.getByRole('button', { name: /Export PDF \/ Excel/i }).click();
    await expect(page.getByText('Export Media Report')).toBeVisible();
    await expect(page.getByRole('button', { name: /PDF Report \(\.pdf\)/i })).toBeVisible();
    await expect(page.getByRole('button', { name: /Excel Workbook \(\.xlsx\)/i })).toBeVisible();
    await page.getByRole('button', { name: /Excel Workbook \(\.xlsx\)/i }).click();
    await expect(page.getByRole('button', { name: /Download XLSX/i })).toBeVisible();
  });
});
