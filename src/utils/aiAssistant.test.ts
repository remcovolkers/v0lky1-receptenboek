import { describe, expect, it, vi } from 'vitest';
import { getAllRecipes, getRecipeById } from '../data/recipes';
import {
  askCookingAssistant,
  askRecipeCoach,
  buildGeminiCoachRequest,
  buildGeminiCookingRequest,
  DEFAULT_AI_MODEL,
  FALLBACK_AI_MODEL,
  parseGeminiCoachReply,
  parseGeminiCookingReply,
  sanitizeModelName,
  sliceMessagesForGemini,
  testGeminiConnection,
} from './aiAssistant';
import { validateFullRecipe } from './recipeValidation';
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
    expect(req.system_instruction).toContain('minutenVoorServeren');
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

  it('houdt het sliding window beperkt tot de laatste N berichten en start altijd op een user-bericht', () => {
    const longHistory = Array.from({ length: 30 }, (_, idx) => ({
      role: (idx % 2 === 0 ? 'user' : 'model') as 'user' | 'model',
      text: `Bericht ${idx + 1}`,
    }));

    const slicedEven = sliceMessagesForGemini(longHistory, 20);
    expect(slicedEven).toHaveLength(20);
    expect(slicedEven[0].role).toBe('user');
    expect(slicedEven[0].text).toBe('Bericht 11');

    // Oneven window zou op een model-bericht uitkomen -> schuift automatisch 1 op naar eerstvolgende user
    const slicedOdd = sliceMessagesForGemini(longHistory, 19);
    expect(slicedOdd[0].role).toBe('user');
    expect(slicedOdd).toHaveLength(18);
  });

  it('ondersteunt Kookcoach Modus 1 (sparren) en Modus 2 (volledig recept-JSON met validatie)', async () => {
    const coachContext = {
      kitchenName: 'Remco',
      inPantryLabels: ['Olijfolie', 'Uien', 'Knoflook', 'Zout', 'Zwarte peper'],
      existingRecipeTitles: ['Klassieke smeuïge Hutspot'],
      preferredCategory: 'Vis & Zeevruchten' as const,
      preferredCuisine: null,
      seedSearchQuery: null,
    };

    const req = buildGeminiCoachRequest({
      model: DEFAULT_AI_MODEL,
      context: coachContext,
      messages: [{ role: 'user', text: 'Geef 3 snelle vis-ideeën' }],
    });
    expect(req.store).toBe(false);
    expect(req.generation_config.max_output_tokens).toBe(4096);
    expect(req.system_instruction).toContain('MODUS 1');
    expect(req.system_instruction).toContain('Vis & Zeevruchten');
    expect(req.system_instruction).toContain('minutenVoorServeren');
    expect(req.system_instruction).toContain('bereidingsMoment');

    const parsedCoach = parseGeminiCoachReply({
      steps: [
        {
          type: 'model_output',
          content: [
            {
              type: 'text',
              text: JSON.stringify({
                reply: 'Hier is het volledige recept voor Gebakken Zalm met Citroen!',
                quickReplies: ['Maak hem pittiger'],
                newRecipe: {
                  id: 'gebakken-zalm-met-citroen',
                  titel: 'Gebakken Zalm met Citroen',
                  categorie: 'Vis & Zeevruchten',
                  keukens: ['Hollands'],
                  effort: 'Laag',
                  rol: 'hoofdgerecht',
                  basisPersonen: 4,
                  bereidingstijd: 'ca. 20 minuten',
                  extraKostenSchatting: 10.5,
                  boodschappen: [
                    {
                      afdeling: 'Vis & Vega',
                      items: [
                        {
                          amount: 4,
                          unit: 'stuks',
                          name: 'zalmfilet',
                          note: null,
                          scalable: true,
                          inVoorraad: false,
                        },
                      ],
                    },
                    {
                      afdeling: 'Vers (Groente & Fruit)',
                      items: [
                        {
                          amount: 1,
                          unit: null,
                          name: 'citroen',
                          note: 'in partjes',
                          scalable: true,
                          inVoorraad: false,
                        },
                      ],
                    },
                    {
                      afdeling: 'Kruidenierswaren',
                      items: [
                        {
                          amount: null,
                          unit: null,
                          name: 'Zwarte peper',
                          note: 'naar smaak',
                          scalable: false,
                          inVoorraad: true,
                        },
                      ],
                    },
                  ],
                  keukengerei: ['Koekenpan', 'Spatel'],
                  miseEnPlace: ['Dep de zalmfilets droog en snijd de citroen in partjes.'],
                  bereidingswijze: [
                    {
                      stap: 1,
                      titel: 'Zalm bakken',
                      tekst: 'Bak de zalm op de huidkant krokant en serveer met de citroen.',
                      minutenVoorServeren: 15,
                    },
                  ],
                },
              }),
            },
          ],
        },
      ],
    });

    expect(parsedCoach?.newRecipe).not.toBeNull();
    expect(validateFullRecipe(parsedCoach!.newRecipe!).valid).toBe(true);

    // Fallback bij 503 ook in askRecipeCoach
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
                      reply: '1. Krokante zalm 2. Kabeljauw uit de oven 3. Garnalenwok',
                      quickReplies: ['Schrijf voorstel 1 uit'],
                      newRecipe: null,
                    }),
                  },
                ],
              },
            ],
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        )
      );

    const coachRes = await askRecipeCoach({
      config: { version: 1, geminiApiKey: 'AIza-coach-test', model: DEFAULT_AI_MODEL },
      context: coachContext,
      messages: [{ role: 'user', text: '3 ideeën graag' }],
      fetchImpl: fetchMock,
    });

    expect(coachRes.ok).toBe(true);
    if (coachRes.ok) {
      expect(coachRes.model).toBe(FALLBACK_AI_MODEL);
      expect(coachRes.newRecipe).toBeNull();
      expect(coachRes.reply).toContain('Krokante zalm');
    }
  });
});
