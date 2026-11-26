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
  { url: '/recept/sticky-korean-beef-noodles', readySelector: 'h1' },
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
    await page.waitForTimeout(250);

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

test('WCAG 2.1 AA accessibility-audit (axe-core) op kernroutes, afgevinkte staat en dialogs', async ({
  page,
}) => {
  for (const route of CORE_ROUTES) {
    await page.goto(route.url, { waitUntil: 'domcontentloaded' });
    await page.locator(route.readySelector).first().waitFor({ state: 'visible' });
    await page.waitForTimeout(250);
    await assertNoBlockingAxeViolations(page, route.url);
  }

  // Controleer contrast en a11y ook op afgevinkte boodschappen & bereidingsstappen
  const grocerySidebar = page.getByRole('complementary', {
    name: /boodschappen en keukengerei/i,
  });
  await grocerySidebar
    .locator('label.check-row', { hasText: 'rundergehakt' })
    .locator('input[type="checkbox"]')
    .check();
  await page.getByRole('checkbox', { name: /stap 1/i }).check();
  await assertNoBlockingAxeViolations(page, 'Receptdetail met afgevinkte items');

  // Voorraadkast-drawer toegankelijkheid
  await page.getByRole('button', { name: 'Voorraad (€0)' }).click();
  await page.getByRole('dialog', { name: /standaard voorraadkast/i }).waitFor({ state: 'visible' });
  await assertNoBlockingAxeViolations(page, 'Voorraadkast-drawer');
  await page.keyboard.press('Escape');

  // Live A4-printvoorbeeld modal toegankelijkheid
  await page.getByRole('button', { name: /voorbeeld/i }).click();
  await page.getByRole('dialog', { name: /a4-voorbeeld/i }).waitFor({ state: 'visible' });
  await assertNoBlockingAxeViolations(page, 'Live A4-printvoorbeeld modal');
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
    await page.waitForTimeout(200);

    const overflow = await page.evaluate(() => ({
      docScrollWidth: document.documentElement.scrollWidth,
      innerWidth: window.innerWidth,
    }));

    expect(
      overflow.docScrollWidth,
      `Horizontale overflow op 1280×768 (${route.url}): ${overflow.docScrollWidth} > ${overflow.innerWidth}`
    ).toBeLessThanOrEqual(overflow.innerWidth + 1);
  }
});

test('A4-printkaart past op 1 enkele A4-pagina onder @media print', async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== 'desktop', 'Print-layout controle op A4 desktop-breedte');

  await page.setViewportSize({ width: 794, height: 1123 });
  await page.goto('/recept/sticky-korean-beef-noodles', { waitUntil: 'domcontentloaded' });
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

  expect(metrics.headerDisplay).toBe('none');
  expect(metrics.screenDisplay).toBe('none');
  expect(metrics.cardHeight).toBeGreaterThan(200);
  // 297mm A4 minus 2x10mm marge ≈ 277mm ≈ 1047px bij 96dpi
  expect(
    metrics.cardHeight,
    `A4-printkaart te hoog voor 1 pagina: ${metrics.cardHeight}px > 1040px`
  ).toBeLessThanOrEqual(1040);
  expect(metrics.docScrollWidth).toBeLessThanOrEqual(metrics.innerWidth + 1);
});
