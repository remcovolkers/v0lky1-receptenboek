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
          'button, [role="button"], input:not([type="hidden"]):not([type="checkbox"]):not([type="radio"]), select, nav a[href], .back-link, .brand-link'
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

test('desktop toetsenbordnavigatie: Tab, "/" zoeksneltoets en focus-trap in beide dialogs', async ({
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

  // Focus-trap in Voorraadkast-drawer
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

  await page.keyboard.press('Shift+Tab');
  const insideAfterShiftTab = await page.evaluate(() => {
    const dialog = document.querySelector('[role="dialog"]');
    return Boolean(dialog && dialog.contains(document.activeElement));
  });
  expect(insideAfterShiftTab, 'Shift+Tab-focus moet binnen Voorraadkast-drawer blijven').toBe(true);

  await page.keyboard.press('Escape');
  await expect(drawer).toBeHidden();
  await expect(pantryButton).toBeFocused();

  // Focus-trap in Live A4-voorbeeld modal
  await page.goto('/recept/sticky-korean-beef-noodles', { waitUntil: 'domcontentloaded' });
  const previewBtn = page.getByRole('button', { name: /voorbeeld/i });
  await previewBtn.click();
  const previewDialog = page.getByRole('dialog', { name: /a4-voorbeeld/i });
  await expect(previewDialog).toBeVisible();

  for (let i = 0; i < 5; i++) {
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

test('zoeken, filteren, lege staat, URL-behoud en navigeren naar receptdetail', async ({ page }) => {
  const errors = attachErrorCollectors(page);

  await page.goto('/', { waitUntil: 'domcontentloaded' });
  await expect(page.getByRole('heading', { name: /sticky korean beef noodles/i })).toBeVisible();

  const searchBox = page.getByRole('searchbox');
  await searchBox.fill('onbestaand-gerecht');
  await expect(page.getByRole('heading', { name: /geen recepten voor deze selectie/i })).toBeVisible();

  await page.getByRole('button', { name: /alle filters wissen/i }).click();
  await expect(page.getByRole('heading', { name: /sticky korean beef noodles/i })).toBeVisible();

  await searchBox.fill('gember');
  await expect(page.getByRole('heading', { name: /sticky korean beef noodles/i })).toBeVisible();
  await page.getByRole('button', { name: /zoektekst wissen/i }).click();
  await expect(searchBox).toHaveValue('');

  await page.getByRole('button', { name: /^Laag$/i }).click();
  await page.getByRole('button', { name: /Pasta, Rijst & Noedels/i }).click();
  await page.getByRole('link', { name: /sticky korean beef noodles/i }).click();

  await expect(page).toHaveURL(/\/recept\/sticky-korean-beef-noodles$/);
  await expect(page.getByRole('heading', { level: 1, name: /sticky korean beef noodles/i })).toBeVisible();
  await expect(page).toHaveTitle(/Sticky Korean Beef Noodles \(4 pers\.\)/);

  // Terugnavigeren behoudt actieve filters in URL
  await page.getByRole('link', { name: /alle recepten/i }).click();
  await expect(page).toHaveURL(/effort=Laag/);

  expect(errors.pageErrors).toEqual([]);
  expect(errors.consoleErrors).toEqual([]);
});

test('dynamisch schalen, voorraadfilter, afvinken, persistentie en live A4-voorbeeld', async ({
  page,
}) => {
  const errors = attachErrorCollectors(page);

  await page.goto('/recept/sticky-korean-beef-noodles', { waitUntil: 'domcontentloaded' });
  await page.evaluate(() => window.localStorage.clear());
  await page.reload({ waitUntil: 'domcontentloaded' });

  await expect(page.getByTestId('personen-count')).toHaveText('4 personen');
  await expect(page.locator('.screen-only')).toContainText('500 gram rundergehakt');
  await expect(page.locator('.screen-only')).toContainText('Olie of boter om te bakken');

  // Schaal terug naar 2 personen
  await page.getByRole('button', { name: 'Minder personen' }).click();
  await page.getByRole('button', { name: 'Minder personen' }).click();
  await expect(page.getByTestId('personen-count')).toHaveText('2 personen');
  await expect(page).toHaveTitle(/Sticky Korean Beef Noodles \(2 pers\.\)/);
  await expect(page.locator('.screen-only')).toContainText('250 gram rundergehakt');
  await expect(page.locator('.screen-only')).toContainText('½ ui');
  await expect(page.locator('.screen-only')).toContainText('Olie of boter om te bakken');

  // Voorraadkast verbergen
  const grocerySidebar = page.getByRole('complementary', {
    name: /boodschappen en keukengerei/i,
  });
  await page.getByRole('button', { name: /verberg voorraad/i }).click();
  await expect(grocerySidebar).not.toContainText('sojasaus');
  await expect(grocerySidebar).toContainText('rundergehakt');

  // Afvinken + herladen controleren op localStorage persistentie
  const beefCheckbox = grocerySidebar
    .locator('label.check-row', { hasText: 'rundergehakt' })
    .locator('input[type="checkbox"]');
  await beefCheckbox.check();
  await expect(beefCheckbox).toBeChecked();

  const step1Checkbox = page.getByRole('checkbox', { name: /stap 1/i });
  await step1Checkbox.check();
  await expect(step1Checkbox).toBeChecked();

  await page.reload({ waitUntil: 'domcontentloaded' });
  await expect(page.getByTestId('personen-count')).toHaveText('2 personen');
  await expect(
    grocerySidebar
      .locator('label.check-row', { hasText: 'rundergehakt' })
      .locator('input[type="checkbox"]')
  ).toBeChecked();
  await expect(page.getByRole('checkbox', { name: /stap 1/i })).toBeChecked();

  // Kopieer boodschappen feedback (nu direct in de Boodschappen-sectie)
  await page.getByRole('button', { name: /kopieer lijst/i }).click();
  await expect(page.getByRole('status')).toBeVisible();

  // Live A4-voorbeeld openen met geschaalde porties (2 personen) + basis-kostenlabel
  await page.getByRole('button', { name: /voorbeeld/i }).click();
  const previewDialog = page.getByRole('dialog', { name: /a4-voorbeeld/i });
  await expect(previewDialog).toBeVisible();
  await expect(previewDialog).toContainText('2 personen');
  await expect(previewDialog).toContainText('250 gram rundergehakt');
  await expect(previewDialog).toContainText('basis 4 pers.');
  await page.getByRole('button', { name: /sluit a4-printvoorbeeld/i }).click();
  await expect(previewDialog).toBeHidden();

  // Reset vinkjes en terug naar basis
  await page.getByRole('button', { name: /reset alle vinkjes/i }).click();
  await page.getByRole('button', { name: /basis \(4\)/i }).click();
  await expect(page.getByTestId('personen-count')).toHaveText('4 personen');

  expect(errors.pageErrors).toEqual([]);
  expect(errors.consoleErrors).toEqual([]);
});
