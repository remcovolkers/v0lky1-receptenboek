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
  const pantryDialog = page.getByRole('dialog', {
    name: /mijn voorraadkast|voorraad synchroniseren/i,
  });
  await pantryDialog.waitFor({ state: 'visible' });
  await settleAndCapture(page, path.join(outDir, '02-pantry-drawer.png'));

  // 2b. Custom-add staat met lang eigen ingrediënt + Standaard 22 resetknop in footer
  await pantryDialog.getByRole('switch', { name: /aardappelen \(kruimig\)/i }).click();
  await pantryDialog.getByRole('searchbox').fill('gerookt paprikapoeder extra mild');
  await settleAndCapture(page, path.join(outDir, '02b-pantry-custom-add.png'));
  await pantryDialog.getByRole('button', { name: /standaard 22/i }).click();

  // 2c. Voorraad Sync-instellingen (niet gekoppeld)
  await pantryDialog
    .getByRole('button', { name: /^(sync|gesynct|syncen…|wachtrij|sync-fout)$/i })
    .click();
  await settleAndCapture(page, path.join(outDir, '02c-pantry-sync-setup.png'));

  // 2d. Voorraad Sync gekoppeld + open lokale QR-code (met gemockte GitHub Gist API)
  await page.route('https://api.github.com/gists**', async (route) => {
    const method = route.request().method();
    if (method === 'POST') {
      await route.fulfill({
        status: 201,
        headers: { ETag: '"etag-visual"' },
        contentType: 'application/json',
        body: JSON.stringify({ id: 'a1b2c3d4e5f60718', updated_at: '2026-11-26T21:50:00Z' }),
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

  await pantryDialog.locator('#sync-token-input').fill('ghp_visual_demo_token');
  await pantryDialog.getByRole('button', { name: /nieuwe privé-sync starten/i }).click();
  await pantryDialog.getByRole('button', { name: /toon koppel-qr-code/i }).click();
  await pantryDialog.getByRole('img', { name: /koppel-qr-code/i }).waitFor({ state: 'visible' });
  await pantryDialog.getByRole('img', { name: /koppel-qr-code/i }).scrollIntoViewIfNeeded();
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

  // 3b. "Voorraad aanpassen" geopend vanaf samengesteld recept (Dit recept filter)
  await page.getByRole('button', { name: /voorraad aanpassen/i }).click();
  await pantryDialog.waitFor({ state: 'visible' });
  await settleAndCapture(page, path.join(outDir, '03b-pantry-recipe-filter.png'));
  await page.keyboard.press('Escape');

  // 3c. 3-componenten maaltijd: Gebraden Varkenshaas + Snelle Aardappel Roast + Komkommersla
  await page.goto(
    '/recept/gebraden-varkenshaas?erbij=snelle-aardappel-roast,zoetzure-komkommersla',
    { waitUntil: 'domcontentloaded' }
  );
  await page.locator('h1').first().waitFor({ state: 'visible' });
  await settleAndCapture(page, path.join(outDir, '03c-varkenshaas-triple.png'));

  await page.goto('/recept/hutspot?erbij=omas-gehaktballen', { waitUntil: 'domcontentloaded' });
  await page.locator('h1').first().waitFor({ state: 'visible' });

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
    await page.emulateMedia({ media: 'screen' });
    await page.setViewportSize({ width: 1440, height: 900 });
  }

  // 9, 10, 11. Dark Mode screenshots met gepinde recepten (mobiel én desktop)
  await page.goto('/', { waitUntil: 'domcontentloaded' });
  await page.evaluate(() => window.localStorage.clear());
  await page.reload({ waitUntil: 'domcontentloaded' });
  await page.getByRole('button', { name: /schakel naar donkere modus/i }).click();
  await page
    .getByRole('button', { name: /zet stoofvlees met bokbier en ontbijtkoek vast/i })
    .click();
  await page
    .getByRole('button', { name: /zet gebraden varkenshaas in roomboter vast/i })
    .click();
  await settleAndCapture(page, path.join(outDir, '09-dark-home-pinned.png'));

  await page.getByRole('button', { name: /^voorraad \(\d+\)/i }).click();
  await pantryDialog.waitFor({ state: 'visible' });
  await settleAndCapture(page, path.join(outDir, '10-dark-pantry-drawer.png'));
  await page.keyboard.press('Escape');

  await page.goto(
    '/recept/gebraden-varkenshaas?erbij=snelle-aardappel-roast,zoetzure-komkommersla',
    { waitUntil: 'domcontentloaded' }
  );
  await page.locator('h1').first().waitFor({ state: 'visible' });
  await settleAndCapture(page, path.join(outDir, '11-dark-recipe-detail.png'));

  // 12, 13, 14. Extra 360×800 smalle-telefoon audit (actieve sync-header, lange pairing-knoppen & geschaalde teller)
  if (testInfo.project.name === 'mobile') {
    await page.getByRole('button', { name: /schakel naar lichte modus/i }).click();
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

    await page.goto('/', { waitUntil: 'domcontentloaded' });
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
    await page.locator('.header-sync-indicator').waitFor({ state: 'visible' });
    await settleAndCapture(page, path.join(outDir, '12-360-home-sync.png'));

    await page.goto('/recept/zoetzure-komkommersla', { waitUntil: 'domcontentloaded' });
    await page.locator('.pairing-card').scrollIntoViewIfNeeded();
    await settleAndCapture(page, path.join(outDir, '13-360-komkommersla-pairings.png'));

    await page.goto('/recept/aussie-chicken-parmy', { waitUntil: 'domcontentloaded' });
    await page.getByRole('button', { name: 'Meer personen' }).click();
    await page.locator('.pairing-card').scrollIntoViewIfNeeded();
    await settleAndCapture(page, path.join(outDir, '14-360-parmy-scaled-chips.png'));

    await page.unroute('https://api.github.com/gists**');
    await page.setViewportSize({ width: 390, height: 844 });
  }

  // 15, 16, 17, 18. Recept-varianten standaard (Sloppy Joes): overzichtskaart met range + detail light/dark + A4 print
  await page.goto('/?q=sloppy+joes', { waitUntil: 'domcontentloaded' });
  await page.evaluate(() => {
    window.localStorage.clear();
    document.documentElement.dataset.theme = 'light';
  });
  await page.reload({ waitUntil: 'domcontentloaded' });
  const sloppyCard = page.locator('.recipe-card').first();
  await sloppyCard.waitFor({ state: 'visible' });
  if (testInfo.project.name === 'mobile') {
    await sloppyCard.scrollIntoViewIfNeeded();
  }
  await settleAndCapture(page, path.join(outDir, '15-sloppy-joes-home-range.png'));

  await page.goto('/recept/sloppy-joes?variant=smoky-bbq', {
    waitUntil: 'domcontentloaded',
  });
  await page.locator('h1').first().waitFor({ state: 'visible' });
  await settleAndCapture(page, path.join(outDir, '16-sloppy-joes-variants-light.png'));

  await page.getByRole('button', { name: /schakel naar donkere modus/i }).click();
  await settleAndCapture(page, path.join(outDir, '17-sloppy-joes-variants-dark.png'));
  await page.getByRole('button', { name: /schakel naar lichte modus/i }).click();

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

  // 19, 20, 21. Kippensoep 5 uitvoeringen (Helder + 4 Gebonden): chips & Prei & Kerrie + A4 print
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

  // 22 & 23. Tarta de Santiago (detail + A4 print)
  await page.goto('/recept/tarta-de-santiago', {
    waitUntil: 'domcontentloaded',
  });
  await page.locator('h1').first().waitFor({ state: 'visible' });
  await settleAndCapture(page, path.join(outDir, '22-tarta-de-santiago.png'));

  if (testInfo.project.name === 'desktop') {
    await page.setViewportSize({ width: 794, height: 1123 });
    await page.emulateMedia({ media: 'print' });
    await settleAndCapture(page, path.join(outDir, '23-print-a4-tarta-de-santiago.png'));
    await page.emulateMedia({ media: 'screen' });
    await page.setViewportSize({ width: 1440, height: 900 });
  }

  // 24, 25, 26, 27. Meer-gerechten Boodschappenlijst (light, voorraadcheck open, dark & receptkiezer)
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
  await settleAndCapture(
    page,
    path.join(outDir, '25-shopping-list-pantry-expanded.png')
  );

  await page.evaluate(() => window.scrollTo(0, 0));
  await page.getByRole('button', { name: /schakel naar donkere modus/i }).click();
  await settleAndCapture(page, path.join(outDir, '26-shopping-list-dark.png'));
  await page.getByRole('button', { name: /schakel naar lichte modus/i }).click();

  await page.getByRole('button', { name: /^gerecht toevoegen$/i }).click();
  await page
    .getByRole('dialog', { name: /gerecht op boodschappenlijst/i })
    .waitFor({ state: 'visible' });
  await settleAndCapture(
    page,
    path.join(outDir, '27-shopping-picker-drawer.png')
  );
  await page.keyboard.press('Escape');

  // 28. Klaar met winkelen drawer (met afgevinkte items incl. WC-papier)
  const toBuyRegion = page.getByRole('region', { name: /boodschappen om te halen/i });
  const aardappelCb = toBuyRegion
    .locator('label.check-row', { hasText: 'Kruimige aardappelen' })
    .locator('input[type="checkbox"]');
  const wcCb = toBuyRegion
    .locator('label.check-row', { hasText: 'WC-papier' })
    .locator('input[type="checkbox"]');
  await aardappelCb.check();
  await wcCb.check();
  await page.getByRole('button', { name: /klaar met winkelen \(2\)/i }).click();
  await page
    .getByRole('dialog', { name: /klaar met winkelen/i })
    .waitFor({ state: 'visible' });
  await settleAndCapture(
    page,
    path.join(outDir, '28-finish-shopping-drawer.png')
  );
  await page.keyboard.press('Escape');

  // 29 & 30. Gekookt! Wat is nu op? drawer (light & dark)
  const expandDishesBtn = page.getByRole('button', { name: /^aanpassen$/i });
  if (await expandDishesBtn.isVisible()) {
    await expandDishesBtn.click();
  }
  await page
    .getByRole('button', { name: /gekookt — werk voorraad bij/i })
    .first()
    .click();
  const cookedDialog = page.getByRole('dialog', { name: /gekookt! wat is nu op/i });
  await cookedDialog.waitFor({ state: 'visible' });
  await cookedDialog.getByRole('button', { name: /uien/i }).click();
  await settleAndCapture(
    page,
    path.join(outDir, '29-cooked-pantry-drawer-light.png')
  );
  await page.keyboard.press('Escape');

  await page.getByRole('button', { name: /schakel naar donkere modus/i }).click();
  await page
    .getByRole('button', { name: /gekookt — werk voorraad bij/i })
    .first()
    .click();
  await cookedDialog.waitFor({ state: 'visible' });
  await cookedDialog.getByRole('button', { name: /uien/i }).click();
  await settleAndCapture(
    page,
    path.join(outDir, '30-cooked-pantry-drawer-dark.png')
  );
  await page.keyboard.press('Escape');

  // 31, 32, 33, 34. Kookassistent-drawer (light + dark met Was -> Wordt voorstel), inline "Niet het origineel" + Toon origineel, en Sync & AI instellingen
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
        model: 'gemini-4-hydrogen',
        repoWriteToken: 'github_pat_visual_audit',
      })
    );
  });

  await page.goto('/recept/hutspot', { waitUntil: 'domcontentloaded' });
  await page.locator('h1').first().waitFor({ state: 'visible' });
  await page.locator('.steps-list input[type="checkbox"]').first().check();

  await page.getByRole('button', { name: /open kookassistent/i }).click();
  const assistantDlg = page.getByRole('dialog', { name: /kookassistent/i });
  await assistantDlg.waitFor({ state: 'visible' });
  await assistantDlg.locator('#cooking-assistant-input').fill('Maak stap 2 voortaan smeuïger met kookvocht');
  await assistantDlg.getByRole('button', { name: /verstuur vraag/i }).click();
  await assistantDlg.getByRole('button', { name: /pas aan om uit te proberen/i }).waitFor({ state: 'visible' });
  await settleAndCapture(
    page,
    path.join(outDir, '31-cooking-assistant-drawer-light.png')
  );

  // Pas voorstel toe -> sluit -> bekijk inline "Niet het origineel" + opengeklapte "Toon origineel"
  await assistantDlg.getByRole('button', { name: /pas aan om uit te proberen/i }).click();
  await page.keyboard.press('Escape');
  const modStep = page.locator('.step-card--modified').first();
  await modStep.getByRole('button', { name: /toon origineel/i }).click();
  await modStep.evaluate((el) => el.scrollIntoView({ block: 'center', behavior: 'instant' }));
  await settleAndCapture(
    page,
    path.join(outDir, '33-recipe-inline-modified-original.png')
  );

  // Dark mode Kookassistent-drawer
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.getByRole('button', { name: /schakel naar donkere modus/i }).click();
  await page.getByRole('button', { name: /open kookassistent/i }).click();
  await assistantDlg.waitFor({ state: 'visible' });
  await settleAndCapture(
    page,
    path.join(outDir, '32-cooking-assistant-drawer-dark.png')
  );
  await page.keyboard.press('Escape');

  // AI-instellingenpaneel (light mode)
  await page.getByRole('button', { name: /schakel naar lichte modus/i }).click();
  await page.getByRole('button', { name: /^voorraad \(\d+\)/i }).click();
  await page.getByRole('dialog').locator('.pantry-sync-btn').click();
  await page.getByRole('tab', { name: /kookassistent/i }).click();
  await settleAndCapture(
    page,
    path.join(outDir, '34-ai-settings-panel.png')
  );
  await page.keyboard.press('Escape');
  await page.unroute('https://generativelanguage.googleapis.com/v1/interactions');
});
