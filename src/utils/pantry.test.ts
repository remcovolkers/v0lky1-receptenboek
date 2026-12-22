import { describe, expect, it } from 'vitest';
import { getAllRecipes, getRecipeById } from '../data/recipes';
import {
  buildComposedClipboardList,
  composeMeal,
  makeGroceryBucketKey,
} from './compose';
import { mergePantryStates } from './gistSync';
import {
  applyPantryBatchUpdateState,
  buildPantryCatalogIndex,
  buildPostCookPantryChecklist,
  calculateDynamicMealCost,
  computeActivePantryIds,
  DEFAULT_PANTRY_IDS,
  getDefaultPantryStorageState,
  getRecipePantryIds,
  guessSupermarketSection,
  resolveGroceryItemPantry,
  restorePantrySnapshotState,
} from './pantry';

describe('interactieve voorraadkast (pantry.ts)', () => {
  const allRecipes = getAllRecipes();
  const catalog = buildPantryCatalogIndex(allRecipes);
  const defaultStorage = getDefaultPantryStorageState();
  const defaultActiveIds = computeActivePantryIds(catalog, defaultStorage);

  it('heeft exact de 22 standaard voorraadkast-items standaard actief', () => {
    expect(DEFAULT_PANTRY_IDS.size).toBe(22);
    expect(defaultActiveIds.size).toBe(22);
    expect(defaultActiveIds.has('eieren')).toBe(true);
    expect(defaultActiveIds.has('roomboter')).toBe(true);
    expect(defaultActiveIds.has('uien')).toBe(true);
    expect(defaultActiveIds.has('knoflook')).toBe(true);
    // Vlees en koelkast-extras staan standaard UIT
    expect(defaultActiveIds.has('kipdijfilet')).toBe(false);
    expect(defaultActiveIds.has('rookworst')).toBe(false);
    expect(defaultActiveIds.has('rundergehakt')).toBe(false);
  });

  it('normaliseert en ontdubbelt ingrediëntvarianten zonder foutieve overlap', () => {
    const activeWithMeat = new Set(defaultActiveIds);
    activeWithMeat.add('kipdijfilet');
    activeWithMeat.add('rookworst');

    // Kipdijfilet-varianten matchen allemaal op 1 item
    for (const variant of ['kipdijfilet', 'kippendijfilet', 'kipdijfilet blokjes']) {
      const res = resolveGroceryItemPantry(
        { name: variant, inVoorraad: false },
        'Vleeswaren & Gevogelte',
        catalog,
        activeWithMeat
      );
      expect(res.pantryIds).toEqual(['kipdijfilet']);
      expect(res.isInPantry).toBe(true);
    }

    // Rookworst-varianten matchen allemaal op 1 item
    for (const variant of ['Gelderse rookworst', 'stevige rookworst']) {
      const res = resolveGroceryItemPantry(
        { name: variant, inVoorraad: false },
        'Vleeswaren & Gevogelte',
        catalog,
        activeWithMeat
      );
      expect(res.pantryIds).toEqual(['rookworst']);
      expect(res.isInPantry).toBe(true);
    }

    // Gewone ui is standaard in voorraad, maar rode ui en bosui blijven apart
    expect(
      resolveGroceryItemPantry(
        { name: 'ui', inVoorraad: true },
        'Vers (Groente & Fruit)',
        catalog,
        defaultActiveIds
      ).isInPantry
    ).toBe(true);

    // Hele beenham (€8,50) blijft gescheiden van plakken ham (€2,75)
    const beenhamRes = resolveGroceryItemPantry(
      { name: 'beenham', inVoorraad: false },
      'Vleeswaren & Gevogelte',
      catalog,
      defaultActiveIds
    );
    const hamRes = resolveGroceryItemPantry(
      { name: 'plakken ham', inVoorraad: false },
      'Vleeswaren & Gevogelte',
      catalog,
      defaultActiveIds
    );
    expect(beenhamRes.pantryIds).toEqual(['hele-beenham']);
    expect(beenhamRes.estimatedPackPrice).toBe(8.5);
    expect(hamRes.pantryIds).toEqual(['ham']);
    expect(hamRes.estimatedPackPrice).toBe(3.0);

    const beenhamRecipe = getRecipeById('beenham-honing-mosterd-glaze')!;
    const beenhamCost = calculateDynamicMealCost(
      [beenhamRecipe],
      catalog,
      defaultActiveIds
    );
    expect(beenhamCost.estimatedCost).toBeCloseTo(10.25, 2);
    expect(
      resolveGroceryItemPantry(
        { name: 'rode ui', inVoorraad: false },
        'Vers (Groente & Fruit)',
        catalog,
        defaultActiveIds
      ).isInPantry
    ).toBe(false);
    expect(
      resolveGroceryItemPantry(
        { name: 'bosui', inVoorraad: false },
        'Vers (Groente & Fruit)',
        catalog,
        defaultActiveIds
      ).isInPantry
    ).toBe(false);

    // Knoflook vs. knoflookpoeder blijven onafhankelijk
    const withoutFreshGarlic = new Set(defaultActiveIds);
    withoutFreshGarlic.delete('knoflook');
    expect(
      resolveGroceryItemPantry(
        { name: 'teentjes knoflook', inVoorraad: true },
        'Vers (Groente & Fruit)',
        catalog,
        withoutFreshGarlic
      ).isInPantry
    ).toBe(false);
    expect(
      resolveGroceryItemPantry(
        { name: 'knoflookpoeder', inVoorraad: true },
        'Kruidenierswaren',
        catalog,
        withoutFreshGarlic
      ).isInPantry
    ).toBe(true);

    // Samengesteld "Peper en zout naar smaak" vereist ZOWEL zout als zwarte peper
    const withoutSalt = new Set(defaultActiveIds);
    withoutSalt.delete('zout');
    expect(
      resolveGroceryItemPantry(
        { name: 'Peper en zout naar smaak', inVoorraad: true },
        'Kruidenierswaren',
        catalog,
        defaultActiveIds
      ).isInPantry
    ).toBe(true);
    expect(
      resolveGroceryItemPantry(
        { name: 'Peper en zout naar smaak', inVoorraad: true },
        'Kruidenierswaren',
        catalog,
        withoutSalt
      ).isInPantry
    ).toBe(false);

    // Kraanwater is altijd beschikbaar zonder voorraadschakelaar
    const waterRes = resolveGroceryItemPantry(
      { name: 'koud kraanwater', inVoorraad: true },
      'Kruidenierswaren',
      catalog,
      new Set()
    );
    expect(waterRes.alwaysAvailable).toBe(true);
    expect(waterRes.isInPantry).toBe(true);
    expect(waterRes.pantryIds).toEqual([]);
  });

  it('behoudt bij standaard 22 voorraadproducten exact de recept extraKostenSchatting op alle recepten', () => {
    for (const recipe of allRecipes) {
      const summary = calculateDynamicMealCost([recipe], catalog, defaultActiveIds);
      expect(summary.estimatedCost, `Kosten-drift op ${recipe.id}`).toBe(
        recipe.extraKostenSchatting
      );
      expect(summary.isAdjusted, `Onverwachte aanpassing op ${recipe.id}`).toBe(false);
    }
  });

  it('verlaagt kosten realistisch bij extra vlees op voorraad, toont € 0,00 bij alles in huis en telt 1 pak eieren bij als eieren uit staan', () => {
    const noodles = getRecipeById('sticky-korean-beef-noodles')!;
    const withBeef = new Set(defaultActiveIds);
    withBeef.add('rundergehakt');

    const withBeefSummary = calculateDynamicMealCost([noodles], catalog, withBeef);
    expect(withBeefSummary.estimatedCost).toBeLessThan(noodles.extraKostenSchatting);
    expect(withBeefSummary.estimatedCost).toBeGreaterThan(0);
    expect(withBeefSummary.isAdjusted).toBe(true);

    // Alle ingrediënten van Gelderse Rookworst met Stamppotjus op voorraad -> exact € 0,00
    const rookworstRecipe = getRecipeById('rookworst-met-stamppotjus')!;
    const rookworstIds = getRecipePantryIds([rookworstRecipe], catalog, defaultActiveIds);
    const withAllRookworst = new Set([...defaultActiveIds, ...rookworstIds]);
    const freeSummary = calculateDynamicMealCost(
      [rookworstRecipe],
      catalog,
      withAllRookworst
    );
    expect(freeSummary.toBuyCount).toBe(0);
    expect(freeSummary.estimatedCost).toBe(0);

    // Eieren uitzetten op Oreo Cheesecake (bevat 2 losse ei-regels) telt slechts 1 doos eieren (+ € 2,75) op
    const cheesecake = getRecipeById('oreo-cheesecake-hybride-taart')!;
    const withoutEggs = new Set(defaultActiveIds);
    withoutEggs.delete('eieren');
    const noEggsSummary = calculateDynamicMealCost([cheesecake], catalog, withoutEggs);
    expect(noEggsSummary.estimatedCost).toBeCloseTo(
      cheesecake.extraKostenSchatting + 2.75,
      2
    );
  });

  it('rekent eenmalig recept-afvinken mee voor dít recept zonder globale voorraad te wijzigen', () => {
    const noodles = getRecipeById('sticky-korean-beef-noodles')!;
    const beefGroup = noodles.boodschappen.find(
      (g) => g.afdeling === 'Vleeswaren & Gevogelte'
    )!;
    const beefItem = beefGroup.items.find((i) => i.name === 'rundergehakt')!;
    const beefKey = makeGroceryBucketKey(beefGroup.afdeling, beefItem);
    const checked = new Set([beefKey]);

    const withRecipeCheck = calculateDynamicMealCost(
      [noodles],
      catalog,
      defaultActiveIds,
      (afdeling, item) => checked.has(makeGroceryBucketKey(afdeling, item))
    );

    expect(withRecipeCheck.checkedToBuyCount).toBe(1);
    expect(withRecipeCheck.estimatedCost).toBeLessThan(noodles.extraKostenSchatting);
    // Globale voorraad blijft 100% onaangeroerd
    expect(defaultActiveIds.has('rundergehakt')).toBe(false);
  });

  it('werkt naadloos samen met composeMeal en Kopieer lijst wanneer rookworst in voorraad staat', () => {
    const hutspot = getRecipeById('hutspot')!;
    const rookworst = getRecipeById('rookworst-met-stamppotjus')!;
    const withRookworst = new Set(defaultActiveIds);
    withRookworst.add('rookworst');

    const meal = composeMeal(hutspot, [rookworst], 4, false, {
      catalog,
      activePantryIds: withRookworst,
    });

    const vleesGroup = meal.allGroceryGroups.find(
      (g) => g.afdeling === 'Vleeswaren & Gevogelte'
    )!;
    const worstRow = vleesGroup.items.find((i) =>
      i.nameText.toLowerCase().includes('rookworst')
    )!;
    expect(worstRow.inVoorraad).toBe(true);
    expect(meal.extraKostenSchatting).toBeLessThan(
      hutspot.extraKostenSchatting + rookworst.extraKostenSchatting
    );

    // Bij Kopieer lijst wordt de rookworst nu automatisch overgeslagen
    const clipboard = buildComposedClipboardList(meal, 4, new Set());
    expect(clipboard).not.toContain('Gelderse rookworst');
    expect(clipboard).toContain('kruimige aardappelen');
  });

  it('raadt logische afdelingen voor zelf toegevoegde ingrediënten (incl. eigen voorraadcatalogus)', () => {
    expect(guessSupermarketSection('biefstukreepjes')).toBe('Vleeswaren & Gevogelte');
    expect(guessSupermarketSection('zalmfilet')).toBe('Vis & Vega');
    expect(guessSupermarketSection('mascarpone')).toBe('Zuivel & Koeling');
    expect(guessSupermarketSection('courgette')).toBe('Vers (Groente & Fruit)');
    expect(guessSupermarketSection('diepvries frambozen')).toBe('Diepvries');
    expect(guessSupermarketSection('ciabatta')).toBe('Bakkerij');
    expect(guessSupermarketSection('truffelmayonaise')).toBe('Kruidenierswaren');
    // Woordgrens-valkuilen voorkomen: bloem in bloemkool, ei in aardbei, kaas in pindakaas
    expect(guessSupermarketSection('bloemkool')).toBe('Vers (Groente & Fruit)');
    expect(guessSupermarketSection('aardbei')).toBe('Vers (Groente & Fruit)');
    expect(guessSupermarketSection('pindakaas')).toBe('Kruidenierswaren');
    expect(guessSupermarketSection('kippenbouillon')).toBe('Kruidenierswaren');
    // Eigen catalogus-lookup herkent specifieke receptingrediënten exact
    expect(guessSupermarketSection('kippendijen', catalog)).toBe('Vleeswaren & Gevogelte');
    expect(guessSupermarketSection('amandelmeel', catalog)).toBe('Kruidenierswaren');
    expect(guessSupermarketSection('potje tricolore peper', catalog)).toBe('Kruidenierswaren');
  });

  it('heeft losse schakelaars voor peper- en zoutsoorten en echte OF-checks voor bakvet/alternatieven', () => {
    expect(catalog.byId.has('zout')).toBe(true);
    expect(catalog.byId.has('grof-zeezout')).toBe(true);
    expect(catalog.byId.has('zwarte-peper')).toBe(true);
    expect(catalog.byId.has('witte-peper')).toBe(true);
    expect(catalog.byId.has('tricolore-peper')).toBe(true);
    expect(catalog.byId.has('cayennepeper')).toBe(true);

    // Onduidelijke losse "peper" mag niet stiekem als zwarte peper tellen
    expect(catalog.aliasToId.has('peper')).toBe(false);

    // Echte OF-keuze: "Olie of boter om te bakken" telt als op voorraad zodra bakolie OF roomboter aan staat
    const onlyButter = new Set(defaultActiveIds);
    onlyButter.delete('neutrale-bakolie');
    const butterOnlyRes = resolveGroceryItemPantry(
      { name: 'Olie of boter om te bakken', inVoorraad: true },
      'Kruidenierswaren',
      catalog,
      onlyButter
    );
    expect(butterOnlyRes.isInPantry).toBe(true);
    expect(butterOnlyRes.pantryIds).toEqual(['neutrale-bakolie', 'roomboter']);

    const neitherFat = new Set(onlyButter);
    neitherFat.delete('roomboter');
    const noFatRes = resolveGroceryItemPantry(
      { name: 'Olie of boter om te bakken', inVoorraad: true },
      'Kruidenierswaren',
      catalog,
      neitherFat
    );
    expect(noFatRes.isInPantry).toBe(false);
    expect(noFatRes.estimatedPackPrice).toBeGreaterThan(0);
  });

  it('voert batch-updates atomisch uit en herstelt met Gist-sync-veilige undo timestamps', () => {
    const initial = getDefaultPantryStorageState();
    const t1 = '2026-12-19T12:00:00.000Z';

    const batch = applyPantryBatchUpdateState(
      initial,
      catalog,
      {
        turnOnIds: ['rookworst', 'rundergehakt'],
        turnOffIds: ['uien', 'melk'],
        newCustomItems: [
          { label: 'Groene pesto', afdeling: 'Kruidenierswaren' },
          // Bestaand catalogusitem als "nieuw custom" moet gewoon dat bestaande ID aanzetten
          { label: 'slagroom', afdeling: 'Zuivel & Koeling' },
        ],
      },
      t1
    );

    expect(batch.changedOnIds).toEqual(
      expect.arrayContaining(['rookworst', 'rundergehakt', 'slagroom', 'custom:groene-pesto'])
    );
    expect(batch.changedOffIds).toEqual(expect.arrayContaining(['uien', 'melk']));
    expect(batch.addedCustomIds).toEqual(['custom:groene-pesto']);
    expect(batch.state.itemUpdatedAt?.['rookworst']).toBe(t1);
    expect(batch.state.itemUpdatedAt?.['uien']).toBe(t1);
    expect(batch.state.itemUpdatedAt?.['custom:groene-pesto']).toBe(t1);

    const updatedCatalog = buildPantryCatalogIndex(allRecipes, batch.state.customItems);
    const activeAfter = computeActivePantryIds(updatedCatalog, batch.state);
    expect(activeAfter.has('rookworst')).toBe(true);
    expect(activeAfter.has('slagroom')).toBe(true);
    expect(activeAfter.has('custom:groene-pesto')).toBe(true);
    expect(activeAfter.has('uien')).toBe(false);
    expect(activeAfter.has('melk')).toBe(false);

    // Undo met nieuwere timestamp t2 moet bij Gist-merge winnen van een al gepushte t1-remote
    const t2 = '2026-12-19T12:00:05.000Z';
    const undone = restorePantrySnapshotState(
      batch.state,
      initial,
      batch.affectedIds,
      t2
    );
    expect(undone.deletedCustomIds?.['custom:groene-pesto']).toBe(t2);
    expect(undone.itemUpdatedAt?.['uien']).toBe(t2);

    const mergedWithOldRemote = mergePantryStates(undone, batch.state);
    const activeRestored = computeActivePantryIds(
      buildPantryCatalogIndex(allRecipes, mergedWithOldRemote.merged.customItems),
      mergedWithOldRemote.merged
    );
    expect(activeRestored.has('uien')).toBe(true);
    expect(activeRestored.has('melk')).toBe(true);
    expect(activeRestored.has('rookworst')).toBe(false);
    expect(activeRestored.has('custom:groene-pesto')).toBe(false);
  });

  it('bouwt post-cook checklist met geschaalde hoeveelheden, bederfelijk bovenaan, OF-uitsplitsing en restjes-vangnet', () => {
    const hutspot = getRecipeById('hutspot')!;
    const gehaktballen = getRecipeById('omas-gehaktballen')!;

    // Zet gehakt + aardappelen aan alsof we ze net gekocht hebben; winterpeen laten we uit om "overgehouden?" te testen
    const active = new Set(defaultActiveIds);
    active.add('kruimige-aardappelen');
    active.add('half-om-half-gehakt');

    // Koken voor 2 personen (halve hoeveelheden van basis 4 pers.)
    const checklist = buildPostCookPantryChecklist(
      [hutspot, gehaktballen],
      2,
      catalog,
      active
    );

    const perishableIds = checklist.perishableOrNonDefault.map((i) => i.pantryId);
    expect(perishableIds).toContain('half-om-half-gehakt');
    expect(perishableIds).toContain('kruimige-aardappelen');
    expect(perishableIds).toContain('uien');
    expect(perishableIds).toContain('roomboter');

    // Hutspot 3 uien + Gehaktballen 1 ui = 4 bij 4p -> 2 stuks bij 2p
    const onionRow = checklist.perishableOrNonDefault.find((i) => i.pantryId === 'uien')!;
    expect(onionRow.usedQuantityText).toBe('2 stuks');

    // Roomboter: 30g + 50g = 80g bij 4p -> 40 gram bij 2p
    const butterRow = checklist.perishableOrNonDefault.find((i) => i.pantryId === 'roomboter')!;
    expect(butterRow.usedQuantityText).toBe('40 gram');

    // Houdbare basiskruiden staan in de tweede groep (pantryStaples)
    const stapleIds = checklist.pantryStaples.map((i) => i.pantryId);
    expect(stapleIds).toContain('zout');
    expect(stapleIds).toContain('zwarte-peper');
    expect(stapleIds).toContain('mosterd');

    // Niet op voorraad items (wortels/winterpeen, paneermeel) zitten in notInPantryItems voor "iets van overgehouden?"
    const notInIds = checklist.notInPantryItems.map((i) => i.pantryId);
    expect(notInIds).toContain('wortels');
    expect(notInIds).toContain('paneermeel');
  });
});
