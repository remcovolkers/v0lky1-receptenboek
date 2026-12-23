import { describe, expect, it } from 'vitest';
import { getAllRecipes, getRecipeById } from '../data/recipes';
import {
  addManualCookingNoteState,
  applyAllRecipeOverrides,
  applyValidatedProposalToOverridesState,
  computeActiveBodyInlineDiff,
  computeRecipeSignature,
  getDefaultRecipeOverridesState,
  markRecipeOverridePublishedState,
  mergeRecipeOverridesStates,
  previewRecipeProposal,
  prunePublishedOverridesState,
  resetRecipeBodyOverrideState,
  restoreRecipeOverrideSnapshotState,
} from './recipeOverrides';

describe('recipeOverrides — 2-traps aanpassingen, inline diff en Gist-merge', () => {
  it('valideert en past een geldige AI-patch toe, berekent inline diff en toont origineel', () => {
    const baseHutspot = getRecipeById('hutspot')!;
    const preview = previewRecipeProposal(
      baseHutspot,
      baseHutspot,
      {
        targetRecipeId: 'hutspot',
        targetVariantId: null,
        summary: 'Extra ui en romigere afwerking in stap 2',
        operations: [
          {
            type: 'update_ingredient',
            matchName: 'uien',
            amount: 400,
            unit: 'gram',
            scalable: true,
          },
          {
            type: 'update_step',
            stap: 2,
            tekst: 'Stamp alles smeuïg met extra roomboter en warme melk tot een glad geheel.',
          },
        ],
      },
      2 // gebruiker kookt voor 2 pers., basis is 4
    );

    expect(preview.ok).toBe(true);
    expect(preview.errors).toEqual([]);
    expect(preview.hasBodyChanges).toBe(true);
    expect(preview.diffItems.length).toBe(2);
    expect(preview.diffItems[0].scaledHint).toContain('2 pers.');

    const state = applyValidatedProposalToOverridesState(
      getDefaultRecipeOverridesState(),
      'hutspot',
      preview,
      '2026-12-21T15:00:00.000Z'
    );
    const effective = applyAllRecipeOverrides([baseHutspot], state)[0];

    const inlineDiff = computeActiveBodyInlineDiff(
      baseHutspot,
      effective,
      state.byRecipeId['hutspot'],
      null,
      4
    );
    expect(inlineDiff.hasUnpublishedBodyChanges).toBe(true);
    expect(inlineDiff.isPublishedPendingBuild).toBe(false);
    expect(inlineDiff.changedStepsByNumber.has(2)).toBe(true);
    expect(inlineDiff.changedStepsByNumber.get(2)?.originalStep?.tekst).toBe(
      baseHutspot.bereidingswijze[1].tekst
    );
    expect(inlineDiff.changedGroceriesByKey.size).toBeGreaterThanOrEqual(1);
  });

  it('blokkeert een AI-voorstel met vaste hoeveelheid in een staptekst', () => {
    const baseHutspot = getRecipeById('hutspot')!;
    const preview = previewRecipeProposal(
      baseHutspot,
      baseHutspot,
      {
        targetRecipeId: 'hutspot',
        targetVariantId: null,
        summary: 'Fout voorstel met grammen in tekst',
        operations: [
          {
            type: 'update_step',
            stap: 1,
            tekst: 'Kook 500 gram winterpeen in water.',
          },
        ],
      },
      4
    );

    expect(preview.ok).toBe(false);
    expect(preview.errors.some((e) => e.includes('500 gram'))).toBe(true);
  });

  it('ondersteunt variant-specifieke patches zonder de basisversie aan te tasten', () => {
    const sloppy = getRecipeById('sloppy-joes')!;
    const variantId = sloppy.varianten!.opties[0].id;
    const preview = previewRecipeProposal(
      sloppy,
      sloppy,
      {
        targetRecipeId: 'sloppy-joes',
        targetVariantId: variantId,
        summary: 'Variant iets langer laten pruttelen',
        operations: [
          {
            type: 'update_meta',
            bereidingstijd: 'ca. 35 minuten',
          },
        ],
      },
      4
    );

    expect(preview.ok).toBe(true);
    expect(preview.updatedRecipe.bereidingstijd).toBe(sloppy.bereidingstijd);
    expect(
      preview.updatedRecipe.varianten?.opties.find((o) => o.id === variantId)
        ?.bereidingstijd
    ).toBe('ca. 35 minuten');
  });

  it('verbergt "Niet het origineel" direct na publicatie en ruimt automatisch op zodra Pages-build binnen is', () => {
    const baseHutspot = getRecipeById('hutspot')!;
    const preview = previewRecipeProposal(
      baseHutspot,
      baseHutspot,
      {
        targetRecipeId: 'hutspot',
        targetVariantId: null,
        summary: 'Kleine tweak',
        operations: [{ type: 'update_meta', bereidingstijd: 'ca. 35 minuten' }],
      },
      4
    );

    let state = applyValidatedProposalToOverridesState(
      getDefaultRecipeOverridesState(),
      'hutspot',
      preview,
      '2026-12-21T15:00:00.000Z'
    );
    state = addManualCookingNoteState(
      state,
      'hutspot',
      'Lekker met extra nootmuskaat',
      '2026-12-21T15:01:00.000Z'
    );

    const publishedSig = computeRecipeSignature(preview.updatedRecipe);
    const publishedState = markRecipeOverridePublishedState(
      state,
      'hutspot',
      publishedSig,
      '2026-12-21T15:02:00.000Z'
    );

    // Zolang de oude build nog draait: geen "Niet het origineel" maar wél pendingBuild
    const pendingDiff = computeActiveBodyInlineDiff(
      baseHutspot,
      preview.updatedRecipe,
      publishedState.byRecipeId['hutspot'],
      null,
      4
    );
    expect(pendingDiff.hasUnpublishedBodyChanges).toBe(false);
    expect(pendingDiff.isPublishedPendingBuild).toBe(true);

    // Zodra de nieuwe Pages-build live staat (basisrecept heeft nu dezelfde signature):
    const pruned = prunePublishedOverridesState(
      publishedState,
      [preview.updatedRecipe],
      '2026-12-21T15:05:00.000Z'
    );
    expect(pruned.prunedIds).toEqual(['hutspot']);
    // Persoonlijke kooknotitie blijft behouden, body-override is opgeruimd!
    expect(pruned.state.byRecipeId['hutspot']?.base).toBeUndefined();
    expect(pruned.state.byRecipeId['hutspot']?.notes?.length).toBe(1);
  });

  it('merged conflictloos tussen apparaten inclusief tombstones en sync-veilige undo', () => {
    const baseHutspot = getRecipeById('hutspot')!;
    const baseNoodles = getRecipeById('sticky-korean-beef-noodles')!;

    const local = addManualCookingNoteState(
      getDefaultRecipeOverridesState(),
      baseHutspot.id,
      'Extra peper',
      '2026-12-21T10:00:00.000Z'
    );
    const remote = addManualCookingNoteState(
      getDefaultRecipeOverridesState(),
      baseNoodles.id,
      'Gember goed fijn raspen',
      '2026-12-21T10:05:00.000Z'
    );

    const merged = mergeRecipeOverridesStates(local, remote);
    expect(Object.keys(merged.merged.byRecipeId).sort()).toEqual([
      baseHutspot.id,
      baseNoodles.id,
    ]);
    expect(merged.changedLocally).toBe(true);
    expect(merged.needsRemotePush).toBe(true);

    // Reset + tombstone wint van oudere remote, en Undo met nieuwere timestamp wint weer terug
    const afterReset = resetRecipeBodyOverrideState(
      merged.merged,
      baseHutspot.id,
      '2026-12-21T11:00:00.000Z',
      { keepNotes: false }
    );
    expect(afterReset.byRecipeId[baseHutspot.id]).toBeUndefined();
    expect(afterReset.deletedRecipeIds?.[baseHutspot.id]).toBe(
      '2026-12-21T11:00:00.000Z'
    );

    const afterUndo = restoreRecipeOverrideSnapshotState(
      afterReset,
      merged.merged,
      baseHutspot.id,
      '2026-12-21T11:01:00.000Z'
    );
    expect(afterUndo.byRecipeId[baseHutspot.id]?.notes?.[0].text).toBe(
      'Extra peper'
    );
    expect(afterUndo.deletedRecipeIds?.[baseHutspot.id]).toBeUndefined();

    // Alle recepten kunnen foutloos zonder overrides door applyAllRecipeOverrides
    expect(applyAllRecipeOverrides(getAllRecipes(), getDefaultRecipeOverridesState()).length).toBe(
      getAllRecipes().length
    );
  });

  it('behoudt en wijzigt minutenVoorServeren bij update_step en add_step inclusief inline diff', () => {
    const baseHutspot = getRecipeById('hutspot')!;
    const preview = previewRecipeProposal(
      baseHutspot,
      baseHutspot,
      {
        targetRecipeId: 'hutspot',
        targetVariantId: null,
        summary: 'Extra ruststap en eerdere start voor uien',
        operations: [
          {
            type: 'update_step',
            stap: 2,
            tekst: 'Fruit de uien rustig goudbruin op laag vuur.',
            minutenVoorServeren: 22,
          },
          {
            type: 'add_step',
            afterStap: 4,
            titel: 'Warm serveren',
            tekst: 'Schep direct op voorverwarmde borden.',
            minutenVoorServeren: 0,
          },
        ],
      },
      4
    );

    expect(preview.ok).toBe(true);
    expect(preview.updatedRecipe.bereidingswijze).toHaveLength(5);
    expect(preview.updatedRecipe.bereidingswijze[0].minutenVoorServeren).toBe(30);
    expect(preview.updatedRecipe.bereidingswijze[1].minutenVoorServeren).toBe(22);
    expect(preview.updatedRecipe.bereidingswijze[4].minutenVoorServeren).toBe(0);

    const state = applyValidatedProposalToOverridesState(
      getDefaultRecipeOverridesState(),
      'hutspot',
      preview,
      '2026-12-23T12:00:00.000Z'
    );
    const diff = computeActiveBodyInlineDiff(
      baseHutspot,
      preview.updatedRecipe,
      state.byRecipeId['hutspot'],
      null,
      4
    );
    expect(diff.changedStepsByNumber.has(2)).toBe(true);
    expect(diff.changedStepsByNumber.get(5)?.status).toBe('added');
  });
});
