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

test('leg visuele audit screenshots vast op alle kernroutes, combinaties en dialogs', async ({
  page,
}, testInfo) => {
  const outDir = path.join('e2e', 'screenshots', testInfo.project.name);

  // 1. Overzichtspagina met 4 recepten & rolfilter
  await page.goto('/', { waitUntil: 'domcontentloaded' });
  await page.locator('h1').first().waitFor({ state: 'visible' });
  await settleAndCapture(page, path.join(outDir, '01-home.png'));

  // 2. Interactieve Voorraadkast-drawer geopend (met zoekbalk & schakelaars)
  await page.getByRole('button', { name: /^voorraad \(\d+\)/i }).click();
  const pantryDialog = page.getByRole('dialog', { name: /mijn voorraadkast/i });
  await pantryDialog.waitFor({ state: 'visible' });
  await settleAndCapture(page, path.join(outDir, '02-pantry-drawer.png'));

  // 2b. Custom-add staat met lang eigen ingrediënt + Standaard 22 resetknop in footer
  await pantryDialog.getByRole('switch', { name: /aardappelen \(kruimig\)/i }).click();
  await pantryDialog.getByRole('searchbox').fill('gerookt paprikapoeder extra mild');
  await settleAndCapture(page, path.join(outDir, '02b-pantry-custom-add.png'));
  await pantryDialog.getByRole('button', { name: /standaard 22/i }).click();
  await page.keyboard.press('Escape');

  // 3. Samengesteld gerecht: Hutspot + Oma's sappige Gehaktballen (boven de vouw)
  await page.goto('/recept/hutspot?erbij=omas-gehaktballen', { waitUntil: 'domcontentloaded' });
  await page.locator('h1').first().waitFor({ state: 'visible' });
  await page.evaluate(() => window.localStorage.clear());
  await page.reload({ waitUntil: 'domcontentloaded' });
  await settleAndCapture(page, path.join(outDir, '03-hutspot-composed.png'));

  // 3b. "Voorraad aanpassen" geopend vanaf samengesteld recept (Dit recept filter)
  await page.getByRole('button', { name: /voorraad aanpassen/i }).click();
  await pantryDialog.waitFor({ state: 'visible' });
  await settleAndCapture(page, path.join(outDir, '03b-pantry-recipe-filter.png'));
  await page.keyboard.press('Escape');

  // 4. "+ Ander recept" kiezer drawer geopend
  await page.getByRole('button', { name: /ander recept/i }).click();
  await page.getByRole('dialog', { name: /recept erbij combineren/i }).waitFor({ state: 'visible' });
  await settleAndCapture(page, path.join(outDir, '04-addon-picker.png'));
  await page.keyboard.press('Escape');

  // 5. Samengesteld gerecht met afgevinkte stap + gescheiden bereidingswijze
  const grocerySidebar = page.getByRole('complementary', {
    name: /boodschappen en keukengerei/i,
  });
  await grocerySidebar
    .locator('label.check-row', { hasText: 'half-om-half gehakt' })
    .locator('input[type="checkbox"]')
    .check();
  await page.getByRole('checkbox', { name: /hutspot — stap 1/i }).check();
  await page.getByRole('heading', { name: 'Bereidingswijze' }).scrollIntoViewIfNeeded();
  await settleAndCapture(page, path.join(outDir, '05-composed-checked.png'));

  // 6. Live A4-voorbeeld voor samengesteld gerecht (geschaald naar 6 personen)
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.getByRole('button', { name: 'Meer personen' }).click();
  await page.getByRole('button', { name: 'Meer personen' }).click();
  await page.getByRole('button', { name: /voorbeeld/i }).click();
  await page.getByRole('dialog', { name: /a4-voorbeeld/i }).waitFor({ state: 'visible' });
  await settleAndCapture(page, path.join(outDir, '06-composed-a4-preview.png'));
  await page.keyboard.press('Escape');

  // 7 & 8. Laptop 1280×768 + werkelijke @media print A4-printkaart (desktop)
  if (testInfo.project.name === 'desktop') {
    await page.setViewportSize({ width: 1280, height: 768 });
    await page.evaluate(() => window.scrollTo(0, 0));
    await settleAndCapture(page, path.join(outDir, '07-laptop-1280.png'));

    await page.setViewportSize({ width: 794, height: 1123 });
    await page.emulateMedia({ media: 'print' });
    await settleAndCapture(page, path.join(outDir, '08-print-a4-composed.png'));
  }
});
