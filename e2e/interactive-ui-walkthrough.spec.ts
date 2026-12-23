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
    return;
  }

  await page.locator('.header-settings-btn').click();
  const dlg = page.getByRole('dialog', { name: /instellingen/i });
  await dlg.waitFor({ state: 'visible' });
  await dlg.getByRole('switch', { name: /donkere modus schakelen/i }).click();
  await page.keyboard.press('Escape');
  await dlg.waitFor({ state: 'hidden' });
}

async function expectPantryCount(page: Page, expectedCount: number): Promise<void> {
  const stored = await page.evaluate(() => {
    const raw = window.localStorage.getItem('receptenboek:v1:pantry');
    return raw;
  });
  // Controleer ook zichtbaar op /voorraad of via de contextuele Voorraadkast-drawer
  const headingSub = page.locator('.editorial-page-sub');
  if (await headingSub.isVisible()) {
    const text = await headingSub.innerText();
    if (text.includes('in huis')) {
      expect(text).toContain(`${expectedCount} in huis`);
      return;
    }
  }
  // Controleer via desktop Voorraad-link title of open Voorraadkast-drawer
  const desktopPantryLink = page.locator('.desktop-nav a[href="/voorraad"]');
  if (await desktopPantryLink.isVisible()) {
    await expect(desktopPantryLink).toHaveAttribute(
      'title',
      `Voorraad (${expectedCount} in huis)`
    );
    return;
  }
  expect(stored).not.toBeNull();
}

async function scrollToBottomAndTop(page: Page, routeLabel: string): Promise<void> {
  const dimensions = await page.evaluate(async () => {
    const main = document.querySelector('main') as HTMLElement | null;
    const scroller =
      main && main.scrollHeight > main.clientHeight + 2
        ? main
        : (document.scrollingElement as HTMLElement | null) || document.documentElement;

    const maxTop = Math.max(0, scroller.scrollHeight - scroller.clientHeight);
    if (maxTop > 0) {
      scroller.scrollTo({ top: Math.round(maxTop / 2), behavior: 'instant' as ScrollBehavior });
      await new Promise((r) => setTimeout(r, 60));
      scroller.scrollTo({ top: maxTop, behavior: 'instant' as ScrollBehavior });
      await new Promise((r) => setTimeout(r, 80));
    }

    const overflowAtBottom = {
      docScrollWidth: document.documentElement.scrollWidth,
      innerWidth: window.innerWidth,
    };

    scroller.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior });
    await new Promise((r) => setTimeout(r, 60));

    return overflowAtBottom;
  });

  expect(
    dimensions.docScrollWidth,
    `Horizontale overflow na scroll op ${routeLabel}: ${dimensions.docScrollWidth} > ${dimensions.innerWidth}`
  ).toBeLessThanOrEqual(dimensions.innerWidth + 1);
}

const SCROLLABLE_ROUTES: Array<{ url: string; readySelector: string }> = [
  { url: '/', readySelector: '.category-tile' },
  { url: '/?tab=keukens', readySelector: '.category-tile' },
  { url: '/?cat=Eenpansgerechten', readySelector: '.editorial-recipe-row' },
  { url: '/?weergave=alle', readySelector: '.editorial-recipe-row' },
  { url: '/boodschappen', readySelector: 'h1' },
  { url: '/voorraad', readySelector: 'h1' },
  { url: '/recept/hutspot', readySelector: 'h1' },
  { url: '/recept/hutspot?erbij=omas-gehaktballen', readySelector: 'h1' },
  { url: '/recept/beenham-honing-mosterd-glaze', readySelector: 'h1' },
  { url: '/recept/omas-gehaktballen', readySelector: 'h1' },
  { url: '/recept/sticky-korean-beef-noodles', readySelector: 'h1' },
  { url: '/recept/sloppy-joes', readySelector: 'h1' },
];

test('volledige scroll-doorloop op alle schermen zonder overflow of JS-fouten', async ({ page }) => {
  const errors = attachErrorCollectors(page);

  for (const route of SCROLLABLE_ROUTES) {
    await page.goto(route.url, { waitUntil: 'domcontentloaded' });
    await page.locator(route.readySelector).first().waitFor({ state: 'visible' });
    await scrollToBottomAndTop(page, route.url);
  }

  expect(errors.pageErrors, `Onverwachte pageErrors: ${errors.pageErrors.join(' | ')}`).toEqual([]);
  expect(errors.consoleErrors, `Onverwachte console.errors: ${errors.consoleErrors.join(' | ')}`).toEqual([]);
});

test('mobiele primaire knoppen en velden voldoen aan touch-target >= 44px', async ({
  page,
}, testInfo) => {
  test.skip(testInfo.project.name !== 'mobile', 'Alleen van toepassing op mobile project');

  const collectTooSmall = (rootSelector?: string) =>
    page.evaluate((rootSel) => {
      const root = rootSel ? document.querySelector(rootSel) : document;
      if (!root) return [];
      const candidates = Array.from(
        root.querySelectorAll<HTMLElement>(
          'button, [role="button"], summary, input:not([type="hidden"]):not([type="checkbox"]):not([type="radio"]), select, nav a[href], .back-link, .brand-link, .pairing-text-btn, .pairing-more-link, .component-open-link, .cycle-option-checkbox, .cycle-footer-check'
        )
      );

      const issues: Array<{ label: string; width: number; height: number }> = [];
      for (const el of candidates) {
        const style = window.getComputedStyle(el);
        if (
          style.display === 'none' ||
          style.visibility === 'hidden' ||
          style.pointerEvents === 'none'
        ) {
          continue;
        }
        const rect = el.getBoundingClientRect();
        if (rect.width === 0 || rect.height === 0) continue;

        if (rect.width < 44 || rect.height < 44) {
          const label = (
            el.getAttribute('aria-label') ||
            el.innerText ||
            el.getAttribute('name') ||
            el.tagName
          )
            .trim()
            .slice(0, 40);
          issues.push({
            label,
            width: Math.round(rect.width),
            height: Math.round(rect.height),
          });
        }
      }
      return issues;
    }, rootSelector);

  for (const route of SCROLLABLE_ROUTES) {
    await page.goto(route.url, { waitUntil: 'domcontentloaded' });
    await page.locator(route.readySelector).first().waitFor({ state: 'visible' });
    await page.waitForTimeout(150);

    expect(
      await collectTooSmall(),
      `Te kleine touch-targets (< 44px) op ${route.url}`
    ).toEqual([]);
  }

  // Samengestelde Bereiding-tab met Gecombineerd/Apart-tabs, In tijdlijn-toggles en ingevulde eettijd (incl. ×-knop)
  await page.goto(
    '/recept/gebraden-varkenshaas?erbij=snelle-aardappel-roast,zoetzure-komkommersla',
    { waitUntil: 'domcontentloaded' }
  );
  await page.locator('h1').first().waitFor({ state: 'visible' });
  await openRecipeTabIfMobile(page, 'bereiding');
  await page.locator('#target-serve-time').fill('18:30');
  await page.waitForTimeout(120);
  expect(
    await collectTooSmall(),
    'Te kleine touch-targets (< 44px) op samengestelde Bereiding-tab met eettijd'
  ).toEqual([]);

  // Filter-sheet touch-targets
  await page.goto('/', { waitUntil: 'domcontentloaded' });
  await page.getByRole('button', { name: /^filter/i }).click();
  await page.getByRole('dialog', { name: /filter & sorteer/i }).waitFor({ state: 'visible' });
  expect(
    await collectTooSmall('[role="dialog"]'),
    'Te kleine touch-targets in RecipeFilterDrawer'
  ).toEqual([]);
  await page.keyboard.press('Escape');

  // Instellingen (Sync + AI) touch-targets
  await page.locator('.header-settings-btn').click();
  await page.getByRole('dialog', { name: /instellingen/i }).waitFor({ state: 'visible' });
  expect(
    await collectTooSmall('[role="dialog"]'),
    'Te kleine touch-targets in Instellingen (Gist-sync)'
  ).toEqual([]);
  await page.getByRole('tab', { name: /kookassistent/i }).click();
  expect(
    await collectTooSmall('[role="dialog"]'),
    'Te kleine touch-targets in Instellingen (AiSettingsPanel)'
  ).toEqual([]);
  await page.keyboard.press('Escape');

  // Gevulde /boodschappen + FinishShoppingDrawer + CookedPantryDrawer touch-targets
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
            id: 'sloppy-joes',
            recipeId: 'sloppy-joes',
            variantId: 'smoky-bbq',
            addonIds: [],
            personen: 4,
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
  await page.locator('.shopping-dishes-toggle-link').click();
  await page.getByRole('button', { name: /al op voorraad — even checken/i }).click();
  expect(
    await collectTooSmall(),
    'Te kleine touch-targets op /boodschappen'
  ).toEqual([]);

  await page.locator('.shopping-checklist-col input[type="checkbox"]').first().check();
  await page.getByRole('button', { name: /klaar met winkelen · zet 1 op voorraad/i }).click();
  await page.getByRole('dialog', { name: /klaar met winkelen/i }).waitFor({ state: 'visible' });
  expect(
    await collectTooSmall('[role="dialog"]'),
    'Te kleine touch-targets in FinishShoppingDrawer'
  ).toEqual([]);
  await page.keyboard.press('Escape');

  await page.getByRole('button', { name: /gekookt — werk voorraad bij/i }).first().click();
  const cookedDlg = page.getByRole('dialog', { name: /gekookt! wat is nu op/i });
  await cookedDlg.waitFor({ state: 'visible' });
  await cookedDlg.getByRole('button', { name: /iets van overgehouden/i }).click();
  expect(
    await collectTooSmall('[role="dialog"]'),
    'Te kleine touch-targets in CookedPantryDrawer'
  ).toEqual([]);
  await page.keyboard.press('Escape');

  // CookingAssistantDrawer touch-targets
  await page.evaluate(() => {
    window.localStorage.setItem(
      'receptenboek:v1:ai-config',
      JSON.stringify({ version: 1, geminiApiKey: 'AIzaTouchTest', model: 'gemini-helium' })
    );
  });
  await page.goto('/recept/hutspot', { waitUntil: 'domcontentloaded' });
  await page.locator('h1').waitFor({ state: 'visible' });
  await page.getByRole('button', { name: /open kookassistent/i }).click();
  await page.getByRole('dialog', { name: /kookassistent/i }).waitFor({ state: 'visible' });
  expect(
    await collectTooSmall('[role="dialog"]'),
    'Te kleine touch-targets in CookingAssistantDrawer'
  ).toEqual([]);
  await page.keyboard.press('Escape');

  // RecipeCategoryDrawer touch-targets
  await page.getByRole('button', { name: /meer acties voor dit recept/i }).click();
  await page.getByRole('menuitem', { name: /categorie & wereldkeuken/i }).click();
  await page.getByRole('dialog', { name: /categorie & wereldkeuken/i }).waitFor({ state: 'visible' });
  expect(
    await collectTooSmall('[role="dialog"]'),
    'Te kleine touch-targets in RecipeCategoryDrawer'
  ).toEqual([]);
  await page.keyboard.press('Escape');

  // RecipeCoachDrawer touch-targets (met starter chips, receptkaart & uitgeklapte details)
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
                  reply: 'Klaar! Bekijk je zalmrecept.',
                  quickReplies: ['Iets pittiger'],
                  newRecipe: {
                    id: 'touch-zalm-citroen',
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
                    ],
                    keukengerei: ['Koekenpan'],
                    miseEnPlace: ['Dep de zalm droog.'],
                    bereidingswijze: [
                      {
                        stap: 1,
                        titel: 'Bakken',
                        tekst: 'Bak de zalm krokant.',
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
  await page.goto('/', { waitUntil: 'domcontentloaded' });
  await page.getByRole('button', { name: /kookcoach/i }).click();
  const touchCoachDlg = page.getByRole('dialog', { name: /kookcoach/i });
  await touchCoachDlg.waitFor({ state: 'visible' });
  expect(
    await collectTooSmall('[role="dialog"]'),
    'Te kleine touch-targets in RecipeCoachDrawer (starter chips)'
  ).toEqual([]);
  await touchCoachDlg.locator('#recipe-coach-input').fill('Maak zalmrecept');
  await touchCoachDlg.getByRole('button', { name: /verstuur bericht/i }).click();
  await touchCoachDlg.getByRole('button', { name: /voeg toe aan receptenboek/i }).waitFor({ state: 'visible' });
  await touchCoachDlg.locator('.coach-recipe-details-summary').click();
  expect(
    await collectTooSmall('[role="dialog"]'),
    'Te kleine touch-targets in RecipeCoachDrawer (met receptkaart & details)'
  ).toEqual([]);
  await page.keyboard.press('Escape');
  await page.unroute('https://generativelanguage.googleapis.com/v1/interactions');
});

test('desktop toetsenbordnavigatie: Tab, "/" zoeksneltoets en focus-trap in dialogs', async ({
  page,
}, testInfo) => {
  test.skip(testInfo.project.name !== 'desktop', 'Alleen van toepassing op desktop project');

  await page.goto('/', { waitUntil: 'domcontentloaded' });
  await page.locator('.category-tile').first().waitFor({ state: 'visible' });

  await page.keyboard.press('Tab');
  const activeTag = await page.evaluate(() => document.activeElement?.tagName ?? '');
  expect(activeTag, 'Eerste Tab moet focus verplaatsen vanaf BODY').not.toBe('');

  await page.keyboard.press('/');
  await expect(page.getByRole('searchbox')).toBeFocused();

  // 0. WAI-ARIA tablist pijltjesnavigatie op Home (Gerechten | Wereldkeukens)
  const gerechtenTab = page.getByRole('tab', { name: /^gerechten$/i });
  await gerechtenTab.focus();
  await page.keyboard.press('ArrowRight');
  const keukensTab = page.getByRole('tab', { name: /^wereldkeukens$/i });
  await expect(keukensTab).toBeFocused();
  await expect(keukensTab).toHaveAttribute('aria-selected', 'true');
  await page.keyboard.press('ArrowLeft');
  await expect(gerechtenTab).toBeFocused();
  await expect(gerechtenTab).toHaveAttribute('aria-selected', 'true');

  // 1. Focus-trap in RecipeFilterDrawer
  const filterBtn = page.getByRole('button', { name: /^filter/i });
  await filterBtn.click();
  const filterDrawer = page.getByRole('dialog', { name: /filter & sorteer/i });
  await expect(filterDrawer).toBeVisible();
  for (let i = 0; i < 6; i++) {
    await page.keyboard.press('Tab');
    const inside = await page.evaluate(() => {
      const dialog = document.querySelector('[role="dialog"]');
      return Boolean(dialog && dialog.contains(document.activeElement));
    });
    expect(inside, 'Tab-focus moet binnen RecipeFilterDrawer blijven').toBe(true);
  }
  await page.keyboard.press('Escape');
  await expect(filterDrawer).toBeHidden();
  await expect(filterBtn).toBeFocused();

  // 2. Focus-trap in Instellingen-drawer (incl. WAI-ARIA tab-pijltjes)
  const settingsBtn = page.locator('.header-settings-btn');
  await settingsBtn.click();
  const settingsDrawer = page.getByRole('dialog', { name: /instellingen/i });
  await expect(settingsDrawer).toBeVisible();
  const syncTab = settingsDrawer.getByRole('tab', { name: /gist-sync/i });
  await syncTab.focus();
  await page.keyboard.press('ArrowRight');
  await expect(settingsDrawer.getByRole('tab', { name: /kookassistent/i })).toHaveAttribute(
    'aria-selected',
    'true'
  );
  await page.keyboard.press('Escape');
  await expect(settingsDrawer).toBeHidden();
  await expect(settingsBtn).toBeFocused();

  // 3. Focus-trap in AddOnPickerDrawer ("+ Kies erbij") en A4-voorbeeld (via ⋯ menu)
  await page.goto('/recept/hutspot', { waitUntil: 'domcontentloaded' });
  const pickerBtn = page.getByRole('button', { name: /\+ kies erbij/i });
  await pickerBtn.click();
  const pickerDialog = page.getByRole('dialog', { name: /recept erbij combineren/i });
  await expect(pickerDialog).toBeVisible();
  for (let i = 0; i < 6; i++) {
    await page.keyboard.press('Tab');
    const inside = await page.evaluate(() => {
      const dialog = document.querySelector('[role="dialog"]');
      return Boolean(dialog && dialog.contains(document.activeElement));
    });
    expect(inside, 'Tab-focus moet binnen AddOnPickerDrawer blijven').toBe(true);
  }
  await page.keyboard.press('Escape');
  await expect(pickerDialog).toBeHidden();
  await expect(pickerBtn).toBeFocused();

  const moreBtn = page.getByRole('button', { name: /meer acties voor dit recept/i });
  await moreBtn.focus();
  await page.keyboard.press('ArrowDown');
  const firstMenuItem = page.getByRole('menuitem').first();
  await expect(firstMenuItem).toBeFocused();
  await page.keyboard.press('ArrowDown');
  await expect(page.getByRole('menuitem').nth(1)).toBeFocused();
  await page.keyboard.press('End');
  await expect(page.getByRole('menuitem').last()).toBeFocused();
  await page.keyboard.press('Home');
  await expect(firstMenuItem).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('menu')).toBeHidden();
  await expect(moreBtn).toBeFocused();

  await moreBtn.click();
  await page.getByRole('menuitem', { name: /a4-voorbeeld/i }).click();
  const previewDialog = page.getByRole('dialog', { name: /a4-voorbeeld/i });
  await expect(previewDialog).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(previewDialog).toBeHidden();
  await expect(moreBtn).toBeFocused();

  // 3b. RecipeCategoryDrawer focus-trap & WAI-ARIA radiogroup pijltjes
  await moreBtn.click();
  await page.getByRole('menuitem', { name: /categorie & wereldkeuken/i }).click();
  const catDrawer = page.getByRole('dialog', { name: /categorie & wereldkeuken/i });
  await expect(catDrawer).toBeVisible();
  const checkedRadio = catDrawer.getByRole('radio', { checked: true });
  await checkedRadio.focus();
  await page.keyboard.press('ArrowDown');
  await expect(catDrawer.getByRole('radio', { name: /eenpansgerechten/i })).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(catDrawer).toBeHidden();
  await expect(moreBtn).toBeFocused();

  // 4. Focus-trap in ShoppingRecipePickerDrawer, FinishShoppingDrawer en CookedPantryDrawer
  await page.goto('/boodschappen', { waitUntil: 'domcontentloaded' });
  await page.evaluate(() => window.localStorage.clear());
  await page.reload({ waitUntil: 'domcontentloaded' });

  const shoppingAddBtn = page.getByRole('button', { name: /^gerecht toevoegen$/i });
  await shoppingAddBtn.click();
  const shoppingPicker = page.getByRole('dialog', { name: /gerecht op boodschappenlijst/i });
  await expect(shoppingPicker).toBeVisible();
  await expect(shoppingPicker.getByRole('searchbox')).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(shoppingPicker).toBeHidden();
  await expect(shoppingAddBtn).toBeFocused();

  const firstCustomInput = page.getByRole('textbox', { name: /los boodschappenitem/i });
  await firstCustomInput.fill('Keukenrol');
  await firstCustomInput.press('Enter');
  await expect(page.getByRole('textbox', { name: /los boodschappenitem/i })).toBeFocused();

  await page.getByRole('button', { name: /meer acties voor boodschappenlijst/i }).click();
  await page.getByRole('menuitem', { name: /lijst leegmaken/i }).click();
  await expect(page.getByRole('button', { name: /ongedaan maken/i })).toBeFocused();

  await page.getByRole('button', { name: /ongedaan maken/i }).click();
  await page.getByRole('button', { name: /^gerecht$/i }).click();
  await page
    .getByRole('dialog', { name: /gerecht op boodschappenlijst/i })
    .getByRole('button', { name: /klassieke smeuïge hutspot/i })
    .click();
  await page.keyboard.press('Escape');

  await page.locator('.shopping-checklist-col input[type="checkbox"]').first().check();
  const finishBtn = page.getByRole('button', { name: /klaar met winkelen · zet 1 op voorraad/i });
  await finishBtn.click();
  const finishDlg = page.getByRole('dialog', { name: /klaar met winkelen/i });
  await expect(finishDlg).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(finishDlg).toBeHidden();
  await expect(finishBtn).toBeFocused();

  const cookedBtn = page.getByRole('button', {
    name: /gekookt — werk voorraad bij voor klassieke smeuïge hutspot/i,
  });
  await cookedBtn.click();
  const cookedDlg = page.getByRole('dialog', { name: /gekookt! wat is nu op/i });
  await expect(cookedDlg).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(cookedDlg).toBeHidden();
  await expect(cookedBtn).toBeFocused();
});

test('zoeken op combinatie, Filter-sheet (rol/effort/categorie), lege staat en URL-behoud op overzicht', async ({
  page,
}) => {
  const errors = attachErrorCollectors(page);

  await page.goto('/', { waitUntil: 'domcontentloaded' });
  await expect(page.getByRole('button', { name: /stamppot/i })).toBeVisible();
  await page.getByRole('button', { name: /stamppot/i }).click();
  await expect(page.getByRole('heading', { name: /klassieke smeuïge hutspot/i })).toBeVisible();
  await page.getByRole('button', { name: /alle categorieën/i }).click();

  const searchBox = page.getByRole('searchbox');
  await searchBox.fill('hutspot gehaktbal');
  await expect(page.getByRole('heading', { name: /klassieke smeuïge hutspot/i })).toBeVisible();

  // Zoeken op wereldkeuken werkt ook direct via de zoekbalk (incl. fusion)
  await page.getByRole('button', { name: /zoektekst wissen/i }).click();
  await searchBox.fill('spaans');
  await expect(page.getByRole('heading', { name: /tarta de santiago/i })).toBeVisible();

  await page.getByRole('button', { name: /zoektekst wissen/i }).click();
  await searchBox.fill('onbestaand-gerecht');
  await expect(page.getByRole('heading', { name: /geen recepten gevonden/i })).toBeVisible();
  await page.getByRole('button', { name: /alle filters wissen/i }).click();
  await expect(searchBox).toHaveValue('');

  // Open Filter-sheet -> kies Type: Erbij & basis
  await page.getByRole('button', { name: /^filter/i }).click();
  const filterDlg = page.getByRole('dialog', { name: /filter & sorteer/i });
  await filterDlg.getByRole('button', { name: /erbij & basis/i }).click();
  await filterDlg.getByRole('button', { name: /^toon \d+ recept(en)?$/i }).click();

  await expect(page.getByRole('heading', { name: /oma's sappige gehaktballen/i })).toBeVisible();
  await expect(page.getByRole('heading', { name: /gelderse rookworst/i })).toBeVisible();
  await expect(page.getByRole('heading', { name: /klassieke smeuïge hutspot/i })).toBeHidden();

  await page.getByRole('button', { name: /^wis$/i }).click();

  // Filter op Effort: Laag + Wereldkeuken: Aziatisch + Categorie: Rijst & Noedels
  await page.getByRole('button', { name: /^filter/i }).click();
  await filterDlg.getByRole('button', { name: /^laag/i }).click();
  await filterDlg.getByRole('button', { name: /^aziatisch/i }).click();
  await filterDlg.getByRole('button', { name: /rijst & noedels/i }).click();
  await filterDlg.getByRole('button', { name: /^toon \d+ recept(en)?$/i }).click();

  await page.getByRole('link', { name: /sticky korean beef noodles/i }).click();
  await expect(page).toHaveURL(/\/recept\/sticky-korean-beef-noodles$/);
  await expect(page).toHaveTitle(/Sticky Korean Beef Noodles \(4 pers\.\)/);

  await page.locator('.back-link').click();
  await expect(page).toHaveURL(/effort=Laag/);
  await expect(page).toHaveURL(/keuken=Aziatisch/);

  expect(errors.pageErrors).toEqual([]);
  expect(errors.consoleErrors).toEqual([]);
});

test('gerecht samenstellen: Hutspot + Gehaktballen -> wisselen naar Rookworst -> A4-voorbeeld + omgekeerde link', async ({
  page,
}) => {
  const errors = attachErrorCollectors(page);

  await page.goto('/recept/hutspot', { waitUntil: 'domcontentloaded' });
  await page.evaluate(() => window.localStorage.clear());
  await page.reload({ waitUntil: 'domcontentloaded' });

  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Klassieke smeuïge Hutspot');

  // 1. Kies "Oma's sappige Gehaktballen" in de platte Erbij-rij
  await page.getByRole('button', { name: /oma's sappige gehaktballen/i }).click();
  await expect(page).toHaveURL(/erbij=omas-gehaktballen/);
  await expect(page.getByRole('heading', { level: 1 })).toContainText(
    "Klassieke smeuïge Hutspot + Oma's sappige Gehaktballen"
  );

  await openRecipeTabIfMobile(page, 'ingredienten');
  const grocerySidebar = page.getByRole('complementary', {
    name: /boodschappen en keukengerei/i,
  });
  await expect(grocerySidebar).toContainText('80 gram roomboter');
  await expect(grocerySidebar).toContainText('500 gram half-om-half gehakt');
  await expect(page.locator('.recipe-editorial-meta')).toContainText('~€ 10,00 extra');

  // Botsingsvrije stap-vinkjes
  await openRecipeTabIfMobile(page, 'bereiding');
  const hutspotStep1 = page.getByRole('checkbox', { name: /hutspot — stap 1/i });
  const ballsStep1 = page.getByRole('checkbox', { name: /gehaktballen — stap 1/i });
  await hutspotStep1.check();
  await expect(hutspotStep1).toBeChecked();
  await expect(ballsStep1).not.toBeChecked();

  // 2. Met 1 tik wisselen naar Gelderse Rookworst
  await page.getByRole('button', { name: /gelderse rookworst/i }).click();
  await expect(page).toHaveURL(/erbij=rookworst-met-stamppotjus/);
  await openRecipeTabIfMobile(page, 'ingredienten');
  await expect(grocerySidebar).toContainText('70 gram roomboter');
  await expect(grocerySidebar).toContainText('2 stuks Gelderse rookworst');

  // 3. Schaal naar 2 personen -> 1 stuk Gelderse rookworst
  await page.getByRole('button', { name: 'Minder personen' }).click();
  await page.getByRole('button', { name: 'Minder personen' }).click();
  await expect(page.getByTestId('personen-count')).toHaveText('2 pers.');
  await expect(grocerySidebar).toContainText('1 stuk Gelderse rookworst');

  // 4. Open live A4-voorbeeld via ⋯ menu en test "Verberg voorraad" toggle
  await page.getByRole('button', { name: /meer acties voor dit recept/i }).click();
  await page.getByRole('menuitem', { name: /a4-voorbeeld/i }).click();
  const previewDialog = page.getByRole('dialog', { name: /a4-voorbeeld/i });
  await expect(previewDialog).toBeVisible();
  await expect(previewDialog).toContainText('Klassieke smeuïge Hutspot + Gelderse Rookworst');
  await expect(previewDialog).toContainText('1 stuk Gelderse rookworst');
  const previewGroceries = previewDialog.locator('.print-card-section').first();
  await expect(previewGroceries).toContainText('roomboter');

  await previewDialog.getByRole('button', { name: /verberg voorraad/i }).click();
  await expect(previewGroceries).not.toContainText('roomboter');
  await expect(previewGroceries).toContainText('1 stuk Gelderse rookworst');
  await page.keyboard.press('Escape');

  // 5. Via "+ Kies erbij" een 2e gerecht stapelen
  await page.getByRole('button', { name: /\+ kies erbij/i }).click();
  const pickerDialog = page.getByRole('dialog', { name: /recept erbij combineren/i });
  await pickerDialog.getByRole('button', { name: /oma's sappige gehaktballen/i }).click();
  await pickerDialog.getByRole('button', { name: /klaar \(2 gekozen\)/i }).click();
  await expect(page).toHaveURL(
    /erbij=rookworst-met-stamppotjus%2Comas-gehaktballen|erbij=rookworst-met-stamppotjus,omas-gehaktballen/
  );

  const pairingBar = page.locator('.recipe-inline-pairing');
  const ballsBtn = pairingBar.getByRole('button', { name: /oma's sappige gehaktballen/i });
  const worstBtn = pairingBar.getByRole('button', { name: /gelderse rookworst/i });
  await expect(ballsBtn).toHaveAttribute('aria-pressed', 'true');
  await expect(worstBtn).toHaveAttribute('aria-pressed', 'true');
  await worstBtn.click();
  await expect(worstBtn).toHaveAttribute('aria-pressed', 'false');
  await expect(ballsBtn).toHaveAttribute('aria-pressed', 'true');

  // 6. Omgekeerde koppeling vanaf los recept "Oma's gehaktballen"
  await page.goto('/recept/omas-gehaktballen', { waitUntil: 'domcontentloaded' });
  await page.getByRole('link', { name: /klassieke smeuïge hutspot/i }).click();
  await expect(page).toHaveURL(/\/recept\/hutspot\?erbij=omas-gehaktballen/);

  // 7. Multi-select: Gebraden Varkenshaas + Snelle Aardappel Roast + Komkommersla
  await page.goto('/recept/gebraden-varkenshaas', { waitUntil: 'domcontentloaded' });
  const varkensPairing = page.locator('.recipe-inline-pairing');
  const roastBtn = varkensPairing.getByRole('button', { name: /snelle aardappel roast/i });
  const komkommerBtn = varkensPairing.getByRole('button', { name: /frisse zoetzure komkommersla/i });
  await roastBtn.click();
  await komkommerBtn.click();
  await expect(roastBtn).toHaveAttribute('aria-pressed', 'true');
  await expect(komkommerBtn).toHaveAttribute('aria-pressed', 'true');
  await expect(page).toHaveURL(
    /erbij=snelle-aardappel-roast(%2C|,)zoetzure-komkommersla/
  );

  expect(errors.pageErrors).toEqual([]);
  expect(errors.consoleErrors).toEqual([]);
});

test('dynamisch schalen, voorraadfilter, afvinken, persistentie en kopieer lijst op los recept', async ({
  page,
}) => {
  const errors = attachErrorCollectors(page);

  await page.goto('/recept/sticky-korean-beef-noodles', { waitUntil: 'domcontentloaded' });
  await page.evaluate(() => window.localStorage.clear());
  await page.reload({ waitUntil: 'domcontentloaded' });

  await expect(page.getByTestId('personen-count')).toHaveText('4 pers.');
  await page.getByRole('button', { name: 'Minder personen' }).click();
  await page.getByRole('button', { name: 'Minder personen' }).click();
  await expect(page.getByTestId('personen-count')).toHaveText('2 pers.');

  await openRecipeTabIfMobile(page, 'ingredienten');
  const grocerySidebar = page.getByRole('complementary', {
    name: /boodschappen en keukengerei/i,
  });
  await expect(grocerySidebar).toContainText('250 gram rundergehakt');
  await expect(grocerySidebar).toContainText('½ ui');

  await page.getByRole('button', { name: /verberg voorraad/i }).click();
  await expect(grocerySidebar).not.toContainText('sojasaus');

  const beefCheckbox = grocerySidebar
    .locator('label.editorial-check-row', { hasText: 'rundergehakt' })
    .locator('input[type="checkbox"]');
  await beefCheckbox.check();

  await openRecipeTabIfMobile(page, 'bereiding');
  await page.getByRole('checkbox', { name: /stap 1/i }).check();

  await page.reload({ waitUntil: 'domcontentloaded' });
  await expect(page.getByTestId('personen-count')).toHaveText('2 pers.');
  await openRecipeTabIfMobile(page, 'ingredienten');
  await expect(
    grocerySidebar
      .locator('label.editorial-check-row', { hasText: 'rundergehakt' })
      .locator('input[type="checkbox"]')
  ).toBeChecked();

  await page.getByRole('button', { name: /meer acties voor dit recept/i }).click();
  await page.getByRole('menuitem', { name: /kopieer ingrediënten/i }).click();
  await expect(page.getByRole('status')).toBeVisible();

  await page.getByRole('button', { name: /meer acties voor dit recept/i }).click();
  await page.getByRole('menuitem', { name: /reset alle vinkjes/i }).click();
  await page.getByRole('button', { name: /basis \(4\)/i }).click();
  await expect(page.getByTestId('personen-count')).toHaveText('4 pers.');

  expect(errors.pageErrors).toEqual([]);
  expect(errors.consoleErrors).toEqual([]);
});

test('interactieve voorraadkast (/voorraad & Dit recept drawer): zoeken, vlees aan/uit, eigen item, Minste te halen & eenmalig recept-afvinken', async ({
  page,
}) => {
  const errors = attachErrorCollectors(page);

  await page.goto('/voorraad', { waitUntil: 'domcontentloaded' });
  await page.evaluate(() => window.localStorage.clear());
  await page.reload({ waitUntil: 'domcontentloaded' });

  await expect(page.locator('.editorial-page-sub')).toContainText('22 in huis');

  // 1. Zoek naar rookworst (vlees) en zet AAN -> teller wordt 23
  const pantrySearch = page.getByRole('searchbox');
  await pantrySearch.fill('rookworst');
  const rookworstSwitch = page.getByRole('switch', { name: /rookworst/i });
  await expect(rookworstSwitch).toHaveAttribute('aria-checked', 'false');
  await rookworstSwitch.click();
  await expect(rookworstSwitch).toHaveAttribute('aria-checked', 'true');
  await expect(page.locator('.editorial-page-sub')).toContainText('23 in huis');

  // 2. Voeg een lang eigen ingrediënt toe en verwijder het weer
  await pantrySearch.fill('gerookt paprikapoeder extra mild');
  await page.getByRole('button', { name: /voeg .*gerookt paprikapoeder extra mild.* toe/i }).click();
  await expect(page.locator('.editorial-page-sub')).toContainText('24 in huis');
  await page.getByRole('button', { name: /verwijder gerookt paprikapoeder extra mild/i }).click();
  await expect(page.locator('.editorial-page-sub')).toContainText('23 in huis');

  // 3. Ga naar Home en sorteer op "Minste te halen" -> Gelderse Rookworst bovenaan met "Alles in huis"
  await page.goto('/', { waitUntil: 'domcontentloaded' });
  await page.getByRole('button', { name: /wissel sorteervolgorde/i }).click();
  await expect(page).toHaveURL(/sort=minste/);
  const firstRow = page.locator('.editorial-recipe-row').first();
  await expect(firstRow).toContainText('Gelderse Rookworst met snelle stamppotjus');
  await expect(firstRow).toContainText('Alles in huis');

  // 4. Open Hutspot + Rookworst: rookworst toont "Voorraad"
  await page.goto('/recept/hutspot?erbij=rookworst-met-stamppotjus', {
    waitUntil: 'domcontentloaded',
  });
  await openRecipeTabIfMobile(page, 'ingredienten');
  const grocerySidebar = page.getByRole('complementary', {
    name: /boodschappen en keukengerei/i,
  });
  const worstRow = grocerySidebar.locator('label.editorial-check-row', {
    hasText: '2 stuks Gelderse rookworst',
  });
  await expect(worstRow).toContainText('Voorraad');

  // 5. Vink aardappelen eenmalig af -> blijft staan, vaste voorraad blijft UIT
  const potatoRow = grocerySidebar.locator('label.editorial-check-row', {
    hasText: 'kruimige aardappelen',
  });
  await potatoRow.locator('input[type="checkbox"]').check();
  await expect(potatoRow).toBeVisible();

  await page.getByRole('button', { name: /meer acties voor dit recept/i }).click();
  await page.getByRole('menuitem', { name: /voorraad aanpassen/i }).click();
  const drawer = page.getByRole('dialog', { name: /voorraadkast/i });
  await expect(drawer).toBeVisible();
  await expect(
    drawer.getByRole('button', { name: /^dit recept \(/i })
  ).toHaveAttribute('aria-pressed', 'true');
  await expect(
    drawer.getByRole('switch', { name: /aardappelen \(kruimig\)/i })
  ).toHaveAttribute('aria-checked', 'false');

  // 6. Herstel naar Standaard 22 en verifieer persistentie
  await drawer.getByRole('button', { name: /standaard 22/i }).click();
  await drawer.getByRole('button', { name: /klaar \(22 in huis\)/i }).click();
  await page.reload({ waitUntil: 'domcontentloaded' });
  await openRecipeTabIfMobile(page, 'ingredienten');
  await expect(
    grocerySidebar
      .locator('label.editorial-check-row', { hasText: 'kruimige aardappelen' })
      .locator('input[type="checkbox"]')
  ).toBeChecked();

  expect(errors.pageErrors).toEqual([]);
  expect(errors.consoleErrors).toEqual([]);
});

test('GitHub Gist voorraad-sync: 1-klik setup, lokale QR-code, #sync-setup koppel-link, 401 herstel & loskoppelen', async ({
  page,
}) => {
  const errors = attachErrorCollectors(page);

  let gistState = {
    app: 'v0lky1-receptenboek',
    schemaVersion: 1,
    pantry: {
      version: 1,
      addedIds: ['rookworst'],
      removedDefaultIds: [],
      customItems: [],
      updatedAt: '2026-11-26T21:00:00.000Z',
      itemUpdatedAt: {
        rookworst: '2026-11-26T21:00:00.000Z',
      },
    },
  };
  let rejectNextWith401 = false;
  let createCalls = 0;
  let patchCalls = 0;

  await page.route('https://api.github.com/gists**', async (route) => {
    const req = route.request();
    const method = req.method();
    const auth = req.headers()['authorization'] ?? '';

    if (rejectNextWith401 && auth.includes('ghp_test_token_v1')) {
      await route.fulfill({
        status: 401,
        contentType: 'application/json',
        body: JSON.stringify({ message: 'Bad credentials' }),
      });
      return;
    }

    if (method === 'POST') {
      createCalls++;
      const payload = req.postDataJSON() as {
        public: boolean;
        files: Record<string, { content: string }>;
      };
      expect(payload.public).toBe(false);
      gistState = JSON.parse(payload.files['receptenboek-voorraad.json'].content);
      await route.fulfill({
        status: 201,
        headers: { ETag: '"etag-created"' },
        contentType: 'application/json',
        body: JSON.stringify({ id: 'abcdef1234567890', updated_at: '2026-11-26T21:10:00Z' }),
      });
      return;
    }

    if (method === 'GET') {
      await route.fulfill({
        status: 200,
        headers: { ETag: `"etag-get-${patchCalls}"` },
        contentType: 'application/json',
        body: JSON.stringify({
          id: 'abcdef1234567890',
          updated_at: '2026-11-26T21:11:00Z',
          files: {
            'receptenboek-voorraad.json': {
              filename: 'receptenboek-voorraad.json',
              content: JSON.stringify(gistState),
            },
          },
        }),
      });
      return;
    }

    if (method === 'PATCH') {
      patchCalls++;
      const payload = req.postDataJSON() as {
        files: Record<string, { content: string }>;
      };
      gistState = JSON.parse(payload.files['receptenboek-voorraad.json'].content);
      await route.fulfill({
        status: 200,
        headers: { ETag: `"etag-patch-${patchCalls}"` },
        contentType: 'application/json',
        body: JSON.stringify({ id: 'abcdef1234567890', updated_at: '2026-11-26T21:12:00Z' }),
      });
      return;
    }

    await route.continue();
  });

  await page.goto('/', { waitUntil: 'domcontentloaded' });
  await page.evaluate(() => window.localStorage.clear());
  await page.reload({ waitUntil: 'domcontentloaded' });

  await page.locator('.header-settings-btn').click();
  const drawer = page.getByRole('dialog', { name: /instellingen/i });
  await expect(drawer).toBeVisible();

  await drawer.locator('#sync-token-input').fill('ghp_test_token_v1');
  await drawer.getByRole('button', { name: /nieuwe privé-sync starten/i }).click();
  await expect(drawer).toContainText('Automatische sync actief');
  expect(createCalls).toBe(1);

  await drawer.getByRole('button', { name: /toon koppel-qr-code/i }).click();
  const qrImg = drawer.getByRole('img', { name: /koppel-qr-code/i });
  await expect(qrImg).toBeVisible();
  expect(await qrImg.getAttribute('src')).toMatch(/^data:image\/png;base64,/);

  await page.keyboard.press('Escape');
  await expect(page.locator('.header-settings-btn')).toHaveAttribute('data-sync-status', 'synced');

  // 2e apparaat via #sync-setup koppel-link
  gistState = {
    app: 'v0lky1-receptenboek',
    schemaVersion: 1,
    pantry: {
      version: 1,
      addedIds: ['rookworst'],
      removedDefaultIds: [],
      customItems: [],
      updatedAt: '2026-11-26T21:15:00.000Z',
      itemUpdatedAt: { rookworst: '2026-11-26T21:15:00.000Z' },
    },
  };

  const encodedPairing = Buffer.from(
    JSON.stringify({ v: 1, g: 'abcdef1234567890', t: 'ghp_test_token_v1' }),
    'utf8'
  )
    .toString('base64')
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');

  await page.evaluate(() => window.localStorage.clear());
  await page.goto(`/#sync-setup=${encodedPairing}`, { waitUntil: 'domcontentloaded' });
  expect(await page.evaluate(() => window.location.hash)).toBe('');

  const pairingModal = page.getByRole('dialog', { name: /voorraad-sync koppelen/i });
  await expect(pairingModal).toBeVisible();
  await pairingModal.getByRole('button', { name: /koppelen & synchroniseren/i }).click();
  await expect(pairingModal).toBeHidden();

  await page.goto('/voorraad', { waitUntil: 'domcontentloaded' });
  await expect(page.locator('.editorial-page-sub')).toContainText('23 in huis');

  // 401 herstel & loskoppelen
  rejectNextWith401 = true;
  await page.locator('.header-settings-btn').click();
  await drawer.getByRole('button', { name: /nu synchroniseren/i }).click();
  await expect(drawer.getByRole('alert')).toContainText(/ongeldig of verlopen/i);
  await drawer.locator('#sync-refresh-token').fill('ghp_test_token_v2');
  await drawer.getByRole('button', { name: /opslaan & testen/i }).click();
  await expect(drawer).toContainText('Token vernieuwd');

  await drawer.getByRole('button', { name: /apparaat loskoppelen/i }).click();
  await drawer.getByRole('button', { name: /ja, loskoppelen/i }).click();
  await expect(drawer).toContainText(/losgekoppeld/i);
  await page.keyboard.press('Escape');
  await expect(page.locator('.header-settings-btn')).toHaveAttribute(
    'data-sync-status',
    'unconfigured'
  );

  expect(errors.pageErrors).toEqual([]);
  const unexpectedConsoleErrors = errors.consoleErrors.filter(
    (msg) => !msg.includes('status of 401')
  );
  expect(unexpectedConsoleErrors).toEqual([]);
});

test('dark mode toggle + pinned recipes bovenaan (overzicht, detailpagina & Gist-sync)', async ({
  page,
}) => {
  const errors = attachErrorCollectors(page);

  const savedBox: {
    payload: {
      app: string;
      schemaVersion: number;
      pantry: Record<string, unknown>;
      pins?: { version: number; pinnedIds: string[] };
    } | null;
  } = { payload: null };

  await page.route('https://api.github.com/gists**', async (route) => {
    const req = route.request();
    const method = req.method();
    if (method === 'POST' || method === 'PATCH') {
      const body = req.postDataJSON() as { files: Record<string, { content: string }> };
      savedBox.payload = JSON.parse(body.files['receptenboek-voorraad.json'].content);
      await route.fulfill({
        status: method === 'POST' ? 201 : 200,
        headers: { ETag: '"etag-pins"' },
        contentType: 'application/json',
        body: JSON.stringify({ id: 'fedcba9876543210', updated_at: '2026-11-26T22:45:00Z' }),
      });
      return;
    }
    if (method === 'GET') {
      await route.fulfill({
        status: 200,
        headers: { ETag: '"etag-pins-get"' },
        contentType: 'application/json',
        body: JSON.stringify({
          id: 'fedcba9876543210',
          updated_at: '2026-11-26T22:46:00Z',
          files: {
            'receptenboek-voorraad.json': {
              filename: 'receptenboek-voorraad.json',
              content: JSON.stringify(
                savedBox.payload ?? {
                  app: 'v0lky1-receptenboek',
                  schemaVersion: 1,
                  pantry: { version: 1, addedIds: [], removedDefaultIds: [], customItems: [] },
                }
              ),
            },
          },
        }),
      });
      return;
    }
    await route.continue();
  });

  await page.goto('/', { waitUntil: 'domcontentloaded' });
  await page.evaluate(() => window.localStorage.clear());
  await page.reload({ waitUntil: 'domcontentloaded' });

  await switchTheme(page, 'dark');
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  await page.reload({ waitUntil: 'domcontentloaded' });
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');

  // Pin een recept (open eerst tegel Stoof) -> verschijnt bovenaan in eigen VASTGEZET sectie
  await page.getByRole('button', { name: /\bstoof\b/i }).click();
  await page
    .getByRole('button', { name: /zet stoofvlees met bokbier en ontbijtkoek vast/i })
    .click();
  await expect(page.getByRole('heading', { name: 'Vastgezet' })).toBeVisible();
  await expect(page.locator('.editorial-recipe-row').first()).toContainText(
    'Stoofvlees met Bokbier en Ontbijtkoek'
  );

  // Pin vanaf detailpagina (Komkommersla)
  await page.goto('/recept/zoetzure-komkommersla', { waitUntil: 'domcontentloaded' });
  await page.getByRole('button', { name: /^vastzetten$/i }).click();
  await expect(page.getByRole('button', { name: /vastgezet/i })).toHaveAttribute(
    'aria-pressed',
    'true'
  );

  // Sync via Instellingen -> pins worden meegeschreven
  await page.goto('/', { waitUntil: 'domcontentloaded' });
  await page.locator('.header-settings-btn').click();
  const drawer = page.getByRole('dialog', { name: /instellingen/i });
  await drawer.locator('#sync-token-input').fill('ghp_pins_sync_token');
  await drawer.getByRole('button', { name: /nieuwe privé-sync starten/i }).click();
  await expect(drawer).toContainText('Automatische sync actief');

  expect(savedBox.payload?.pins?.pinnedIds).toEqual([
    'zoetzure-komkommersla',
    'stoofvlees-met-bokbier',
  ]);

  expect(errors.pageErrors).toEqual([]);
  expect(errors.consoleErrors).toEqual([]);
});

test('keukens (Remco / Melany): 1-tik Home wissel, tegel-historie, gescheiden boodschappen/Gist-sync en categorie blijvend publiceren', async ({
  page,
}) => {
  const errors = attachErrorCollectors(page);
  let gistSavedPayload: Record<string, unknown> | null = null;
  let gitCommitMessage = '';
  let updatedTreePaths: string[] = [];

  await page.route('https://api.github.com/gists**', async (route) => {
    const req = route.request();
    const method = req.method();
    if (method === 'POST' || method === 'PATCH') {
      const body = req.postDataJSON() as { files: Record<string, { content: string }> };
      gistSavedPayload = JSON.parse(body.files['receptenboek-voorraad.json'].content);
      await route.fulfill({
        status: method === 'POST' ? 201 : 200,
        headers: { ETag: '"etag-kitchens"' },
        contentType: 'application/json',
        body: JSON.stringify({ id: '1234567890abcdef', updated_at: '2026-12-22T20:00:00Z' }),
      });
      return;
    }
    await route.fulfill({
      status: 200,
      headers: { ETag: '"etag-kitchens-get"' },
      contentType: 'application/json',
      body: JSON.stringify({
        id: '1234567890abcdef',
        updated_at: '2026-12-22T20:00:00Z',
        files: {
          'receptenboek-voorraad.json': {
            filename: 'receptenboek-voorraad.json',
            content: JSON.stringify(
              gistSavedPayload ?? {
                app: 'v0lky1-receptenboek',
                schemaVersion: 1,
                pantry: { version: 1, addedIds: [], removedDefaultIds: [], customItems: [] },
              }
            ),
          },
        },
      }),
    });
  });

  await page.route('https://api.github.com/repos/remcovolkers/v0lky1-receptenboek/**', async (route) => {
    const url = route.request().url();
    const method = route.request().method();
    if (method === 'GET' && url.includes('/contents/data/recepten/hutspot.json')) {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ sha: 'sha-hutspot' }),
      });
      return;
    }
    if (method === 'GET' && url.includes('/contents/data/recepten/index.json')) {
      const idx = {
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
      };
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          sha: 'sha-index',
          content: Buffer.from(JSON.stringify(idx), 'utf8').toString('base64'),
        }),
      });
      return;
    }
    if (method === 'GET' && url.includes('/git/ref/heads/main')) {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ object: { sha: 'head-commit-sha' } }),
      });
      return;
    }
    if (method === 'GET' && url.includes('/git/commits/head-commit-sha')) {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ tree: { sha: 'base-tree-sha' } }),
      });
      return;
    }
    if (method === 'POST' && url.endsWith('/git/trees')) {
      const body = route.request().postDataJSON() as { tree: Array<{ path: string }> };
      updatedTreePaths = body.tree.map((t) => t.path);
      await route.fulfill({
        status: 201,
        contentType: 'application/json',
        body: JSON.stringify({ sha: 'new-tree-sha' }),
      });
      return;
    }
    if (method === 'POST' && url.endsWith('/git/commits')) {
      const body = route.request().postDataJSON() as { message: string };
      gitCommitMessage = body.message;
      await route.fulfill({
        status: 201,
        contentType: 'application/json',
        body: JSON.stringify({
          sha: 'new-commit-sha',
          html_url: 'https://github.com/remcovolkers/v0lky1-receptenboek/commit/new-commit-sha',
        }),
      });
      return;
    }
    if (method === 'PATCH' && url.includes('/git/refs/heads/main')) {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ ref: 'refs/heads/main' }),
      });
      return;
    }
    await route.continue();
  });

  await page.goto('/', { waitUntil: 'domcontentloaded' });
  await page.evaluate(() => window.localStorage.clear());
  await page.reload({ waitUntil: 'domcontentloaded' });

  // 1. Tegelraster toont 16 categorieën op Gerechten-tab + 11 wereldkeukens op Wereldkeukens-tab (incl. fusion & lege staten)
  await expect(page.locator('.category-tile')).toHaveCount(16);
  await page.getByRole('button', { name: /stamppot/i }).click();
  await expect(page).toHaveURL(/cat=Stamppot/);
  await page.getByRole('button', { name: /zet klassieke smeuïge hutspot vast/i }).click();
  await page.goBack();
  await expect(page.locator('.category-tile')).toHaveCount(16);
  // Teller op Stamppot blijft 1 ondanks vastgezet recept!
  await expect(page.getByRole('button', { name: /stamppot/i })).toContainText('1');

  // Lege categorie -> vriendelijke empty state (zonder Sorteer-knop) + terug via kopknop
  await page.getByRole('button', { name: /vis & zeevruchten/i }).click();
  await expect(
    page.getByRole('heading', { name: /nog geen recepten onder vis & zeevruchten/i })
  ).toBeVisible();
  await expect(page.locator('.home-sort-link')).toHaveCount(0);
  await page.getByRole('button', { name: /alle categorieën/i }).click();
  await expect(page.locator('.category-tile')).toHaveCount(16);

  // Wereldkeukens tab (11 tegels) + fusion-recept zichtbaar onder BEIDE keukens (Mexicaans & Aziatisch)
  await page.getByRole('tab', { name: /wereldkeukens/i }).click();
  await expect(page.locator('.category-tile')).toHaveCount(11);
  await page.getByRole('button', { name: /mexicaans/i }).click();
  await expect(
    page.getByRole('heading', { name: /fajita's met gochujang-kip/i })
  ).toBeVisible();
  await page.getByRole('button', { name: /alle wereldkeukens/i }).click();
  await expect(page.getByRole('tab', { name: /wereldkeukens/i })).toHaveAttribute(
    'aria-selected',
    'true'
  );
  await page.getByRole('button', { name: /aziatisch/i }).click();
  await expect(
    page.getByRole('heading', { name: /fajita's met gochujang-kip/i })
  ).toBeVisible();
  await page.getByRole('button', { name: /alle wereldkeukens/i }).click();
  await page.getByRole('tab', { name: /gerechten/i }).click();

  // Alle recepten knop + zoeken toont Gevonden recepten
  await page.getByRole('button', { name: /^alle recepten$/i }).click();
  await expect(page).toHaveURL(/weergave=alle/);
  await expect(page.getByRole('heading', { name: 'Alle recepten' })).toBeVisible();
  await page.getByRole('searchbox').fill('hutspot');
  await expect(page.getByRole('heading', { name: 'Gevonden recepten' })).toBeVisible();
  await page.getByRole('button', { name: /^wis$/i }).click();
  await expect(page.locator('.category-tile')).toHaveCount(16);

  // Categorie openen + sorteren op Minste te halen -> "← Alle categorieën" keert altijd terug naar 16 tegels
  await page.getByRole('button', { name: /eenpansgerechten/i }).click();
  await page.getByRole('button', { name: /wissel sorteervolgorde/i }).click();
  await expect(page).toHaveURL(/sort=minste/);
  await page.getByRole('button', { name: /alle categorieën/i }).click();
  await expect(page.locator('.category-tile')).toHaveCount(16);

  // Oude URL /recept/honing-mosterd-glaze stuurt netjes door naar het nieuwe Beenham-hoofdgerecht
  await page.goto('/recept/honing-mosterd-glaze', { waitUntil: 'domcontentloaded' });
  await expect(page).toHaveURL(/\/recept\/beenham-honing-mosterd-glaze$/);
  await expect(
    page.getByRole('heading', { name: /geglazuurde beenham met honing-mosterd glaze/i })
  ).toBeVisible();
  await page.goto('/', { waitUntil: 'domcontentloaded' });

  // 2. 1-tik keukenwissel direct op Home (Remco -> Melany -> Remco)
  const homeKitchenBtn = page.getByRole('button', { name: /actieve keuken: remco/i });
  await homeKitchenBtn.click();
  await expect(page.getByRole('button', { name: /actieve keuken: melany/i })).toBeVisible();
  await page.getByRole('button', { name: /actieve keuken: melany/i }).click();

  // 3. Gescheiden voorraad + boodschappenlijst zonder lekkende feedback-banner
  await page.goto('/voorraad', { waitUntil: 'domcontentloaded' });
  await expect(page.locator('.editorial-page-sub')).toContainText('Remco · 22 in huis');
  await page.getByRole('switch', { name: /aardappelen \(kruimig\)/i }).click();
  await expect(page.locator('.editorial-page-sub')).toContainText('Remco · 23 in huis');

  await page.getByRole('button', { name: /^melany$/i }).click();
  await expect(page.getByRole('button', { name: /^melany$/i })).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('.editorial-page-sub')).toContainText('Melany · 22 in huis');

  await page.goto('/boodschappen', { waitUntil: 'domcontentloaded' });
  await expect(page.getByRole('button', { name: /^melany$/i })).toHaveAttribute('aria-pressed', 'true');
  await page.locator('#shopping-custom-input').fill('Havermelk');
  await page.getByRole('button', { name: /^toevoegen$/i }).click();
  await expect(page.locator('.shopping-checklist-col')).toContainText('Havermelk');
  await expect(page.locator('.shopping-status-banner')).toContainText('Havermelk');

  // Wissel naar Remco: Melany's lijst én statusmelding mogen niet doorlekken!
  await page.getByRole('button', { name: /^remco$/i }).click();
  await expect(page.locator('.shopping-checklist-col')).toHaveCount(0);
  await expect(page.locator('.shopping-empty-editorial')).toBeVisible();
  await expect(page.locator('.shopping-status-banner')).toHaveCount(0);

  // 4. Gist-sync schrijft kitchens.melany netjes mee
  await page.locator('.header-settings-btn').click();
  const settingsDlg = page.getByRole('dialog', { name: /instellingen/i });
  await settingsDlg.locator('#sync-token-input').fill('ghp_kitchen_sync_token');
  await settingsDlg.getByRole('button', { name: /nieuwe privé-sync starten/i }).click();
  await expect(settingsDlg).toContainText('Automatische sync actief');
  expect(
    (gistSavedPayload as { kitchens?: { melany?: { shoppingList?: { customItems?: Array<{ label: string }> } } } } | null)
      ?.kitchens?.melany?.shoppingList?.customItems?.[0]?.label
  ).toBe('Havermelk');
  await page.keyboard.press('Escape');

  // 5. Categorie & wereldkeuken van Hutspot wijzigen (incl. inline "was:" + atomaire GitHub-publicatie op index.json)
  await page.evaluate(() => {
    window.localStorage.setItem(
      'receptenboek:v1:ai-config',
      JSON.stringify({
        version: 1,
        geminiApiKey: 'AIzaCatTestKey',
        model: 'gemini-helium',
        repoWriteToken: 'github_pat_cat_publish',
      })
    );
  });
  await page.goto('/recept/hutspot', { waitUntil: 'domcontentloaded' });
  await page.getByRole('button', { name: /meer acties voor dit recept/i }).click();
  await page.getByRole('menuitem', { name: /categorie & wereldkeuken/i }).click();
  const catDialog = page.getByRole('dialog', { name: /categorie & wereldkeuken/i });
  await expect(catDialog).toBeVisible();
  await catDialog.getByRole('button', { name: /^frans$/i }).click();
  await catDialog.getByRole('radio', { name: /eenpansgerechten/i }).click();
  await catDialog.getByRole('button', { name: /^opslaan$/i }).click();
  await expect(page.locator('.recipe-editorial-meta')).toContainText('Eenpansgerechten');
  await expect(page.locator('.recipe-editorial-meta')).toContainText('(was: Stamppot)');
  await expect(page.locator('.recipe-editorial-meta')).toContainText('Hollands / Frans');
  await expect(page.locator('.recipe-editorial-meta')).toContainText('(was: Hollands)');
  await expect(page.locator('.recipe-draft-strip')).toBeVisible();

  await page.getByRole('button', { name: /definitief opslaan in receptenboek/i }).click();
  await page.getByRole('button', { name: /ja, definitief opslaan/i }).click();
  const catToast = page.locator('.publish-toast-popover');
  await expect(catToast).toBeVisible();
  await expect(catToast).toContainText('Definitief opgeslagen in je receptenboek');
  await expect(page.locator('.recipe-draft-strip')).toHaveCount(0);
  await catToast.getByRole('button', { name: /sluit melding/i }).click();
  await expect(catToast).toHaveCount(0);
  expect(gitCommitMessage).toBe('recept(hutspot): categorie en wereldkeuken bijgewerkt');
  expect(updatedTreePaths).toEqual(['data/recepten/hutspot.json', 'data/recepten/index.json']);

  // Op Home staat Hutspot nu direct onder Eenpansgerechten
  await page.goto('/', { waitUntil: 'domcontentloaded' });
  await page.getByRole('button', { name: /eenpansgerechten/i }).click();
  await expect(
    page.getByRole('heading', { name: 'Klassieke smeuïge Hutspot' })
  ).toBeVisible();

  expect(errors.pageErrors).toEqual([]);
  expect(errors.consoleErrors).toEqual([]);
});

test('recept-varianten standaard (Sloppy Joes): tijd-/kostenrange op overzicht, zoeken op variant en schakelen tussen 4 versies', async ({
  page,
}) => {
  const errors = attachErrorCollectors(page);

  await page.goto('/', { waitUntil: 'domcontentloaded' });
  await page.evaluate(() => window.localStorage.clear());
  await page.reload({ waitUntil: 'domcontentloaded' });

  const searchBox = page.getByRole('searchbox');
  await searchBox.fill('sloppy joes');
  const sloppyRow = page.locator('.editorial-recipe-row', { hasText: 'Sloppy Joes' });
  await expect(sloppyRow).toBeVisible();
  await expect(sloppyRow).toContainText('4 uitvoeringen');
  await expect(sloppyRow).toContainText('Laag–Gemiddeld');
  await expect(sloppyRow).toContainText('20–35 min');
  await expect(sloppyRow).toContainText('~€ 8,85 – € 17,25');

  // Zoeken op variant-specifiek ingrediënt ("cheddar")
  await searchBox.fill('cheddar');
  await expect(sloppyRow).toContainText('Match: Smoky BBQ & Cheddar');
  await sloppyRow.getByRole('link').click();
  await expect(page).toHaveURL(/\/recept\/sloppy-joes\?variant=smoky-bbq/);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(
    'Sloppy Joes — Smoky BBQ & Cheddar'
  );
  await expect(page.locator('.recipe-editorial-meta')).toContainText('~€ 17,25 extra');

  const variantGroup = page.getByRole('group', { name: /kies jouw uitvoering/i });
  await expect(
    variantGroup.getByRole('button', { name: 'Smoky BBQ & Cheddar' })
  ).toHaveAttribute('aria-pressed', 'true');

  await openRecipeTabIfMobile(page, 'bereiding');
  const smokyStep1 = page.getByRole('checkbox', { name: /stap 1/i });
  await smokyStep1.check();
  await expect(smokyStep1).toBeChecked();

  // Terug naar standaardversie Budget
  await variantGroup.getByRole('button', { name: 'Budget' }).click();
  await expect(page).toHaveURL(/\/recept\/sloppy-joes$/);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Sloppy Joes — Budget');
  await expect(page.locator('.recipe-editorial-meta')).toContainText('~€ 8,85 extra');
  await expect(page.getByRole('checkbox', { name: /stap 1/i })).not.toBeChecked();

  // Schakel naar Deluxe + Coleslaw en controleer ingrediënt + A4-voorbeeld
  await variantGroup.getByRole('button', { name: 'Deluxe + Coleslaw' }).click();
  await expect(page).toHaveURL(/variant=deluxe-coleslaw/);
  await openRecipeTabIfMobile(page, 'ingredienten');
  await expect(
    page.getByRole('complementary', { name: /boodschappen en keukengerei/i })
  ).toContainText('fijngesneden spitskool en wortel');

  await page.getByRole('button', { name: /meer acties voor dit recept/i }).click();
  await page.getByRole('menuitem', { name: /a4-voorbeeld/i }).click();
  const previewDialog = page.getByRole('dialog', { name: /a4-voorbeeld/i });
  await expect(previewDialog).toContainText('Sloppy Joes — Deluxe + Coleslaw');
  await page.keyboard.press('Escape');

  await page.goto('/recept/sloppy-joes?variant=onbekend', { waitUntil: 'domcontentloaded' });
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Sloppy Joes — Budget');
  await expect(page.locator('.status-banner')).toContainText('bestaat niet');

  expect(errors.pageErrors).toEqual([]);
  expect(errors.consoleErrors).toEqual([]);
});

test('meer-gerechten boodschappenlijst: toevoegen, samenvoegen, Toch halen, los Overig item, live voorraad en undo', async ({
  page,
}) => {
  const errors = attachErrorCollectors(page);

  await page.goto('/', { waitUntil: 'domcontentloaded' });
  await page.evaluate(() => window.localStorage.clear());
  await page.reload({ waitUntil: 'domcontentloaded' });

  await page.getByRole('button', { name: /taart, gebak & zoet/i }).click();
  await page.getByRole('button', { name: /zet tarta de santiago.*vast/i }).click();
  await page.goto('/boodschappen', { waitUntil: 'domcontentloaded' });
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Boodschappen');

  await page.getByRole('button', { name: /zet 1 vastgezet recept op lijst/i }).click();
  await expect(page.locator('.shopping-dish-hairline-row')).toHaveCount(1);

  // Voeg Hutspot + Gehaktballen (6 pers.) en Kippensoep variant toe vanaf receptpagina
  await page.goto('/recept/hutspot?erbij=omas-gehaktballen', { waitUntil: 'domcontentloaded' });
  await page.getByRole('button', { name: 'Meer personen' }).click();
  await page.getByRole('button', { name: 'Meer personen' }).click();
  await page.locator('.recipe-list-cta').click();
  await expect(page.locator('.status-banner')).toContainText('6 personen');

  await page.goto('/recept/klassieke-hollandse-kippensoep?variant=gebonden-kerrie', {
    waitUntil: 'domcontentloaded',
  });
  await page.locator('.recipe-list-cta').click();
  await expect(page.locator('.status-banner')).toContainText('Prei & Kerrie');

  // Home toont rustige boodschappen-strip -> open /boodschappen
  await page.goto('/', { waitUntil: 'domcontentloaded' });
  const strip = page.locator('.home-shopping-strip');
  await expect(strip).toBeVisible();
  await expect(strip).toContainText('3 gerechten');
  await strip.click();
  await expect(page).toHaveURL(/\/boodschappen$/);
  await expect(page.locator('.shopping-dish-hairline-row')).toHaveCount(3);

  const checklistCol = page.locator('.shopping-checklist-col');
  await expect(checklistCol).toContainText('Amandelmeel');
  await expect(checklistCol).toContainText('Kerriepoeder');
  await expect(checklistCol).toContainText('Kippenpoten');

  // Al op voorraad -> Toch halen
  await page.getByRole('button', { name: /al op voorraad — even checken/i }).click();
  const uienRow = page.locator('.shopping-pantry-hairline-row', { hasText: 'Uien' });
  await expect(uienRow).toContainText('Nodig:');
  await uienRow.getByRole('button', { name: /toch halen/i }).click();
  await expect(checklistCol).toContainText('Uien');

  // Los item WC-papier -> automatisch Overig
  const customInput = page.getByLabel(/los boodschappenitem toevoegen/i);
  await customInput.fill('WC-papier');
  await expect(page.getByLabel(/afdeling voor los item/i)).toHaveValue('Overig');
  await page.getByRole('button', { name: /^toevoegen$/i }).click();
  await expect(checklistCol).toContainText('Overig');
  await expect(checklistCol).toContainText('WC-papier');

  // Vink Amandelmeel af -> persistentie
  const amandelCb = checklistCol
    .locator('label.editorial-check-row', { hasText: 'Amandelmeel' })
    .locator('input[type="checkbox"]');
  await amandelCb.check();
  await page.reload({ waitUntil: 'domcontentloaded' });
  await expect(
    page
      .locator('.shopping-checklist-col label.editorial-check-row', { hasText: 'Amandelmeel' })
      .locator('input[type="checkbox"]')
  ).toBeChecked();

  // Voorraad aanpassen vanuit ⋯ menu -> voorgefilterd op Deze lijst
  await page.getByRole('button', { name: /meer acties voor boodschappenlijst/i }).click();
  await page.getByRole('menuitem', { name: /voorraad aanpassen/i }).click();
  const pantryDialog = page.getByRole('dialog', { name: /voorraadkast/i });
  await expect(
    pantryDialog.getByRole('button', { name: /^deze lijst \(\d+\)$/i })
  ).toHaveAttribute('aria-pressed', 'true');
  await pantryDialog.getByRole('switch', { name: /kippenpoten \/ drumsticks/i }).click();
  await page.keyboard.press('Escape');
  await expect(page.locator('.shopping-checklist-col')).not.toContainText('Kippenpoten');

  // Lijst leegmaken (via ⋯ menu) + Ongedaan maken
  await page.getByRole('button', { name: /meer acties voor boodschappenlijst/i }).click();
  await page.getByRole('menuitem', { name: /lijst leegmaken/i }).click();
  await expect(page.locator('.shopping-dish-hairline-row')).toHaveCount(0);
  await page.getByRole('button', { name: /ongedaan maken/i }).click();
  await expect(page.locator('.shopping-dish-hairline-row')).toHaveCount(3);

  expect(errors.pageErrors).toEqual([]);
  expect(errors.consoleErrors).toEqual([]);
});

test('voorraad-kringloop: Klaar met winkelen (incl. Overig & Undo), Gekookt op /boodschappen en /recept/:id (incl. Zet op voorraad)', async ({
  page,
}) => {
  const errors = attachErrorCollectors(page);

  await page.goto('/', { waitUntil: 'domcontentloaded' });
  await page.evaluate(() => window.localStorage.clear());
  await page.reload({ waitUntil: 'domcontentloaded' });

  await page.getByRole('button', { name: /stamppot/i }).click();
  await page
    .getByRole('button', {
      name: 'Lijst — zet Klassieke smeuïge Hutspot op boodschappenlijst',
    })
    .click();

  await page.goto('/boodschappen', { waitUntil: 'domcontentloaded' });
  await page.getByRole('heading', { name: 'Boodschappen' }).waitFor({ state: 'visible' });

  const customInput = page.getByRole('textbox', { name: /los boodschappenitem/i });
  await customInput.fill('WC-papier');
  await page.getByRole('button', { name: /^toevoegen$/i }).click();
  await customInput.fill('Groene pesto');
  await page.getByRole('button', { name: /^toevoegen$/i }).click();

  const checklistCol = page.locator('.shopping-checklist-col');
  const checkboxes = checklistCol.locator('input[type="checkbox"]');
  const totalChecks = await checkboxes.count();
  expect(totalChecks).toBe(4);
  for (let i = 0; i < totalChecks; i++) {
    await checkboxes.nth(i).check();
  }

  await page.getByRole('button', { name: /klaar met winkelen · zet 4 op voorraad/i }).click();
  const finishDialog = page.getByRole('dialog', { name: /klaar met winkelen/i });
  await expect(finishDialog).toContainText('Aardappelen (kruimig)');
  await expect(finishDialog).toContainText('Groene pesto');
  await expect(finishDialog).toContainText('WC-papier');

  await finishDialog.getByRole('button', { name: /toevoegen aan voorraad \(2\)/i }).click();
  await expect(finishDialog).toBeHidden();
  await expect(checklistCol).toContainText(/alles staat al in je voorraadkast/i);
  await expect(checklistCol).not.toContainText('WC-papier');

  // Ongedaan maken
  await page.getByRole('button', { name: /ongedaan maken/i }).click();
  await expect(checklistCol).toContainText('WC-papier');

  // Nogmaals incl. Groene pesto (2 + 1 = 3 -> 25 op voorraad)
  await page.getByRole('button', { name: /klaar met winkelen · zet 4 op voorraad/i }).click();
  const finishDialog2 = page.getByRole('dialog', { name: /klaar met winkelen/i });
  await finishDialog2.getByRole('button', { name: /groene pesto/i }).click();
  await finishDialog2.getByRole('button', { name: /toevoegen aan voorraad \(3\)/i }).click();
  await expectPantryCount(page, 25);

  // Gekookt op /boodschappen
  const dishesToggle = page.locator('.shopping-dishes-toggle-link');
  if (await dishesToggle.isVisible()) {
    const expanded = await dishesToggle.getAttribute('aria-expanded');
    if (expanded !== 'true') await dishesToggle.click();
  }
  await page
    .getByRole('button', {
      name: /gekookt — werk voorraad bij voor klassieke smeuïge hutspot/i,
    })
    .click();
  const cookedDialog = page.getByRole('dialog', { name: /gekookt! wat is nu op/i });
  await expect(cookedDialog).toContainText('Gebruikt: 3 stuks');
  await cookedDialog.getByRole('button', { name: /uien/i }).click();
  await cookedDialog.getByRole('button', { name: /aardappelen \(kruimig\)/i }).click();
  await cookedDialog.getByRole('button', { name: /markeer 2 items als op/i }).click();
  await expect(page.locator('.shopping-dish-hairline-row')).toHaveCount(0);

  await page.getByRole('button', { name: /ongedaan maken/i }).click();
  await expect(page.locator('.shopping-dish-hairline-row')).toHaveCount(1);

  // Zusterplek op /recept/sticky-korean-beef-noodles -> Zet 2 op voorraad
  await page.goto('/recept/sticky-korean-beef-noodles', { waitUntil: 'domcontentloaded' });
  await openRecipeTabIfMobile(page, 'ingredienten');
  const beefRow = page.locator('label.editorial-check-row', { hasText: 'rundergehakt' }).first();
  const gingerRow = page.locator('label.editorial-check-row', { hasText: 'verse gember' }).first();
  await beefRow.locator('input[type="checkbox"]').check();
  await gingerRow.locator('input[type="checkbox"]').check();
  await page.getByRole('button', { name: /zet 2 op voorraad/i }).click();
  const recipeFinishDialog = page.getByRole('dialog', { name: /toevoegen aan voorraad/i });
  await recipeFinishDialog.getByRole('button', { name: /gember/i }).click();
  await recipeFinishDialog.getByRole('button', { name: /toevoegen aan voorraad \(1\)/i }).click();
  await expect(gingerRow.locator('input[type="checkbox"]')).toBeChecked();

  // Alle stappen op Hutspot afvinken -> Gekookt-afronding + Undo
  await page.goto('/recept/hutspot', { waitUntil: 'domcontentloaded' });
  await openRecipeTabIfMobile(page, 'bereiding');
  const stepChecks = page.locator('.editorial-steps-list input[type="checkbox"]');
  const stepCount = await stepChecks.count();
  for (let i = 0; i < stepCount; i++) {
    await stepChecks.nth(i).check();
  }
  await expect(page.locator('.post-cook-editorial-row--ready')).toContainText(
    'Alle stappen klaar'
  );
  await page.locator('.post-cook-editorial-row').click();
  const recipeCookedDialog = page.getByRole('dialog', { name: /gekookt! wat is nu op/i });
  await recipeCookedDialog.getByRole('button', { name: /uien/i }).click();
  await recipeCookedDialog.getByRole('button', { name: /markeer 1 item als op/i }).click();

  await page.getByRole('button', { name: /ongedaan maken/i }).click();
  await expect(stepChecks.first()).toBeChecked();

  expect(errors.pageErrors).toEqual([]);
  expect(errors.consoleErrors).toEqual([]);
});

test('AI-Kookassistent: live kookcontext, validatieblokkade, 2-traps aanpassing (Aangepast + Toon origineel), doorwerking & Definitief opslaan naar GitHub', async ({
  page,
}) => {
  const errors = attachErrorCollectors(page);
  let geminiCallCount = 0;
  let publishedPutCount = 0;

  await page.route('https://generativelanguage.googleapis.com/v1/interactions', async (route) => {
    geminiCallCount++;
    const reqBody = route.request().postDataJSON() as {
      input?: Array<{ content?: Array<{ text?: string }> }>;
    };
    const lastText = reqBody?.input?.at(-1)?.content?.[0]?.text ?? '';

    if (lastText.includes('"reply":"OK"')) {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          steps: [
            {
              type: 'model_output',
              content: [{ type: 'text', text: JSON.stringify({ reply: 'OK', quickReplies: [], recipeProposal: null }) }],
            },
          ],
        }),
      });
      return;
    }

    if (lastText.includes('ongeldig voorstel')) {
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
                    reply: 'Ik heb stap 2 aangepast met extra boter.',
                    quickReplies: [],
                    recipeProposal: {
                      targetRecipeId: 'hutspot',
                      targetVariantId: null,
                      summary: 'Fout voorstel met grammen in tekst',
                      operations: [
                        {
                          type: 'update_step',
                          stap: 2,
                          tekst: 'Stamp met 500 gram boter tot een gladde hutspot.',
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
      return;
    }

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
                    'Ik heb je hutspot iets smeuïger gemaakt met extra ui en een duidelijke stap 2 zonder vaste maten.',
                  quickReplies: ['Top, dankje!', 'Sla ook een tip op'],
                  recipeProposal: {
                    targetRecipeId: 'hutspot',
                    targetVariantId: null,
                    summary: 'Extra uien en smeuïgere stamptip in stap 2',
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
                          'Giet af, vang een beetje kookvocht op en stamp smeuïg met extra roomboter en warme melk.',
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

  await page.route(
    'https://api.github.com/repos/remcovolkers/v0lky1-receptenboek/**',
    async (route) => {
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
        const indexBody = {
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
        };
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({
            sha: 'mock-index-sha',
            content: Buffer.from(JSON.stringify(indexBody), 'utf8').toString('base64'),
          }),
        });
        return;
      }
      if (method === 'PUT' && url.includes('hutspot.json')) {
        publishedPutCount++;
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({
            commit: {
              sha: 'mockcommit123',
              html_url: 'https://github.com/remcovolkers/v0lky1-receptenboek/commit/mockcommit123',
            },
          }),
        });
        return;
      }
      await route.continue();
    }
  );

  await page.goto('/recept/hutspot', { waitUntil: 'domcontentloaded' });
  await page.evaluate(() => window.localStorage.clear());
  await page.reload({ waitUntil: 'domcontentloaded' });

  await page.getByRole('button', { name: 'Meer personen' }).click();
  await page.getByRole('button', { name: 'Meer personen' }).click();
  await openRecipeTabIfMobile(page, 'bereiding');
  await page.locator('.editorial-steps-list input[type="checkbox"]').first().check();

  // Offline / handmatige kooknotitie zonder AI
  await page.getByRole('button', { name: /kooknotitie toevoegen/i }).click();
  await page.locator('#manual-cooking-note').fill('Nootmuskaat vers raspen op het eind');
  await page.locator('.cooking-note-form').getByRole('button', { name: /^opslaan$/i }).click();
  await expect(page.locator('.cooking-notes-editorial')).toContainText('Nootmuskaat vers raspen');

  // Open Kookhulp -> onboarding met live context (Stap 2 · 6 pers.)
  await page.getByRole('button', { name: /open kookassistent/i }).click();
  const assistantDialog = page.getByRole('dialog', { name: /kookassistent/i });
  await expect(assistantDialog).toBeVisible();
  await expect(assistantDialog).toContainText('Stap 2');
  await expect(assistantDialog).toContainText('6 pers.');

  await assistantDialog.getByRole('button', { name: /kookassistent instellen/i }).click();
  const settingsDialog = page.getByRole('dialog', { name: /instellingen/i });
  await expect(settingsDialog).toBeVisible();
  await settingsDialog.locator('#ai-gemini-key-input').fill('AIzaTestBrowserKey123');
  await settingsDialog.getByRole('button', { name: /opslaan & testen/i }).click();
  await expect(settingsDialog).toContainText('Kookassistent verbonden');

  await settingsDialog.locator('#ai-repo-token-input').fill('github_pat_recipe_write');
  await settingsDialog.getByRole('button', { name: /recept-token opslaan/i }).click();
  await expect(settingsDialog).toContainText('GitHub recept-token opgeslagen');
  await page.keyboard.press('Escape');

  // Validatieblokkade + automatisch herstel + toepassen
  await page.getByRole('button', { name: /open kookassistent/i }).click();
  await expect(assistantDialog.getByRole('button', { name: /hulp bij stap 2/i })).toBeVisible();

  await assistantDialog
    .locator('#cooking-assistant-input')
    .fill('Stuur even een ongeldig voorstel met grammen in stap 2');
  await assistantDialog.getByRole('button', { name: /verstuur vraag/i }).click();
  await expect(assistantDialog).toContainText('Voorstel geblokkeerd');
  await expect(assistantDialog).toContainText('500 gram');

  await assistantDialog.getByRole('button', { name: /laat assistent herstellen/i }).click();
  await expect(assistantDialog).toContainText('Voldoet aan recept- & schaalregels');
  await expect(assistantDialog).toContainText('Voor jouw 6 pers.: 6 stuks uien');
  await assistantDialog.getByRole('button', { name: /pas aan om uit te proberen/i }).click();
  await expect(assistantDialog).toContainText('Toegepast op het recept');
  await page.keyboard.press('Escape');

  // Inline Aangepast + Toon origineel
  await expect(page.locator('.recipe-draft-strip')).toContainText(
    'Aangepast recept — nog niet het origineel'
  );
  const modifiedStep = page.locator('.editorial-step--modified').first();
  await expect(modifiedStep).toContainText('Aangepast');
  await expect(modifiedStep).toContainText('vang een beetje kookvocht op');
  await modifiedStep.getByRole('button', { name: /toon origineel/i }).click();
  await expect(modifiedStep.locator('.inline-original-box')).toBeVisible();
  await modifiedStep.getByRole('button', { name: /verberg origineel/i }).click();
  await expect(page.locator('.editorial-steps-list input[type="checkbox"]').first()).toBeChecked();

  // Doorwerking op Home (Aangepast) -> Definitief opslaan in receptenboek
  await page.goto('/', { waitUntil: 'domcontentloaded' });
  await page.getByRole('button', { name: /stamppot/i }).click();
  const hutspotRow = page
    .locator('.editorial-recipe-row')
    .filter({ has: page.getByRole('heading', { name: 'Klassieke smeuïge Hutspot' }) });
  await expect(hutspotRow).toContainText('Aangepast');

  await page.goto('/recept/hutspot', { waitUntil: 'domcontentloaded' });
  await page.getByRole('button', { name: /definitief opslaan in receptenboek/i }).click();
  await page.getByRole('button', { name: /ja, definitief opslaan/i }).click();

  await expect(page.locator('.publish-toast-popover')).toContainText(
    'Definitief opgeslagen in je receptenboek'
  );
  await expect(page.locator('.recipe-draft-strip')).toHaveCount(0);
  await expect(page.locator('.editorial-step--modified')).toHaveCount(0);
  // Eenmalige popover keert na herladen niet terug als permanente balk
  await page.reload({ waitUntil: 'domcontentloaded' });
  await expect(page.locator('.publish-toast-popover')).toHaveCount(0);
  await expect(page.locator('.recipe-draft-strip')).toHaveCount(0);
  expect(publishedPutCount).toBe(1);
  expect(geminiCallCount).toBeGreaterThanOrEqual(3);

  // 2-staps bevestiging bij destructief Wissen
  await page.goto('/', { waitUntil: 'domcontentloaded' });
  await page.locator('.header-settings-btn').click();
  const settingsDlg = page.getByRole('dialog', { name: /instellingen/i });
  await settingsDlg.getByRole('tab', { name: /kookassistent/i }).click();
  await settingsDlg.getByRole('button', { name: /^wissen$/i }).first().click();
  await expect(settingsDlg.getByRole('button', { name: /ja, sleutel wissen/i })).toBeVisible();
  await settingsDlg.getByRole('button', { name: /annuleren/i }).click();
  await expect(settingsDlg).toContainText('Kookassistent actief');
  await page.keyboard.press('Escape');

  expect(errors.pageErrors).toEqual([]);
  expect(errors.consoleErrors).toEqual([]);
});

test('Kookassistent: onbeperkt doorpraten (> 8 beurten) zonder gesprekslimiet-blokkade', async ({
  page,
}) => {
  const errors = attachErrorCollectors(page);
  let callCount = 0;

  await page.route('https://generativelanguage.googleapis.com/v1/interactions', async (route) => {
    callCount++;
    const body = route.request().postDataJSON() as { input?: unknown[] };
    // Sliding window mag nooit onbeperkt groeien
    expect((body.input ?? []).length).toBeLessThanOrEqual(20);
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
                  reply: `Antwoord nummer ${callCount} op je vraag.`,
                  quickReplies: ['Nog een vraag'],
                  recipeProposal: null,
                }),
              },
            ],
          },
        ],
      }),
    });
  });

  await page.goto('/recept/hutspot', { waitUntil: 'domcontentloaded' });
  await page.evaluate(() => {
    window.localStorage.setItem(
      'receptenboek:v1:ai-config',
      JSON.stringify({
        version: 1,
        geminiApiKey: 'AIzaUnlimitedChatTest',
        model: 'gemini-helium',
      })
    );
  });
  await page.reload({ waitUntil: 'domcontentloaded' });
  await page.locator('h1').waitFor({ state: 'visible' });

  await page.getByRole('button', { name: /open kookassistent/i }).click();
  const dlg = page.getByRole('dialog', { name: /kookassistent/i });
  await dlg.waitFor({ state: 'visible' });

  // Stuur 10 opeenvolgende vragen (vroeger blokkeerde het al bij 8!)
  for (let i = 1; i <= 10; i++) {
    await dlg.locator('#cooking-assistant-input').fill(`Kookvraag ${i}`);
    await dlg.getByRole('button', { name: /verstuur vraag/i }).click();
    await expect(dlg).toContainText(`Antwoord nummer ${i} op je vraag.`);
  }

  expect(callCount).toBe(10);
  await expect(dlg.locator('#cooking-assistant-input')).toBeEnabled();
  await expect(dlg).not.toContainText('Gesprekslimiet bereikt');

  await page.keyboard.press('Escape');
  await page.unroute('https://generativelanguage.googleapis.com/v1/interactions');
  expect(errors.pageErrors).toEqual([]);
  expect(errors.consoleErrors).toEqual([]);
});

test('Kookcoach: nieuw recept bedenken op lege plank, opslaan, filteren, openen, publiceren & verwijderen', async ({
  page,
}) => {
  const errors = attachErrorCollectors(page);
  let coachCallCount = 0;
  let atomicTreeCommitted = false;

  const generatedFishRecipe = {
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
      {
        afdeling: 'Kruidenierswaren',
        items: [
          {
            amount: null,
            unit: null,
            name: 'Zout',
            note: 'naar smaak',
            scalable: false,
            inVoorraad: true,
          },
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
    keukengerei: ['Koekenpan met dikke bodem', 'Spatel'],
    miseEnPlace: [
      'Dep de zalmfilets droog en bestrooi met zout en zwarte peper.',
      'Rasp de schil van de citroen en pers het sap uit.',
    ],
    bereidingswijze: [
      {
        stap: 1,
        titel: 'Zalm krokant bakken',
        tekst: 'Bak de zalm op de huidkant krokant en keer kort om.',
        minutenVoorServeren: 15,
      },
      {
        stap: 2,
        titel: 'Citroensaus afmaken',
        tekst: 'Blus de pan af met citroensap en roomboter en serveer direct.',
        minutenVoorServeren: 0,
      },
    ],
  };

  await page.route('https://generativelanguage.googleapis.com/v1/interactions', async (route) => {
    coachCallCount++;
    const payload =
      coachCallCount === 1
        ? {
            reply:
              'Hier zijn 3 snelle vis-ideeën:\n1. Gebakken Zalm met Citroen-Dillesaus (Vis & Zeevruchten | Laag) — ~€11,50 extra.\n2. Kabeljauw uit de oven\n3. Garnalenwok',
            quickReplies: ['Schrijf voorstel 1 helemaal uit'],
            newRecipe: null,
          }
        : {
            reply:
              'Topkeuze! Ik heb Gebakken Zalm met Citroen-Dillesaus volledig voor je uitgeschreven.',
            quickReplies: ['Maak hem iets pittiger'],
            newRecipe: generatedFishRecipe,
          };

    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        steps: [
          {
            type: 'model_output',
            content: [{ type: 'text', text: JSON.stringify(payload) }],
          },
        ],
      }),
    });
  });

  // Mock GitHub API voor atomair publiceren van een nieuw recept (404 op bestand -> Git Data API)
  await page.route(
    'https://api.github.com/repos/remcovolkers/v0lky1-receptenboek/**',
    async (route) => {
      const url = route.request().url();
      const method = route.request().method();
      if (url.includes('/contents/data/recepten/gebakken-zalm-citroen-dille.json') && method === 'GET') {
        await route.fulfill({ status: 404, body: JSON.stringify({ message: 'Not Found' }) });
        return;
      }
      if (url.includes('/contents/data/recepten/index.json') && method === 'GET') {
        const mockIdx = { version: 1, recepten: [] };
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({
            sha: 'idx-sha',
            content: Buffer.from(JSON.stringify(mockIdx), 'utf8').toString('base64'),
          }),
        });
        return;
      }
      if (url.includes('/git/ref/heads/main') && method === 'GET') {
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({ object: { sha: 'head-sha' } }),
        });
        return;
      }
      if (url.includes('/git/commits/head-sha') && method === 'GET') {
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({ tree: { sha: 'tree-sha' } }),
        });
        return;
      }
      if (url.includes('/git/trees') && method === 'POST') {
        const treeBody = route.request().postDataJSON() as {
          tree?: Array<{ path: string }>;
        };
        const paths = (treeBody.tree ?? []).map((t) => t.path);
        expect(paths).toContain('data/recepten/gebakken-zalm-citroen-dille.json');
        expect(paths).toContain('data/recepten/index.json');
        atomicTreeCommitted = true;
        await route.fulfill({
          status: 201,
          contentType: 'application/json',
          body: JSON.stringify({ sha: 'new-tree-sha' }),
        });
        return;
      }
      if (url.includes('/git/commits') && method === 'POST') {
        await route.fulfill({
          status: 201,
          contentType: 'application/json',
          body: JSON.stringify({
            sha: 'coach-pub-sha',
            html_url: 'https://github.com/remcovolkers/v0lky1-receptenboek/commit/coach-pub-sha',
          }),
        });
        return;
      }
      if (url.includes('/git/refs/heads/main') && method === 'PATCH') {
        await route.fulfill({ status: 200, contentType: 'application/json', body: '{}' });
        return;
      }
      await route.fulfill({ status: 404, body: '{}' });
    }
  );

  await page.goto('/', { waitUntil: 'domcontentloaded' });
  await page.evaluate(() => {
    window.localStorage.setItem(
      'receptenboek:v1:ai-config',
      JSON.stringify({
        version: 1,
        geminiApiKey: 'AIzaCoachWalkthroughKey',
        model: 'gemini-helium',
        repoWriteToken: 'github_pat_coach_test',
      })
    );
  });
  await page.reload({ waitUntil: 'domcontentloaded' });

  // 1. Open lege plank Vis & Zeevruchten -> start Kookcoach direct met categoriecontext
  await page.getByRole('button', { name: /vis & zeevruchten/i }).click();
  await page.locator('.category-empty-state').waitFor({ state: 'visible' });
  await page.getByRole('button', { name: /bedenk een vis & zeevruchten-recept/i }).click();

  const coachDlg = page.getByRole('dialog', { name: /kookcoach/i });
  await coachDlg.waitFor({ state: 'visible' });
  await expect(coachDlg).toContainText('Vis & Zeevruchten');

  // 2. Sparren (Modus 1) via starter chip
  await coachDlg.getByRole('button', { name: /3 ideeën voor vis & zeevruchten/i }).click();
  await expect(coachDlg).toContainText('Gebakken Zalm met Citroen-Dillesaus');

  // 3. Uitschrijven (Modus 2) via quick reply chip -> gevalideerde receptkaart verschijnt
  await coachDlg.getByRole('button', { name: /schrijf voorstel 1 helemaal uit/i }).click();
  await expect(coachDlg).toContainText('Voldoet aan alle recept- & schaalregels');

  // 4. Opslaan in receptenboek + direct op boodschappenlijst + open recept
  await coachDlg.getByRole('button', { name: /voeg toe aan receptenboek/i }).click();
  await expect(coachDlg).toContainText('Toegevoegd aan je receptenboek');
  await coachDlg.getByRole('button', { name: /zet op boodschappenlijst/i }).click();
  await expect(coachDlg).toContainText('Op boodschappenlijst');

  await coachDlg.getByRole('button', { name: /open recept/i }).click();
  await page.waitForURL(/\/recept\/gebakken-zalm-citroen-dille$/);
  await expect(page.locator('h1')).toContainText('Gebakken Zalm met Citroen-Dillesaus');
  await expect(page.locator('.recipe-draft-strip')).toContainText('Eigen recept');

  // 5. Schalen werkt direct op nieuw eigen recept (4 -> 6 pers.)
  await page.getByRole('button', { name: 'Meer personen' }).click();
  await page.getByRole('button', { name: 'Meer personen' }).click();
  await expect(page.getByTestId('personen-count')).toContainText('6 pers.');

  // 6. Controleer Home: Vis & Zeevruchten heeft nu 1 recept + Filter "Eigen recepten"
  await page.goto('/', { waitUntil: 'domcontentloaded' });
  const visTile = page.getByRole('button', { name: /vis & zeevruchten/i });
  await expect(visTile).toContainText('1');
  await page.getByRole('button', { name: /^filter/i }).click();
  const filterDlg = page.getByRole('dialog', { name: /filter & sorteer/i });
  await filterDlg.getByRole('button', { name: /eigen recepten/i }).click();
  await page.keyboard.press('Escape');
  await expect(page.locator('.editorial-recipe-row')).toHaveCount(1);
  await expect(page.locator('.editorial-recipe-row')).toContainText('Eigen');

  // 7. Open eigen recept -> definitief opslaan op GitHub (atomair)
  await page.locator('.editorial-recipe-link').first().click();
  await page.waitForURL(/\/recept\/gebakken-zalm-citroen-dille$/);
  await page.getByRole('button', { name: /definitief opslaan in receptenboek/i }).click();
  await page.getByRole('button', { name: /ja, definitief opslaan/i }).click();
  await expect(page.locator('.publish-toast-popover')).toContainText(
    'Definitief opgeslagen in je receptenboek'
  );
  await expect(page.locator('.recipe-draft-strip')).toHaveCount(0);
  expect(atomicTreeCommitted).toBe(true);

  // 8. Verwijder eigen recept via ⋯ menu -> keert netjes terug naar Home
  await page.getByRole('button', { name: /meer acties voor dit recept/i }).click();
  await page.getByRole('menuitem', { name: /verwijder eigen recept/i }).click();
  await page.getByRole('button', { name: /ja, verwijderen/i }).click();
  await page.waitForURL(/\/$/);
  await expect(page.getByRole('button', { name: /vis & zeevruchten/i })).toContainText('0');

  await page.unroute('https://generativelanguage.googleapis.com/v1/interactions');
  await page.unroute('https://api.github.com/repos/remcovolkers/v0lky1-receptenboek/**');
  expect(errors.pageErrors).toEqual([]);
  expect(errors.consoleErrors).toEqual([]);
});

test('gepinde combinaties: pin onthoudt erbij-combinatie, toont Pin bijwerken bij wissel en neemt combo mee naar Boodschappen', async ({
  page,
}) => {
  const errors = attachErrorCollectors(page);

  await page.goto('/recept/hutspot?erbij=omas-gehaktballen', {
    waitUntil: 'domcontentloaded',
  });
  await page.evaluate(() => window.localStorage.clear());
  await page.reload({ waitUntil: 'domcontentloaded' });

  // 1. Pin samengesteld gerecht Hutspot + Oma's sappige Gehaktballen
  await page.getByRole('button', { name: /^vastzetten$/i }).click();
  await expect(page.getByRole('button', { name: /vastgezet — losmaken/i })).toBeVisible();

  // 2. Ga naar Home -> VASTGEZET toont volledige combinatietitel en opent met ?erbij=...
  await page.goto('/', { waitUntil: 'domcontentloaded' });
  const pinnedSection = page.getByRole('region', { name: /vastgezette recepten/i });
  await expect(pinnedSection).toContainText(
    "Klassieke smeuïge Hutspot + Oma's sappige Gehaktballen"
  );
  await pinnedSection.getByRole('link', { name: /hutspot \+ oma's sappige gehaktballen/i }).click();
  await expect(page).toHaveURL(/\/recept\/hutspot\?erbij=omas-gehaktballen/);

  // 3. Wissel bijgerecht naar Gelderse Rookworst -> knop verandert naar "Pin bijwerken"
  await page.getByRole('button', { name: /gelderse rookworst/i }).click();
  await expect(page).toHaveURL(/erbij=rookworst-met-stamppotjus/);
  const updatePinBtn = page.getByRole('button', { name: /pin bijwerken/i });
  await expect(updatePinBtn).toBeVisible();
  await updatePinBtn.click();
  await expect(page.getByRole('button', { name: /vastgezet — losmaken/i })).toBeVisible();

  // 4. Home toont nu bijgewerkte combinatie Hutspot + Gelderse Rookworst
  await page.goto('/', { waitUntil: 'domcontentloaded' });
  await expect(
    page.getByRole('region', { name: /vastgezette recepten/i })
  ).toContainText('Klassieke smeuïge Hutspot + Gelderse Rookworst');

  // 5. Op /boodschappen neemt "Zet 1 vastgezet recept op lijst" de hele combinatie mee!
  await page.goto('/boodschappen', { waitUntil: 'domcontentloaded' });
  await page.getByRole('button', { name: /zet 1 vastgezet recept op lijst/i }).click();
  await expect(page.locator('.shopping-checklist-col')).toContainText(/gelderse rookworst/i);
  await expect(page.locator('.shopping-checklist-col')).toContainText('Kruimige aardappelen');

  expect(errors.pageErrors).toEqual([]);
  expect(errors.consoleErrors).toEqual([]);
});

test('gecombineerde tijdlijn, hybride Vooraf-split, Apart-modus, eettijd (18:30) en gedeelde stapvinkjes', async ({
  page,
}) => {
  const errors = attachErrorCollectors(page);

  await page.goto(
    '/recept/gebraden-varkenshaas?erbij=snelle-aardappel-roast,zoetzure-komkommersla',
    { waitUntil: 'domcontentloaded' }
  );
  await page.evaluate(() => {
    window.localStorage.clear();
    window.sessionStorage.clear();
  });
  await page.reload({ waitUntil: 'domcontentloaded' });

  await openRecipeTabIfMobile(page, 'bereiding');

  // 1. Komkommersla (bereidingsMoment: vooraf) staat standaard in "Vooraf / apart bereiden"
  await expect(page.locator('.timeline-section-kicker').first()).toHaveText(
    /vooraf \/ apart bereiden/i
  );
  await expect(page.locator('.timeline-section-kicker').nth(1)).toHaveText(
    /gecombineerde tijdlijn/i
  );

  // Eerste stap in gecombineerde tijdlijn is Aardappel Roast (-40 min)
  const timelineList = page.locator('.timeline-section-block').nth(1).locator('.editorial-step');
  await expect(timelineList.first()).toContainText('-40 min');
  await expect(timelineList.first()).toContainText('Snelle Aardappel Roast');

  // 2. Vul optionele eettijd 18:30 in -> toont "Start om 17:50" en live kloktijden
  const timeInput = page.locator('#target-serve-time');
  await timeInput.fill('18:30');
  await expect(page.locator('.schedule-bar-summary')).toContainText(
    'Start om 17:50 (klaar om 18:30)'
  );
  await expect(timelineList.first()).toContainText('17:50');

  // 3. Vink eerste tijdlijn-stap af en schakel naar "Apart" -> vinkje blijft 100% gesynct!
  await timelineList.first().locator('input[type="checkbox"]').check();
  await page.getByRole('button', { name: /^apart$/i }).click();
  await expect(page).toHaveURL(/bereiding=apart/);

  const roastStep1InApart = page.getByRole('checkbox', {
    name: /snelle aardappel roast.*stap 1/i,
  });
  await expect(roastStep1InApart).toBeChecked();

  // 4. Schakel terug naar Gecombineerd en zet Komkommersla met 1 tik in de tijdlijn
  await page.getByRole('button', { name: /^gecombineerd$/i }).click();
  await page
    .getByRole('button', { name: /frisse zoetzure komkommersla: apart bereiden/i })
    .click();
  await expect(page).toHaveURL(/apart=geen/);
  await expect(page.locator('.timeline-section-kicker')).toHaveCount(0);

  // 5. Wis eettijd -> terug naar relatieve afteltijden
  await page.getByRole('button', { name: /eettijd wissen/i }).click();
  await expect(page.locator('.editorial-steps-list .editorial-step').first()).toContainText(
    '-40 min'
  );

  expect(errors.pageErrors).toEqual([]);
  expect(errors.consoleErrors).toEqual([]);
});
