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
  { url: '/recept/hutspot', readySelector: 'h1' },
  { url: '/recept/hutspot?erbij=omas-gehaktballen', readySelector: 'h1' },
  { url: '/recept/omas-gehaktballen', readySelector: 'h1' },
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

  // Terug naar light mode voor eventuele vervolgstappen
  await page.getByRole('button', { name: /schakel naar lichte modus/i }).click();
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
  const indexJson = JSON.parse(indexRaw) as { recepten: Array<{ id: string }> };

  const printCases = [
    ...indexJson.recepten.map((r) => `/recept/${r.id}`),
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
