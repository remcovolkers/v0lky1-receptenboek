import fs from 'node:fs';
import path from 'node:path';
import { Page, test } from '@playwright/test';

async function settleAndCapture(page: Page, screenshotPath: string): Promise<void> {
  await page.evaluate(async () => {
    if (document.fonts?.ready) {
      await document.fonts.ready;
    }
  });
  await page.waitForTimeout(350);
  fs.mkdirSync(path.dirname(screenshotPath), { recursive: true });
  await page.screenshot({ path: screenshotPath, fullPage: false });
}

test('leg visuele audit screenshots vast op alle kernroutes en dialogs', async ({
  page,
}, testInfo) => {
  const outDir = path.join('e2e', 'screenshots', testInfo.project.name);

  // 1. Overzichtspagina
  await page.goto('/', { waitUntil: 'domcontentloaded' });
  await page.locator('h1').first().waitFor({ state: 'visible' });
  await settleAndCapture(page, path.join(outDir, '01-home.png'));

  // 2. Voorraadkast-drawer geopend
  await page.getByRole('button', { name: 'Voorraad (€0)' }).click();
  await page.getByRole('dialog', { name: /standaard voorraadkast/i }).waitFor({ state: 'visible' });
  await settleAndCapture(page, path.join(outDir, '02-pantry-drawer.png'));
  await page.keyboard.press('Escape');

  // 3. Receptdetail (boven de vouw)
  await page.goto('/recept/sticky-korean-beef-noodles', { waitUntil: 'domcontentloaded' });
  await page.locator('h1').first().waitFor({ state: 'visible' });
  await page.evaluate(() => window.localStorage.clear());
  await page.reload({ waitUntil: 'domcontentloaded' });
  await settleAndCapture(page, path.join(outDir, '03-recipe-detail.png'));

  // 4. Receptdetail afgevinkte staat + bereidingswijze
  const grocerySidebar = page.getByRole('complementary', {
    name: /boodschappen en keukengerei/i,
  });
  await grocerySidebar
    .locator('label.check-row', { hasText: 'rundergehakt' })
    .locator('input[type="checkbox"]')
    .check();
  await page.getByRole('checkbox', { name: /stap 1/i }).check();
  await page.getByRole('heading', { name: 'Bereidingswijze' }).scrollIntoViewIfNeeded();
  await settleAndCapture(page, path.join(outDir, '04-recipe-checked.png'));

  // Terug naar boven voor A4-voorbeeld (geschaald naar 6 personen)
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.getByRole('button', { name: 'Meer personen' }).click();
  await page.getByRole('button', { name: 'Meer personen' }).click();
  await page.getByRole('button', { name: /voorbeeld/i }).click();
  await page.getByRole('dialog', { name: /a4-voorbeeld/i }).waitFor({ state: 'visible' });
  await settleAndCapture(page, path.join(outDir, '05-a4-preview.png'));
  await page.keyboard.press('Escape');

  // 6. Werkelijke @media print A4-printkaart + 1280×768 laptopweergave (desktop)
  if (testInfo.project.name === 'desktop') {
    await page.setViewportSize({ width: 1280, height: 768 });
    await page.evaluate(() => window.scrollTo(0, 0));
    await settleAndCapture(page, path.join(outDir, '06-laptop-1280.png'));

    await page.setViewportSize({ width: 794, height: 1123 });
    await page.emulateMedia({ media: 'print' });
    await settleAndCapture(page, path.join(outDir, '07-print-a4-media.png'));
  }
});
