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

  // 1. Focus-trap in Voorraadkast-drawer
  const pantryButton = page.getByRole('button', { name: 'Voorraad (€0)' });
  await pantryButton.click();
  const drawer = page.getByRole('dialog', { name: /standaard voorraadkast/i });
  await expect(drawer).toBeVisible();

  for (let i = 0; i < 4; i++) {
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
