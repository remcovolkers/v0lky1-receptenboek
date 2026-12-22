import { describe, expect, it, vi } from 'vitest';
import { getAllRecipes } from '../data/recipes';
import { composeMeal } from './compose';
import { GIST_FILENAME, parseGistSyncData, updatePantryGist } from './gistSync';
import {
  buildPantryCatalogIndex,
  computeActivePantryIds,
  getDefaultPantryStorageState,
} from './pantry';
import {
  addCustomShoppingItemState,
  buildFinishShoppingPlan,
  buildRecipeFinishShoppingPlan,
  buildShoppingList,
  buildShoppingListClipboardText,
  clearCheckedShoppingItemsState,
  clearEntireShoppingListState,
  completeCheckedShoppingItemsState,
  getDefaultShoppingListState,
  guessShoppingListSection,
  mergeShoppingListStates,
  removeShoppingEntryState,
  restoreShoppingListSnapshotState,
  toggleCheckedShoppingItemState,
  toggleForceBuyShoppingItemState,
  updateShoppingEntryPersonenState,
  updateShoppingEntryVariantState,
  upsertShoppingEntryState,
} from './shoppingList';

describe('meer-gerechten boodschappenlijst (shoppingList.ts)', () => {
  const allRecipes = getAllRecipes();
  const catalog = buildPantryCatalogIndex(allRecipes);
  const defaultActiveIds = computeActivePantryIds(
    catalog,
    getDefaultPantryStorageState()
  );

  it('voegt meerdere gerechten met eigen porties, variant en erbij samen op canoniek product zonder dubbelen door snijnotities', () => {
    let state = getDefaultShoppingListState();
    // 1. Hutspot + Oma's gehaktballen (4 pers.)
    state = upsertShoppingEntryState(state, {
      recipeId: 'hutspot',
      addonIds: ['omas-gehaktballen'],
      personen: 4,
    });
    // 2. Sloppy Joes — Smoky BBQ & Cheddar (4 pers.)
    state = upsertShoppingEntryState(state, {
      recipeId: 'sloppy-joes',
      variantId: 'smoky-bbq',
      addonIds: [],
      personen: 4,
    });
    // 3. Gebonden Kippensoep — Prei & Kerrie (8 pers.)
    state = upsertShoppingEntryState(state, {
      recipeId: 'klassieke-hollandse-kippensoep',
      variantId: 'gebonden-kerrie',
      addonIds: [],
      personen: 8,
    });

    const built = buildShoppingList(state, allRecipes, catalog, defaultActiveIds);
    expect(built.resolvedEntries).toHaveLength(3);
    expect(built.resolvedEntries[1].variantLabel).toBe('Smoky BBQ & Cheddar');
    expect(built.resolvedEntries[2].variantLabel).toBe('Prei & Kerrie');

    // Kraanwater verschijnt nooit op de supermarktlijst (ook niet onder voorraadcheck)
    const allItems = [
      ...built.toBuyGroups.flatMap((g) => g.items),
      ...built.pantryCheckItems,
    ];
    expect(
      allItems.some((i) => i.displayName.toLowerCase().includes('water'))
    ).toBe(false);

    // Uien komen uit Hutspot (3, in halve ringen), Gehaktballen (1), Sloppy Joes (1, fijn gesnipperd) en Kippensoep (2) -> één canonieke regel onder Al op voorraad!
    const uienItems = allItems.filter((i) => i.displayName === 'Uien');
    expect(uienItems).toHaveLength(1);
    expect(uienItems[0].isInPantry).toBe(true);
    expect(uienItems[0].quantityText).toBe('7 stuks');
    expect(uienItems[0].sourceTitles.length).toBeGreaterThanOrEqual(3);

    // Winterpeen uit Hutspot (500 g) + Kippensoep (250 g) -> één samengevoegde regel van 750 gram onder Nog te halen!
    const wortelItems = built.toBuyGroups
      .flatMap((g) => g.items)
      .filter((i) => i.displayName === 'Winterpeen / wortels');
    expect(wortelItems).toHaveLength(1);
    expect(wortelItems[0].quantityText).toBe('750 gram');
    expect(wortelItems[0].sourceTitles).toHaveLength(2);

    // Roomboter + Tarta de Santiago (niet-schaalbaar "Roomboter om in te vetten") -> toont "(+ extra)" zonder dubbele rij!
    const withTarta = upsertShoppingEntryState(state, {
      recipeId: 'tarta-de-santiago',
      addonIds: [],
      personen: 8,
    });
    const builtWithTarta = buildShoppingList(
      withTarta,
      allRecipes,
      catalog,
      defaultActiveIds
    );
    const boterRow = builtWithTarta.pantryCheckItems.find(
      (i) => i.displayName === 'Roomboter'
    )!;
    expect(boterRow.quantityText).toContain('gram (+ extra)');

    // Runderbouillon (Gehaktballen) en Kippenbouillonblokjes (Kippensoep) blijven gescheiden (nooit foutief samengevoegd!)
    const bouillonNames = allItems
      .filter((i) => i.displayName.toLowerCase().includes('bouillon'))
      .map((i) => i.displayName.toLowerCase());
    expect(bouillonNames).toContain('runderbouillon');
    expect(bouillonNames).toContain('kippenbouillonblokjes');

    // Prei & Kerrie ingrediënten zitten onder Nog te halen
    const toBuyNames = built.toBuyGroups
      .flatMap((g) => g.items)
      .map((i) => i.displayName.toLowerCase());
    expect(toBuyNames).toContain('kerriepoeder');
    expect(toBuyNames).toContain('prei');
    expect(toBuyNames).toContain('plakjes cheddar');
    expect(toBuyNames).toContain('kippenpoten');
  });

  it('reageert live op de voorraadkast, ondersteunt 1-tik Toch halen en heropent afgevinkte items als de hoeveelheid stijgt', () => {
    let state = getDefaultShoppingListState();
    state = upsertShoppingEntryState(state, {
      recipeId: 'sloppy-joes',
      variantId: 'smoky-bbq',
      addonIds: [],
      personen: 4,
    });

    const built1 = buildShoppingList(state, allRecipes, catalog, defaultActiveIds);
    const beef1 = built1.toBuyGroups
      .flatMap((g) => g.items)
      .find((i) => i.displayName === 'Rundergehakt')!;
    expect(beef1.quantityText).toBe('500 gram');

    // Vink 500 gram rundergehakt af in de winkel
    state = toggleCheckedShoppingItemState(state, beef1.key, beef1.quantitySignature);
    const builtChecked = buildShoppingList(state, allRecipes, catalog, defaultActiveIds);
    const beefChecked = builtChecked.toBuyGroups
      .flatMap((g) => g.items)
      .find((i) => i.displayName === 'Rundergehakt')!;
    expect(beefChecked.isChecked).toBe(true);
    expect(beefChecked.wasQuantityChanged).toBe(false);

    // Schaal Sloppy Joes naar 8 personen -> 1000 gram rundergehakt -> springt automatisch weer open met "Aangepast"!
    state = updateShoppingEntryPersonenState(state, 'sloppy-joes', 8);
    const builtScaled = buildShoppingList(state, allRecipes, catalog, defaultActiveIds);
    const beefScaled = builtScaled.toBuyGroups
      .flatMap((g) => g.items)
      .find((i) => i.displayName === 'Rundergehakt')!;
    expect(beefScaled.quantityText).toBe('1000 gram');
    expect(beefScaled.isChecked).toBe(false);
    expect(beefScaled.wasQuantityChanged).toBe(true);

    // Alle nog-te-halen items afgevinkt in karretje -> estimatedCost blijft > 0 (NIET € 0,00 — Alles in huis!)
    let allCheckedState = state;
    for (const item of builtScaled.toBuyGroups.flatMap((g) => g.items)) {
      allCheckedState = toggleCheckedShoppingItemState(
        allCheckedState,
        item.key,
        item.quantitySignature
      );
    }
    const builtAllChecked = buildShoppingList(
      allCheckedState,
      allRecipes,
      catalog,
      defaultActiveIds
    );
    expect(builtAllChecked.remainingToBuyCount).toBe(0);
    expect(builtAllChecked.totalToBuyCount).toBeGreaterThan(0);
    expect(builtAllChecked.estimatedCost).toBeGreaterThan(0);

    // Voorraad-item "Uien" via 1-tik "Toch halen" naar Nog te halen verplaatsen
    const uienPantry = builtScaled.pantryCheckItems.find(
      (i) => i.displayName === 'Uien'
    )!;
    state = toggleForceBuyShoppingItemState(state, uienPantry.key);
    const builtForced = buildShoppingList(state, allRecipes, catalog, defaultActiveIds);
    expect(
      builtForced.pantryCheckItems.some((i) => i.displayName === 'Uien')
    ).toBe(false);
    const uienToBuy = builtForced.toBuyGroups
      .flatMap((g) => g.items)
      .find((i) => i.displayName === 'Uien')!;
    expect(uienToBuy.isForcedToBuy).toBe(true);

    // Zet rundergehakt AAN in persoonlijke voorraadkast -> verdwijnt live uit Nog te halen!
    const withBeefInPantry = new Set(defaultActiveIds);
    withBeefInPantry.add('rundergehakt');
    const builtWithBeefPantry = buildShoppingList(
      state,
      allRecipes,
      catalog,
      withBeefInPantry
    );
    expect(
      builtWithBeefPantry.toBuyGroups
        .flatMap((g) => g.items)
        .some((i) => i.displayName === 'Rundergehakt')
    ).toBe(false);
    expect(
      builtWithBeefPantry.pantryCheckItems.some(
        (i) => i.displayName === 'Rundergehakt'
      )
    ).toBe(true);
  });

  it('herkent Overig voor non-food, ondersteunt eigen losse items, leegmaken + undo en schone klembord-export', () => {
    expect(guessShoppingListSection('WC-papier', catalog)).toBe('Overig');
    expect(guessShoppingListSection('keukenrol', catalog)).toBe('Overig');
    expect(guessShoppingListSection('afwasmiddel', catalog)).toBe('Overig');
    expect(guessShoppingListSection('vuilniszakken', catalog)).toBe('Overig');
    expect(guessShoppingListSection('appels', catalog)).toBe('Vers (Groente & Fruit)');
    expect(guessShoppingListSection('zalmfilet', catalog)).toBe('Vis & Vega');
    expect(guessShoppingListSection('kippendijen', catalog)).toBe('Vleeswaren & Gevogelte');
    expect(guessShoppingListSection('tricolore peper', catalog)).toBe('Kruidenierswaren');

    let state = getDefaultShoppingListState();
    state = upsertShoppingEntryState(state, {
      recipeId: 'tarta-de-santiago',
      addonIds: [],
      personen: 8,
    });
    state = addCustomShoppingItemState(state, 'WC-papier', 'Overig')!.state;
    state = updateShoppingEntryVariantState(state, 'tarta-de-santiago', null);

    const built = buildShoppingList(state, allRecipes, catalog, defaultActiveIds);
    const overigGroup = built.toBuyGroups.find((g) => g.afdeling === 'Overig')!;
    expect(overigGroup.items[0].displayName).toBe('WC-papier');

    const clipboard = buildShoppingListClipboardText(built);
    expect(clipboard).toContain('Tarta de Santiago');
    expect(clipboard).toContain('250 gram Amandelmeel');
    expect(clipboard).toContain('Overig\n- WC-papier');
    // Standaard voorraad (eieren, suiker) staat niet in klembord-export
    expect(clipboard).not.toContain('Eieren');

    // Leegmaken + Ongedaan maken
    const snapshot = state;
    const cleared = clearEntireShoppingListState(state, '2026-12-18T14:00:00.000Z');
    expect(cleared.entries).toHaveLength(0);
    expect(cleared.customItems).toHaveLength(0);

    const restored = restoreShoppingListSnapshotState(
      cleared,
      snapshot,
      '2026-12-18T14:00:05.000Z'
    );
    expect(restored.entries).toHaveLength(1);
    expect(restored.customItems).toHaveLength(1);

    const clearedChecks = clearCheckedShoppingItemsState(
      toggleCheckedShoppingItemState(restored, 'custom:shop-custom:wc-papier', 'custom')
    );
    expect(Object.keys(clearedChecks.checkedItems)).toHaveLength(0);
  });

  it('voegt gelijktijdige wijzigingen conflictloos samen voor GitHub Gist sync (incl. tombstones) en serialiseert roundtrip', async () => {
    let local = getDefaultShoppingListState();
    local = upsertShoppingEntryState(
      local,
      { recipeId: 'hutspot', addonIds: [], personen: 4 },
      '2026-12-18T10:00:00.000Z'
    );
    local = upsertShoppingEntryState(
      local,
      { recipeId: 'sloppy-joes', variantId: 'smoky-bbq', addonIds: [], personen: 4 },
      '2026-12-18T10:05:00.000Z'
    );
    // Lokaal hutspot later verwijderd
    local = removeShoppingEntryState(local, 'hutspot', '2026-12-18T10:15:00.000Z');

    let remote = getDefaultShoppingListState();
    remote = upsertShoppingEntryState(
      remote,
      { recipeId: 'hutspot', addonIds: [], personen: 4 },
      '2026-12-18T10:00:00.000Z'
    );
    remote = upsertShoppingEntryState(
      remote,
      { recipeId: 'tarta-de-santiago', addonIds: [], personen: 8 },
      '2026-12-18T10:12:00.000Z'
    );
    remote = addCustomShoppingItemState(
      remote,
      'WC-papier',
      'Overig',
      '2026-12-18T10:12:00.000Z'
    )!.state;

    const mergedRes = mergeShoppingListStates(local, remote);
    expect(mergedRes.merged.entries.map((e) => e.id).sort()).toEqual([
      'sloppy-joes',
      'tarta-de-santiago',
    ]);
    expect(mergedRes.merged.customItems.map((c) => c.label)).toEqual(['WC-papier']);
    expect(mergedRes.changedLocally).toBe(true);
    expect(mergedRes.needsRemotePush).toBe(true);

    // Roundtrip via updatePantryGist + parseGistSyncData
    let savedContent = '';
    const mockPatch = vi.fn(async (_url: RequestInfo | URL, init?: RequestInit) => {
      const body = JSON.parse(String(init?.body)) as {
        files: Record<string, { content: string }>;
      };
      savedContent = body.files[GIST_FILENAME].content;
      return new Response(JSON.stringify({ updated_at: '2026-12-18T10:20:00Z' }), {
        status: 200,
        headers: { ETag: '"etag-shop"' },
      });
    });

    await updatePantryGist(
      { gistId: 'deadbeef12345678', token: 'ghp_validtoken' },
      getDefaultPantryStorageState(),
      mockPatch as unknown as typeof fetch,
      undefined,
      mergedRes.merged
    );

    const parsed = parseGistSyncData(savedContent);
    expect(parsed.shoppingList?.entries.map((e) => e.id).sort()).toEqual([
      'sloppy-joes',
      'tarta-de-santiago',
    ]);
    expect(parsed.shoppingList?.customItems[0].label).toBe('WC-papier');
  });

  it('voegt Zout en Zwarte peper apart en eenmalig samen over meerdere gerechten en laat Zout los uit/aan schakelen', () => {
    let state = getDefaultShoppingListState();
    state = upsertShoppingEntryState(state, {
      recipeId: 'klassieke-hollandse-kippensoep',
      addonIds: [],
      personen: 8,
    });
    state = upsertShoppingEntryState(state, {
      recipeId: 'beenham-honing-mosterd-glaze',
      addonIds: [],
      personen: 4,
    });
    state = upsertShoppingEntryState(state, {
      recipeId: 'boeren-aardappelschotel-met-spek',
      addonIds: [],
      personen: 2,
    });

    const builtDefault = buildShoppingList(state, allRecipes, catalog, defaultActiveIds);
    const allPantryNames = builtDefault.pantryCheckItems.map((i) => i.displayName);

    // Nooit meer losse combi-regels of dubbele zwarte peper
    expect(allPantryNames.filter((n) => /peper en zout/i.test(n))).toHaveLength(0);
    expect(allPantryNames.filter((n) => n === 'Zwarte peper')).toHaveLength(1);
    expect(allPantryNames.filter((n) => n === 'Zout')).toHaveLength(1);

    const blackPepper = builtDefault.pantryCheckItems.find(
      (i) => i.displayName === 'Zwarte peper'
    )!;
    expect(blackPepper.sourceTitles).toHaveLength(3);

    // Zout uitzetten in voorraadkast -> alléén Zout verhuist naar Nog te halen; Zwarte peper blijft op voorraad
    const withoutSalt = new Set(defaultActiveIds);
    withoutSalt.delete('zout');
    const builtNoSalt = buildShoppingList(state, allRecipes, catalog, withoutSalt);

    const toBuyNames = builtNoSalt.toBuyGroups.flatMap((g) =>
      g.items.map((i) => i.displayName)
    );
    expect(toBuyNames).toContain('Zout');
    expect(toBuyNames).not.toContain('Zwarte peper');
    expect(
      builtNoSalt.pantryCheckItems.some((i) => i.displayName === 'Zwarte peper')
    ).toBe(true);
  });

  it('classificeert afgevinkte boodschappen (recept, Toch halen, OF-keuze, bekende & onbekende losse voeding, Overig) en ruimt bij deel-boodschappen selectief op', () => {
    const active = new Set(defaultActiveIds);
    active.delete('neutrale-bakolie');
    active.delete('roomboter');

    let state = getDefaultShoppingListState();
    state = upsertShoppingEntryState(state, {
      recipeId: 'hutspot',
      addonIds: [],
      personen: 4,
    });
    state = upsertShoppingEntryState(state, {
      recipeId: 'sticky-korean-beef-noodles',
      addonIds: [],
      personen: 4,
    });

    const wcRes = addCustomShoppingItemState(state, 'WC-papier', 'Overig')!;
    state = wcRes.state;
    const kipRes = addCustomShoppingItemState(state, 'Kippendijen', 'Vleeswaren & Gevogelte')!;
    state = kipRes.state;
    const pestoRes = addCustomShoppingItemState(state, 'Groene pesto', 'Kruidenierswaren')!;
    state = pestoRes.state;

    // Zet "Uien" op Toch halen
    const builtInitial = buildShoppingList(state, allRecipes, catalog, active);
    const onionPantry = builtInitial.pantryCheckItems.find((i) => i.displayName === 'Uien')!;
    state = toggleForceBuyShoppingItemState(state, onionPantry.key);

    const builtBeforeCheck = buildShoppingList(state, allRecipes, catalog, active);
    const allToBuy = builtBeforeCheck.toBuyGroups.flatMap((g) => g.items);

    const potatoes = allToBuy.find((i) => i.displayName === 'Kruimige aardappelen')!;
    const oilOrButter = allToBuy.find((i) => i.displayName === 'Olie of boter')!;
    const forcedOnions = allToBuy.find((i) => i.displayName === 'Uien')!;
    const wcItem = allToBuy.find((i) => i.displayName === 'WC-papier')!;
    const kipItem = allToBuy.find((i) => i.displayName === 'Kippendijen')!;
    const pestoItem = allToBuy.find((i) => i.displayName === 'Groene pesto')!;
    const carrots = allToBuy.find((i) => i.displayName === 'Winterpeen / wortels')!;
    expect(carrots).toBeDefined();

    for (const item of [potatoes, oilOrButter, forcedOnions, wcItem, kipItem, pestoItem]) {
      state = toggleCheckedShoppingItemState(state, item.key, item.quantitySignature);
    }

    const builtChecked = buildShoppingList(state, allRecipes, catalog, active);
    const plan = buildFinishShoppingPlan(builtChecked, catalog, active);

    expect(plan.isAllCheckedInCart).toBe(false);
    expect(plan.totalCheckedCount).toBe(6);
    expect(plan.toAddToPantry.map((i) => i.pantryId)).toEqual(
      expect.arrayContaining(['kruimige-aardappelen', 'kipdijfilet'])
    );
    expect(plan.choiceItems).toHaveLength(1);
    expect(plan.choiceItems[0].options.map((o) => o.pantryId)).toEqual([
      'neutrale-bakolie',
      'roomboter',
    ]);
    expect(plan.alreadyInPantryForced.map((i) => i.label)).toContain('Uien');
    expect(plan.optionalCustomFood.map((i) => i.label)).toEqual(['Groene pesto']);
    expect(plan.nonFoodSkipped.map((i) => i.label)).toEqual(['WC-papier']);

    // Selectief opruimen (gerechten blijven behouden!)
    const cleaned = completeCheckedShoppingItemsState(
      state,
      {
        checkedItemKeys: plan.checkedItemKeys,
        checkedCustomItemIds: plan.checkedCustomItemIds,
        checkedForceBuyKeys: plan.checkedForceBuyKeys,
        clearAllEntries: false,
      },
      '2026-12-19T12:10:00.000Z'
    );

    expect(cleaned.entries).toHaveLength(2);
    expect(cleaned.customItems).toHaveLength(0);
    expect(cleaned.deletedCustomItemIds?.[wcRes.itemId]).toBe('2026-12-19T12:10:00.000Z');
    expect(cleaned.forceBuyKeys).toHaveLength(0);
    expect(Object.keys(cleaned.checkedItems)).toHaveLength(0);

    // En voor een losse receptpagina (/recept/:id):
    const hutspot = allRecipes.find((r) => r.id === 'hutspot')!;
    const meal = composeMeal(hutspot, [], 4, false, { catalog, activePantryIds: defaultActiveIds });
    const potatoMealItem = meal.allGroceryGroups
      .flatMap((g) => g.items)
      .find((i) => i.nameText.toLowerCase().includes('aardappel'))!;
    const recipePlan = buildRecipeFinishShoppingPlan(
      meal,
      new Set([potatoMealItem.key]),
      catalog,
      defaultActiveIds
    );
    expect(recipePlan.toAddToPantry.map((i) => i.pantryId)).toEqual([
      'kruimige-aardappelen',
    ]);
  });
});
