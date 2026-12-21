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
  { url: '/', readySelector: 'h1' },
  { url: '/boodschappen', readySelector: 'h1' },
  { url: '/recept/hutspot', readySelector: 'h1' },
  { url: '/recept/hutspot?erbij=omas-gehaktballen', readySelector: 'h1' },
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

  for (const route of SCROLLABLE_ROUTES) {
    await page.goto(route.url, { waitUntil: 'domcontentloaded' });
    await page.locator(route.readySelector).first().waitFor({ state: 'visible' });
    await page.waitForTimeout(200);

    const tooSmall = await page.evaluate(() => {
      const candidates = Array.from(
        document.querySelectorAll<HTMLElement>(
          'button, [role="button"], input:not([type="hidden"]):not([type="checkbox"]):not([type="radio"]), select, nav a[href], .back-link, .brand-link, .component-open-link, .pairing-link-btn'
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
    });

    expect(
      tooSmall,
      `Te kleine touch-targets (< 44px) op ${route.url}: ${JSON.stringify(tooSmall)}`
    ).toEqual([]);
  }

  // Controleer ook alle interactieve knoppen, filters en select in de open Voorraad-drawer op mobiel
  await page.goto('/', { waitUntil: 'domcontentloaded' });
  await page.getByRole('button', { name: /^voorraad \(\d+\)/i }).click();
  const pantryDialog = page.getByRole('dialog', { name: /mijn voorraadkast/i });
  await pantryDialog.waitFor({ state: 'visible' });
  await pantryDialog.getByRole('searchbox').fill('truffelmayonaise');
  await page.waitForTimeout(150);

  const drawerTooSmall = await page.evaluate(() => {
    const dialog = document.querySelector('[role="dialog"]');
    if (!dialog) return [];
    const candidates = Array.from(
      dialog.querySelectorAll<HTMLElement>(
        'button, [role="button"], input:not([type="hidden"]):not([type="checkbox"]):not([type="radio"]), select, .pantry-switch-row'
      )
    );
    const issues: Array<{ label: string; width: number; height: number }> = [];
    for (const el of candidates) {
      const style = window.getComputedStyle(el);
      if (style.display === 'none' || style.visibility === 'hidden') continue;
      const rect = el.getBoundingClientRect();
      if (rect.width === 0 || rect.height === 0) continue;
      if (rect.width < 44 || rect.height < 44) {
        issues.push({
          label: (el.getAttribute('aria-label') || el.innerText || el.tagName).trim().slice(0, 40),
          width: Math.round(rect.width),
          height: Math.round(rect.height),
        });
      }
    }
    return issues;
  });

  expect(
    drawerTooSmall,
    `Te kleine touch-targets (< 44px) in Voorraad-drawer: ${JSON.stringify(drawerTooSmall)}`
  ).toEqual([]);
  await page.keyboard.press('Escape');

  // Controleer ook gevulde /boodschappen (incl. uitgeklapte gerechten, .shopping-entry-link, voorraadcheck en receptkiezer)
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
  await page.getByRole('button', { name: /^aanpassen$/i }).click();
  await page.getByRole('button', { name: /al op voorraad — even checken/i }).click();
  await page.waitForTimeout(150);

  const shoppingTooSmall = await page.evaluate(() => {
    const candidates = Array.from(
      document.querySelectorAll<HTMLElement>(
        'button, [role="button"], input:not([type="hidden"]):not([type="checkbox"]):not([type="radio"]), select, .back-link, .brand-link, .shopping-entry-link, .header-shopping-btn'
      )
    );
    const issues: Array<{ label: string; width: number; height: number }> = [];
    for (const el of candidates) {
      const style = window.getComputedStyle(el);
      if (style.display === 'none' || style.visibility === 'hidden') continue;
      const rect = el.getBoundingClientRect();
      if (rect.width === 0 || rect.height === 0) continue;
      if (rect.width < 44 || rect.height < 44) {
        issues.push({
          label: (el.getAttribute('aria-label') || el.innerText || el.tagName).trim().slice(0, 40),
          width: Math.round(rect.width),
          height: Math.round(rect.height),
        });
      }
    }
    return issues;
  });

  expect(
    shoppingTooSmall,
    `Te kleine touch-targets (< 44px) op /boodschappen: ${JSON.stringify(shoppingTooSmall)}`
  ).toEqual([]);

  await page.getByRole('button', { name: /^gerecht toevoegen$/i }).click();
  await page.getByRole('dialog', { name: /gerecht op boodschappenlijst/i }).waitFor({ state: 'visible' });
  const shoppingPickerTooSmall = await page.evaluate(() => {
    const dialog = document.querySelector('[role="dialog"]');
    if (!dialog) return [];
    const candidates = Array.from(
      dialog.querySelectorAll<HTMLElement>(
        'button, [role="button"], input:not([type="hidden"]):not([type="checkbox"]):not([type="radio"])'
      )
    );
    const issues: Array<{ label: string; width: number; height: number }> = [];
    for (const el of candidates) {
      const style = window.getComputedStyle(el);
      if (style.display === 'none' || style.visibility === 'hidden') continue;
      const rect = el.getBoundingClientRect();
      if (rect.width === 0 || rect.height === 0) continue;
      if (rect.width < 44 || rect.height < 44) {
        issues.push({
          label: (el.getAttribute('aria-label') || el.innerText || el.tagName).trim().slice(0, 40),
          width: Math.round(rect.width),
          height: Math.round(rect.height),
        });
      }
    }
    return issues;
  });

  expect(
    shoppingPickerTooSmall,
    `Te kleine touch-targets (< 44px) in ShoppingRecipePickerDrawer: ${JSON.stringify(shoppingPickerTooSmall)}`
  ).toEqual([]);
  await page.keyboard.press('Escape');

  // Touch-targets in FinishShoppingDrawer & CookedPantryDrawer (>= 44x44px)
  const collectDialogTooSmall = () =>
    page.evaluate(() => {
      const dialog = document.querySelector('[role="dialog"]');
      if (!dialog) return [];
      const candidates = Array.from(
        dialog.querySelectorAll<HTMLElement>(
          'button, [role="button"], label.cycle-option-checkbox, input:not([type="hidden"]):not([type="checkbox"]):not([type="radio"])'
        )
      );
      const issues: Array<{ label: string; width: number; height: number }> = [];
      for (const el of candidates) {
        const style = window.getComputedStyle(el);
        if (style.display === 'none' || style.visibility === 'hidden') continue;
        const rect = el.getBoundingClientRect();
        if (rect.width === 0 || rect.height === 0) continue;
        if (rect.width < 44 || rect.height < 44) {
          issues.push({
            label: (el.getAttribute('aria-label') || el.innerText || el.tagName).trim().slice(0, 40),
            width: Math.round(rect.width),
            height: Math.round(rect.height),
          });
        }
      }
      return issues;
    });

  await page
    .getByRole('region', { name: /boodschappen om te halen/i })
    .locator('input[type="checkbox"]')
    .first()
    .check();
  await page.getByRole('button', { name: /klaar met winkelen \(1\)/i }).click();
  await page.getByRole('dialog', { name: /klaar met winkelen/i }).waitFor({ state: 'visible' });
  expect(
    await collectDialogTooSmall(),
    'Te kleine touch-targets (< 44px) in FinishShoppingDrawer'
  ).toEqual([]);
  await page.keyboard.press('Escape');

  await page.getByRole('button', { name: /gekookt — werk voorraad bij/i }).first().click();
  const cookedTouchDialog = page.getByRole('dialog', { name: /gekookt! wat is nu op/i });
  await cookedTouchDialog.waitFor({ state: 'visible' });
  await cookedTouchDialog.getByRole('button', { name: /iets van overgehouden/i }).click();
  expect(
    await collectDialogTooSmall(),
    'Te kleine touch-targets (< 44px) in CookedPantryDrawer'
  ).toEqual([]);
  await page.keyboard.press('Escape');

  // Touch-targets in CookingAssistantDrawer (gevuld), AiSettingsPanel en aangepast recept
  await page.evaluate(() => {
    window.localStorage.setItem(
      'receptenboek:v1:ai-config',
      JSON.stringify({ version: 1, geminiApiKey: 'AIzaTouchTest', model: 'gemini-4-hydrogen' })
    );
  });
  await page.goto('/recept/hutspot', { waitUntil: 'domcontentloaded' });
  await page.locator('h1').waitFor({ state: 'visible' });
  await page.getByRole('button', { name: /open kookassistent/i }).click();
  await page.getByRole('dialog', { name: /kookassistent/i }).waitFor({ state: 'visible' });
  expect(
    await collectDialogTooSmall(),
    'Te kleine touch-targets (< 44px) in CookingAssistantDrawer'
  ).toEqual([]);
  await page.keyboard.press('Escape');

  await page.getByRole('button', { name: /^voorraad \(\d+\)/i }).click();
  await page.getByRole('dialog').locator('.pantry-sync-btn').click();
  await page.getByRole('tab', { name: /kookassistent/i }).click();
  expect(
    await collectDialogTooSmall(),
    'Te kleine touch-targets (< 44px) in AiSettingsPanel'
  ).toEqual([]);
  await page.keyboard.press('Escape');
});

test('desktop toetsenbordnavigatie: Tab, "/" zoeksneltoets en focus-trap in alle 3 dialogs', async ({
  page,
}, testInfo) => {
  test.skip(testInfo.project.name !== 'desktop', 'Alleen van toepassing op desktop project');

  await page.goto('/', { waitUntil: 'domcontentloaded' });
  await page.locator('h1').waitFor({ state: 'visible' });

  await page.keyboard.press('Tab');
  const activeTag = await page.evaluate(() => document.activeElement?.tagName ?? '');
  expect(activeTag, 'Eerste Tab moet focus verplaatsen vanaf BODY').not.toBe('');

  await page.keyboard.press('/');
  await expect(page.getByRole('searchbox')).toBeFocused();

  // 1. Focus-trap in interactieve Voorraadkast-drawer
  const pantryButton = page.getByRole('button', { name: /^voorraad \(\d+\)/i });
  await pantryButton.click();
  const drawer = page.getByRole('dialog', { name: /mijn voorraadkast/i });
  await expect(drawer).toBeVisible();
  await expect(drawer.getByRole('searchbox')).toBeFocused();

  for (let i = 0; i < 6; i++) {
    await page.keyboard.press('Tab');
    const insideDrawer = await page.evaluate(() => {
      const dialog = document.querySelector('[role="dialog"]');
      return Boolean(dialog && dialog.contains(document.activeElement));
    });
    expect(insideDrawer, 'Tab-focus moet binnen Voorraadkast-drawer blijven').toBe(true);
  }
  await page.keyboard.press('Escape');
  await expect(drawer).toBeHidden();
  await expect(pantryButton).toBeFocused();

  // 2. Focus-trap in AddOnPickerDrawer ("Ander recept")
  await page.goto('/recept/hutspot', { waitUntil: 'domcontentloaded' });
  const pickerBtn = page.getByRole('button', { name: /ander recept/i });
  await pickerBtn.click();
  const pickerDialog = page.getByRole('dialog', { name: /recept erbij combineren/i });
  await expect(pickerDialog).toBeVisible();

  for (let i = 0; i < 6; i++) {
    await page.keyboard.press('Tab');
    const insidePicker = await page.evaluate(() => {
      const dialog = document.querySelector('[role="dialog"]');
      return Boolean(dialog && dialog.contains(document.activeElement));
    });
    expect(insidePicker, 'Tab-focus moet binnen AddOnPickerDrawer blijven').toBe(true);
  }
  await page.keyboard.press('Escape');
  await expect(pickerDialog).toBeHidden();
  await expect(pickerBtn).toBeFocused();

  // 3. Focus-trap in Live A4-voorbeeld modal
  const previewBtn = page.getByRole('button', { name: /voorbeeld/i });
  await previewBtn.click();
  const previewDialog = page.getByRole('dialog', { name: /a4-voorbeeld/i });
  await expect(previewDialog).toBeVisible();

  for (let i = 0; i < 6; i++) {
    await page.keyboard.press('Tab');
    const insidePreview = await page.evaluate(() => {
      const dialog = document.querySelector('[role="dialog"]');
      return Boolean(dialog && dialog.contains(document.activeElement));
    });
    expect(insidePreview, 'Tab-focus moet binnen A4-voorbeeld modal blijven').toBe(true);
  }
  await page.keyboard.press('Escape');
  await expect(previewDialog).toBeHidden();
  await expect(previewBtn).toBeFocused();

  // 4. Focus-trap in ShoppingRecipePickerDrawer op /boodschappen + focusbehoud bij eerste losse item & leegmaken
  await page.goto('/boodschappen', { waitUntil: 'domcontentloaded' });
  await page.evaluate(() => window.localStorage.clear());
  await page.reload({ waitUntil: 'domcontentloaded' });

  const shoppingAddBtn = page.getByRole('button', { name: /^gerecht toevoegen$/i });
  await shoppingAddBtn.click();
  const shoppingPicker = page.getByRole('dialog', { name: /gerecht op boodschappenlijst/i });
  await expect(shoppingPicker).toBeVisible();
  await expect(shoppingPicker.getByRole('searchbox')).toBeFocused();

  for (let i = 0; i < 6; i++) {
    await page.keyboard.press('Tab');
    const insideShoppingPicker = await page.evaluate(() => {
      const dialog = document.querySelector('[role="dialog"]');
      return Boolean(dialog && dialog.contains(document.activeElement));
    });
    expect(
      insideShoppingPicker,
      'Tab-focus moet binnen ShoppingRecipePickerDrawer blijven'
    ).toBe(true);
  }
  await page.keyboard.press('Escape');
  await expect(shoppingPicker).toBeHidden();
  await expect(shoppingAddBtn).toBeFocused();

  // Eerste losse item vanuit lege staat -> focus blijft op het invoerveld (verdwijnt niet naar body)
  const firstCustomInput = page.getByRole('textbox', { name: /los boodschappenitem/i });
  await firstCustomInput.fill('Keukenrol');
  await firstCustomInput.press('Enter');
  await expect(
    page.getByRole('textbox', { name: /los boodschappenitem/i })
  ).toBeFocused();

  // Lijst leegmaken -> focus springt direct naar "Ongedaan maken" knop
  await page.getByRole('button', { name: /lijst leegmaken/i }).click();
  await expect(page.getByRole('button', { name: /ongedaan maken/i })).toBeFocused();

  // 5. Focus-trap & Escape focus-herstel in FinishShoppingDrawer en CookedPantryDrawer
  await page.getByRole('button', { name: /ongedaan maken/i }).click();
  await page.getByRole('button', { name: /^gerecht toevoegen$/i }).click();
  await page
    .getByRole('dialog', { name: /gerecht op boodschappenlijst/i })
    .getByRole('button', { name: /klassieke smeuïge hutspot/i })
    .click();
  await page.keyboard.press('Escape');

  await page
    .getByRole('region', { name: /boodschappen om te halen/i })
    .locator('input[type="checkbox"]')
    .first()
    .check();
  const finishBtn = page.getByRole('button', { name: /klaar met winkelen \(1\)/i });
  await finishBtn.click();
  const finishDlg = page.getByRole('dialog', { name: /klaar met winkelen/i });
  await expect(finishDlg).toBeVisible();
  for (let i = 0; i < 6; i++) {
    await page.keyboard.press('Tab');
    const insideFinish = await page.evaluate(() => {
      const dialog = document.querySelector('[role="dialog"]');
      return Boolean(dialog && dialog.contains(document.activeElement));
    });
    expect(insideFinish, 'Tab-focus moet binnen FinishShoppingDrawer blijven').toBe(true);
  }
  await page.keyboard.press('Escape');
  await expect(finishDlg).toBeHidden();
  await expect(finishBtn).toBeFocused();

  const cookedBtn = page
    .getByRole('button', { name: /gekookt — werk voorraad bij voor klassieke smeuïge hutspot/i });
  await cookedBtn.click();
  const cookedDlg = page.getByRole('dialog', { name: /gekookt! wat is nu op/i });
  await expect(cookedDlg).toBeVisible();
  for (let i = 0; i < 6; i++) {
    await page.keyboard.press('Tab');
    const insideCooked = await page.evaluate(() => {
      const dialog = document.querySelector('[role="dialog"]');
      return Boolean(dialog && dialog.contains(document.activeElement));
    });
    expect(insideCooked, 'Tab-focus moet binnen CookedPantryDrawer blijven').toBe(true);
  }
  await page.keyboard.press('Escape');
  await expect(cookedDlg).toBeHidden();
  await expect(cookedBtn).toBeFocused();
});

test('zoeken op combinatie, rolfilter, lege staat en URL-behoud op overzicht', async ({ page }) => {
  const errors = attachErrorCollectors(page);

  await page.goto('/', { waitUntil: 'domcontentloaded' });
  await expect(page.getByRole('heading', { name: /klassieke smeuïge hutspot/i })).toBeVisible();

  // Zoek op combinatie ("hutspot gehaktbal") vindt Hutspot direct via gekoppelde titels
  const searchBox = page.getByRole('searchbox');
  await searchBox.fill('hutspot gehaktbal');
  await expect(page.getByRole('heading', { name: /klassieke smeuïge hutspot/i })).toBeVisible();

  // Lege staat + wissen
  await searchBox.fill('onbestaand-gerecht');
  await expect(page.getByRole('heading', { name: /geen recepten voor deze selectie/i })).toBeVisible();
  await page.getByRole('button', { name: /alle filters wissen/i }).click();
  await expect(searchBox).toHaveValue('');

  // Rolfilter "Erbij" toont bijgerechten en verbergt hoofdgerechten
  await page.getByRole('button', { name: /^erbij \(/i }).click();
  await expect(page.getByRole('heading', { name: /oma's sappige gehaktballen/i })).toBeVisible();
  await expect(page.getByRole('heading', { name: /gelderse rookworst/i })).toBeVisible();
  await expect(page.getByRole('heading', { name: /honing-mosterd glaze/i })).toBeVisible();
  await expect(page.getByRole('heading', { name: /klassieke smeuïge hutspot/i })).toBeHidden();

  await page.getByRole('button', { name: /filters wissen/i }).click();
  await page.getByRole('button', { name: /^Laag$/i }).click();
  await page.getByRole('button', { name: /Pasta, Rijst & Noedels/i }).click();
  await page.getByRole('link', { name: /sticky korean beef noodles/i }).click();

  await expect(page).toHaveURL(/\/recept\/sticky-korean-beef-noodles$/);
  await expect(page).toHaveTitle(/Sticky Korean Beef Noodles \(4 pers\.\)/);

  await page.getByRole('link', { name: /alle recepten/i }).click();
  await expect(page).toHaveURL(/effort=Laag/);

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

  // 1. Kies "+ Oma's sappige Gehaktballen"
  await page.getByRole('button', { name: /\+ oma's sappige gehaktballen/i }).click();
  await expect(page).toHaveURL(/erbij=omas-gehaktballen/);
  await expect(page.getByRole('heading', { level: 1 })).toContainText(
    "Klassieke smeuïge Hutspot + Oma's sappige Gehaktballen"
  );

  // Samengevoegde roomboter (30g + 50g = 80 gram) + kosten € 10,00
  const grocerySidebar = page.getByRole('complementary', {
    name: /boodschappen en keukengerei/i,
  });
  await expect(grocerySidebar).toContainText('80 gram roomboter');
  await expect(grocerySidebar).toContainText('500 gram half-om-half gehakt');
  await expect(page.locator('.recipe-meta-bar')).toContainText('~€ 10,00 extra');

  // Botsingsvrije stap-vinkjes (Hutspot stap 1 heeft geen invloed op Gehaktballen stap 1)
  const hutspotStep1 = page.getByRole('checkbox', { name: /hutspot — stap 1/i });
  const ballsStep1 = page.getByRole('checkbox', { name: /gehaktballen — stap 1/i });
  await hutspotStep1.check();
  await expect(hutspotStep1).toBeChecked();
  await expect(ballsStep1).not.toBeChecked();

  // 2. Met 1 tik wisselen naar Rookworst voor morgen
  await page.getByRole('button', { name: /\+ gelderse rookworst/i }).click();
  await expect(page).toHaveURL(/erbij=rookworst-met-stamppotjus/);
  await expect(grocerySidebar).toContainText('70 gram roomboter');
  await expect(grocerySidebar).toContainText('2 stuks Gelderse rookworst');

  // 3. Schaal naar 2 personen -> 1 stuk Gelderse rookworst
  await page.getByRole('button', { name: 'Minder personen' }).click();
  await page.getByRole('button', { name: 'Minder personen' }).click();
  await expect(page.getByTestId('personen-count')).toHaveText('2 personen');
  await expect(grocerySidebar).toContainText('1 stuk Gelderse rookworst');

  // 4. Open live A4-voorbeeld en test "Verberg voorraad" toggle op de printkaart
  await page.getByRole('button', { name: /voorbeeld/i }).click();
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

  // 5. Via "+ Ander recept" een 2e gerecht stapelen -> beide aanbevolen chips actief, 1 uitzetten laat andere staan
  await page.getByRole('button', { name: /ander recept/i }).click();
  const pickerDialog = page.getByRole('dialog', { name: /recept erbij combineren/i });
  await pickerDialog.getByRole('button', { name: /oma's sappige gehaktballen/i }).click();
  await pickerDialog.getByRole('button', { name: /klaar \(2 gekozen\)/i }).click();
  await expect(page).toHaveURL(/erbij=rookworst-met-stamppotjus%2Comas-gehaktballen|erbij=rookworst-met-stamppotjus,omas-gehaktballen/);

  const ballsChip = page.getByRole('button', { name: /\+ oma's sappige gehaktballen/i });
  const worstChip = page.getByRole('button', { name: /\+ gelderse rookworst/i });
  await expect(ballsChip).toHaveAttribute('aria-pressed', 'true');
  await expect(worstChip).toHaveAttribute('aria-pressed', 'true');
  await worstChip.click();
  await expect(worstChip).toHaveAttribute('aria-pressed', 'false');
  await expect(ballsChip).toHaveAttribute('aria-pressed', 'true');

  // 6. Omgekeerde koppeling vanaf los recept "Oma's gehaktballen"
  await page.goto('/recept/omas-gehaktballen', { waitUntil: 'domcontentloaded' });
  await page.getByRole('link', { name: /combineer met klassieke smeuïge hutspot/i }).click();
  await expect(page).toHaveURL(/\/recept\/hutspot\?erbij=omas-gehaktballen/);

  // 7. Multi-select chips (3 componenten): Gebraden Varkenshaas + Snelle Aardappel Roast + Komkommersla
  await page.goto('/recept/gebraden-varkenshaas', { waitUntil: 'domcontentloaded' });
  const roastChip = page.getByRole('button', { name: /\+ snelle aardappel roast/i });
  const komkommerChip = page.getByRole('button', { name: /\+ frisse zoetzure komkommersla/i });
  await roastChip.click();
  await komkommerChip.click();
  await expect(roastChip).toHaveAttribute('aria-pressed', 'true');
  await expect(komkommerChip).toHaveAttribute('aria-pressed', 'true');
  await expect(page).toHaveURL(
    /erbij=snelle-aardappel-roast(%2C|,)zoetzure-komkommersla/
  );
  await expect(page.getByRole('heading', { level: 1 })).toContainText(
    'Gebraden Varkenshaas in Roomboter + Snelle Aardappel Roast uit de Oven + Frisse Zoetzure Komkommersla'
  );

  // Komkommersla als los recept toont "Lekker bij" meerdere andere hoofdgerechten
  await page.goto('/recept/zoetzure-komkommersla', { waitUntil: 'domcontentloaded' });
  await expect(
    page.getByRole('link', { name: /combineer met gebraden varkenshaas/i })
  ).toBeVisible();
  await expect(
    page.getByRole('link', { name: /combineer met stoofvlees/i })
  ).toBeVisible();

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

  await expect(page.getByTestId('personen-count')).toHaveText('4 personen');
  await page.getByRole('button', { name: 'Minder personen' }).click();
  await page.getByRole('button', { name: 'Minder personen' }).click();
  await expect(page.getByTestId('personen-count')).toHaveText('2 personen');
  await expect(page.locator('.screen-only')).toContainText('250 gram rundergehakt');
  await expect(page.locator('.screen-only')).toContainText('½ ui');

  const grocerySidebar = page.getByRole('complementary', {
    name: /boodschappen en keukengerei/i,
  });
  await page.getByRole('button', { name: /verberg voorraad/i }).click();
  await expect(grocerySidebar).not.toContainText('sojasaus');

  const beefCheckbox = grocerySidebar
    .locator('label.check-row', { hasText: 'rundergehakt' })
    .locator('input[type="checkbox"]');
  await beefCheckbox.check();
  await page.getByRole('checkbox', { name: /stap 1/i }).check();

  await page.reload({ waitUntil: 'domcontentloaded' });
  await expect(page.getByTestId('personen-count')).toHaveText('2 personen');
  await expect(
    grocerySidebar
      .locator('label.check-row', { hasText: 'rundergehakt' })
      .locator('input[type="checkbox"]')
  ).toBeChecked();

  await page.getByRole('button', { name: /kopieer lijst/i }).click();
  await expect(page.getByRole('status')).toBeVisible();

  await page.getByRole('button', { name: /reset alle vinkjes/i }).click();
  await page.getByRole('button', { name: /basis \(4\)/i }).click();
  await expect(page.getByTestId('personen-count')).toHaveText('4 personen');

  expect(errors.pageErrors).toEqual([]);
  expect(errors.consoleErrors).toEqual([]);
});

test('interactieve voorraadkast: zoeken, vlees aan/uit, eigen item, Minste te halen & eenmalig recept-afvinken zonder voorraadmutatie', async ({
  page,
}) => {
  const errors = attachErrorCollectors(page);

  await page.goto('/', { waitUntil: 'domcontentloaded' });
  await page.evaluate(() => window.localStorage.clear());
  await page.reload({ waitUntil: 'domcontentloaded' });

  const pantryHeaderBtn = page.getByRole('button', { name: /^voorraad \(22\)$/i });
  await expect(pantryHeaderBtn).toBeVisible();
  await pantryHeaderBtn.click();

  const drawer = page.getByRole('dialog', { name: /mijn voorraadkast/i });
  await expect(drawer).toBeVisible();

  // 1. Zoek naar rookworst (vlees) en zet AAN -> teller wordt 23
  const pantrySearch = drawer.getByRole('searchbox');
  await pantrySearch.fill('rookworst');
  const rookworstSwitch = drawer.getByRole('switch', { name: /rookworst/i });
  await expect(rookworstSwitch).toHaveAttribute('aria-checked', 'false');
  await rookworstSwitch.click();
  await expect(rookworstSwitch).toHaveAttribute('aria-checked', 'true');
  await expect(drawer.getByRole('button', { name: /klaar \(23 in huis\)/i })).toBeVisible();

  // 2. Voeg een lang eigen los ingrediënt toe vanuit de zoekbalk (zonder horizontale overflow op 390px) en verwijder het weer
  await pantrySearch.fill('gerookt paprikapoeder extra mild');
  const drawerOverflow = await page.evaluate(() => {
    const dlg = document.querySelector('[role="dialog"]') as HTMLElement | null;
    const body = dlg?.querySelector('.drawer-body') as HTMLElement | null;
    return {
      dialogOverflow: dlg ? dlg.scrollWidth - dlg.clientWidth : 0,
      bodyOverflow: body ? body.scrollWidth - body.clientWidth : 0,
    };
  });
  expect(
    drawerOverflow.dialogOverflow,
    `Horizontale overflow in Voorraad-drawer bij lang eigen ingrediënt: ${drawerOverflow.dialogOverflow}px`
  ).toBeLessThanOrEqual(1);
  expect(
    drawerOverflow.bodyOverflow,
    `Horizontale overflow in Voorraad-drawer body bij lang eigen ingrediënt: ${drawerOverflow.bodyOverflow}px`
  ).toBeLessThanOrEqual(1);

  await drawer.getByRole('button', { name: /voeg .*gerookt paprikapoeder extra mild.* toe/i }).click();
  await expect(drawer.getByRole('button', { name: /klaar \(24 in huis\)/i })).toBeVisible();
  await drawer.getByRole('button', { name: /verwijder gerookt paprikapoeder extra mild/i }).click();
  await expect(drawer.getByRole('button', { name: /klaar \(23 in huis\)/i })).toBeVisible();

  // Focus mag na verwijderen van eigen item NIET terugvallen op document.body buiten de dialog
  await page.waitForTimeout(50);
  const focusInsideDrawerAfterDelete = await page.evaluate(() => {
    const dlg = document.querySelector('[role="dialog"]');
    return Boolean(dlg && dlg.contains(document.activeElement));
  });
  expect(
    focusInsideDrawerAfterDelete,
    'Focus moet binnen de Voorraad-drawer blijven na verwijderen van een eigen ingrediënt'
  ).toBe(true);

  // Sluit drawer -> Header toont nu Voorraad (23)
  await drawer.getByRole('button', { name: /klaar \(23 in huis\)/i }).click();
  await expect(page.getByRole('button', { name: /^voorraad \(23\)$/i })).toBeVisible();

  // 3. Sorteer op "Minste te halen" -> Gelderse Rookworst met snelle stamppotjus (0 te halen, € 0,00) bovenaan
  await page.getByRole('button', { name: 'Minste te halen' }).click();
  await expect(page).toHaveURL(/sort=minste/);
  const firstCard = page.locator('.recipe-card').first();
  await expect(firstCard).toContainText('Gelderse Rookworst met snelle stamppotjus');
  await expect(firstCard).toContainText('€ 0,00 (alles in huis)');
  await expect(firstCard).toContainText('Alles in huis');

  // 4. Open Hutspot + Rookworst: rookworst heeft nu de Voorraad-pil, kosten zijn gedaald vanaf € 10,00
  await page.goto('/recept/hutspot?erbij=rookworst-met-stamppotjus', {
    waitUntil: 'domcontentloaded',
  });
  const grocerySidebar = page.getByRole('complementary', {
    name: /boodschappen en keukengerei/i,
  });
  const worstRow = grocerySidebar.locator('label.check-row', {
    hasText: '2 stuks Gelderse rookworst',
  });
  await expect(worstRow).toContainText('Voorraad');
  await expect(page.locator('.recipe-meta-bar')).toContainText('normaal ~€ 10,00');

  // 5. Vink "kruimige aardappelen" eenmalig af op het recept -> blijft staan (niet weggehaald!),
  //    kosten dalen verder, maar vaste voorraad voor Aardappelen blijft UIT!
  const potatoRow = grocerySidebar.locator('label.check-row', {
    hasText: 'kruimige aardappelen',
  });
  const potatoCheckbox = potatoRow.locator('input[type="checkbox"]');
  await potatoCheckbox.check();
  await expect(potatoRow).toBeVisible();
  await expect(potatoCheckbox).toBeChecked();

  // Open "Voorraad aanpassen" -> direct voorgefilterd op "Dit recept"
  await page.getByRole('button', { name: /voorraad aanpassen/i }).click();
  await expect(drawer).toBeVisible();
  await expect(
    drawer.getByRole('button', { name: /^dit recept \(/i })
  ).toHaveAttribute('aria-pressed', 'true');
  const potatoSwitch = drawer.getByRole('switch', { name: /aardappelen \(kruimig\)/i });
  await expect(potatoSwitch).toHaveAttribute('aria-checked', 'false');

  // 6. Herstel naar Standaard 22 en herlaad -> persistentie klopt
  await drawer.getByRole('button', { name: /standaard 22/i }).click();
  await drawer.getByRole('button', { name: /klaar \(22 in huis\)/i }).click();
  await page.reload({ waitUntil: 'domcontentloaded' });
  await expect(page.getByRole('button', { name: /^voorraad \(22\)$/i })).toBeVisible();
  await expect(
    grocerySidebar
      .locator('label.check-row', { hasText: 'kruimige aardappelen' })
      .locator('input[type="checkbox"]')
  ).toBeChecked();

  expect(errors.pageErrors).toEqual([]);
  expect(errors.consoleErrors).toEqual([]);
});

test('GitHub Gist voorraad-sync: 1-klik setup, lokale QR-code, #sync-setup koppel-link, 401 herstel & loskoppelen', async ({
  page,
}, testInfo) => {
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
        body: JSON.stringify({
          id: 'abcdef1234567890',
          updated_at: '2026-11-26T21:10:00Z',
        }),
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
        body: JSON.stringify({
          id: 'abcdef1234567890',
          updated_at: '2026-11-26T21:12:00Z',
        }),
      });
      return;
    }

    await route.continue();
  });

  // 1. Open Voorraad -> Sync paneel -> nieuwe privé-sync starten
  await page.goto('/', { waitUntil: 'domcontentloaded' });
  await page.evaluate(() => window.localStorage.clear());
  await page.reload({ waitUntil: 'domcontentloaded' });

  await page.getByRole('button', { name: /^voorraad \(22\)$/i }).click();
  const drawer = page.getByRole('dialog', {
    name: /mijn voorraadkast|voorraad synchroniseren/i,
  });
  await expect(drawer).toBeVisible();

  await drawer
    .getByRole('button', { name: /^(sync|gesynct|syncen…|wachtrij|sync-fout)$/i })
    .click();
  await expect(page.getByRole('heading', { name: /voorraad synchroniseren/i })).toBeVisible();

  // Controleer nul horizontale overflow & touch-targets op mobiel in Sync-paneel
  if (testInfo.project.name === 'mobile') {
    const syncAudit = await page.evaluate(() => {
      const dlg = document.querySelector('[role="dialog"]') as HTMLElement | null;
      if (!dlg) return { overflow: 0, tooSmall: [] as Array<{ label: string; w: number; h: number }> };
      const candidates = Array.from(
        dlg.querySelectorAll<HTMLElement>('button, input:not([type="hidden"])')
      );
      const tooSmall: Array<{ label: string; w: number; h: number }> = [];
      for (const el of candidates) {
        const style = window.getComputedStyle(el);
        if (style.display === 'none' || style.visibility === 'hidden') continue;
        const rect = el.getBoundingClientRect();
        if (rect.width === 0 || rect.height === 0) continue;
        if (rect.width < 44 || rect.height < 44) {
          tooSmall.push({
            label: (el.getAttribute('aria-label') || el.innerText || el.tagName).trim().slice(0, 40),
            w: Math.round(rect.width),
            h: Math.round(rect.height),
          });
        }
      }
      return {
        overflow: dlg.scrollWidth - dlg.clientWidth,
        tooSmall,
      };
    });
    expect(syncAudit.overflow).toBeLessThanOrEqual(1);
    expect(syncAudit.tooSmall).toEqual([]);
  }

  await drawer.locator('#sync-token-input').fill('ghp_test_token_v1');
  await drawer.getByRole('button', { name: /nieuwe privé-sync starten/i }).click();

  await expect(drawer).toContainText('Automatische sync actief');
  expect(createCalls).toBe(1);

  // 2. Toon lokale koppel-QR-code (data:image/png, nul externe QR-requests!)
  await drawer.getByRole('button', { name: /toon koppel-qr-code/i }).click();
  const qrImg = drawer.getByRole('img', { name: /koppel-qr-code/i });
  await expect(qrImg).toBeVisible();
  const qrSrc = await qrImg.getAttribute('src');
  expect(qrSrc).toMatch(/^data:image\/png;base64,/);

  // Header toont nu subtiele synced-status
  await page.keyboard.press('Escape');
  await expect(page.getByRole('button', { name: /^voorraad \(22\)$/i })).toHaveAttribute(
    'data-sync-status',
    'synced'
  );

  // 3. Simuleer remote wijziging (rookworst aan) + 2e apparaat via #sync-setup koppel-link
  gistState = {
    app: 'v0lky1-receptenboek',
    schemaVersion: 1,
    pantry: {
      version: 1,
      addedIds: ['rookworst'],
      removedDefaultIds: [],
      customItems: [],
      updatedAt: '2026-11-26T21:15:00.000Z',
      itemUpdatedAt: {
        rookworst: '2026-11-26T21:15:00.000Z',
      },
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

  // Hash moet DIRECT gewist zijn uit de URL-balk (privacy-invariant)
  const remainingHash = await page.evaluate(() => window.location.hash);
  expect(remainingHash).toBe('');

  const pairingModal = page.getByRole('dialog', { name: /voorraad-sync koppelen/i });
  await expect(pairingModal).toBeVisible();

  // Controleer dat de koppel-modal en knoppen nooit horizontaal afknippen op mobiel en desktop
  const modalClipping = await pairingModal.evaluate((el) => {
    const issues: string[] = [];
    if (el.scrollWidth > el.clientWidth + 1) {
      issues.push(`dialog:${el.scrollWidth}>${el.clientWidth}`);
    }
    for (const btn of Array.from(el.querySelectorAll<HTMLElement>('button'))) {
      if (btn.scrollWidth > btn.clientWidth + 1) {
        issues.push(`btn:${btn.innerText.trim()}:${btn.scrollWidth}>${btn.clientWidth}`);
      }
    }
    return issues;
  });
  expect(modalClipping).toEqual([]);

  await pairingModal.getByRole('button', { name: /koppelen & synchroniseren/i }).click();
  await expect(pairingModal).toBeHidden();

  // Remote rookworst is nu samengevoegd -> 23 op voorraad!
  await expect(page.getByRole('button', { name: /^voorraad \(23\)$/i })).toBeVisible();
  await expect(page.getByRole('button', { name: /^voorraad \(23\)$/i })).toHaveAttribute(
    'data-sync-status',
    'synced'
  );

  // 4. Test 401 foutafhandeling & herstel via "Token vernieuwen"
  rejectNextWith401 = true;
  await page.getByRole('button', { name: /^voorraad \(23\)$/i }).click();
  await drawer
    .getByRole('button', { name: /^(sync|gesynct|syncen…|wachtrij|sync-fout)$/i })
    .click();
  await drawer.getByRole('button', { name: /nu synchroniseren/i }).click();

  await expect(drawer.getByRole('alert')).toContainText(/ongeldig of verlopen/i);
  await drawer.locator('#sync-refresh-token').fill('ghp_test_token_v2');
  await drawer.getByRole('button', { name: /opslaan & testen/i }).click();
  await expect(drawer).toContainText('Token vernieuwd');

  // 5. Loskoppelen -> token gewist, lokale voorraad (23) blijft behouden
  await drawer.getByRole('button', { name: /apparaat loskoppelen/i }).click();
  await drawer.getByRole('button', { name: /ja, loskoppelen/i }).click();
  await expect(drawer).toContainText(/losgekoppeld/i);
  await page.keyboard.press('Escape');
  await expect(page.getByRole('button', { name: /^voorraad \(23\)$/i })).toHaveAttribute(
    'data-sync-status',
    'unconfigured'
  );

  expect(errors.pageErrors).toEqual([]);
  // Filter uitsluitend de bewust gesimuleerde 401-response uit stap 4
  const unexpectedConsoleErrors = errors.consoleErrors.filter(
    (msg) => !msg.includes('status of 401')
  );
  expect(unexpectedConsoleErrors).toEqual([]);
});

test('dark mode toggle + pinned recipes bovenaan (overzicht, detailpagina, picker & Gist-sync)', async ({
  page,
}) => {
  const errors = attachErrorCollectors(page);

  const savedBox: {
    payload: {
      app: string;
      schemaVersion: number;
      pantry: Record<string, unknown>;
      pins?: {
        version: number;
        pinnedIds: string[];
        updatedAt?: string;
        itemUpdatedAt?: Record<string, string>;
      };
    } | null;
  } = { payload: null };

  await page.route('https://api.github.com/gists**', async (route) => {
    const req = route.request();
    const method = req.method();
    if (method === 'POST') {
      const body = req.postDataJSON() as { files: Record<string, { content: string }> };
      savedBox.payload = JSON.parse(body.files['receptenboek-voorraad.json'].content);
      await route.fulfill({
        status: 201,
        headers: { ETag: '"etag-pins-1"' },
        contentType: 'application/json',
        body: JSON.stringify({ id: 'fedcba9876543210', updated_at: '2026-11-26T22:45:00Z' }),
      });
      return;
    }
    if (method === 'GET') {
      await route.fulfill({
        status: 200,
        headers: { ETag: '"etag-pins-2"' },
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
    if (method === 'PATCH') {
      const body = req.postDataJSON() as { files: Record<string, { content: string }> };
      savedBox.payload = JSON.parse(body.files['receptenboek-voorraad.json'].content);
      await route.fulfill({
        status: 200,
        headers: { ETag: '"etag-pins-3"' },
        contentType: 'application/json',
        body: JSON.stringify({ id: 'fedcba9876543210', updated_at: '2026-11-26T22:47:00Z' }),
      });
      return;
    }
    await route.continue();
  });

  await page.goto('/', { waitUntil: 'domcontentloaded' });
  await page.evaluate(() => window.localStorage.clear());
  await page.reload({ waitUntil: 'domcontentloaded' });

  // 1. Dark mode aanzetten & verifiëren na reload
  const toDarkBtn = page.getByRole('button', { name: /schakel naar donkere modus/i });
  await expect(toDarkBtn).toBeVisible();
  await toDarkBtn.click();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');

  await page.reload({ waitUntil: 'domcontentloaded' });
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  await expect(
    page.getByRole('button', { name: /schakel naar lichte modus/i })
  ).toBeVisible();

  // 2. Pin een recept dat onderaan staat -> springt direct naar positie 1 + Vastgezet (1) chip
  await page
    .getByRole('button', { name: /zet stoofvlees met bokbier en ontbijtkoek vast/i })
    .click();
  await expect(page.locator('.recipe-card').first()).toContainText(
    'Stoofvlees met Bokbier en Ontbijtkoek'
  );
  await expect(page.locator('.recipe-card').first()).toContainText('Vastgezet');
  const pinnedChip = page.getByRole('button', { name: /^vastgezet \(1\)$/i });
  await expect(pinnedChip).toBeVisible();

  // Ook bij "Minste te halen" blijft het vastgezette recept bovenaan staan
  await page.getByRole('button', { name: 'Minste te halen' }).click();
  await expect(page.locator('.recipe-card').first()).toContainText(
    'Stoofvlees met Bokbier en Ontbijtkoek'
  );

  // Filter op "Vastgezet (1)" toont uitsluitend het vastgezette recept
  await pinnedChip.click();
  await expect(page.locator('.recipe-card')).toHaveCount(1);
  await page.getByRole('button', { name: /filters wissen/i }).click();

  // 3. Pin ook een recept vanaf de detailpagina (Komkommersla) -> verschijnt ook in Gist
  await page.goto('/recept/zoetzure-komkommersla', { waitUntil: 'domcontentloaded' });
  const detailPinBtn = page.getByRole('button', { name: /^vastzetten$/i });
  await detailPinBtn.click();
  await expect(page.getByRole('button', { name: /^vastgezet$/i })).toHaveAttribute(
    'aria-pressed',
    'true'
  );

  // 4. Koppel nieuwe privé-Gist -> pins worden direct meegeschreven in de Gist!
  await page.getByRole('button', { name: /^voorraad \(22\)$/i }).click();
  const drawer = page.getByRole('dialog', {
    name: /mijn voorraadkast|voorraad synchroniseren/i,
  });
  await drawer.getByRole('button', { name: /^sync$/i }).click();
  await drawer.locator('#sync-token-input').fill('ghp_pins_sync_token');
  await drawer.getByRole('button', { name: /nieuwe privé-sync starten/i }).click();
  await expect(drawer).toContainText('Automatische sync actief');

  expect(savedBox.payload?.pins?.pinnedIds).toEqual([
    'zoetzure-komkommersla',
    'stoofvlees-met-bokbier',
  ]);

  // 5. Simuleer 2e apparaat via #sync-setup -> gepinde recepten komen direct bovenaan op nieuw apparaat!
  const encodedPairing = Buffer.from(
    JSON.stringify({ v: 1, g: 'fedcba9876543210', t: 'ghp_pins_sync_token' }),
    'utf8'
  )
    .toString('base64')
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');

  await page.evaluate(() => window.localStorage.clear());
  await page.goto(`/#sync-setup=${encodedPairing}`, { waitUntil: 'domcontentloaded' });
  const pairingModal = page.getByRole('dialog', { name: /voorraad-sync koppelen/i });
  await pairingModal.getByRole('button', { name: /koppelen & synchroniseren/i }).click();
  await expect(pairingModal).toBeHidden();

  await expect(page.getByRole('button', { name: /^vastgezet \(2\)$/i })).toBeVisible();
  await expect(page.locator('.recipe-card').nth(0)).toContainText(
    'Frisse Zoetzure Komkommersla met Dille'
  );
  await expect(page.locator('.recipe-card').nth(1)).toContainText(
    'Stoofvlees met Bokbier en Ontbijtkoek'
  );

  expect(errors.pageErrors).toEqual([]);
  expect(errors.consoleErrors).toEqual([]);
});

test('recept-varianten standaard (Sloppy Joes): tijd-/kostenrange op overzicht, live voorraad-range, zoeken op variant en schakelen tussen 4 versies', async ({
  page,
}) => {
  const errors = attachErrorCollectors(page);

  await page.goto('/', { waitUntil: 'domcontentloaded' });
  await page.evaluate(() => window.localStorage.clear());
  await page.reload({ waitUntil: 'domcontentloaded' });

  // 1. Overzichtskaart toont 4 versies, Effort-range, tijdrange en exacte kostenrange € 8,85 – € 17,25
  const searchBox = page.getByRole('searchbox');
  await searchBox.fill('sloppy joes');
  const sloppyCard = page.locator('.recipe-card', { hasText: 'Sloppy Joes' });
  await expect(sloppyCard).toBeVisible();
  await expect(sloppyCard).toContainText('4 versies');
  await expect(sloppyCard).toContainText('Effort: Laag – Gemiddeld');
  await expect(sloppyCard).toContainText('ca. 20–35 min');
  await expect(sloppyCard).toContainText('~€ 8,85 – € 17,25 extra');

  // 2. Zoeken op variant-specifiek ingrediënt ("cheddar") vindt Sloppy Joes en linkt direct naar Smoky BBQ & Cheddar
  await searchBox.fill('cheddar');
  await expect(sloppyCard).toContainText('match in Smoky BBQ & Cheddar');
  await sloppyCard.getByRole('link').click();
  await expect(page).toHaveURL(/\/recept\/sloppy-joes\?variant=smoky-bbq/);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(
    'Sloppy Joes — Smoky BBQ & Cheddar'
  );
  await expect(page.locator('.recipe-meta-bar')).toContainText('~€ 17,25 extra');
  await expect(page.locator('.recipe-meta-bar')).toContainText('ca. 35 minuten');

  const variantGroup = page.getByRole('group', { name: /kies jouw uitvoering/i });
  await expect(
    variantGroup.getByRole('button', { name: 'Smoky BBQ & Cheddar' })
  ).toHaveAttribute('aria-pressed', 'true');

  // Vink stap 1 af op Smoky BBQ
  const smokyStep1 = page.getByRole('checkbox', { name: /stap 1/i });
  await smokyStep1.check();
  await expect(smokyStep1).toBeChecked();

  // 3. Schakel terug naar standaardversie "Budget" -> URL zonder ?variant, prijs € 8,85, stap 1 onafgevinkt!
  await variantGroup.getByRole('button', { name: 'Budget' }).click();
  await expect(page).toHaveURL(/\/recept\/sloppy-joes$/);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Sloppy Joes — Budget');
  await expect(page.locator('.recipe-meta-bar')).toContainText('~€ 8,85 extra');
  await expect(page.locator('.recipe-meta-bar')).toContainText('ca. 20 minuten');
  await expect(page.getByRole('checkbox', { name: /stap 1/i })).not.toBeChecked();

  // 4. Schakel naar "Deluxe + Coleslaw" en controleer A4-printvoorbeeld
  await variantGroup.getByRole('button', { name: 'Deluxe + Coleslaw' }).click();
  await expect(page).toHaveURL(/variant=deluxe-coleslaw/);
  await expect(page.locator('.recipe-meta-bar')).toContainText('~€ 15,50 extra');
  const grocerySidebar = page.getByRole('complementary', {
    name: /boodschappen en keukengerei/i,
  });
  await expect(grocerySidebar).toContainText('fijngesneden spitskool en wortel');

  await page.getByRole('button', { name: /voorbeeld/i }).click();
  const previewDialog = page.getByRole('dialog', { name: /a4-voorbeeld/i });
  await expect(previewDialog).toContainText('Sloppy Joes — Deluxe + Coleslaw');
  await expect(previewDialog).toContainText('fijngesneden spitskool en wortel');
  await page.keyboard.press('Escape');

  // 5. Ongeldige ?variant=onbekend valt veilig terug op Budget met melding
  await page.goto('/recept/sloppy-joes?variant=onbekend', {
    waitUntil: 'domcontentloaded',
  });
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Sloppy Joes — Budget');
  await expect(page.locator('.status-banner')).toContainText('bestaat niet');

  expect(errors.pageErrors).toEqual([]);
  expect(errors.consoleErrors).toEqual([]);
});

test('meer-gerechten boodschappenlijst: toevoegen vanaf Home, RecipeDetail (variant + erbij) en vastgezet, samenvoegen, Toch halen, los Overig item, live voorraad en undo', async ({
  page,
}) => {
  const errors = attachErrorCollectors(page);

  await page.goto('/', { waitUntil: 'domcontentloaded' });
  await page.evaluate(() => window.localStorage.clear());
  await page.reload({ waitUntil: 'domcontentloaded' });

  // 1. Pin Tarta de Santiago en zet hem via 1-tik knop op lege /boodschappen pagina
  await page
    .getByRole('button', { name: /zet tarta de santiago.*vast/i })
    .click();
  await page.getByRole('link', { name: /^boodschappen/i }).click();
  await expect(page).toHaveURL(/\/boodschappen$/);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Boodschappenlijst');

  await page.getByRole('button', { name: /zet 1 vastgezet recept op lijst/i }).click();
  await expect(page.locator('.shopping-entry-card')).toHaveCount(1);
  await expect(page.locator('.shopping-entry-card').first()).toContainText(
    'Tarta de Santiago'
  );

  // 2. Voeg vanaf RecipeDetailPage een samengesteld gerecht toe (Hutspot + Oma's gehaktballen, 6 pers.)
  await page.goto('/recept/hutspot?erbij=omas-gehaktballen', {
    waitUntil: 'domcontentloaded',
  });
  await page.getByRole('button', { name: 'Meer personen' }).click();
  await page.getByRole('button', { name: 'Meer personen' }).click();
  await page.getByRole('button', { name: /^zet op boodschappenlijst$/i }).click();
  await expect(page.locator('.status-banner')).toContainText('6 personen');
  await expect(page.getByRole('button', { name: /^staat op lijst$/i })).toBeVisible();

  // 3. Voeg vanaf RecipeDetailPage een variant-gerecht toe (Gebonden Kippensoep — Prei & Kerrie)
  await page.goto('/recept/klassieke-hollandse-kippensoep?variant=gebonden-kerrie', {
    waitUntil: 'domcontentloaded',
  });
  await page.getByRole('button', { name: /^zet op boodschappenlijst$/i }).click();
  await expect(page.locator('.status-banner')).toContainText('Prei & Kerrie');

  // 4. Snelbalk op HomePage toont 3 gerechten en directe knop naar /boodschappen
  await page.goto('/', { waitUntil: 'domcontentloaded' });
  const quickbar = page.locator('.shopping-quickbar');
  await expect(quickbar).toBeVisible();
  await expect(quickbar).toContainText('3 gerechten');
  await quickbar.getByRole('link', { name: /bekijk lijst/i }).click();
  await expect(page).toHaveURL(/\/boodschappen$/);
  await expect(page.locator('.shopping-entry-card')).toHaveCount(3);

  // 5. Samengevoegde boodschappen bevatten ingrediënten uit alle 3 gerechten met herkomst-tags
  const toBuySection = page.getByRole('region', {
    name: /boodschappen om te halen/i,
  });
  await expect(toBuySection).toContainText('Amandelmeel');
  await expect(toBuySection).toContainText('Kerriepoeder');
  await expect(toBuySection).toContainText('Kippenpoten');

  // 6. Klap "Al op voorraad — even checken" open, controleer samengevoegde Uien en tik "Toch halen"
  await page
    .getByRole('button', { name: /al op voorraad — even checken/i })
    .click();
  const uienPantryRow = page.locator('.shopping-pantry-check-row', {
    hasText: 'Uien',
  });
  await expect(uienPantryRow).toContainText('Nodig:');
  await uienPantryRow.getByRole('button', { name: /toch halen/i }).click();
  await expect(toBuySection).toContainText('Uien');

  // 7. Voeg eigen los non-food item toe ("WC-papier") -> automatisch onder "Overig"
  const customInput = page.getByLabel(/los boodschappenitem toevoegen/i);
  await customInput.fill('WC-papier');
  await expect(page.getByLabel(/afdeling voor los item/i)).toHaveValue('Overig');
  await page.getByRole('button', { name: /^toevoegen$/i }).click();
  await expect(toBuySection).toContainText('Overig');
  await expect(toBuySection).toContainText('WC-papier');

  // 8. Vink Amandelmeel af -> blijft staan na herladen, vaste voorraad blijft 22!
  const amandelCheckbox = toBuySection
    .locator('label.check-row', { hasText: 'Amandelmeel' })
    .locator('input[type="checkbox"]');
  await amandelCheckbox.check();
  await expect(amandelCheckbox).toBeChecked();
  await page.reload({ waitUntil: 'domcontentloaded' });
  await expect(
    page
      .getByRole('region', { name: /boodschappen om te halen/i })
      .locator('label.check-row', { hasText: 'Amandelmeel' })
      .locator('input[type="checkbox"]')
  ).toBeChecked();
  await expect(page.getByRole('button', { name: /^voorraad \(22\)$/i })).toBeVisible();

  // 9. Open "Voorraad aanpassen" vanaf /boodschappen -> voorgefilterd op "Deze lijst" -> zet Kippenpoten aan -> verdwijnt live uit Nog te halen
  await page.getByRole('button', { name: /voorraad aanpassen/i }).click();
  const pantryDialog = page.getByRole('dialog', { name: /mijn voorraadkast/i });
  await expect(
    pantryDialog.getByRole('button', { name: /^deze lijst \(\d+\)$/i })
  ).toHaveAttribute('aria-pressed', 'true');
  await pantryDialog
    .getByRole('switch', { name: /kippenpoten \/ drumsticks/i })
    .click();
  await page.keyboard.press('Escape');
  await expect(
    page.getByRole('region', { name: /boodschappen om te halen/i })
  ).not.toContainText('Kippenpoten');

  // 10. Lijst leegmaken + direct Ongedaan maken herstelt alle 3 gerechten + WC-papier
  await page.getByRole('button', { name: /lijst leegmaken/i }).click();
  await expect(page.locator('.shopping-entry-card')).toHaveCount(0);
  await page.getByRole('button', { name: /ongedaan maken/i }).click();
  await expect(page.locator('.shopping-entry-card')).toHaveCount(3);

  expect(errors.pageErrors).toEqual([]);
  expect(errors.consoleErrors).toEqual([]);
});

test('voorraad-kringloop: Klaar met winkelen (incl. Overig & Undo), Home quickbar, Gekookt op /boodschappen en /recept/:id (incl. Zet op voorraad)', async ({
  page,
}) => {
  const errors = attachErrorCollectors(page);

  await page.goto('/', { waitUntil: 'domcontentloaded' });
  await page.evaluate(() => window.localStorage.clear());
  await page.reload({ waitUntil: 'domcontentloaded' });

  // 1. Zet Hutspot op boodschappenlijst
  await page
    .getByRole('button', {
      name: 'Lijst — zet Klassieke smeuïge Hutspot op boodschappenlijst',
    })
    .click();

  await page.goto('/boodschappen', { waitUntil: 'domcontentloaded' });
  await page.getByRole('heading', { name: 'Boodschappenlijst' }).waitFor({
    state: 'visible',
  });

  // Voeg los non-food (WC-papier) + onbekende losse voeding (Groene pesto) toe
  const customInput = page.getByRole('textbox', { name: /los boodschappenitem/i });
  await customInput.fill('WC-papier');
  await page.getByRole('button', { name: /^toevoegen$/i }).click();
  await customInput.fill('Groene pesto');
  await page.getByRole('button', { name: /^toevoegen$/i }).click();

  const toBuySection = page.getByRole('region', { name: /boodschappen om te halen/i });
  const checkboxes = toBuySection.locator('input[type="checkbox"]');
  const totalChecks = await checkboxes.count();
  expect(totalChecks).toBe(4);
  for (let i = 0; i < totalChecks; i++) {
    await checkboxes.nth(i).check();
  }

  // 2. Open "Klaar met winkelen (4)" -> controleer classificatie + standaardopties
  await page.getByRole('button', { name: /klaar met winkelen \(4\)/i }).click();
  const finishDialog = page.getByRole('dialog', { name: /klaar met winkelen/i });
  await expect(finishDialog).toBeVisible();
  await expect(finishDialog).toContainText('Aardappelen (kruimig)');
  await expect(finishDialog).toContainText('Winterpeen / wortels');
  await expect(finishDialog).toContainText('Groene pesto');
  await expect(finishDialog).toContainText('WC-papier');

  // Standaard 2 bekende items op voorraad, Groene pesto uit, gerechten blijven bewaard
  await finishDialog.getByRole('button', { name: /toevoegen aan voorraad \(2\)/i }).click();
  await expect(finishDialog).toBeHidden();

  // Voorraad gestegen van 22 -> 24; Hutspot staat nog klaar om te koken; WC-papier weg
  await expect(page.getByRole('button', { name: /^voorraad \(24\)$/i })).toBeVisible();
  await expect(toBuySection).toContainText(/klaar om te koken/i);
  await expect(toBuySection).not.toContainText('WC-papier');

  // 3. Test Ongedaan maken -> terug naar 22 en alle 4 vinkjes terug
  await page.getByRole('button', { name: /ongedaan maken/i }).click();
  await expect(page.getByRole('button', { name: /^voorraad \(22\)$/i })).toBeVisible();
  await expect(toBuySection).toContainText('WC-papier');

  // 4. Rond nu nogmaals af, dit keer incl. losse Groene pesto (2 + 1 = 3 -> 25 op voorraad)
  await page.getByRole('button', { name: /klaar met winkelen \(4\)/i }).click();
  const finishDialog2 = page.getByRole('dialog', { name: /klaar met winkelen/i });
  await finishDialog2.getByRole('button', { name: /groene pesto/i }).click();
  await finishDialog2.getByRole('button', { name: /toevoegen aan voorraad \(3\)/i }).click();
  await expect(page.getByRole('button', { name: /^voorraad \(25\)$/i })).toBeVisible();

  // 5. Controleer verfijnde HomePage-quickbar ("Alles in huis · Klaar om te koken")
  await page.getByRole('link', { name: /receptenboek/i }).click();
  await expect(page.locator('.shopping-quickbar')).toContainText(
    /alles in huis · klaar om te koken/i
  );

  // 6. Ga terug naar /boodschappen en klik op "Gekookt" bij Hutspot
  await page.goto('/boodschappen', { waitUntil: 'domcontentloaded' });
  await page
    .getByRole('button', { name: /gekookt — werk voorraad bij voor klassieke smeuïge hutspot/i })
    .click();
  const cookedDialog = page.getByRole('dialog', { name: /gekookt! wat is nu op/i });
  await expect(cookedDialog).toBeVisible();
  await expect(cookedDialog).toContainText('Gebruikt: 3 stuks');

  // Markeer Uien en Aardappelen (kruimig) als Op -> voorraad van 25 -> 23 en Hutspot van lijst
  await cookedDialog.getByRole('button', { name: /uien/i }).click();
  await cookedDialog.getByRole('button', { name: /aardappelen \(kruimig\)/i }).click();
  await cookedDialog.getByRole('button', { name: /markeer 2 items als op/i }).click();
  await expect(cookedDialog).toBeHidden();
  await expect(page.getByRole('button', { name: /^voorraad \(23\)$/i })).toBeVisible();
  await expect(page.locator('.shopping-entry-card')).toHaveCount(0);

  // Ongedaan maken herstelt zowel de 25 voorraaditems als Hutspot op de boodschappenlijst
  await page.getByRole('button', { name: /ongedaan maken/i }).click();
  await expect(page.getByRole('button', { name: /^voorraad \(25\)$/i })).toBeVisible();
  await expect(page.locator('.shopping-entry-card')).toHaveCount(1);

  // 7. Zusterplek op losse receptpagina (/recept/sticky-korean-beef-noodles):
  //    (a) Sluiten bij 0 geselecteerde items wist niets; (b) gedeeltelijk overslaan laat overgeslagen item afgevinkt staan
  await page.goto('/recept/sticky-korean-beef-noodles', { waitUntil: 'domcontentloaded' });
  const beefRow = page.locator('label.check-row', { hasText: 'rundergehakt' }).first();
  const gingerRow = page.locator('label.check-row', { hasText: 'verse gember' }).first();
  await beefRow.locator('input[type="checkbox"]').check();
  await gingerRow.locator('input[type="checkbox"]').check();
  await page.getByRole('button', { name: /zet 2 op voorraad/i }).click();
  const recipeFinishDialog = page.getByRole('dialog', { name: /toevoegen aan voorraad/i });
  await expect(recipeFinishDialog).toContainText('Rundergehakt');
  // Zet beide tijdelijk op Overslaan -> Sluiten wist niets
  await recipeFinishDialog.getByRole('button', { name: /rundergehakt/i }).click();
  await recipeFinishDialog.getByRole('button', { name: /gember/i }).click();
  await recipeFinishDialog.getByRole('button', { name: /^sluiten$/i }).click();
  await expect(beefRow.locator('input[type="checkbox"]')).toBeChecked();
  await expect(gingerRow.locator('input[type="checkbox"]')).toBeChecked();

  // Zet nu alleen Rundergehakt op voorraad (Gember blijft overgeslagen én afgevinkt op recept!)
  await page.getByRole('button', { name: /zet 2 op voorraad/i }).click();
  const recipeFinishDialog2 = page.getByRole('dialog', { name: /toevoegen aan voorraad/i });
  await recipeFinishDialog2.getByRole('button', { name: /gember/i }).click();
  await recipeFinishDialog2.getByRole('button', { name: /toevoegen aan voorraad \(1\)/i }).click();
  await expect(page.getByRole('button', { name: /^voorraad \(26\)$/i })).toBeVisible();
  await expect(gingerRow.locator('input[type="checkbox"]')).toBeChecked();

  // 8. Vink alle bereidingsstappen op Hutspot af -> highlight "Alle stappen klaar!" -> Gekookt-drawer
  await page.goto('/recept/hutspot', { waitUntil: 'domcontentloaded' });
  const stepChecks = page.locator('.steps-list input[type="checkbox"]');
  const stepCount = await stepChecks.count();
  for (let i = 0; i < stepCount; i++) {
    await stepChecks.nth(i).check();
  }
  await expect(page.locator('.post-cook-card--ready')).toContainText('Alle stappen klaar!');
  await page.getByRole('button', { name: /gekookt! voorraad bijwerken/i }).click();
  const recipeCookedDialog = page.getByRole('dialog', { name: /gekookt! wat is nu op/i });
  await expect(recipeCookedDialog).toBeVisible();
  await recipeCookedDialog.getByRole('button', { name: /uien/i }).click();
  await recipeCookedDialog.getByRole('button', { name: /markeer 1 item als op/i }).click();
  await expect(page.getByRole('button', { name: /^voorraad \(25\)$/i })).toBeVisible();

  // Ongedaan maken herstelt ook de geresette recept-stappen én de voorraad
  await page.getByRole('button', { name: /ongedaan maken/i }).click();
  await expect(page.getByRole('button', { name: /^voorraad \(26\)$/i })).toBeVisible();
  await expect(stepChecks.first()).toBeChecked();

  expect(errors.pageErrors).toEqual([]);
  expect(errors.consoleErrors).toEqual([]);
});

test('AI-Kookassistent: live kookcontext, validatieblokkade, 2-traps aanpassing (Niet het origineel + Toon origineel), doorwerking & Definitief opslaan naar GitHub', async ({
  page,
}) => {
  const errors = attachErrorCollectors(page);
  let geminiCallCount = 0;
  let publishedPutCount = 0;

  // Mock Gemini Interactions API
  await page.route('https://generativelanguage.googleapis.com/v1/interactions', async (route) => {
    geminiCallCount++;
    const reqBody = route.request().postDataJSON() as {
      system_instruction?: string;
      input?: Array<{ content?: Array<{ text?: string }> }>;
    };
    const lastText = reqBody?.input?.at(-1)?.content?.[0]?.text ?? '';

    // Testverbinding vanuit Sync & AI instellingen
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

    // 1e echte vraag: stuur bewust ongeldig voorstel met vaste hoeveelheid ("500 gram") om validatieblokkade te testen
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

    // Hersteld / geldig voorstel (stap 2 + uien hoeveelheid aanpassen op basisPersonen)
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
                    'Ik heb je hutspot iets smeuïger gemaakt met extra ui (teruggeschaald naar basis) en een duidelijke stap 2 zonder vaste maten.',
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

  // Mock GitHub Contents API voor "Definitief opslaan in receptenboek"
  await page.route(
    'https://api.github.com/repos/remcovolkers/v0lky1-receptenboek/contents/**',
    async (route) => {
      const url = route.request().url();
      const method = route.request().method();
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
              categorie: 'Stoof, Oven & Comfort',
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

  // 1. Open Hutspot (6 pers., stap 1 al afgevinkt) met lege localStorage -> onboarding Kookhulp
  await page.goto('/recept/hutspot', { waitUntil: 'domcontentloaded' });
  await page.evaluate(() => window.localStorage.clear());
  await page.reload({ waitUntil: 'domcontentloaded' });

  await page.getByRole('button', { name: 'Meer personen' }).click();
  await page.getByRole('button', { name: 'Meer personen' }).click();
  await page.locator('.steps-list input[type="checkbox"]').first().check();

  // Offline / handmatige kooknotitie zonder AI
  await page.getByRole('button', { name: /notitie toevoegen/i }).click();
  await page.locator('#manual-cooking-note').fill('Nootmuskaat vers raspen op het eind');
  await page.locator('.cooking-note-form').getByRole('button', { name: /^opslaan$/i }).click();
  await expect(page.locator('.cooking-notes-list')).toContainText('Nootmuskaat vers raspen');

  // Open zwevende Kookhulp-knop -> toont onboarding + live context (Stap 2 · 6 pers.)
  await page.getByRole('button', { name: /open kookassistent/i }).click();
  const assistantDialog = page.getByRole('dialog', { name: /kookassistent/i });
  await expect(assistantDialog).toBeVisible();
  await expect(assistantDialog).toContainText('Stap 2');
  await expect(assistantDialog).toContainText('6 pers.');

  // Klik "Kookassistent instellen" -> opent direct AI-instellingen tab in PantryDrawer
  await assistantDialog.getByRole('button', { name: /kookassistent instellen/i }).click();
  const settingsDialog = page.getByRole('dialog', { name: /kookassistent \(ai\)/i });
  await expect(settingsDialog).toBeVisible();
  await settingsDialog.locator('#ai-gemini-key-input').fill('AIzaTestBrowserKey123');
  await settingsDialog.getByRole('button', { name: /opslaan & testen/i }).click();
  await expect(settingsDialog).toContainText('Kookassistent verbonden');

  // Koppel ook GitHub recept-schrijftoken voor 2e trap "Definitief opslaan"
  await settingsDialog.locator('#ai-repo-token-input').fill('github_pat_recipe_write');
  await settingsDialog.getByRole('button', { name: /recept-token opslaan/i }).click();
  await expect(settingsDialog).toContainText('GitHub recept-token opgeslagen');
  await page.keyboard.press('Escape');

  // 2. Open Kookhulp opnieuw -> fasebewuste start-chips + validatieblokkade testen
  await page.getByRole('button', { name: /open kookassistent/i }).click();
  await expect(assistantDialog).toBeVisible();
  await expect(assistantDialog.getByRole('button', { name: /hulp bij stap 2/i })).toBeVisible();

  const chatInput = assistantDialog.locator('#cooking-assistant-input');
  await chatInput.fill('Stuur even een ongeldig voorstel met grammen in stap 2');
  await assistantDialog.getByRole('button', { name: /verstuur vraag/i }).click();
  await expect(assistantDialog).toContainText('Voorstel geblokkeerd');
  await expect(assistantDialog).toContainText('500 gram');

  // 3. Klik "Laat assistent herstellen" -> geldig Was -> Wordt voorstel met geschaalde hint
  await assistantDialog.getByRole('button', { name: /laat assistent herstellen/i }).click();
  await expect(assistantDialog).toContainText('Voldoet aan recept- & schaalregels');
  await expect(assistantDialog).toContainText('Voor jouw 6 pers.: 6 stuks uien');
  await assistantDialog.getByRole('button', { name: /pas aan om uit te proberen/i }).click();
  await expect(assistantDialog).toContainText('Toegepast op het recept');
  await page.keyboard.press('Escape');

  // 4. Controleer inline "Aangepast" + "Toon origineel" toggle op het recept
  await expect(page.locator('.recipe-draft-banner')).toContainText('Aangepast recept — nog niet het origineel');
  const modifiedStep = page.locator('.step-card--modified').first();
  await expect(modifiedStep).toContainText('Aangepast');
  await expect(modifiedStep).toContainText('vang een beetje kookvocht op');
  await modifiedStep.getByRole('button', { name: /toon origineel/i }).click();
  await expect(modifiedStep.locator('.inline-original-box')).toBeVisible();
  await modifiedStep.getByRole('button', { name: /^verberg$/i }).click();

  // Controleer dat stap 1-vinkje behouden bleef na live toepassen
  await expect(page.locator('.steps-list input[type="checkbox"]').first()).toBeChecked();

  // 5. Doorwerking op Home (Aangepast-pill) én terug naar Hutspot -> Definitief opslaan in receptenboek
  await page.goto('/', { waitUntil: 'domcontentloaded' });
  const hutspotCard = page
    .locator('.recipe-card')
    .filter({ has: page.getByRole('heading', { name: 'Klassieke smeuïge Hutspot' }) });
  await expect(hutspotCard).toContainText('Aangepast');

  await page.goto('/recept/hutspot', { waitUntil: 'domcontentloaded' });
  await page.getByRole('button', { name: /definitief opslaan in receptenboek/i }).click();
  await page.getByRole('button', { name: /ja, definitief opslaan/i }).click();

  await expect(page.locator('.recipe-draft-banner--published')).toContainText(
    'Definitief opgeslagen in je receptenboek'
  );
  // Inline "Niet het origineel"-labels zijn nu direct weg!
  await expect(page.locator('.step-card--modified')).toHaveCount(0);
  expect(publishedPutCount).toBe(1);
  expect(geminiCallCount).toBeGreaterThanOrEqual(3);

  // 6. Verifieer 2-staps bevestiging bij destructief "Wissen" in AiSettingsPanel
  await page.getByRole('button', { name: /^voorraad \(\d+\)/i }).click();
  const pantryDlg = page.getByRole('dialog');
  await pantryDlg.locator('.pantry-sync-btn').click();
  await pantryDlg.getByRole('tab', { name: /kookassistent/i }).click();
  await pantryDlg.getByRole('button', { name: /^wissen$/i }).first().click();
  await expect(pantryDlg.getByRole('button', { name: /ja, sleutel wissen/i })).toBeVisible();
  await pantryDlg.getByRole('button', { name: /annuleren/i }).click();
  await expect(pantryDlg).toContainText('Kookassistent actief');
  await page.keyboard.press('Escape');

  expect(errors.pageErrors).toEqual([]);
  expect(errors.consoleErrors).toEqual([]);
});
