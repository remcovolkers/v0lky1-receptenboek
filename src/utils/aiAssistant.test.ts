import { describe, expect, it, vi } from 'vitest';
import { getAllRecipes, getRecipeById } from '../data/recipes';
import {
  askCookingAssistant,
  buildGeminiCookingRequest,
  DEFAULT_AI_MODEL,
  FALLBACK_AI_MODEL,
  parseGeminiCookingReply,
  sanitizeModelName,
  testGeminiConnection,
} from './aiAssistant';
import { composeMeal } from './compose';
import { buildCookingContext } from './cookingContext';
import {
  buildPantryCatalogIndex,
  computeActivePantryIds,
  getDefaultPantryStorageState,
} from './pantry';

describe('aiAssistant — Gemini Interactions API client', () => {
  const allRecipes = getAllRecipes();
  const catalog = buildPantryCatalogIndex(allRecipes, []);
  const activePantryIds = computeActivePantryIds(
    catalog,
    getDefaultPantryStorageState()
  );
  const hutspot = getRecipeById('hutspot')!;
  const meal = composeMeal(hutspot, [], 4, false, { catalog, activePantryIds });
  const context = buildCookingContext({
    meal,
    activeVariantId: null,
    activeVariantLabel: null,
    personen: 4,
    checkedGroceries: new Set(),
    checkedMiseEnPlace: new Set(),
    checkedSteps: new Set(),
    catalog,
    activePantryIds,
    notesByRecipeId: {},
  });

  it('bouwt een stateless v1/interactions verzoek met store: false en response_format schema', () => {
    const req = buildGeminiCookingRequest({
      model: DEFAULT_AI_MODEL,
      context,
      messages: [{ role: 'user', text: 'Mijn hutspot is te droog' }],
    });

    expect(req.model).toBe(DEFAULT_AI_MODEL);
    expect(req.store).toBe(false);
    expect(req.response_format.mime_type).toBe('application/json');
    expect(req.system_instruction).toContain('HARDE SCHAALREGEL');
    expect(req.input).toHaveLength(1);
  });

  it('parst gestructureerde JSON inclusief quickReplies en recipeProposal', () => {
    const parsed = parseGeminiCookingReply({
      steps: [
        {
          type: 'model_output',
          content: [
            {
              type: 'text',
              text: JSON.stringify({
                reply: 'Voeg een scheutje warme melk en een klontje roomboter toe.',
                quickReplies: ['Gelukt!', 'Pas recept blijvend aan'],
                recipeProposal: {
                  targetRecipeId: 'hutspot',
                  targetVariantId: null,
                  summary: 'Smeuïger maken met extra melk',
                  operations: [
                    {
                      type: 'add_note',
                      text: 'Bewaar altijd een kopje kookvocht voor smeuïgheid.',
                    },
                  ],
                },
              }),
            },
          ],
        },
      ],
    });

    expect(parsed?.reply).toContain('warme melk');
    expect(parsed?.quickReplies).toEqual(['Gelukt!', 'Pas recept blijvend aan']);
    expect(parsed?.recipeProposal?.operations[0]).toEqual({
      type: 'add_note',
      text: 'Bewaar altijd een kopje kookvocht voor smeuïgheid.',
    });
  });

  it('valt bij 503 automatisch terug naar FALLBACK_AI_MODEL', async () => {
    const fetchMock = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(new Response('busy', { status: 503 }))
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            steps: [
              {
                type: 'model_output',
                content: [
                  {
                    type: 'text',
                    text: JSON.stringify({
                      reply: 'Antwoord via fallback model.',
                      quickReplies: ['Top'],
                      recipeProposal: null,
                    }),
                  },
                ],
              },
            ],
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        )
      );

    const res = await askCookingAssistant({
      config: { version: 1, geminiApiKey: 'AIza-secret-test', model: DEFAULT_AI_MODEL },
      context,
      messages: [{ role: 'user', text: 'Help!' }],
      fetchImpl: fetchMock,
    });

    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.model).toBe(FALLBACK_AI_MODEL);
      expect(res.reply).toBe('Antwoord via fallback model.');
    }
  });

  it('lekt de API-key nooit in foutmeldingen bij 401/403', async () => {
    const fetchMock = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(new Response('forbidden', { status: 403 }));

    const res = await askCookingAssistant({
      config: {
        version: 1,
        geminiApiKey: 'AIza-SUPER-SECRET-999',
        model: DEFAULT_AI_MODEL,
      },
      context,
      messages: [{ role: 'user', text: 'Test' }],
      fetchImpl: fetchMock,
    });

    expect(res.ok).toBe(false);
    if (!res.ok) {
      expect(res.code).toBe('forbidden');
      expect(res.message).not.toContain('AIza-SUPER-SECRET-999');
    }
  });

  it('gebruikt gemini-helium als standaard, behoudt geldig thinking_level en valt bij 503 terug in testGeminiConnection', async () => {
    expect(DEFAULT_AI_MODEL).toBe('gemini-helium');
    expect(sanitizeModelName('gemini-helium')).toBe('gemini-helium');
    expect(sanitizeModelName('gemini-4-hydrogen')).toBe('gemini-4-hydrogen');

    const capturedBodies: Array<Record<string, unknown>> = [];
    const fetchMock = vi.fn<typeof fetch>().mockImplementation(async (_url, init) => {
      capturedBodies.push(JSON.parse(String(init?.body)) as Record<string, unknown>);
      if (capturedBodies.length === 1) {
        return new Response(
          JSON.stringify({ error: { status: 'UNAVAILABLE', message: 'High demand' } }),
          { status: 503, headers: { 'Content-Type': 'application/json' } }
        );
      }
      return new Response(
        JSON.stringify({
          steps: [
            {
              type: 'model_output',
              content: [{ type: 'text', text: JSON.stringify({ reply: 'OK', quickReplies: [], recipeProposal: null }) }],
            },
          ],
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    });

    const testRes = await testGeminiConnection('AIza-test', 'gemini-helium', fetchMock);
    expect(testRes.ok).toBe(true);
    if (testRes.ok) {
      expect(testRes.model).toBe(FALLBACK_AI_MODEL);
      expect(testRes.fellBackFrom).toBe('gemini-helium');
    }
    expect(capturedBodies).toHaveLength(2);
    expect(
      (capturedBodies[0] as { generation_config?: { thinking_level?: string; max_output_tokens?: number } })
        .generation_config?.thinking_level
    ).toBe('low');
    expect(
      (capturedBodies[1] as { generation_config?: { thinking_level?: string; max_output_tokens?: number } })
        .generation_config?.thinking_level
    ).toBe('minimal');
    expect(
      (capturedBodies[0] as { generation_config?: { max_output_tokens?: number } })
        .generation_config?.max_output_tokens
    ).toBe(256);
  });
});
