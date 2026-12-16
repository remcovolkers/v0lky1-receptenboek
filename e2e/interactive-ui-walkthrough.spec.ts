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
