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
  { url: '/', readySelector: '.category-tile' },
  { url: '/?tab=keukens', readySelector: '.category-tile' },
  { url: '/?cat=Eenpansgerechten', readySelector: '.editorial-recipe-row' },
  { url: '/?keuken=Mexicaans', readySelector: '.editorial-recipe-row' },
  { url: '/?cat=Vis+%26+Zeevruchten', readySelector: '.category-empty-state' },
  { url: '/?weergave=alle', readySelector: '.editorial-recipe-row' },
  { url: '/boodschappen', readySelector: 'h1' },
  { url: '/voorraad', readySelector: 'h1' },
  { url: '/recept/hutspot', readySelector: 'h1' },
  { url: '/recept/hutspot?erbij=omas-gehaktballen', readySelector: 'h1' },
  { url: '/recept/hutspot?erbij=omas-gehaktballen&bereiding=apart', readySelector: 'h1' },
  { url: '/recept/gebraden-varkenshaas?erbij=snelle-aardappel-roast,zoetzure-komkommersla', readySelector: 'h1' },
  { url: '/recept/beenham-honing-mosterd-glaze', readySelector: 'h1' },
  { url: '/recept/omas-gehaktballen', readySelector: 'h1' },
  { url: '/recept/sticky-korean-beef-noodles', readySelector: 'h1' },
  { url: '/recept/sloppy-joes', readySelector: 'h1' },
  { url: '/recept/sloppy-joes?variant=smoky-bbq', readySelector: 'h1' },
  { url: '/recept/klassieke-hollandse-kippensoep?variant=gebonden-kerrie', readySelector: 'h1' },
];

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
    await page.waitForTimeout(240);
    return;
  }

  const settingsBtn = page.locator('.header-settings-btn');
  if (await settingsBtn.isVisible()) {
    await settingsBtn.click();
    const dlg = page.getByRole('dialog', { name: /instellingen/i });
    await dlg.waitFor({ state: 'visible' });
    await dlg.getByRole('switch', { name: /donkere modus schakelen/i }).click();
    await page.keyboard.press('Escape');
    await dlg.waitFor({ state: 'hidden' });
    await page.waitForTimeout(240);
    return;
  }

  await page.evaluate((theme) => {
    document.documentElement.dataset.theme = theme;
    window.localStorage.setItem('receptenboek:v1:theme', theme);
  }, target);
  await page.waitForTimeout(240);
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
    await page.waitForTimeout(180);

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
  test.setTimeout(120_000);
  for (const route of CORE_ROUTES) {
    await page.goto(route.url, { waitUntil: 'domcontentloaded' });
    await page.locator(route.readySelector).first().waitFor({ state: 'visible' });
    await page.waitForTimeout(150);
    await assertNoBlockingAxeViolations(page, route.url);
  }

  // Filter-sheet op Home
  await page.goto('/', { waitUntil: 'domcontentloaded' });
  await page.getByRole('button', { name: /^filter/i }).click();
  await page.getByRole('dialog', { name: /filter & sorteer/i }).waitFor({ state: 'visible' });
  await assertNoBlockingAxeViolations(page, 'RecipeFilterDrawer');
  await page.keyboard.press('Escape');

  // Kookcoach drawer op Home (setup + gevulde receptkaart & details in Light & Dark Mode)
  await page.getByRole('button', { name: /kookcoach/i }).click();
  await page.getByRole('dialog', { name: /kookcoach/i }).waitFor({ state: 'visible' });
  await assertNoBlockingAxeViolations(page, 'Light Mode — RecipeCoachDrawer (setup)');
  await page.keyboard.press('Escape');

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
                  reply: 'Klaar! Hier is het recept.',
                  quickReplies: ['Iets pittiger'],
                  newRecipe: {
                    id: 'axe-zalm-citroen',
                    titel: 'Gebakken Zalm met Citroen',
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
                            name: 'zalmfilet',
                            note: null,
                            scalable: true,
                            inVoorraad: false,
                          },
                        ],
                      },
                      {
                        afdeling: 'Kruidenierswaren',
                        items: [
                          {
                            amount: null,
                            unit: null,
                            name: 'Zwarte peper',
                            note: 'naar smaak',
                            scalable: false,
                            inVoorraad: true,
                          },
                        ],
                      },
                    ],
                    keukengerei: ['Koekenpan'],
                    miseEnPlace: ['Dep de zalm droog.'],
                    bereidingswijze: [
                      {
                        stap: 1,
                        titel: 'Bakken',
                        tekst: 'Bak de zalm op de huidkant krokant.',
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
  await page.evaluate(() => {
    window.localStorage.setItem(
      'receptenboek:v1:ai-config',
      JSON.stringify({ version: 1, geminiApiKey: 'AIzaCoachAxeKey', model: 'gemini-helium' })
    );
  });
  await page.reload({ waitUntil: 'domcontentloaded' });
  await page.getByRole('button', { name: /kookcoach/i }).click();
  const axeCoachDlg = page.getByRole('dialog', { name: /kookcoach/i });
  await axeCoachDlg.waitFor({ state: 'visible' });
  await axeCoachDlg.locator('#recipe-coach-input').fill('Geef zalmrecept');
  await axeCoachDlg.getByRole('button', { name: /verstuur bericht/i }).click();
  await axeCoachDlg.getByRole('button', { name: /voeg toe aan receptenboek/i }).waitFor({ state: 'visible' });
  await axeCoachDlg.locator('.coach-recipe-details-summary').click();
  await assertNoBlockingAxeViolations(page, 'Light Mode — RecipeCoachDrawer met receptkaart & details');
  await page.keyboard.press('Escape');

  await switchTheme(page, 'dark');
  await page.getByRole('button', { name: /kookcoach/i }).click();
  await axeCoachDlg.waitFor({ state: 'visible' });
  await assertNoBlockingAxeViolations(page, 'Dark Mode — RecipeCoachDrawer met receptkaart & details');
  await page.keyboard.press('Escape');
  await switchTheme(page, 'light');
  await page.unroute('https://generativelanguage.googleapis.com/v1/interactions');
  await page.evaluate(() => {
    window.localStorage.removeItem('receptenboek:v1:ai-config');
    window.sessionStorage.clear();
  });

  // Instellingen (Sync + AI) via tandwiel
  await page.locator('.header-settings-btn').click();
  const settingsDialog = page.getByRole('dialog', { name: /instellingen/i });
  await settingsDialog.waitFor({ state: 'visible' });
  await assertNoBlockingAxeViolations(page, 'Instellingen — Gist-sync');
  await settingsDialog.getByRole('tab', { name: /kookassistent/i }).click();
  await assertNoBlockingAxeViolations(page, 'Instellingen — AiSettingsPanel');
  await page.keyboard.press('Escape');

  // Samengestelde pagina met afgevinkte items & dialogs
  await page.goto('/recept/hutspot?erbij=omas-gehaktballen', { waitUntil: 'domcontentloaded' });
  await page.locator('h1').waitFor({ state: 'visible' });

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
  await assertNoBlockingAxeViolations(page, 'Samengesteld gerecht met afgevinkte items');

  // Gecombineerde tijdlijn + hybride Vooraf-split + Eettijd 18:30 in Light & Dark Mode
  await page.goto(
    '/recept/gebraden-varkenshaas?erbij=snelle-aardappel-roast,zoetzure-komkommersla',
    { waitUntil: 'domcontentloaded' }
  );
  await page.locator('h1').first().waitFor({ state: 'visible' });
  await openRecipeTabIfMobile(page, 'bereiding');
  await page.locator('#target-serve-time').fill('18:30');
  await page.locator('#target-serve-time').blur();
  await assertNoBlockingAxeViolations(
    page,
    'Light Mode — Gecombineerde tijdlijn + hybride Vooraf + eettijd 18:30'
  );
  await switchTheme(page, 'dark');
  await assertNoBlockingAxeViolations(
    page,
    'Dark Mode — Gecombineerde tijdlijn + hybride Vooraf + eettijd 18:30'
  );
  await switchTheme(page, 'light');
  await page.goto('/recept/hutspot?erbij=omas-gehaktballen', { waitUntil: 'domcontentloaded' });
  await page.locator('h1').first().waitFor({ state: 'visible' });

  // Voorraad aanpassen direct vanaf recept (⋯ menu -> Dit recept filter)
  await page.getByRole('button', { name: /meer acties voor dit recept/i }).click();
  await page.getByRole('menuitem', { name: /voorraad aanpassen/i }).click();
  const pantryDialog = page.getByRole('dialog', { name: /voorraadkast/i });
  await pantryDialog.waitFor({ state: 'visible' });
  await assertNoBlockingAxeViolations(page, 'Voorraadkast-drawer (Dit recept filter)');
  await page.keyboard.press('Escape');

  // "+ Kies erbij" drawer
  await page.getByRole('button', { name: /\+ kies erbij/i }).click();
  await page.getByRole('dialog', { name: /recept erbij combineren/i }).waitFor({ state: 'visible' });
  await assertNoBlockingAxeViolations(page, 'AddOnPickerDrawer');
  await page.keyboard.press('Escape');

  // Live A4-voorbeeld modal (via ⋯ menu)
  await page.getByRole('button', { name: /meer acties voor dit recept/i }).click();
  await page.getByRole('menuitem', { name: /a4-voorbeeld/i }).click();
  await page.getByRole('dialog', { name: /a4-voorbeeld/i }).waitFor({ state: 'visible' });
  await assertNoBlockingAxeViolations(page, 'Live A4-voorbeeld modal (samengesteld)');
  await page.keyboard.press('Escape');

  // Categorie & wereldkeuken drawer (Light Mode)
  await page.getByRole('button', { name: /meer acties voor dit recept/i }).click();
  await page.getByRole('menuitem', { name: /categorie & wereldkeuken/i }).click();
  await page.getByRole('dialog', { name: /categorie & wereldkeuken/i }).waitFor({ state: 'visible' });
  await assertNoBlockingAxeViolations(page, 'Light Mode — RecipeCategoryDrawer');
  await page.keyboard.press('Escape');

  // AI-Kookassistent drawer (met pending & genegeerde voorstelkaart + inline Toon origineel) in Light & Dark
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
      JSON.stringify({ version: 1, geminiApiKey: 'AIzaAxeTestKey', model: 'gemini-helium' })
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
                  minutenVoorServeren: 30,
                },
                {
                  stap: 2,
                  titel: 'Smeuïg stampen',
                  tekst: 'Giet af, bewaar wat kookvocht en stamp smeuïg met extra roomboter en warme melk.',
                  minutenVoorServeren: 10,
                },
                {
                  stap: 3,
                  titel: 'Op smaak brengen',
                  tekst: 'Proef en breng op smaak met zout, zwarte peper en vers geraspte nootmuskaat.',
                  minutenVoorServeren: 0,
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
  await openRecipeTabIfMobile(page, 'bereiding');
  await page.locator('.editorial-step--modified').first().getByRole('button', { name: /toon origineel/i }).click();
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

  await switchTheme(page, 'dark');
  await assertNoBlockingAxeViolations(page, 'Dark Mode — Aangepast recept met inline Toon origineel');
  await page.getByRole('button', { name: /open kookassistent/i }).click();
  await axeAssistantDlg.waitFor({ state: 'visible' });
  await assertNoBlockingAxeViolations(page, 'Dark Mode — CookingAssistantDrawer met voorstelkaart');
  await page.keyboard.press('Escape');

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
  await assertNoBlockingAxeViolations(page, 'SyncPairingModal (Dark Mode)');
  await page.keyboard.press('Escape');

  // Dark Mode Home (met pins), Voorraad-pagina, Instellingen, Receptdetail & Boodschappen
  await page.getByRole('button', { name: /stamppot/i }).click();
  await page.getByRole('button', { name: /zet klassieke smeuïge hutspot vast/i }).click();
  await assertNoBlockingAxeViolations(page, 'Dark Mode — HomePage met gepind recept');

  await page.goto('/voorraad', { waitUntil: 'domcontentloaded' });
  await page.locator('h1').waitFor({ state: 'visible' });
  await assertNoBlockingAxeViolations(page, 'Dark Mode — Voorraad-pagina');

  await page.locator('.header-settings-btn').click();
  await settingsDialog.waitFor({ state: 'visible' });
  await assertNoBlockingAxeViolations(page, 'Dark Mode — Instellingen');
  await page.keyboard.press('Escape');

  await page.goto('/recept/sloppy-joes?variant=smoky-bbq', { waitUntil: 'domcontentloaded' });
  await page.locator('h1').waitFor({ state: 'visible' });
  await assertNoBlockingAxeViolations(page, 'Dark Mode — Recept-varianten (Sloppy Joes Smoky BBQ)');

  await page.getByRole('button', { name: /meer acties voor dit recept/i }).click();
  await page.getByRole('menuitem', { name: /categorie & wereldkeuken/i }).click();
  await page.getByRole('dialog', { name: /categorie & wereldkeuken/i }).waitFor({ state: 'visible' });
  await assertNoBlockingAxeViolations(page, 'Dark Mode — RecipeCategoryDrawer');
  await page.keyboard.press('Escape');

  // Gevulde Boodschappenlijst (Dark & Light) + FinishShoppingDrawer + CookedPantryDrawer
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

  await switchTheme(page, 'light');
  await assertNoBlockingAxeViolations(page, 'Light Mode — Boodschappenlijst (gevuld + voorraadcheck)');

  await page.getByRole('button', { name: /^gerecht$/i }).click();
  await page.getByRole('dialog', { name: /gerecht op boodschappenlijst/i }).waitFor({ state: 'visible' });
  await assertNoBlockingAxeViolations(page, 'ShoppingRecipePickerDrawer');
  await page.keyboard.press('Escape');

  await page.locator('.shopping-checklist-col input[type="checkbox"]').first().check();
  await page.getByRole('button', { name: /klaar met winkelen · zet 1 op voorraad/i }).click();
  await page.getByRole('dialog', { name: /klaar met winkelen/i }).waitFor({ state: 'visible' });
  await assertNoBlockingAxeViolations(page, 'Light Mode — FinishShoppingDrawer');
  await page.keyboard.press('Escape');

  const dishesToggle = page.locator('.shopping-dishes-toggle-link');
  if (await dishesToggle.isVisible()) {
    await dishesToggle.click();
  }
  await page.getByRole('button', { name: /gekookt — werk voorraad bij/i }).first().click();
  const cookedDlg = page.getByRole('dialog', { name: /gekookt! wat is nu op/i });
  await cookedDlg.waitFor({ state: 'visible' });
  await cookedDlg.getByRole('button', { name: /uien/i }).click();
  await assertNoBlockingAxeViolations(page, 'Light Mode — CookedPantryDrawer');
  await page.keyboard.press('Escape');

  await switchTheme(page, 'dark');
  await page.getByRole('button', { name: /klaar met winkelen · zet 1 op voorraad/i }).click();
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
        const stepsCol = document.querySelector('.recipe-steps-col')?.getBoundingClientRect();
        if (!fab || !stepsCol) return null;
        return { fabLeft: Math.round(fab.left), stepsRight: Math.round(stepsCol.right) };
      });
      if (fabCheck) {
        expect(
          fabCheck.fabLeft,
          `Kookhulp-FAB overlapt rechterkolom op 1280×768 (${route.url}): fabLeft ${fabCheck.fabLeft} < stepsRight ${fabCheck.stepsRight}`
        ).toBeGreaterThanOrEqual(fabCheck.stepsRight);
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
    '/recept/hutspot?erbij=omas-gehaktballen&bereiding=apart',
    '/recept/hutspot?erbij=rookworst-met-stamppotjus',
    '/recept/boeren-aardappelschotel-met-spek?erbij=beenham-honing-mosterd-glaze',
    '/recept/beenham-honing-mosterd-glaze?erbij=snelle-aardappel-roast,zoetzure-komkommersla',
    '/recept/gebraden-varkenshaas?erbij=snelle-aardappel-roast,zoetzure-komkommersla',
    '/recept/gebraden-varkenshaas?erbij=snelle-aardappel-roast,zoetzure-komkommersla&bereiding=apart',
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
    expect(
      metrics.cardHeight,
      `A4-printkaart te hoog voor 1 pagina (${url}): ${metrics.cardHeight}px > 1040px`
    ).toBeLessThanOrEqual(1040);
    expect(metrics.docScrollWidth).toBeLessThanOrEqual(metrics.innerWidth + 1);
  }
});

test('strenge mobiele overflow-, header- en iOS-zoom-audit (360px & 390px) zonder horizontale scrollbars op alle recepten, varianten en dialogs', async ({
  page,
}, testInfo) => {
  test.skip(testInfo.project.name !== 'mobile', 'Alleen van toepassing op mobile project');
  test.setTimeout(120_000);

  const indexRaw = fs.readFileSync(
    path.resolve(process.cwd(), 'data', 'recepten', 'index.json'),
    'utf8'
  );
  const indexJson = JSON.parse(indexRaw) as {
    recepten: Array<{ id: string; bestand: string }>;
  };

  // NUL toegestane horizontale scrollbars in de hele app (conform minimalisme-doel)!
  const assertZeroMobileOverflow = async (contextLabel: string) => {
    const issues = await page.evaluate(() => {
      const vw = window.innerWidth;
      const problems: string[] = [];

      if (document.documentElement.scrollWidth > vw + 1) {
        problems.push(`doc scrollWidth=${document.documentElement.scrollWidth} > vw=${vw}`);
      }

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

        const rect = node.getBoundingClientRect();
        if (rect.width === 0 || rect.height === 0) continue;

        if (rect.right > vw + 2) {
          problems.push(`right-bleed: ${describe(node)} right=${Math.round(rect.right)} > vw=${vw}`);
        }
        if (rect.left < -2) {
          problems.push(`left-bleed: ${describe(node)} left=${Math.round(rect.left)} < 0`);
        }

        if (node.scrollWidth > node.clientWidth + 2 && node.clientWidth > 0) {
          const isEllipsis = style.textOverflow === 'ellipsis' && style.overflowX === 'hidden';
          const isPreviewStage = node.classList.contains('preview-dialog-body');
          if (!isEllipsis && !isPreviewStage) {
            problems.push(
              `internal-overflow: ${describe(node)} scroll=${node.scrollWidth} > client=${node.clientWidth}`
            );
          }
        }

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
    await page.locator('.category-tile').first().waitFor({ state: 'visible' });
    await page.locator('.header-sync-dot').waitFor({ state: 'visible' });
    await assertZeroMobileOverflow(`${width}px Home met actieve sync & boodschappen`);

    // Wereldkeukens tab + lege categorie + geopende categorie op smalle mobiel
    await page.getByRole('tab', { name: /wereldkeukens/i }).click();
    await assertZeroMobileOverflow(`${width}px Home Wereldkeukens tab`);
    await page.getByRole('tab', { name: /gerechten/i }).click();
    await page.getByRole('button', { name: /vis & zeevruchten/i }).click();
    await page.locator('.category-empty-state').waitFor({ state: 'visible' });
    await assertZeroMobileOverflow(`${width}px Home lege categorie empty state`);
    await page.getByRole('button', { name: /alle categorieën/i }).click();

    await page.getByRole('button', { name: /eenpansgerechten/i }).click();
    await page.locator('.editorial-recipe-row').first().waitFor({ state: 'visible' });
    await assertZeroMobileOverflow(`${width}px Home met geopende categorie`);
    await page.getByRole('button', { name: /alle categorieën/i }).click();

    // Filter-sheet
    await page.getByRole('button', { name: /^filter/i }).click();
    await page.getByRole('dialog', { name: /filter & sorteer/i }).waitFor({ state: 'visible' });
    await assertZeroMobileOverflow(`${width}px RecipeFilterDrawer`);
    await page.keyboard.press('Escape');

    // Kookcoach drawer vanaf Home
    await page.getByRole('button', { name: /kookcoach/i }).click();
    await page.getByRole('dialog', { name: /kookcoach/i }).waitFor({ state: 'visible' });
    await assertZeroMobileOverflow(`${width}px RecipeCoachDrawer`);
    await page.keyboard.press('Escape');

    // /voorraad pagina (inclusief eigen item toevoegen)
    await page.goto('/voorraad', { waitUntil: 'domcontentloaded' });
    await page.locator('h1').first().waitFor({ state: 'visible' });
    await assertZeroMobileOverflow(`${width}px /voorraad`);
    await page.getByRole('searchbox').fill('gerookte zalmfilet');
    await assertZeroMobileOverflow(`${width}px /voorraad (eigen item toevoegen)`);
    await page.getByRole('searchbox').fill('');

    // Instellingen (Sync + AI)
    await page.locator('.header-settings-btn').click();
    await page.getByRole('dialog', { name: /instellingen/i }).waitFor({ state: 'visible' });
    await assertZeroMobileOverflow(`${width}px Instellingen (Gist-sync)`);
    await page.getByRole('tab', { name: /kookassistent/i }).click();
    await assertZeroMobileOverflow(`${width}px Instellingen (AiSettingsPanel)`);
    await page.keyboard.press('Escape');

    // /boodschappen (compact mobiel, gerechten open, voorraadcheck, pickers & drawers)
    await page.goto('/boodschappen', { waitUntil: 'domcontentloaded' });
    await page.locator('h1').first().waitFor({ state: 'visible' });
    await assertZeroMobileOverflow(`${width}px /boodschappen (compact mobiel)`);
    await page.locator('.shopping-dishes-toggle-link').click();
    await assertZeroMobileOverflow(`${width}px /boodschappen (gerechten uitgeklapt)`);
    await page.getByRole('button', { name: /al op voorraad — even checken/i }).click();
    await assertZeroMobileOverflow(`${width}px /boodschappen (voorraadcheck open)`);
    await page.getByRole('button', { name: /^gerecht$/i }).click();
    await page.getByRole('dialog', { name: /gerecht op boodschappenlijst/i }).waitFor({ state: 'visible' });
    await assertZeroMobileOverflow(`${width}px ShoppingRecipePickerDrawer`);
    await page.keyboard.press('Escape');

    await page.locator('.shopping-checklist-col input[type="checkbox"]').first().check();
    await assertZeroMobileOverflow(`${width}px /boodschappen met zwevende Klaar-met-winkelen balk`);
    await page.getByRole('button', { name: /klaar met winkelen · zet 1 op voorraad/i }).click();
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
    await assertZeroMobileOverflow(`${width}px CookedPantryDrawer`);
    await page.keyboard.press('Escape');

    // Samengestelde 3-componenten maaltijd (geschaald) + modals + Kookassistent
    await page.goto(
      '/recept/gebraden-varkenshaas?erbij=snelle-aardappel-roast,zoetzure-komkommersla',
      { waitUntil: 'domcontentloaded' }
    );
    await page.locator('h1').first().waitFor({ state: 'visible' });
    await page.getByRole('button', { name: 'Meer personen' }).click();
    await assertZeroMobileOverflow(`${width}px 3-delige maaltijd (Ingrediënten tab)`);
    await openRecipeTabIfMobile(page, 'bereiding');
    await page.locator('#target-serve-time').fill('18:30');
    await page.locator('#target-serve-time').blur();
    await assertZeroMobileOverflow(`${width}px 3-delige maaltijd (Bereiding tab + eettijd)`);

    // Controleer topbar met zichtbare "Pin bijwerken" knop op 360px & 390px
    await page.goto('/recept/hutspot?erbij=omas-gehaktballen', { waitUntil: 'domcontentloaded' });
    await page.locator('h1').first().waitFor({ state: 'visible' });
    const pinBtn = page.getByRole('button', { name: /^vastzetten$/i });
    if (await pinBtn.isVisible()) {
      await pinBtn.click();
    }
    await page.goto('/recept/hutspot?erbij=rookworst-met-stamppotjus', {
      waitUntil: 'domcontentloaded',
    });
    await page.getByRole('button', { name: /pin bijwerken/i }).waitFor({ state: 'visible' });
    await assertZeroMobileOverflow(`${width}px recept topbar met zichtbare Pin bijwerken`);
    await page.goto(
      '/recept/gebraden-varkenshaas?erbij=snelle-aardappel-roast,zoetzure-komkommersla',
      { waitUntil: 'domcontentloaded' }
    );
    await page.locator('h1').first().waitFor({ state: 'visible' });

    await page.getByRole('button', { name: /\+ kies erbij/i }).click();
    await page.getByRole('dialog', { name: /recept erbij combineren/i }).waitFor({ state: 'visible' });
    await assertZeroMobileOverflow(`${width}px AddOnPickerDrawer`);
    await page.keyboard.press('Escape');

    await page.getByRole('button', { name: /meer acties voor dit recept/i }).click();
    await page.getByRole('menuitem', { name: /a4-voorbeeld/i }).click();
    await page.getByRole('dialog', { name: /a4-voorbeeld/i }).waitFor({ state: 'visible' });
    await assertZeroMobileOverflow(`${width}px PrintPreviewModal`);
    await page.keyboard.press('Escape');

    await page.getByRole('button', { name: /meer acties voor dit recept/i }).click();
    await page.getByRole('menuitem', { name: /categorie & wereldkeuken/i }).click();
    await page.getByRole('dialog', { name: /categorie & wereldkeuken/i }).waitFor({ state: 'visible' });
    await assertZeroMobileOverflow(`${width}px RecipeCategoryDrawer`);
    await page.keyboard.press('Escape');

    await page.getByRole('button', { name: /open kookassistent/i }).click();
    await page.getByRole('dialog', { name: /kookassistent/i }).waitFor({ state: 'visible' });
    await assertZeroMobileOverflow(`${width}px CookingAssistantDrawer`);
    await page.keyboard.press('Escape');
  }

  // Controleer ALLE 41 recepten + alle recept-varianten op 360×800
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

test('Desktop: nul horizontaal of verticaal verspringen bij tabs (Recepten, Boodschappen, Voorraad), Instellingen en filters', async ({
  page,
}, testInfo) => {
  test.skip(testInfo.project.name !== 'desktop', 'Desktop scrollbar-stabiliteit test');

  await page.goto('/', { waitUntil: 'networkidle' });
  await page.locator('.category-tile').first().waitFor({ state: 'visible' });

  const measureGeometry = () =>
    page.evaluate(() => {
      const headerInner = document.querySelector('.site-header-inner')?.getBoundingClientRect();
      const mainContent = document.querySelector('.main-content')?.getBoundingClientRect();
      const settingsBtn = document.querySelector('.header-settings-btn')?.getBoundingClientRect();
      return {
        headerLeft: headerInner ? Math.round(headerInner.left * 10) / 10 : -1,
        headerWidth: headerInner ? Math.round(headerInner.width * 10) / 10 : -1,
        mainLeft: mainContent ? Math.round(mainContent.left * 10) / 10 : -1,
        settingsLeft: settingsBtn ? Math.round(settingsBtn.left * 10) / 10 : -1,
        scrollY: Math.round(window.scrollY),
      };
    });

  const baseline = await measureGeometry();
  expect(baseline.headerLeft).toBeGreaterThan(0);

  // Scroll op Home (open Alle recepten voor scrollhoogte) en open Instellingen-drawer -> 0px shift
  await page.getByRole('button', { name: /^alle recepten$/i }).click();
  await page.locator('.editorial-recipe-row').first().waitFor({ state: 'visible' });
  await page.evaluate(() => window.scrollTo(0, 80));
  await page.waitForTimeout(50);
  const scrolledBeforeDrawer = await measureGeometry();
  expect(scrolledBeforeDrawer.scrollY).toBeGreaterThanOrEqual(40);

  await page.locator('.header-settings-btn').click();
  await page.getByRole('dialog', { name: /instellingen/i }).waitFor({ state: 'visible' });
  await page.waitForTimeout(50);

  const duringSettings = await measureGeometry();
  expect(Math.abs(duringSettings.headerLeft - baseline.headerLeft)).toBeLessThanOrEqual(0.5);
  expect(Math.abs(duringSettings.headerWidth - baseline.headerWidth)).toBeLessThanOrEqual(0.5);
  expect(Math.abs(duringSettings.mainLeft - baseline.mainLeft)).toBeLessThanOrEqual(0.5);
  expect(Math.abs(duringSettings.settingsLeft - baseline.settingsLeft)).toBeLessThanOrEqual(0.5);
  expect(Math.abs(duringSettings.scrollY - scrolledBeforeDrawer.scrollY)).toBeLessThanOrEqual(2);

  await page.keyboard.press('Escape');
  await page.getByRole('dialog').waitFor({ state: 'hidden' });

  // Switch naar /boodschappen (korte lege pagina) -> 0px shift
  await page.getByRole('link', { name: /^boodschappen/i }).click();
  await page.getByRole('heading', { name: 'Boodschappen' }).waitFor({ state: 'visible' });
  const onEmptyShopping = await measureGeometry();
  expect(Math.abs(onEmptyShopping.headerLeft - baseline.headerLeft)).toBeLessThanOrEqual(0.5);
  expect(Math.abs(onEmptyShopping.mainLeft - baseline.mainLeft)).toBeLessThanOrEqual(0.5);
  expect(Math.abs(onEmptyShopping.settingsLeft - baseline.settingsLeft)).toBeLessThanOrEqual(0.5);

  // Switch naar /voorraad -> 0px shift
  await page.getByRole('link', { name: /^voorraad$/i }).click();
  await page.getByRole('heading', { name: 'Voorraad' }).waitFor({ state: 'visible' });
  const onPantry = await measureGeometry();
  expect(Math.abs(onPantry.headerLeft - baseline.headerLeft)).toBeLessThanOrEqual(0.5);
  expect(Math.abs(onPantry.mainLeft - baseline.mainLeft)).toBeLessThanOrEqual(0.5);

  // Terug naar Home + 0 resultaten zoekopdracht -> 0px shift
  await page.getByRole('link', { name: /^recepten$/i }).click();
  await page.locator('.category-tile').first().waitFor({ state: 'visible' });
  await page.getByRole('searchbox').fill('zzzzzzonbestaand');
  await page.getByRole('heading', { name: /geen recepten gevonden/i }).waitFor({ state: 'visible' });
  const onEmptySearch = await measureGeometry();
  expect(Math.abs(onEmptySearch.headerLeft - baseline.headerLeft)).toBeLessThanOrEqual(0.5);
  expect(Math.abs(onEmptySearch.mainLeft - baseline.mainLeft)).toBeLessThanOrEqual(0.5);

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

test('Mobiel: native app-shell scrollt in #main-content terwijl bottom-nav rotsvast blijft (0px bounce)', async ({
  page,
}, testInfo) => {
  test.skip(testInfo.project.name !== 'mobile', 'Alleen van toepassing op mobile project');

  const mobileScrollRoutes = ['/?weergave=alle', '/voorraad', '/boodschappen'];
  for (const url of mobileScrollRoutes) {
    await page.goto(url, { waitUntil: 'domcontentloaded' });
    await page.locator('.bottom-nav').waitFor({ state: 'visible' });
    await page.waitForTimeout(120);

    const before = await page.evaluate(() => {
      const nav = document.querySelector('.bottom-nav')!.getBoundingClientRect();
      const main = document.getElementById('main-content')!;
      return {
        navTop: nav.top,
        navBottom: nav.bottom,
        mainScrollHeight: main.scrollHeight,
        mainClientHeight: main.clientHeight,
        windowScrollY: window.scrollY,
      };
    });

    if (before.mainScrollHeight > before.mainClientHeight + 10) {
      await page.evaluate(() => {
        const main = document.getElementById('main-content')!;
        main.scrollTo({ top: main.scrollHeight, behavior: 'instant' as ScrollBehavior });
      });
      await page.waitForTimeout(80);

      const atBottom = await page.evaluate(() => {
        const nav = document.querySelector('.bottom-nav')!.getBoundingClientRect();
        const main = document.getElementById('main-content')!;
        return {
          navTop: nav.top,
          navBottom: nav.bottom,
          mainScrollTop: main.scrollTop,
          windowScrollY: window.scrollY,
        };
      });

      expect(atBottom.mainScrollTop).toBeGreaterThan(20);
      expect(atBottom.windowScrollY).toBe(0);
      expect(Math.abs(atBottom.navTop - before.navTop)).toBeLessThanOrEqual(0.5);
      expect(Math.abs(atBottom.navBottom - before.navBottom)).toBeLessThanOrEqual(0.5);

      await page.evaluate(() => {
        const main = document.getElementById('main-content')!;
        main.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior });
      });
      await page.waitForTimeout(80);
      const backAtTop = await page.evaluate(() => {
        const nav = document.querySelector('.bottom-nav')!.getBoundingClientRect();
        return { navTop: nav.top, navBottom: nav.bottom };
      });
      expect(Math.abs(backAtTop.navTop - before.navTop)).toBeLessThanOrEqual(0.5);
      expect(Math.abs(backAtTop.navBottom - before.navBottom)).toBeLessThanOrEqual(0.5);
    }
  }

  // Controleer op mobiele receptpagina dat sticky .recipe-mobile-tabs strak op y = main.top afdicht (nul tekst-doorlek)
  await page.goto('/recept/hutspot?erbij=omas-gehaktballen', { waitUntil: 'domcontentloaded' });
  await page.locator('#recipe-tab-bereiding').waitFor({ state: 'visible' });
  await page.evaluate(() => {
    const main = document.getElementById('main-content')!;
    main.scrollTo({ top: 600, behavior: 'instant' as ScrollBehavior });
  });
  await page.waitForTimeout(80);
  const stickyMetrics = await page.evaluate(() => {
    const mainRect = document.getElementById('main-content')!.getBoundingClientRect();
    const tabsRect = document.querySelector('.recipe-mobile-tabs')!.getBoundingClientRect();
    return {
      mainTop: Math.round(mainRect.top * 10) / 10,
      tabsTop: Math.round(tabsRect.top * 10) / 10,
    };
  });
  expect(
    stickyMetrics.tabsTop,
    `Sticky .recipe-mobile-tabs laat een kier boven zich open: tabsTop=${stickyMetrics.tabsTop} > mainTop=${stickyMetrics.mainTop}`
  ).toBeLessThanOrEqual(stickyMetrics.mainTop + 0.5);
});

test('Mobiel: visualViewport toetsenbord-verankering houdt Kookhulp & Kookcoach header en invoer binnen zichtbare viewport', async ({
  page,
}, testInfo) => {
  test.skip(testInfo.project.name !== 'mobile', 'Alleen van toepassing op mobile project');

  await page.goto('/recept/hutspot', { waitUntil: 'domcontentloaded' });
  await page.evaluate(() => {
    window.localStorage.setItem(
      'receptenboek:v1:ai-config',
      JSON.stringify({ version: 1, geminiApiKey: 'AIzaKeyboardTestKey', model: 'gemini-helium' })
    );
  });
  await page.reload({ waitUntil: 'domcontentloaded' });
  await page.locator('h1').waitFor({ state: 'visible' });

  // Open Kookhulp drawer
  await page.getByRole('button', { name: /open kookassistent/i }).click();
  const assistantDlg = page.getByRole('dialog', { name: /kookassistent/i });
  await assistantDlg.waitFor({ state: 'visible' });

  // Simuleer iOS/Android schermtoetsenbord: visualViewport krimpt naar 480px en verschuift 64px omlaag
  const kbMetrics = await page.evaluate(async () => {
    const vv = window.visualViewport!;
    Object.defineProperty(vv, 'height', { configurable: true, get: () => 480 });
    Object.defineProperty(vv, 'offsetTop', { configurable: true, get: () => 64 });
    vv.dispatchEvent(new Event('resize'));
    vv.dispatchEvent(new Event('scroll'));
    await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));

    const backdrop = document.querySelector('.modal-backdrop')!.getBoundingClientRect();
    const header = document.querySelector('.drawer-header')!.getBoundingClientRect();
    const footer = document.querySelector('.drawer-footer')!.getBoundingClientRect();
    const fab = document.querySelector('.cook-assistant-fab') as HTMLElement | null;
    return {
      keyboardOpen: document.documentElement.dataset.keyboardOpen,
      backdropTop: Math.round(backdrop.top),
      backdropHeight: Math.round(backdrop.height),
      headerTop: Math.round(header.top),
      footerBottom: Math.round(footer.bottom),
      fabDisplay: fab ? window.getComputedStyle(fab).display : null,
    };
  });

  expect(kbMetrics.keyboardOpen).toBe('true');
  expect(kbMetrics.backdropTop).toBe(64);
  expect(kbMetrics.backdropHeight).toBe(480);
  expect(kbMetrics.headerTop).toBeGreaterThanOrEqual(64);
  expect(kbMetrics.footerBottom).toBeLessThanOrEqual(64 + 480 + 1);
  expect(kbMetrics.fabDisplay).toBe('none');

  // Simuleer Android Chrome `resizes-content`: zowel window.innerHeight als visualViewport.height krimpen samen terwijl invoer focus heeft,
  // én verifieer dat een lange chat netjes onderaan verankerd blijft (isNearBottomRef)
  await page.evaluate(() => {
    const longTurns = Array.from({ length: 14 }, (_, idx) => ({
      id: `t-${idx}`,
      role: idx % 2 === 0 ? 'user' : 'model',
      text: `Kookvraag of uitgebreide tip nummer ${idx + 1} zodat het chatvenster goed moet kunnen scrollen op een telefoonscherm.`,
    }));
    window.sessionStorage.setItem(
      'receptenboek:v1:assistant-chat:hutspot',
      JSON.stringify({ updatedAt: Date.now(), turns: longTurns })
    );
  });
  await page.reload({ waitUntil: 'domcontentloaded' });
  await page.locator('h1').waitFor({ state: 'visible' });
  await page.getByRole('button', { name: /open kookassistent/i }).click();
  await assistantDlg.waitFor({ state: 'visible' });
  await assistantDlg.locator('#cooking-assistant-input').focus();

  const androidKbMetrics = await page.evaluate(async () => {
    const vv = window.visualViewport!;
    Object.defineProperty(window, 'innerHeight', { configurable: true, get: () => 480 });
    Object.defineProperty(vv, 'height', { configurable: true, get: () => 480 });
    Object.defineProperty(vv, 'offsetTop', { configurable: true, get: () => 0 });
    window.dispatchEvent(new Event('resize'));
    vv.dispatchEvent(new Event('resize'));
    await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));

    const body = document.querySelector('.assistant-drawer-body') as HTMLElement;
    const distFromBottom = Math.round(body.scrollHeight - body.scrollTop - body.clientHeight);
    const fab = document.querySelector('.cook-assistant-fab') as HTMLElement | null;
    return {
      keyboardOpen: document.documentElement.dataset.keyboardOpen,
      fabDisplay: fab ? window.getComputedStyle(fab).display : null,
      distFromBottom,
      hasOverflow: body.scrollHeight > body.clientHeight,
    };
  });

  expect(androidKbMetrics.keyboardOpen).toBe('true');
  expect(androidKbMetrics.fabDisplay).toBe('none');
  expect(androidKbMetrics.hasOverflow).toBe(true);
  expect(androidKbMetrics.distFromBottom).toBeLessThanOrEqual(4);

  // Controleer ook Kookcoach drawer op Home (verbergt ook .bottom-nav tijdens toetsenbord)
  await page.goto('/', { waitUntil: 'domcontentloaded' });
  await page.getByRole('button', { name: /kookcoach/i }).click();
  await page.getByRole('dialog', { name: /kookcoach/i }).waitFor({ state: 'visible' });

  const coachKb = await page.evaluate(async () => {
    const vv = window.visualViewport!;
    Object.defineProperty(vv, 'height', { configurable: true, get: () => 500 });
    Object.defineProperty(vv, 'offsetTop', { configurable: true, get: () => 40 });
    vv.dispatchEvent(new Event('resize'));
    await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
    const header = document.querySelector('.drawer-header')!.getBoundingClientRect();
    const footer = document.querySelector('.drawer-footer')!.getBoundingClientRect();
    const bottomNav = document.querySelector('.bottom-nav') as HTMLElement | null;
    return {
      headerTop: Math.round(header.top),
      footerBottom: Math.round(footer.bottom),
      bottomNavDisplay: bottomNav ? window.getComputedStyle(bottomNav).display : null,
    };
  });

  expect(coachKb.headerTop).toBeGreaterThanOrEqual(40);
  expect(coachKb.footerBottom).toBeLessThanOrEqual(541);
  expect(coachKb.bottomNavDisplay).toBe('none');
});
