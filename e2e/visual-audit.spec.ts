import fs from 'node:fs';
import path from 'node:path';
import { Page, test } from '@playwright/test';

async function settleAndCapture(page: Page, screenshotPath: string): Promise<void> {
  await page.evaluate(async () => {
    if (document.fonts?.ready) {
      await document.fonts.ready;
    }
  });
  await page.waitForTimeout(320);
  fs.mkdirSync(path.dirname(screenshotPath), { recursive: true });
  const buf = await page.screenshot({ fullPage: false });
  for (let attempt = 0; attempt < 5; attempt++) {
    try {
      fs.writeFileSync(screenshotPath, buf);
      return;
    } catch (err) {
      if (attempt === 4) throw err;
      await page.waitForTimeout(80 * (attempt + 1));
    }
  }
}

async function switchTheme(page: Page, target: 'dark' | 'light'): Promise<void> {
  const current = await page.locator('html').getAttribute('data-theme');
  if (current === target) return;

  const desktopBtn = page.getByRole('button', {
    name:
      target === 'dark'
        ? /schakel naar donkere modus/i
        : /schakel naar lichte modus/i,
  });
  if (await desktopBtn.isVisible()) {
    await desktopBtn.click();
    await page.waitForTimeout(220);
    return;
  }

  // Mobiel: schakel thema via het Instellingen-paneel (tandwiel in topbar)
  const settingsBtn = page.locator('.header-settings-btn');
  if (await settingsBtn.isVisible()) {
    await settingsBtn.click();
    const dlg = page.getByRole('dialog', { name: /instellingen/i });
    await dlg.waitFor({ state: 'visible' });
    await dlg.getByRole('switch', { name: /donkere modus schakelen/i }).click();
    await page.keyboard.press('Escape');
    await dlg.waitFor({ state: 'hidden' });
    await page.waitForTimeout(220);
    return;
  }

  // Fallback wanneer op mobiel een recept openstaat zonder globale header
  await page.evaluate((theme) => {
    document.documentElement.dataset.theme = theme;
    window.localStorage.setItem('receptenboek:v1:theme', theme);
  }, target);
  await page.waitForTimeout(220);
}

async function openRecipeTabIfMobile(
  page: Page,
  tab: 'ingredienten' | 'bereiding'
): Promise<void> {
  const btn = page.locator(
    tab === 'bereiding' ? '#recipe-tab-bereiding' : '#recipe-tab-ingredienten'
  );
  if (await btn.isVisible()) {
    await btn.click();
  }
}

test('leg visuele audit screenshots vast op alle kernroutes, combinaties en dialogs', async ({
  page,
}, testInfo) => {
  test.setTimeout(120_000);
  const outDir = path.join('e2e', 'screenshots', testInfo.project.name);

  // 1. Overzichtspagina (Warm Editorial Paper — categorie-tegels met iconen)
  await page.goto('/', { waitUntil: 'domcontentloaded' });
  await page.locator('.category-tile').first().waitFor({ state: 'visible' });
  await settleAndCapture(page, path.join(outDir, '01-home.png'));

  // 1c. Geopende categorie op Home + Wereldkeukens tab + lege categorie empty state
  await page.getByRole('button', { name: /eenpansgerechten/i }).click();
  await page.locator('.editorial-recipe-row').first().waitFor({ state: 'visible' });
  await settleAndCapture(page, path.join(outDir, '01c-home-category-open.png'));
  await page.getByRole('button', { name: /alle categorieën/i }).click();

  await page.getByRole('tab', { name: /wereldkeukens/i }).click();
  await page.locator('.category-tile').first().waitFor({ state: 'visible' });
  await settleAndCapture(page, path.join(outDir, '01d-home-wereldkeukens.png'));

  await page.getByRole('tab', { name: /gerechten/i }).click();
  await page.getByRole('button', { name: /vis & zeevruchten/i }).click();
  await page.locator('.category-empty-state').waitFor({ state: 'visible' });
  await settleAndCapture(page, path.join(outDir, '01e-home-empty-category.png'));
  await page.getByRole('button', { name: /alle categorieën/i }).click();

  // 1b. Filter & sorteer sheet op Home
  await page.getByRole('button', { name: /^filter/i }).click();
  await page.getByRole('dialog', { name: /filter & sorteer/i }).waitFor({ state: 'visible' });
  await settleAndCapture(page, path.join(outDir, '01b-home-filter-sheet.png'));
  await page.keyboard.press('Escape');

  // 2. Voorraad-pagina (/voorraad — strakke haarlijn-lijst)
  await page.goto('/voorraad', { waitUntil: 'domcontentloaded' });
  await page.locator('h1').first().waitFor({ state: 'visible' });
  await settleAndCapture(page, path.join(outDir, '02-pantry-drawer.png'));

  // 2b. Custom-add staat met lang eigen ingrediënt
  await page.getByRole('switch', { name: /aardappelen \(kruimig\)/i }).click();
  await page.getByRole('searchbox').fill('gerookt paprikapoeder extra mild');
  await settleAndCapture(page, path.join(outDir, '02b-pantry-custom-add.png'));
  await page.getByRole('button', { name: /standaard 22/i }).click();

  // 2c. Instellingen -> Gist-sync (niet gekoppeld)
  await page.locator('.header-settings-btn').click();
  const settingsDialog = page.getByRole('dialog', { name: /instellingen/i });
  await settingsDialog.waitFor({ state: 'visible' });
  await settleAndCapture(page, path.join(outDir, '02c-pantry-sync-setup.png'));

  // 2d. Gist-sync gekoppeld + lokale QR-code
  await page.route('https://api.github.com/gists**', async (route) => {
    const method = route.request().method();
    if (method === 'POST') {
      await route.fulfill({
        status: 201,
        headers: { ETag: '"etag-visual"' },
        contentType: 'application/json',
        body: JSON.stringify({
          id: 'a1b2c3d4e5f60718',
          updated_at: '2026-11-26T21:50:00Z',
        }),
      });
      return;
    }
    await route.fulfill({
      status: 200,
      headers: { ETag: '"etag-visual"' },
      contentType: 'application/json',
      body: JSON.stringify({
        id: 'a1b2c3d4e5f60718',
        updated_at: '2026-11-26T21:50:00Z',
        files: {
          'receptenboek-voorraad.json': {
            filename: 'receptenboek-voorraad.json',
            content: JSON.stringify({
              app: 'v0lky1-receptenboek',
              schemaVersion: 1,
              pantry: { version: 1, addedIds: [], removedDefaultIds: [], customItems: [] },
            }),
          },
        },
      }),
    });
  });

  await settingsDialog.locator('#sync-token-input').fill('ghp_visual_demo_token');
  await settingsDialog.getByRole('button', { name: /nieuwe privé-sync starten/i }).click();
  await settingsDialog.getByRole('button', { name: /toon koppel-qr-code/i }).click();
  await settingsDialog.getByRole('img', { name: /koppel-qr-code/i }).waitFor({ state: 'visible' });
  await settingsDialog.getByRole('img', { name: /koppel-qr-code/i }).scrollIntoViewIfNeeded();
  await settleAndCapture(page, path.join(outDir, '02d-pantry-sync-connected-qr.png'));
  await page.keyboard.press('Escape');

  // 2e. Koppel-bevestigingsmodal via #sync-setup URL-hash
  const encodedDemo = Buffer.from(
    JSON.stringify({ v: 1, g: 'a1b2c3d4e5f60718', t: 'ghp_visual_demo_token' }),
    'utf8'
  )
    .toString('base64')
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');
  await page.evaluate(() => window.localStorage.clear());
  await page.goto(`/#sync-setup=${encodedDemo}`, { waitUntil: 'domcontentloaded' });
  await page.getByRole('dialog', { name: /voorraad-sync koppelen/i }).waitFor({ state: 'visible' });
  await settleAndCapture(page, path.join(outDir, '02e-sync-pairing-modal.png'));
  await page.keyboard.press('Escape');
  await page.unroute('https://api.github.com/gists**');

  // 3. Samengesteld gerecht: Hutspot + Oma's sappige Gehaktballen (boven de vouw)
  await page.goto('/recept/hutspot?erbij=omas-gehaktballen', { waitUntil: 'domcontentloaded' });
  await page.locator('h1').first().waitFor({ state: 'visible' });
  await page.evaluate(() => window.localStorage.clear());
  await page.reload({ waitUntil: 'domcontentloaded' });
  await settleAndCapture(page, path.join(outDir, '03-hutspot-composed.png'));

  // 3b. "Voorraad aanpassen" geopend vanuit ⋯ menu (Dit recept filter)
  await page.getByRole('button', { name: /meer acties voor dit recept/i }).click();
  await page.getByRole('menuitem', { name: /voorraad aanpassen/i }).click();
  await page.getByRole('dialog', { name: /voorraadkast/i }).waitFor({ state: 'visible' });
  await settleAndCapture(page, path.join(outDir, '03b-pantry-recipe-filter.png'));
  await page.keyboard.press('Escape');

  // 3c. 3-componenten maaltijd: Gebraden Varkenshaas + Snelle Aardappel Roast + Komkommersla
  await page.goto(
    '/recept/gebraden-varkenshaas?erbij=snelle-aardappel-roast,zoetzure-komkommersla',
    { waitUntil: 'domcontentloaded' }
  );
  await page.locator('h1').first().waitFor({ state: 'visible' });
  await settleAndCapture(page, path.join(outDir, '03c-varkenshaas-triple.png'));

  // 3d. Nieuw hoofdgerecht: Geglazuurde Beenham met Honing-Mosterd Glaze
  await page.goto('/recept/beenham-honing-mosterd-glaze', {
    waitUntil: 'domcontentloaded',
  });
  await page.locator('h1').first().waitFor({ state: 'visible' });
  await settleAndCapture(page, path.join(outDir, '03d-beenham-detail.png'));

  await page.goto('/recept/hutspot?erbij=omas-gehaktballen', { waitUntil: 'domcontentloaded' });
  await page.locator('h1').first().waitFor({ state: 'visible' });

  // 4. "+ Kies erbij" kiezer drawer geopend
  await page.getByRole('button', { name: /\+ kies erbij/i }).click();
  await page.getByRole('dialog', { name: /recept erbij combineren/i }).waitFor({ state: 'visible' });
  await settleAndCapture(page, path.join(outDir, '04-addon-picker.png'));
  await page.keyboard.press('Escape');

  // 5. Samengesteld gerecht met afgevinkte stap + Bereidingswijze (Keukenmodus)
  await openRecipeTabIfMobile(page, 'ingredienten');
  const grocerySidebar = page.getByRole('complementary', {
    name: /boodschappen en keukengerei/i,
  });
  await grocerySidebar
    .locator('label.editorial-check-row', { hasText: 'half-om-half gehakt' })
    .locator('input[type="checkbox"]')
    .check();
  await openRecipeTabIfMobile(page, 'bereiding');
  await page.getByRole('checkbox', { name: /hutspot — stap 1/i }).check();
  await page.getByRole('heading', { name: 'Bereidingswijze' }).scrollIntoViewIfNeeded();
  await settleAndCapture(page, path.join(outDir, '05-composed-checked.png'));

  // 6. Live A4-voorbeeld (via ⋯ menu) voor samengesteld gerecht (6 pers.)
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.getByRole('button', { name: 'Meer personen' }).click();
  await page.getByRole('button', { name: 'Meer personen' }).click();
  await page.getByRole('button', { name: /meer acties voor dit recept/i }).click();
  await page.getByRole('menuitem', { name: /a4-voorbeeld/i }).click();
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
    await page.emulateMedia({ media: 'screen' });
    await page.setViewportSize({ width: 1440, height: 900 });
  }

  // 9, 10, 11. Dark Mode screenshots met gepinde recepten (mobiel én desktop)
  await page.goto('/', { waitUntil: 'domcontentloaded' });
  await page.evaluate(() => window.localStorage.clear());
  await page.reload({ waitUntil: 'domcontentloaded' });
  await switchTheme(page, 'dark');
  await page.getByRole('button', { name: /\bstoof\b/i }).click();
  await page
    .getByRole('button', { name: /zet stoofvlees met bokbier en ontbijtkoek vast/i })
    .click();
  await page.getByRole('button', { name: /alle categorieën/i }).click();
  await page.getByRole('button', { name: /vlees & kip/i }).click();
  await page
    .getByRole('button', { name: /zet gebraden varkenshaas in roomboter vast/i })
    .click();
  await page.getByRole('button', { name: /alle categorieën/i }).click();
  await page.evaluate(() => window.scrollTo(0, 0));
  await settleAndCapture(page, path.join(outDir, '09-dark-home-pinned.png'));

  await page.goto('/voorraad', { waitUntil: 'domcontentloaded' });
  await page.locator('h1').first().waitFor({ state: 'visible' });
  await settleAndCapture(page, path.join(outDir, '10-dark-pantry-drawer.png'));

  await page.goto(
    '/recept/gebraden-varkenshaas?erbij=snelle-aardappel-roast,zoetzure-komkommersla',
    { waitUntil: 'domcontentloaded' }
  );
  await page.locator('h1').first().waitFor({ state: 'visible' });
  await settleAndCapture(page, path.join(outDir, '11-dark-recipe-detail.png'));

  // 12, 13, 14. Extra 360×800 smalle-telefoon audit
  if (testInfo.project.name === 'mobile') {
    await page.goto('/', { waitUntil: 'domcontentloaded' });
    await switchTheme(page, 'light');
    await page.setViewportSize({ width: 360, height: 800 });

    await page.route('https://api.github.com/gists**', async (route) => {
      await route.fulfill({
        status: 200,
        headers: { ETag: '"etag-360"' },
        contentType: 'application/json',
        body: JSON.stringify({
          id: 'a1b2c3d4e5f60718',
          updated_at: '2026-11-26T22:00:00Z',
          files: {
            'receptenboek-voorraad.json': {
              filename: 'receptenboek-voorraad.json',
              content: JSON.stringify({
                app: 'v0lky1-receptenboek',
                schemaVersion: 1,
                pantry: { version: 1, addedIds: [], removedDefaultIds: [], customItems: [] },
              }),
            },
          },
        }),
      });
    });

    await page.evaluate(() => {
      window.localStorage.setItem(
        'receptenboek:v1:sync-config',
        JSON.stringify({
          version: 1,
          gistId: 'a1b2c3d4e5f60718',
          token: 'ghp_visual_360_token',
          etag: null,
          lastSyncedAt: new Date().toISOString(),
          pendingPush: false,
        })
      );
    });
    await page.reload({ waitUntil: 'domcontentloaded' });
    await page.locator('.header-sync-dot').waitFor({ state: 'visible' });
    await settleAndCapture(page, path.join(outDir, '12-360-home-sync.png'));

    await page.goto('/recept/zoetzure-komkommersla', { waitUntil: 'domcontentloaded' });
    await page.locator('h1').first().waitFor({ state: 'visible' });
    await settleAndCapture(page, path.join(outDir, '13-360-komkommersla-pairings.png'));

    await page.goto('/recept/aussie-chicken-parmy', { waitUntil: 'domcontentloaded' });
    await page.getByRole('button', { name: 'Meer personen' }).click();
    await settleAndCapture(page, path.join(outDir, '14-360-parmy-scaled-chips.png'));

    await page.unroute('https://api.github.com/gists**');
    await page.setViewportSize({ width: 390, height: 844 });
  }

  // 15, 16, 17, 18. Recept-varianten (Sloppy Joes)
  await page.goto('/?q=sloppy+joes', { waitUntil: 'domcontentloaded' });
  await page.evaluate(() => {
    window.localStorage.clear();
    document.documentElement.dataset.theme = 'light';
  });
  await page.reload({ waitUntil: 'domcontentloaded' });
  await page.locator('.editorial-recipe-row').first().waitFor({ state: 'visible' });
  await settleAndCapture(page, path.join(outDir, '15-sloppy-joes-home-range.png'));

  await page.goto('/recept/sloppy-joes?variant=smoky-bbq', {
    waitUntil: 'domcontentloaded',
  });
  await page.locator('h1').first().waitFor({ state: 'visible' });
  await settleAndCapture(page, path.join(outDir, '16-sloppy-joes-variants-light.png'));

  await switchTheme(page, 'dark');
  await settleAndCapture(page, path.join(outDir, '17-sloppy-joes-variants-dark.png'));
  await switchTheme(page, 'light');

  if (testInfo.project.name === 'desktop') {
    await page.goto('/recept/sloppy-joes?variant=deluxe-coleslaw', {
      waitUntil: 'domcontentloaded',
    });
    await page.locator('h1').first().waitFor({ state: 'visible' });
    await page.setViewportSize({ width: 794, height: 1123 });
    await page.emulateMedia({ media: 'print' });
    await settleAndCapture(page, path.join(outDir, '18-print-a4-sloppy-joes-deluxe.png'));
    await page.emulateMedia({ media: 'screen' });
    await page.setViewportSize({ width: 1440, height: 900 });
  }

  // 19, 20, 21. Kippensoep varianten
  await page.goto('/recept/klassieke-hollandse-kippensoep?variant=gebonden-kerrie', {
    waitUntil: 'domcontentloaded',
  });
  await page.locator('h1').first().waitFor({ state: 'visible' });
  await settleAndCapture(page, path.join(outDir, '19-kippensoep-kerrie-light.png'));

  if (testInfo.project.name === 'desktop') {
    await page.setViewportSize({ width: 794, height: 1123 });
    await page.emulateMedia({ media: 'print' });
    await settleAndCapture(page, path.join(outDir, '20-print-a4-kippensoep-kerrie.png'));

    await page.emulateMedia({ media: 'screen' });
    await page.goto('/recept/klassieke-hollandse-kippensoep?variant=gebonden-liaison', {
      waitUntil: 'domcontentloaded',
    });
    await page.locator('h1').first().waitFor({ state: 'visible' });
    await page.emulateMedia({ media: 'print' });
    await settleAndCapture(page, path.join(outDir, '21-print-a4-kippensoep-liaison.png'));
    await page.emulateMedia({ media: 'screen' });
    await page.setViewportSize({ width: 1440, height: 900 });
  }

  // 22 & 23. Tarta de Santiago
  await page.goto('/recept/tarta-de-santiago', { waitUntil: 'domcontentloaded' });
  await page.locator('h1').first().waitFor({ state: 'visible' });
  await settleAndCapture(page, path.join(outDir, '22-tarta-de-santiago.png'));

  if (testInfo.project.name === 'desktop') {
    await page.setViewportSize({ width: 794, height: 1123 });
    await page.emulateMedia({ media: 'print' });
    await settleAndCapture(page, path.join(outDir, '23-print-a4-tarta-de-santiago.png'));
    await page.emulateMedia({ media: 'screen' });
    await page.setViewportSize({ width: 1440, height: 900 });
  }

  // 24, 25, 26, 27. Meer-gerechten Boodschappen (Supermarktmodus)
  await page.goto('/boodschappen', { waitUntil: 'domcontentloaded' });
  await page.evaluate(() => {
    window.localStorage.clear();
    document.documentElement.dataset.theme = 'light';
    window.localStorage.setItem(
      'receptenboek:v1:shopping-list',
      JSON.stringify({
        version: 1,
        entries: [
          {
            id: 'hutspot',
            recipeId: 'hutspot',
            addonIds: ['omas-gehaktballen'],
            personen: 4,
            addedAt: '2026-12-18T12:00:00.000Z',
          },
          {
            id: 'sloppy-joes',
            recipeId: 'sloppy-joes',
            variantId: 'smoky-bbq',
            addonIds: [],
            personen: 4,
            addedAt: '2026-12-18T12:01:00.000Z',
          },
          {
            id: 'klassieke-hollandse-kippensoep',
            recipeId: 'klassieke-hollandse-kippensoep',
            variantId: 'gebonden-kerrie',
            addonIds: [],
            personen: 8,
            addedAt: '2026-12-18T12:02:00.000Z',
          },
        ],
        customItems: [
          {
            id: 'shop-custom:wc-papier',
            label: 'WC-papier',
            afdeling: 'Overig',
            addedAt: '2026-12-18T12:03:00.000Z',
          },
        ],
        checkedItems: {},
        forceBuyKeys: [],
      })
    );
  });
  await page.reload({ waitUntil: 'domcontentloaded' });
  await page.locator('h1').first().waitFor({ state: 'visible' });
  await settleAndCapture(page, path.join(outDir, '24-shopping-list-light.png'));

  const pantryCheckBtn = page.getByRole('button', {
    name: /al op voorraad — even checken/i,
  });
  await pantryCheckBtn.scrollIntoViewIfNeeded();
  await pantryCheckBtn.click();
  await settleAndCapture(page, path.join(outDir, '25-shopping-list-pantry-expanded.png'));

  await page.evaluate(() => {
    document.getElementById('main-content')?.scrollTo(0, 0);
    window.scrollTo(0, 0);
  });
  await switchTheme(page, 'dark');
  await settleAndCapture(page, path.join(outDir, '26-shopping-list-dark.png'));
  await switchTheme(page, 'light');

  await page.getByRole('button', { name: /^gerecht$/i }).click();
  await page
    .getByRole('dialog', { name: /gerecht op boodschappenlijst/i })
    .waitFor({ state: 'visible' });
  await settleAndCapture(page, path.join(outDir, '27-shopping-picker-drawer.png'));
  await page.keyboard.press('Escape');

  // 28. Klaar met winkelen drawer
  const checklistCol = page.locator('.shopping-checklist-col');
  await checklistCol
    .locator('label.editorial-check-row', { hasText: 'Kruimige aardappelen' })
    .locator('input[type="checkbox"]')
    .check();
  await checklistCol
    .locator('label.editorial-check-row', { hasText: 'WC-papier' })
    .locator('input[type="checkbox"]')
    .check();
  await page.getByRole('button', { name: /klaar met winkelen · zet 2 op voorraad/i }).click();
  await page.getByRole('dialog', { name: /klaar met winkelen/i }).waitFor({ state: 'visible' });
  await settleAndCapture(page, path.join(outDir, '28-finish-shopping-drawer.png'));
  await page.keyboard.press('Escape');

  // 29 & 30. Gekookt! drawer (light & dark)
  const dishesToggle = page.locator('.shopping-dishes-toggle-link');
  if (await dishesToggle.isVisible()) {
    await dishesToggle.click();
  }
  await page.getByRole('button', { name: /gekookt — werk voorraad bij/i }).first().click();
  const cookedDialog = page.getByRole('dialog', { name: /gekookt! wat is nu op/i });
  await cookedDialog.waitFor({ state: 'visible' });
  await cookedDialog.getByRole('button', { name: /uien/i }).click();
  await settleAndCapture(page, path.join(outDir, '29-cooked-pantry-drawer-light.png'));
  await page.keyboard.press('Escape');

  await switchTheme(page, 'dark');
  await page.getByRole('button', { name: /gekookt — werk voorraad bij/i }).first().click();
  await cookedDialog.waitFor({ state: 'visible' });
  await cookedDialog.getByRole('button', { name: /uien/i }).click();
  await settleAndCapture(page, path.join(outDir, '30-cooked-pantry-drawer-dark.png'));
  await page.keyboard.press('Escape');

  // 31, 32, 33, 34. Kookassistent-drawer (light + dark), inline Toon origineel, en Instellingen -> Kookassistent
  await page.route('https://generativelanguage.googleapis.com/v1/interactions', async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        steps: [
          {
            type: 'model_output',
            content: [
              {
                type: 'text',
                text: JSON.stringify({
                  reply:
                    'Voeg een extra scheutje warme melk en roomboter toe bij het stampen. Ik heb direct een blijvend voorstel klaargezet voor stap 2.',
                  quickReplies: ['Gelukt!', 'Ook meer peper?'],
                  recipeProposal: {
                    targetRecipeId: 'hutspot',
                    targetVariantId: null,
                    summary: 'Smeuïger stampen met opgevangen kookvocht',
                    operations: [
                      {
                        type: 'update_ingredient',
                        matchName: 'uien',
                        amount: 4,
                        unit: 'stuks',
                        scalable: true,
                      },
                      {
                        type: 'update_step',
                        stap: 2,
                        tekst:
                          'Giet af, bewaar wat kookvocht en stamp smeuïg met extra roomboter en warme melk.',
                      },
                    ],
                  },
                }),
              },
            ],
          },
        ],
      }),
    });
  });

  await page.evaluate(() => {
    document.documentElement.dataset.theme = 'light';
    window.localStorage.setItem('receptenboek:v1:theme', 'light');
    window.localStorage.setItem(
      'receptenboek:v1:ai-config',
      JSON.stringify({
        version: 1,
        geminiApiKey: 'AIzaVisualAuditKey',
        model: 'gemini-helium',
        repoWriteToken: 'github_pat_visual_audit',
      })
    );
  });

  await page.goto('/recept/hutspot', { waitUntil: 'domcontentloaded' });
  await page.locator('h1').first().waitFor({ state: 'visible' });
  await page.getByRole('button', { name: /meer acties voor dit recept/i }).click();
  await page.getByRole('menuitem', { name: /categorie & wereldkeuken/i }).click();
  await page.getByRole('dialog', { name: /categorie & wereldkeuken/i }).waitFor({ state: 'visible' });
  await settleAndCapture(page, path.join(outDir, '35-category-drawer.png'));
  await page.keyboard.press('Escape');

  await page.goto('/recept/hutspot', { waitUntil: 'domcontentloaded' });
  await page.locator('h1').first().waitFor({ state: 'visible' });
  await openRecipeTabIfMobile(page, 'bereiding');
  await page.locator('.editorial-steps-list input[type="checkbox"]').first().check();

  await page.getByRole('button', { name: /open kookassistent/i }).click();
  const assistantDlg = page.getByRole('dialog', { name: /kookassistent/i });
  await assistantDlg.waitFor({ state: 'visible' });
  await assistantDlg
    .locator('#cooking-assistant-input')
    .fill('Maak stap 2 voortaan smeuïger met kookvocht');
  await assistantDlg.getByRole('button', { name: /verstuur vraag/i }).click();
  await assistantDlg
    .getByRole('button', { name: /pas aan om uit te proberen/i })
    .waitFor({ state: 'visible' });
  await settleAndCapture(page, path.join(outDir, '31-cooking-assistant-drawer-light.png'));

  await assistantDlg.getByRole('button', { name: /pas aan om uit te proberen/i }).click();
  await page.keyboard.press('Escape');
  const modStep = page.locator('.editorial-step--modified').first();
  await modStep.getByRole('button', { name: /toon origineel/i }).click();
  await modStep.evaluate((el) =>
    el.scrollIntoView({ block: 'center', behavior: 'instant' })
  );
  await settleAndCapture(page, path.join(outDir, '33-recipe-inline-modified-original.png'));

  await page.evaluate(() => {
    document.getElementById('main-content')?.scrollTo(0, 0);
    window.scrollTo(0, 0);
  });
  await switchTheme(page, 'dark');
  await page.getByRole('button', { name: /open kookassistent/i }).click();
  await assistantDlg.waitFor({ state: 'visible' });
  await settleAndCapture(page, path.join(outDir, '32-cooking-assistant-drawer-dark.png'));
  await page.keyboard.press('Escape');

  await page.goto('/', { waitUntil: 'domcontentloaded' });
  await switchTheme(page, 'light');
  await page.locator('.header-settings-btn').click();
  await page.getByRole('tab', { name: /kookassistent/i }).click();
  await settleAndCapture(page, path.join(outDir, '34-ai-settings-panel.png'));
  await page.keyboard.press('Escape');
  await page.unroute('https://generativelanguage.googleapis.com/v1/interactions');

  // 36. Kookcoach drawer met uitgeschreven receptkaart op Home
  await page.route('https://generativelanguage.googleapis.com/v1/interactions', async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        steps: [
          {
            type: 'model_output',
            content: [
              {
                type: 'text',
                text: JSON.stringify({
                  reply:
                    'Top! Ik heb Gebakken Zalm met Citroen-Dillesaus direct volgens alle regels voor je uitgeschreven.',
                  quickReplies: ['Iets pittiger maken'],
                  newRecipe: {
                    id: 'gebakken-zalm-citroen-dille',
                    titel: 'Gebakken Zalm met Citroen-Dillesaus',
                    categorie: 'Vis & Zeevruchten',
                    keukens: ['Hollands'],
                    effort: 'Laag',
                    rol: 'hoofdgerecht',
                    basisPersonen: 4,
                    bereidingstijd: 'ca. 20 minuten',
                    extraKostenSchatting: 11.5,
                    boodschappen: [
                      {
                        afdeling: 'Vis & Vega',
                        items: [
                          {
                            amount: 4,
                            unit: 'stuks',
                            name: 'zalmfilet met huid',
                            note: null,
                            scalable: true,
                            inVoorraad: false,
                          },
                        ],
                      },
                      {
                        afdeling: 'Vers (Groente & Fruit)',
                        items: [
                          {
                            amount: 1,
                            unit: null,
                            name: 'citroen',
                            note: 'rasp en sap',
                            scalable: true,
                            inVoorraad: false,
                          },
                        ],
                      },
                    ],
                    keukengerei: ['Koekenpan', 'Spatel'],
                    miseEnPlace: ['Dep de zalm droog en rasp de citroen.'],
                    bereidingswijze: [
                      {
                        stap: 1,
                        titel: 'Zalm krokant bakken',
                        tekst: 'Bak de zalm op de huidkant krokant en blus af met citroen.',
                        minutenVoorServeren: 15,
                      },
                    ],
                  },
                }),
              },
            ],
          },
        ],
      }),
    });
  });

  await page.getByRole('button', { name: /kookcoach/i }).click();
  const coachDlg = page.getByRole('dialog', { name: /kookcoach/i });
  await coachDlg.waitFor({ state: 'visible' });
  await coachDlg
    .locator('#recipe-coach-input')
    .fill('Schrijf een snel zalmrecept uit voor Vis & Zeevruchten');
  await coachDlg.getByRole('button', { name: /verstuur bericht/i }).click();
  await coachDlg.getByRole('button', { name: /voeg toe aan receptenboek/i }).waitFor({ state: 'visible' });
  await settleAndCapture(page, path.join(outDir, '36-recipe-coach-drawer.png'));
  await page.keyboard.press('Escape');
  await page.unroute('https://generativelanguage.googleapis.com/v1/interactions');

  // 37. Gecombineerde tijdlijn + hybride Vooraf-split + Eettijd (18:30) in Light & Dark Mode
  await page.goto(
    '/recept/gebraden-varkenshaas?erbij=snelle-aardappel-roast,zoetzure-komkommersla',
    { waitUntil: 'domcontentloaded' }
  );
  await page.locator('h1').first().waitFor({ state: 'visible' });
  await openRecipeTabIfMobile(page, 'bereiding');
  await page.locator('#target-serve-time').fill('18:30');
  await page.locator('#target-serve-time').blur();
  await page.getByRole('heading', { name: 'Bereidingswijze' }).scrollIntoViewIfNeeded();
  await settleAndCapture(page, path.join(outDir, '37-combined-timeline-eettijd.png'));

  // 37b. Gecombineerde tijdlijn met live kloktijden (17:50 / 17:55 / 18:05) in Dark Mode
  await switchTheme(page, 'dark');
  await page.locator('.timeline-section-kicker').nth(1).scrollIntoViewIfNeeded();
  await settleAndCapture(page, path.join(outDir, '37b-combined-timeline-clock-dark.png'));
  await switchTheme(page, 'light');

  // 38. Home met gepinde combinatie (Hutspot + Oma's sappige Gehaktballen)
  await page.goto('/recept/hutspot?erbij=omas-gehaktballen', {
    waitUntil: 'domcontentloaded',
  });
  await page.evaluate(() => window.localStorage.clear());
  await page.reload({ waitUntil: 'domcontentloaded' });
  await page.getByRole('button', { name: /^vastzetten$/i }).click();
  await page.goto('/', { waitUntil: 'domcontentloaded' });
  await page.getByRole('region', { name: /vastgezette recepten/i }).waitFor({ state: 'visible' });
  await settleAndCapture(page, path.join(outDir, '38-home-pinned-combo.png'));

  // 39. Eenmalige zwevende bevestigings-popover na Definitief opslaan in Dark Mode (zonder blijvende groene balk)
  await page.route('https://api.github.com/repos/remcovolkers/v0lky1-receptenboek/**', async (route) => {
    const url = route.request().url();
    const method = route.request().method();
    if (method === 'GET' && url.includes('/git/ref/heads/main')) {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ object: { sha: 'mock-head-sha' } }),
      });
      return;
    }
    if (method === 'GET' && url.includes('hutspot.json')) {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ sha: 'mock-hutspot-sha' }),
      });
      return;
    }
    if (method === 'GET' && url.includes('index.json')) {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          sha: 'mock-index-sha',
          content: Buffer.from(
            JSON.stringify({
              version: 1,
              recepten: [
                {
                  id: 'hutspot',
                  bestand: 'hutspot.json',
                  titel: 'Klassieke smeuïge Hutspot',
                  categorie: 'Stamppot',
                  keukens: ['Hollands'],
                  effort: 'Laag',
                  rol: 'hoofdgerecht',
                  basisPersonen: 4,
                  bereidingstijd: 'ca. 30 minuten',
                  extraKostenSchatting: 3.5,
                },
              ],
            }),
            'utf8'
          ).toString('base64'),
        }),
      });
      return;
    }
    if (method === 'GET' && url.includes('/git/commits/')) {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ tree: { sha: 'mock-tree-sha' } }),
      });
      return;
    }
    if (method === 'POST' && url.includes('/git/trees')) {
      await route.fulfill({
        status: 201,
        contentType: 'application/json',
        body: JSON.stringify({ sha: 'mock-new-tree-sha' }),
      });
      return;
    }
    if (method === 'POST' && url.includes('/git/commits')) {
      await route.fulfill({
        status: 201,
        contentType: 'application/json',
        body: JSON.stringify({ sha: 'mock-new-commit-sha' }),
      });
      return;
    }
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({}),
    });
  });

  await page.goto('/recept/hutspot', { waitUntil: 'domcontentloaded' });
  await page.evaluate(() => {
    window.localStorage.setItem(
      'receptenboek:v1:ai-config',
      JSON.stringify({
        version: 1,
        apiKey: '',
        model: 'gemini-helium',
        repoWriteToken: 'github_pat_visual_audit',
      })
    );
  });
  await page.reload({ waitUntil: 'domcontentloaded' });
  await switchTheme(page, 'dark');
  await page.getByRole('button', { name: /meer acties voor dit recept/i }).click();
  await page.getByRole('menuitem', { name: /categorie & wereldkeuken/i }).click();
  const auditCatDlg = page.getByRole('dialog', { name: /categorie & wereldkeuken/i });
  await auditCatDlg.getByRole('radio', { name: /eenpansgerechten/i }).click();
  await auditCatDlg.getByRole('button', { name: /opslaan/i }).click();
  await page.getByRole('button', { name: /definitief opslaan in receptenboek/i }).click();
  await page.getByRole('button', { name: /ja, definitief opslaan/i }).click();
  await page.locator('.publish-toast-popover').waitFor({ state: 'visible' });
  await settleAndCapture(page, path.join(outDir, '39-publish-toast-popover.png'));
  await page.unroute('https://api.github.com/repos/remcovolkers/v0lky1-receptenboek/**');
  await switchTheme(page, 'light');
});
