import fs from 'node:fs';
import path from 'node:path';
import AxeBuilder from '@axe-core/playwright';
import { expect, Page, test } from '@playwright/test';

interface CollectedErrors {
  pageErrors: string[];
  consoleErrors: string[];
}

function attachErrorCollectors(page: Page): CollectedErrors {
  const errors: CollectedErrors = {
    pageErrors: [],
    consoleErrors: [],
  };

  page.on('pageerror', (err) => {
    errors.pageErrors.push(err.message);
  });

  page.on('console', (msg) => {
    if (msg.type() !== 'error') return;
    errors.consoleErrors.push(msg.text());
  });

  return errors;
}

const CORE_ROUTES: Array<{ url: string; readySelector: string }> = [
  { url: '/', readySelector: 'h1' },
  { url: '/boodschappen', readySelector: 'h1' },
  { url: '/recept/hutspot', readySelector: 'h1' },
  { url: '/recept/hutspot?erbij=omas-gehaktballen', readySelector: 'h1' },
  { url: '/recept/omas-gehaktballen', readySelector: 'h1' },
  { url: '/recept/sticky-korean-beef-noodles', readySelector: 'h1' },
  { url: '/recept/sloppy-joes', readySelector: 'h1' },
  { url: '/recept/sloppy-joes?variant=smoky-bbq', readySelector: 'h1' },
  { url: '/recept/klassieke-hollandse-kippensoep?variant=gebonden-kerrie', readySelector: 'h1' },
];

async function assertNoBlockingAxeViolations(page: Page, contextLabel: string): Promise<void> {
  const results = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
    .analyze();

  const blockingViolations = results.violations.filter(
    (v) => v.impact === 'critical' || v.impact === 'serious'
  );

  const summary = blockingViolations
    .map((v) => `[${v.impact}] ${v.id}: ${v.help} (${v.nodes.length} element(en))`)
    .join('\n');

  expect(
    blockingViolations,
    `WCAG 2.1 AA critical/serious overtredingen op ${contextLabel}:\n${summary}`
  ).toEqual([]);
}

test('alle kernroutes renderen zonder JS-fouten en zonder horizontale overflow', async ({ page }) => {
  const errors = attachErrorCollectors(page);

  for (const route of CORE_ROUTES) {
    await page.goto(route.url, { waitUntil: 'domcontentloaded' });
    await page.locator(route.readySelector).first().waitFor({ state: 'visible' });
    await page.waitForTimeout(200);

    const overflow = await page.evaluate(() => {
      const main = document.querySelector('main') as HTMLElement | null;
      return {
        docScrollWidth: document.documentElement.scrollWidth,
        innerWidth: window.innerWidth,
        mainScrollWidth: main?.scrollWidth ?? 0,
        mainClientWidth: main?.clientWidth ?? 0,
      };
    });

    expect(
      overflow.docScrollWidth,
      `Horizontale document-overflow op ${route.url}: ${overflow.docScrollWidth} > ${overflow.innerWidth}`
    ).toBeLessThanOrEqual(overflow.innerWidth + 1);

    if (overflow.mainClientWidth > 0) {
      expect(
        overflow.mainScrollWidth,
        `Horizontale <main>-overflow op ${route.url}: ${overflow.mainScrollWidth} > ${overflow.mainClientWidth}`
      ).toBeLessThanOrEqual(overflow.mainClientWidth + 1);
    }
  }

  expect(errors.pageErrors, `Onverwachte pageErrors: ${errors.pageErrors.join(' | ')}`).toEqual([]);
  expect(errors.consoleErrors, `Onverwachte console.errors: ${errors.consoleErrors.join(' | ')}`).toEqual([]);
});

test('WCAG 2.1 AA accessibility-audit (axe-core) op kernroutes, samengesteld gerecht, afgevinkte staat en dialogs', async ({
  page,
}) => {
  test.setTimeout(90_000);
  for (const route of CORE_ROUTES) {
    await page.goto(route.url, { waitUntil: 'domcontentloaded' });
    await page.locator(route.readySelector).first().waitFor({ state: 'visible' });
    await page.waitForTimeout(200);
    await assertNoBlockingAxeViolations(page, route.url);
  }

  // Samengestelde pagina met afgevinkte items & alle 3 dialogs
  await page.goto('/recept/hutspot?erbij=omas-gehaktballen', { waitUntil: 'domcontentloaded' });
  await page.locator('h1').waitFor({ state: 'visible' });

  const grocerySidebar = page.getByRole('complementary', {
    name: /boodschappen en keukengerei/i,
  });
  await grocerySidebar
    .locator('label.check-row', { hasText: 'half-om-half gehakt' })
    .locator('input[type="checkbox"]')
    .check();
  await page.getByRole('checkbox', { name: /hutspot — stap 1/i }).check();
  await assertNoBlockingAxeViolations(page, 'Samengesteld gerecht met afgevinkte items');

  // Voorraadkast-drawer (inclusief zoeken, schakelen, Sync-paneel en 'Dit recept' filter)
  await page.getByRole('button', { name: /^voorraad \(\d+\)/i }).click();
  const pantryDialog = page.getByRole('dialog', {
    name: /mijn voorraadkast|voorraad synchroniseren/i,
  });
  await pantryDialog.waitFor({ state: 'visible' });
  await assertNoBlockingAxeViolations(page, 'Interactieve Voorraadkast-drawer');
  await pantryDialog
    .getByRole('button', { name: /^(sync|gesynct|syncen…|wachtrij|sync-fout)$/i })
    .click();
  await assertNoBlockingAxeViolations(page, 'Voorraad-sync instellingen paneel');
  await pantryDialog.getByRole('button', { name: /terug naar voorraadlijst/i }).click();
  await pantryDialog.getByRole('searchbox').fill('kip');
  await assertNoBlockingAxeViolations(page, 'Voorraadkast-drawer met zoekresultaat');
  await page.keyboard.press('Escape');

  // Voorraad aanpassen direct vanaf recept (voorgefilterd op 'Dit recept')
  await page.getByRole('button', { name: /voorraad aanpassen/i }).click();
  await pantryDialog.waitFor({ state: 'visible' });
  await assertNoBlockingAxeViolations(page, 'Voorraadkast-drawer (Dit recept filter)');
  await page.keyboard.press('Escape');

  // Ander recept kiezer drawer
  await page.getByRole('button', { name: /ander recept/i }).click();
  await page.getByRole('dialog', { name: /recept erbij combineren/i }).waitFor({ state: 'visible' });
  await assertNoBlockingAxeViolations(page, 'AddOnPickerDrawer');
  await page.keyboard.press('Escape');

  // Live A4-voorbeeld modal (samengesteld gerecht)
  await page.getByRole('button', { name: /voorbeeld/i }).click();
  await page.getByRole('dialog', { name: /a4-voorbeeld/i }).waitFor({ state: 'visible' });
  await assertNoBlockingAxeViolations(page, 'Live A4-voorbeeld modal (samengesteld)');
  await page.keyboard.press('Escape');

  // AI-Kookassistent drawer (met pending/dismissed voorstelkaart + inline "Toon origineel" + AI-instellingen) in Light & Dark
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
                  reply: 'Korte keukentip met voorstel.',
                  quickReplies: ['Ja', 'Nog een tip'],
                  recipeProposal: {
                    targetRecipeId: 'hutspot',
                    targetVariantId: null,
                    summary: 'Kleine tweak voor stap 2',
                    operations: [
                      {
                        type: 'update_step',
                        stap: 2,
                        tekst: 'Bak de uien rustig zacht en licht goudbruin.',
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
    window.localStorage.setItem(
      'receptenboek:v1:ai-config',
      JSON.stringify({ version: 1, geminiApiKey: 'AIzaAxeTestKey', model: 'gemini-4-hydrogen' })
    );
    window.localStorage.setItem(
      'receptenboek:v1:recipe-overrides',
      JSON.stringify({
        version: 1,
        byRecipeId: {
          hutspot: {
            recipeId: 'hutspot',
            base: {
              bereidingswijze: [
                {
                  stap: 1,
                  titel: 'Groenten en aardappelen koken',
                  tekst: 'Doe de aardappelen, winterpeen en uien met water en wat zout in de pan en kook rustig gaar.',
                },
                {
                  stap: 2,
                  titel: 'Smeuïg stampen',
                  tekst: 'Giet af, bewaar wat kookvocht en stamp smeuïg met extra roomboter en warme melk.',
                },
                {
                  stap: 3,
                  titel: 'Op smaak brengen',
                  tekst: 'Proef en breng op smaak met zout, zwarte peper en vers geraspte nootmuskaat.',
                },
              ],
            },
            notes: [
              { id: 'axe-note', text: 'Extra klontje boter op het laatst', createdAt: '2026-12-21T12:00:00Z' },
            ],
            updatedAt: '2026-12-21T12:00:00Z',
          },
        },
      })
    );
  });
  await page.goto('/recept/hutspot', { waitUntil: 'domcontentloaded' });
  await page.locator('h1').waitFor({ state: 'visible' });
  await page.locator('.step-card--modified').first().getByRole('button', { name: /toon origineel/i }).click();
  await assertNoBlockingAxeViolations(page, 'Light Mode — Aangepast recept met inline Toon origineel');

  await page.getByRole('button', { name: /open kookassistent/i }).click();
  const axeAssistantDlg = page.getByRole('dialog', { name: /kookassistent/i });
  await axeAssistantDlg.waitFor({ state: 'visible' });
  await axeAssistantDlg.locator('#cooking-assistant-input').fill('Geef voorstel voor stap 2');
  await axeAssistantDlg.getByRole('button', { name: /verstuur vraag/i }).click();
  await axeAssistantDlg.getByRole('button', { name: /pas aan om uit te proberen/i }).waitFor({ state: 'visible' });
  await assertNoBlockingAxeViolations(page, 'Light Mode — CookingAssistantDrawer met pending voorstelkaart');
  await axeAssistantDlg.getByRole('button', { name: /^negeer$/i }).click();
  await assertNoBlockingAxeViolations(page, 'Light Mode — CookingAssistantDrawer met genegeerde voorstelkaart');
  await page.keyboard.press('Escape');

  await page.getByRole('button', { name: /^voorraad \(\d+\)/i }).click();
  await page.getByRole('dialog').locator('.pantry-sync-btn').click();
  await page.getByRole('tab', { name: /kookassistent/i }).click();
  await assertNoBlockingAxeViolations(page, 'Light Mode — AiSettingsPanel');
  await page.keyboard.press('Escape');

  await page.getByRole('button', { name: /schakel naar donkere modus/i }).click();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  await page.waitForTimeout(240);
  await assertNoBlockingAxeViolations(page, 'Dark Mode — Aangepast recept met inline Toon origineel');
  await page.getByRole('button', { name: /open kookassistent/i }).click();
  await axeAssistantDlg.waitFor({ state: 'visible' });
  await assertNoBlockingAxeViolations(page, 'Dark Mode — CookingAssistantDrawer met voorstelkaart');
  await page.keyboard.press('Escape');

  await page.getByRole('button', { name: /schakel naar lichte modus/i }).click();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
  await page.waitForTimeout(240);
  await page.unroute('https://generativelanguage.googleapis.com/v1/interactions');
  await page.evaluate(() => {
    window.localStorage.removeItem('receptenboek:v1:ai-config');
    window.localStorage.removeItem('receptenboek:v1:recipe-overrides');
    window.sessionStorage.clear();
  });

  // Koppel-bevestigingsmodal via #sync-setup hash
  const encodedPairing = Buffer.from(
    JSON.stringify({ v: 1, g: 'abcdef1234567890', t: 'ghp_axe_test_token' }),
    'utf8'
  )
    .toString('base64')
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');
  await page.goto(`/#sync-setup=${encodedPairing}`, { waitUntil: 'domcontentloaded' });
  await page.getByRole('dialog', { name: /voorraad-sync koppelen/i }).waitFor({ state: 'visible' });
  await assertNoBlockingAxeViolations(page, 'SyncPairingModal');
  await page.keyboard.press('Escape');

  // Dark Mode WCAG 2.1 AA contrast & accessibility-audit op Home (met pins), RecipeDetail en Voorraad-drawer
  await page.getByRole('button', { name: /schakel naar donkere modus/i }).click();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  await page
    .getByRole('button', { name: /zet klassieke smeuïge hutspot vast/i })
    .click();
  await assertNoBlockingAxeViolations(page, 'Dark Mode — HomePage met gepind recept');

  await page.getByRole('button', { name: /^voorraad \(\d+\)/i }).click();
  await pantryDialog.waitFor({ state: 'visible' });
  await assertNoBlockingAxeViolations(page, 'Dark Mode — Voorraadkast-drawer');
  await pantryDialog
    .getByRole('button', { name: /^(sync|gesynct|syncen…|wachtrij|sync-fout)$/i })
    .click();
  await assertNoBlockingAxeViolations(page, 'Dark Mode — Voorraad-sync paneel');
  await page.keyboard.press('Escape');

  await page.goto('/recept/gebraden-varkenshaas?erbij=snelle-aardappel-roast,zoetzure-komkommersla', {
    waitUntil: 'domcontentloaded',
  });
  await page.locator('h1').waitFor({ state: 'visible' });
  await assertNoBlockingAxeViolations(page, 'Dark Mode — Samengestelde RecipeDetailPage');

  await page.goto('/recept/sloppy-joes?variant=smoky-bbq', {
    waitUntil: 'domcontentloaded',
  });
  await page.locator('h1').waitFor({ state: 'visible' });
  await assertNoBlockingAxeViolations(page, 'Dark Mode — Recept-varianten (Sloppy Joes Smoky BBQ)');

  // Boodschappenlijst (gevuld + receptkiezer + voorraadcheck open) in Dark & Light Mode
  await page.evaluate(() => {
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
            id: 'klassieke-hollandse-kippensoep',
            recipeId: 'klassieke-hollandse-kippensoep',
            variantId: 'gebonden-kerrie',
            addonIds: [],
            personen: 8,
            addedAt: '2026-12-18T12:01:00.000Z',
          },
        ],
        customItems: [
          {
            id: 'shop-custom:wc-papier',
            label: 'WC-papier',
            afdeling: 'Overig',
            addedAt: '2026-12-18T12:02:00.000Z',
          },
        ],
        checkedItems: {},
        forceBuyKeys: [],
      })
    );
  });
  await page.goto('/boodschappen', { waitUntil: 'domcontentloaded' });
  await page.locator('h1').first().waitFor({ state: 'visible' });
  await page.getByRole('button', { name: /al op voorraad — even checken/i }).click();
  await assertNoBlockingAxeViolations(page, 'Dark Mode — Boodschappenlijst (gevuld + voorraadcheck)');

  await page.getByRole('button', { name: /schakel naar lichte modus/i }).click();
  await page.waitForTimeout(220);
  await assertNoBlockingAxeViolations(page, 'Light Mode — Boodschappenlijst (gevuld + voorraadcheck)');

  await page.getByRole('button', { name: /^gerecht toevoegen$/i }).click();
  await page.getByRole('dialog', { name: /gerecht op boodschappenlijst/i }).waitFor({ state: 'visible' });
  await assertNoBlockingAxeViolations(page, 'ShoppingRecipePickerDrawer');
  await page.keyboard.press('Escape');

  // WCAG 2.1 AA voor FinishShoppingDrawer + CookedPantryDrawer (light & dark)
  const firstShopCheckbox = page
    .getByRole('region', { name: /boodschappen om te halen/i })
    .locator('input[type="checkbox"]')
    .first();
  await firstShopCheckbox.check();
  await page.getByRole('button', { name: /klaar met winkelen \(1\)/i }).click();
  await page.getByRole('dialog', { name: /klaar met winkelen/i }).waitFor({ state: 'visible' });
  await assertNoBlockingAxeViolations(page, 'Light Mode — FinishShoppingDrawer');
  await page.keyboard.press('Escape');

  // Open Gekookt-drawer vanaf /boodschappen (op mobiel eerst Gekozen gerechten openklappen)
  const expandDishes = page.getByRole('button', { name: /^aanpassen$/i });
  if (await expandDishes.isVisible()) {
    await expandDishes.click();
  }
  await page.getByRole('button', { name: /gekookt — werk voorraad bij/i }).first().click();
  const cookedDlg = page.getByRole('dialog', { name: /gekookt! wat is nu op/i });
  await cookedDlg.waitFor({ state: 'visible' });
  await cookedDlg.getByRole('button', { name: /uien/i }).click();
  await assertNoBlockingAxeViolations(page, 'Light Mode — CookedPantryDrawer');
  await page.keyboard.press('Escape');

  await page.getByRole('button', { name: /schakel naar donkere modus/i }).click();
  await page.waitForTimeout(220);
  await page.getByRole('button', { name: /klaar met winkelen \(1\)/i }).click();
  await page.getByRole('dialog', { name: /klaar met winkelen/i }).waitFor({ state: 'visible' });
  await assertNoBlockingAxeViolations(page, 'Dark Mode — FinishShoppingDrawer');
  await page.keyboard.press('Escape');

  await page.getByRole('button', { name: /gekookt — werk voorraad bij/i }).first().click();
  await cookedDlg.waitFor({ state: 'visible' });
  await cookedDlg.getByRole('button', { name: /uien/i }).click();
  await assertNoBlockingAxeViolations(page, 'Dark Mode — CookedPantryDrawer');
  await page.keyboard.press('Escape');
});

test('laptop-viewport (1280×768) toont geen horizontale overflow op kernroutes', async ({
  page,
}, testInfo) => {
  test.skip(testInfo.project.name !== 'desktop', 'Alleen van toepassing op desktop project');

  await page.setViewportSize({ width: 1280, height: 768 });

  for (const route of CORE_ROUTES) {
    await page.goto(route.url, { waitUntil: 'domcontentloaded' });
    await page.locator(route.readySelector).first().waitFor({ state: 'visible' });
    await page.waitForTimeout(150);

    const overflow = await page.evaluate(() => ({
      docScrollWidth: document.documentElement.scrollWidth,
      innerWidth: window.innerWidth,
    }));

    expect(
      overflow.docScrollWidth,
      `Horizontale overflow op 1280×768 (${route.url}): ${overflow.docScrollWidth} > ${overflow.innerWidth}`
    ).toBeLessThanOrEqual(overflow.innerWidth + 1);

    // Controleer op receptpagina's dat de zwevende Kookhulp-FAB op 1280×768 de rechterkolom nooit overlapt
    if (route.url.startsWith('/recept/')) {
      const fabCheck = await page.evaluate(() => {
        const fab = document.querySelector('.cook-assistant-fab')?.getBoundingClientRect();
        const mainCol = document.querySelector('.recipe-main-col')?.getBoundingClientRect();
        if (!fab || !mainCol) return null;
        return { fabLeft: Math.round(fab.left), mainRight: Math.round(mainCol.right) };
      });
      if (fabCheck) {
        expect(
          fabCheck.fabLeft,
          `Kookhulp-FAB overlapt rechterkolom op 1280×768 (${route.url}): fabLeft ${fabCheck.fabLeft} < mainRight ${fabCheck.mainRight}`
        ).toBeGreaterThanOrEqual(fabCheck.mainRight);
      }
    }
  }
});

test('A4-printkaart past op 1 enkele A4-pagina onder @media print (alle recepten én samengesteld)', async ({
  page,
}, testInfo) => {
  test.skip(testInfo.project.name !== 'desktop', 'Print-layout controle op A4 desktop-breedte');
  test.setTimeout(60_000);

  const indexRaw = fs.readFileSync(
    path.resolve(process.cwd(), 'data', 'recepten', 'index.json'),
    'utf8'
  );
  const indexJson = JSON.parse(indexRaw) as {
    recepten: Array<{ id: string; bestand: string }>;
  };

  // Verzamel automatisch alle basisrecepten én alle varianten uit data/recepten/*.json
  const variantUrls: string[] = [];
  for (const entry of indexJson.recepten) {
    const raw = fs.readFileSync(
      path.resolve(process.cwd(), 'data', 'recepten', entry.bestand),
      'utf8'
    );
    const parsed = JSON.parse(raw) as {
      varianten?: { opties?: Array<{ id: string }> };
    };
    for (const opt of parsed.varianten?.opties ?? []) {
      variantUrls.push(`/recept/${entry.id}?variant=${opt.id}`);
    }
  }

  const printCases = [
    ...indexJson.recepten.map((r) => `/recept/${r.id}`),
    ...variantUrls,
    '/recept/hutspot?erbij=omas-gehaktballen',
    '/recept/hutspot?erbij=rookworst-met-stamppotjus',
    '/recept/boeren-aardappelschotel-met-spek?erbij=honing-mosterd-glaze',
    '/recept/gebraden-varkenshaas?erbij=snelle-aardappel-roast,zoetzure-komkommersla',
    '/recept/aussie-chicken-parmy?erbij=krokante-roast-potatoes,frisse-tuinsalade',
  ];

  await page.setViewportSize({ width: 794, height: 1123 });

  for (const url of printCases) {
    await page.emulateMedia({ media: 'screen' });
    await page.goto(url, { waitUntil: 'domcontentloaded' });
    await page.locator('h1').first().waitFor({ state: 'visible' });
    await page.emulateMedia({ media: 'print' });
    await page.waitForTimeout(200);

    const metrics = await page.evaluate(() => {
      const header = document.querySelector('.site-header') as HTMLElement | null;
      const screenOnly = document.querySelector('.screen-only') as HTMLElement | null;
      const printCard = document.querySelector('.print-only-sheet .print-card') as HTMLElement | null;
      return {
        headerDisplay: header ? window.getComputedStyle(header).display : null,
        screenDisplay: screenOnly ? window.getComputedStyle(screenOnly).display : null,
        cardHeight: printCard ? Math.round(printCard.getBoundingClientRect().height) : 0,
        docScrollWidth: document.documentElement.scrollWidth,
        innerWidth: window.innerWidth,
      };
    });

    expect(metrics.headerDisplay, `Header moet verborgen zijn op print (${url})`).toBe('none');
    expect(metrics.screenDisplay, `Scherm-UI moet verborgen zijn op print (${url})`).toBe('none');
    expect(metrics.cardHeight).toBeGreaterThan(200);
    // 297mm A4 minus 2x10mm marge ≈ 277mm ≈ 1047px bij 96dpi
    expect(
      metrics.cardHeight,
      `A4-printkaart te hoog voor 1 pagina (${url}): ${metrics.cardHeight}px > 1040px`
    ).toBeLessThanOrEqual(1040);
    expect(metrics.docScrollWidth).toBeLessThanOrEqual(metrics.innerWidth + 1);
  }
});

test('strenge mobiele overflow-, header- en iOS-zoom-audit (360px & 390px) op alle recepten, varianten, sync-header en dialogs', async ({
  page,
}, testInfo) => {
  test.skip(testInfo.project.name !== 'mobile', 'Alleen van toepassing op mobile project');
  test.setTimeout(90_000);

  const indexRaw = fs.readFileSync(
    path.resolve(process.cwd(), 'data', 'recepten', 'index.json'),
    'utf8'
  );
  const indexJson = JSON.parse(indexRaw) as {
    recepten: Array<{ id: string; bestand: string }>;
  };

  const assertZeroMobileOverflow = async (contextLabel: string) => {
    const issues = await page.evaluate(() => {
      const vw = window.innerWidth;
      const problems: string[] = [];

      if (document.documentElement.scrollWidth > vw + 1) {
        problems.push(`doc scrollWidth=${document.documentElement.scrollWidth} > vw=${vw}`);
      }

      const intentionalHScroll = new Set(['category-strip', 'pantry-filter-row']);
      const insideIntentionalScroller = (el: HTMLElement): boolean => {
        let cur = el.parentElement;
        while (cur) {
          for (const cls of cur.classList) {
            if (intentionalHScroll.has(cls)) return true;
          }
          cur = cur.parentElement;
        }
        return false;
      };

      const describe = (el: HTMLElement): string => {
        const cls =
          typeof el.className === 'string'
            ? el.className.trim().split(/\s+/).filter(Boolean).slice(0, 2).join('.')
            : '';
        const text = (el.textContent ?? '').replace(/\s+/g, ' ').trim().slice(0, 36);
        return `${el.tagName.toLowerCase()}${cls ? `.${cls}` : ''} "${text}"`;
      };

      for (const node of Array.from(document.querySelectorAll('*'))) {
        if (!(node instanceof HTMLElement)) continue;
        const style = window.getComputedStyle(node);
        if (style.display === 'none' || style.visibility === 'hidden' || style.opacity === '0') {
          continue;
        }
        if (
          node.classList.contains('sr-only') ||
          node.classList.contains('skip-link') ||
          (style.clip === 'rect(0px, 0px, 0px, 0px)' && style.overflow === 'hidden')
        ) {
          continue;
        }
        if (insideIntentionalScroller(node)) continue;

        const rect = node.getBoundingClientRect();
        if (rect.width === 0 || rect.height === 0) continue;

        const isScroller = Array.from(node.classList).some((c) => intentionalHScroll.has(c));

        if (rect.right > vw + 2) {
          problems.push(`right-bleed: ${describe(node)} right=${Math.round(rect.right)} > vw=${vw}`);
        }
        if (rect.left < -2) {
          problems.push(`left-bleed: ${describe(node)} left=${Math.round(rect.left)} < 0`);
        }

        if (!isScroller && node.scrollWidth > node.clientWidth + 2 && node.clientWidth > 0) {
          const isEllipsis = style.textOverflow === 'ellipsis' && style.overflowX === 'hidden';
          if (!isEllipsis) {
            problems.push(
              `internal-overflow: ${describe(node)} scroll=${node.scrollWidth} > client=${node.clientWidth}`
            );
          }
        }

        const parent = node.parentElement;
        if (parent instanceof HTMLElement && !isScroller) {
          const pStyle = window.getComputedStyle(parent);
          const pRect = parent.getBoundingClientRect();
          if (
            pRect.width > 0 &&
            pStyle.overflowX !== 'auto' &&
            pStyle.overflowX !== 'scroll' &&
            rect.right > pRect.right + 3
          ) {
            problems.push(
              `child-bleed: ${describe(node)} right=${Math.round(rect.right)} > parent right=${Math.round(pRect.right)}`
            );
          }
        }

        // iOS Safari zoomt automatisch in bij inputs/selects kleiner dan 16px
        if (node.tagName === 'INPUT' || node.tagName === 'SELECT' || node.tagName === 'TEXTAREA') {
          const inputType = node.getAttribute('type') ?? '';
          if (inputType !== 'checkbox' && inputType !== 'radio' && inputType !== 'hidden') {
            const fontSize = parseFloat(style.fontSize);
            if (fontSize < 15.9) {
              problems.push(`ios-zoom: ${describe(node)} font-size=${fontSize.toFixed(1)}px < 16px`);
            }
          }
        }
      }

      return problems.slice(0, 10);
    });

    expect(
      issues,
      `Mobiele layout/overflow-fouten op ${contextLabel}:\n${issues.join('\n')}`
    ).toEqual([]);
  };

  // Mock Gist API zodat header-sync-indicator (groene wolk) echt zichtbaar is in de header
  await page.route('https://api.github.com/gists**', async (route) => {
    await route.fulfill({
      status: 200,
      headers: { ETag: '"etag-mobile-audit"' },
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

  for (const width of [360, 390]) {
    await page.setViewportSize({ width, height: 800 });

    await page.goto('/', { waitUntil: 'domcontentloaded' });
    await page.evaluate(() => {
      window.localStorage.setItem(
        'receptenboek:v1:sync-config',
        JSON.stringify({
          version: 1,
          gistId: 'a1b2c3d4e5f60718',
          token: 'ghp_mobile_audit_token',
          etag: null,
          lastSyncedAt: new Date().toISOString(),
          pendingPush: false,
        })
      );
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
    await page.locator('.header-sync-indicator').waitFor({ state: 'visible' });
    await assertZeroMobileOverflow(`${width}px Home met actieve sync- & boodschappen-badge`);

    // Boodschappenlijst pagina (ingeklapt én uitgeklapt) + receptkiezer op smal mobiel
    await page.goto('/boodschappen', { waitUntil: 'domcontentloaded' });
    await page.locator('h1').first().waitFor({ state: 'visible' });
    await assertZeroMobileOverflow(`${width}px /boodschappen (compact mobiel)`);
    await page.getByRole('button', { name: /^aanpassen$/i }).click();
    await assertZeroMobileOverflow(`${width}px /boodschappen (gerechten uitgeklapt)`);
    await page.getByRole('button', { name: /al op voorraad — even checken/i }).click();
    await assertZeroMobileOverflow(`${width}px /boodschappen (voorraadcheck open)`);
    await page.getByRole('button', { name: /^gerecht toevoegen$/i }).click();
    await page.getByRole('dialog', { name: /gerecht op boodschappenlijst/i }).waitFor({ state: 'visible' });
    await assertZeroMobileOverflow(`${width}px ShoppingRecipePickerDrawer`);
    await page.keyboard.press('Escape');

    // FinishShoppingDrawer + .shopping-finish-bar + CookedPantryDrawer (incl. restjes & gecombineerde CTA) op 360px/390px
    const mobileShopCheck = page
      .getByRole('region', { name: /boodschappen om te halen/i })
      .locator('input[type="checkbox"]')
      .first();
    await mobileShopCheck.check();
    await assertZeroMobileOverflow(`${width}px /boodschappen met Klaar-met-winkelen balk`);
    await page.getByRole('button', { name: /klaar met winkelen \(1\)/i }).click();
    await page.getByRole('dialog', { name: /klaar met winkelen/i }).waitFor({ state: 'visible' });
    await assertZeroMobileOverflow(`${width}px FinishShoppingDrawer`);
    await page.keyboard.press('Escape');

    await page.getByRole('button', { name: /gekookt — werk voorraad bij/i }).first().click();
    const mobileCookedDlg = page.getByRole('dialog', { name: /gekookt! wat is nu op/i });
    await mobileCookedDlg.waitFor({ state: 'visible' });
    await mobileCookedDlg.getByRole('button', { name: /uien/i }).click();
    const leftoverToggle = mobileCookedDlg.getByRole('button', { name: /iets van overgehouden/i });
    if (await leftoverToggle.isVisible()) {
      await leftoverToggle.click();
      await mobileCookedDlg.locator('.cycle-leftover-list button').first().click();
    }
    await assertZeroMobileOverflow(`${width}px CookedPantryDrawer (incl. restjes & lange CTA)`);
    await page.keyboard.press('Escape');
    await page.goto('/', { waitUntil: 'domcontentloaded' });

    // PantryDrawer + Sync-paneel + custom-add op smal mobiel
    await page.getByRole('button', { name: /^voorraad \(\d+\)/i }).click();
    const pantryDialog = page.getByRole('dialog');
    await pantryDialog.waitFor({ state: 'visible' });
    await assertZeroMobileOverflow(`${width}px PantryDrawer (Gesynct)`);
    await pantryDialog.getByRole('searchbox').fill('gerookte zalmfilet');
    await assertZeroMobileOverflow(`${width}px PantryDrawer (eigen item toevoegen)`);
    await pantryDialog.getByRole('searchbox').fill('');
    await pantryDialog.locator('.pantry-sync-btn').click();
    await assertZeroMobileOverflow(`${width}px PantrySyncPanel (gekoppeld)`);
    await page.keyboard.press('Escape');

    // Samengestelde 3-componenten maaltijd (geschaald zodat "Basis (2)" knop zichtbaar is) + modals
    await page.goto(
      '/recept/gebraden-varkenshaas?erbij=snelle-aardappel-roast,zoetzure-komkommersla',
      { waitUntil: 'domcontentloaded' }
    );
    await page.locator('h1').first().waitFor({ state: 'visible' });
    await page.getByRole('button', { name: 'Meer personen' }).click();
    await assertZeroMobileOverflow(`${width}px 3-delige maaltijd (geschaald)`);

    await page.getByRole('button', { name: /ander recept/i }).click();
    await page.getByRole('dialog', { name: /recept erbij combineren/i }).waitFor({ state: 'visible' });
    await assertZeroMobileOverflow(`${width}px AddOnPickerDrawer`);
    await page.keyboard.press('Escape');

    await page.getByRole('button', { name: /voorbeeld/i }).click();
    await page.getByRole('dialog', { name: /a4-voorbeeld/i }).waitFor({ state: 'visible' });
    await assertZeroMobileOverflow(`${width}px PrintPreviewModal`);
    await page.keyboard.press('Escape');

    // Kookassistent drawer & AI-instellingen op 360px/390px smal mobiel
    await page.getByRole('button', { name: /open kookassistent/i }).click();
    await page.getByRole('dialog', { name: /kookassistent/i }).waitFor({ state: 'visible' });
    await assertZeroMobileOverflow(`${width}px CookingAssistantDrawer`);
    await page.getByRole('button', { name: /kookassistent instellen/i }).click();
    await page.getByRole('dialog', { name: /kookassistent \(ai\)/i }).waitFor({ state: 'visible' });
    await assertZeroMobileOverflow(`${width}px AiSettingsPanel`);
    await page.keyboard.press('Escape');
  }

  // Controleer ALLE individuele recepten + alle recept-varianten op 360×800
  await page.setViewportSize({ width: 360, height: 800 });
  for (const r of indexJson.recepten) {
    await page.goto(`/recept/${r.id}`, { waitUntil: 'domcontentloaded' });
    await page.locator('h1').first().waitFor({ state: 'visible' });
    await assertZeroMobileOverflow(`360px /recept/${r.id}`);

    const raw = fs.readFileSync(
      path.resolve(process.cwd(), 'data', 'recepten', r.bestand),
      'utf8'
    );
    const parsed = JSON.parse(raw) as {
      varianten?: { opties?: Array<{ id: string }> };
    };
    for (const opt of parsed.varianten?.opties ?? []) {
      await page.goto(`/recept/${r.id}?variant=${opt.id}`, {
        waitUntil: 'domcontentloaded',
      });
      await page.locator('h1').first().waitFor({ state: 'visible' });
      await assertZeroMobileOverflow(`360px /recept/${r.id}?variant=${opt.id}`);
    }
  }

  await page.unroute('https://api.github.com/gists**');
});

test('Desktop: nul horizontaal of verticaal verspringen bij Voorraad openen, Boodschappen en filters', async ({
  page,
}, testInfo) => {
  test.skip(
    testInfo.project.name !== 'desktop',
    'Desktop scrollbar-stabiliteit test'
  );

  await page.goto('/', { waitUntil: 'networkidle' });
  await page.locator('.recipe-card').first().waitFor({ state: 'visible' });

  const measureGeometry = () =>
    page.evaluate(() => {
      const headerInner = document
        .querySelector('.site-header-inner')
        ?.getBoundingClientRect();
      const mainContent = document
        .querySelector('.main-content')
        ?.getBoundingClientRect();
      const pantryBtn = document
        .querySelector('.header-pantry-btn')
        ?.getBoundingClientRect();
      return {
        headerLeft: headerInner ? Math.round(headerInner.left * 10) / 10 : -1,
        headerWidth: headerInner ? Math.round(headerInner.width * 10) / 10 : -1,
        mainLeft: mainContent ? Math.round(mainContent.left * 10) / 10 : -1,
        pantryLeft: pantryBtn ? Math.round(pantryBtn.left * 10) / 10 : -1,
        scrollY: Math.round(window.scrollY),
      };
    });

  const baseline = await measureGeometry();
  expect(baseline.headerLeft).toBeGreaterThan(0);

  // Scroll naar beneden op het lange overzicht en open Voorraad
  await page.evaluate(() => window.scrollTo(0, 360));
  await page.waitForTimeout(50);
  const scrolledBeforeDrawer = await measureGeometry();
  expect(scrolledBeforeDrawer.scrollY).toBeGreaterThanOrEqual(300);

  await page.getByRole('button', { name: /^voorraad \(\d+\)/i }).click();
  await page.getByRole('dialog', { name: /mijn voorraadkast/i }).waitFor({
    state: 'visible',
  });
  await page.waitForTimeout(50);

  const duringPantryDrawer = await measureGeometry();
  expect(Math.abs(duringPantryDrawer.headerLeft - baseline.headerLeft)).toBeLessThanOrEqual(0.5);
  expect(Math.abs(duringPantryDrawer.headerWidth - baseline.headerWidth)).toBeLessThanOrEqual(0.5);
  expect(Math.abs(duringPantryDrawer.mainLeft - baseline.mainLeft)).toBeLessThanOrEqual(0.5);
  expect(Math.abs(duringPantryDrawer.pantryLeft - baseline.pantryLeft)).toBeLessThanOrEqual(0.5);
  expect(Math.abs(duringPantryDrawer.scrollY - scrolledBeforeDrawer.scrollY)).toBeLessThanOrEqual(2);

  // Backdrop en drawer moeten 100% rand-tot-rand aansluiten (geen ~15px scrollbar-kier)
  const drawerEdge = await page.evaluate(() => ({
    vw: window.innerWidth,
    backdropRight: Math.round(
      document.querySelector('.modal-backdrop')?.getBoundingClientRect().right ?? 0
    ),
    drawerRight: Math.round(
      document.querySelector('.drawer-panel')?.getBoundingClientRect().right ?? 0
    ),
  }));
  expect(drawerEdge.backdropRight).toBe(drawerEdge.vw);
  expect(drawerEdge.drawerRight).toBe(drawerEdge.vw);

  // Sluit Voorraad met Escape: geen verspringing en zelfde scrollpositie
  await page.keyboard.press('Escape');
  await page.getByRole('dialog').waitFor({ state: 'hidden' });
  await page.waitForTimeout(50);

  const afterPantryClose = await measureGeometry();
  expect(Math.abs(afterPantryClose.headerLeft - baseline.headerLeft)).toBeLessThanOrEqual(0.5);
  expect(Math.abs(afterPantryClose.mainLeft - baseline.mainLeft)).toBeLessThanOrEqual(0.5);
  expect(Math.abs(afterPantryClose.scrollY - scrolledBeforeDrawer.scrollY)).toBeLessThanOrEqual(2);

  // Switch naar korte lege Boodschappen-pagina (geen verticale scrollbar nodig)
  await page.getByRole('link', { name: /^boodschappen/i }).click();
  await page.getByRole('heading', { name: 'Boodschappenlijst' }).waitFor({
    state: 'visible',
  });
  await page.waitForTimeout(50);

  const onEmptyShopping = await measureGeometry();
  expect(Math.abs(onEmptyShopping.headerLeft - baseline.headerLeft)).toBeLessThanOrEqual(0.5);
  expect(Math.abs(onEmptyShopping.headerWidth - baseline.headerWidth)).toBeLessThanOrEqual(0.5);
  expect(Math.abs(onEmptyShopping.mainLeft - baseline.mainLeft)).toBeLessThanOrEqual(0.5);
  expect(Math.abs(onEmptyShopping.pantryLeft - baseline.pantryLeft)).toBeLessThanOrEqual(0.5);

  // Open & sluit Voorraad vanaf korte Boodschappen-pagina
  await page.getByRole('button', { name: /^voorraad \(\d+\)/i }).click();
  await page.getByRole('dialog', { name: /mijn voorraadkast/i }).waitFor({
    state: 'visible',
  });
  const pantryOnShopping = await measureGeometry();
  expect(Math.abs(pantryOnShopping.headerLeft - baseline.headerLeft)).toBeLessThanOrEqual(0.5);
  await page.keyboard.press('Escape');
  await page.getByRole('dialog').waitFor({ state: 'hidden' });

  // Open & sluit Gerecht-kiezer op Boodschappen
  await page.getByRole('button', { name: /gerecht toevoegen/i }).click();
  await page.getByRole('dialog', { name: /gerecht op boodschappenlijst/i }).waitFor({
    state: 'visible',
  });
  const pickerOnShopping = await measureGeometry();
  expect(Math.abs(pickerOnShopping.headerLeft - baseline.headerLeft)).toBeLessThanOrEqual(0.5);
  await page.keyboard.press('Escape');
  await page.getByRole('dialog').waitFor({ state: 'hidden' });

  // Terug naar Home en zoek op 0 resultaten (korte pagina) -> nog steeds 0px shift
  await page.getByRole('link', { name: /receptenboek/i }).click();
  await page.locator('.recipe-card').first().waitFor({ state: 'visible' });
  await page.getByRole('searchbox').fill('zzzzzzonbestaand');
  await page.getByRole('heading', { name: /geen recepten voor deze selectie/i }).waitFor({
    state: 'visible',
  });

  const onEmptySearch = await measureGeometry();
  expect(Math.abs(onEmptySearch.headerLeft - baseline.headerLeft)).toBeLessThanOrEqual(0.5);
  expect(Math.abs(onEmptySearch.mainLeft - baseline.mainLeft)).toBeLessThanOrEqual(0.5);

  // Ook een gecentreerde modal (A4-voorbeeld) moet 100% rand-tot-rand dimmen zonder 0px shift te verliezen
  await page.goto('/recept/hutspot', { waitUntil: 'networkidle' });
  await page.locator('h1').first().waitFor({ state: 'visible' });
  await page.getByRole('button', { name: /voorbeeld/i }).click();
  await page.getByRole('dialog', { name: /a4-voorbeeld/i }).waitFor({ state: 'visible' });
  const modalCheck = await page.evaluate(() => ({
    vw: window.innerWidth,
    backdropRight: Math.round(
      document.querySelector('.modal-backdrop')?.getBoundingClientRect().right ?? 0
    ),
    headerLeft: Math.round(
      (document.querySelector('.site-header-inner')?.getBoundingClientRect().left ?? -1) * 10
    ) / 10,
  }));
  expect(modalCheck.backdropRight).toBe(modalCheck.vw);
  expect(Math.abs(modalCheck.headerLeft - baseline.headerLeft)).toBeLessThanOrEqual(0.5);
  await page.keyboard.press('Escape');

  // PWA manifest scope-hygiëne
  const manifestRes = await page.request.get('/manifest.webmanifest');
  expect(manifestRes.ok()).toBe(true);
  const manifest = (await manifestRes.json()) as {
    id?: string;
    start_url?: string;
    scope?: string;
    display?: string;
  };
  expect(manifest.id).toBe('./');
  expect(manifest.start_url).toBe('./');
  expect(manifest.scope).toBe('./');
  expect(manifest.display).toBe('standalone');
});
