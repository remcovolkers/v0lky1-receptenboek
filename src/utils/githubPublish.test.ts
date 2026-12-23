import { describe, expect, it, vi } from 'vitest';
import { getRecipeById } from '../data/recipes';
import {
  GITHUB_REPO_NAME,
  GITHUB_REPO_OWNER,
  GitHubPublishError,
  publishRecipeToGitHub,
} from './githubPublish';

describe('githubPublish — definitief opslaan op remcovolkers/v0lky1-receptenboek', () => {
  it('weigert ongeldige recepten vóór er een netwerkverzoek uitgaat', async () => {
    const base = getRecipeById('hutspot')!;
    const broken = {
      ...base,
      bereidingswijze: [
        {
          stap: 1,
          titel: 'Fout',
          tekst: 'Doe 500 gram aardappelen in de pan.',
          minutenVoorServeren: 20,
        },
      ],
    };
    const fetchMock = vi.fn<typeof fetch>();

    await expect(
      publishRecipeToGitHub({
        token: 'github_pat_test',
        recipe: broken,
        fetchImpl: fetchMock,
      })
    ).rejects.toThrow(GitHubPublishError);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('gebruikt een enkele PUT /contents wanneer alleen het receptbestand wijzigt', async () => {
    const base = getRecipeById('hutspot')!;
    const modified = {
      ...base,
      miseEnPlace: [...base.miseEnPlace],
    };
    modified.miseEnPlace[0] = 'Schil de aardappelen en snijd ze in gelijke stukken.';

    const mockIndex = {
      version: 1,
      recepten: [
        {
          id: base.id,
          bestand: `${base.id}.json`,
          titel: base.titel,
          categorie: base.categorie,
          keukens: base.keukens,
          effort: base.effort,
          rol: base.rol,
          basisPersonen: base.basisPersonen,
          bereidingstijd: base.bereidingstijd,
          extraKostenSchatting: base.extraKostenSchatting,
        },
      ],
    };

    const fetchMock = vi
      .fn<typeof fetch>()
      // 1. GET recipe file sha
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ sha: 'old-recipe-sha' }), { status: 200 })
      )
      // 2. GET index.json
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            sha: 'old-index-sha',
            content: Buffer.from(JSON.stringify(mockIndex), 'utf8').toString('base64'),
          }),
          { status: 200 }
        )
      )
      // 3. PUT recipe file
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            commit: { sha: 'abc1234', html_url: 'https://github.com/remcovolkers/v0lky1-receptenboek/commit/abc1234' },
          }),
          { status: 200 }
        )
      );

    const res = await publishRecipeToGitHub({
      token: 'github_pat_test',
      recipe: modified,
      fetchImpl: fetchMock,
    });

    expect(res.commitSha).toBe('abc1234');
    expect(res.updatedIndex).toBe(false);
    expect(String(fetchMock.mock.calls[2][0])).toContain(
      `repos/${GITHUB_REPO_OWNER}/${GITHUB_REPO_NAME}/contents/data/recepten/hutspot.json`
    );
  });

  it('gebruikt een atomaire Git Data API commit wanneer ook index.json metadata wijzigt', async () => {
    const base = getRecipeById('hutspot')!;
    const modified = {
      ...base,
      bereidingstijd: 'ca. 40 minuten',
    };

    const mockIndex = {
      version: 1,
      recepten: [
        {
          id: base.id,
          bestand: `${base.id}.json`,
          titel: base.titel,
          categorie: base.categorie,
          keukens: base.keukens,
          effort: base.effort,
          rol: base.rol,
          basisPersonen: base.basisPersonen,
          bereidingstijd: base.bereidingstijd,
          extraKostenSchatting: base.extraKostenSchatting,
        },
      ],
    };

    const fetchMock = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(new Response(JSON.stringify({ sha: 'r-sha' }), { status: 200 }))
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({ sha: 'i-sha', content: btoa(JSON.stringify(mockIndex)) }),
          { status: 200 }
        )
      )
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ object: { sha: 'head-sha' } }), { status: 200 })
      )
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ tree: { sha: 'tree-sha' } }), { status: 200 })
      )
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ sha: 'new-tree-sha' }), { status: 201 })
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({ sha: 'new-commit-sha', html_url: 'https://github.com/remcovolkers/v0lky1-receptenboek/commit/new-commit-sha' }),
          { status: 201 }
        )
      )
      .mockResolvedValueOnce(new Response(JSON.stringify({}), { status: 200 }));

    const res = await publishRecipeToGitHub({
      token: 'github_pat_test',
      recipe: modified,
      fetchImpl: fetchMock,
    });

    expect(res.updatedIndex).toBe(true);
    expect(res.commitSha).toBe('new-commit-sha');
    expect(fetchMock).toHaveBeenCalledTimes(7);
  });

  it('werkt index.json atomair bij wanneer wereldkeukens wijzigen', async () => {
    const base = getRecipeById('hutspot')!;
    const modified = {
      ...base,
      keukens: ['Hollands', 'Frans'] as typeof base.keukens,
    };

    const mockIndex = {
      version: 1,
      recepten: [
        {
          id: base.id,
          bestand: `${base.id}.json`,
          titel: base.titel,
          categorie: base.categorie,
          keukens: base.keukens,
          effort: base.effort,
          rol: base.rol,
          basisPersonen: base.basisPersonen,
          bereidingstijd: base.bereidingstijd,
          extraKostenSchatting: base.extraKostenSchatting,
        },
      ],
    };

    let postedTreeBody: { tree: Array<{ path: string; content: string }> } | null = null;
    const fetchMock = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(new Response(JSON.stringify({ sha: 'r-sha' }), { status: 200 }))
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            sha: 'i-sha',
            content: Buffer.from(JSON.stringify(mockIndex), 'utf8').toString('base64'),
          }),
          { status: 200 }
        )
      )
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ object: { sha: 'head-sha' } }), { status: 200 })
      )
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ tree: { sha: 'tree-sha' } }), { status: 200 })
      )
      .mockImplementationOnce(async (_url, init) => {
        postedTreeBody = JSON.parse(String(init?.body ?? '{}'));
        return new Response(JSON.stringify({ sha: 'new-tree-sha' }), { status: 201 });
      })
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            sha: 'keuken-commit-sha',
            html_url: 'https://github.com/remcovolkers/v0lky1-receptenboek/commit/keuken-commit-sha',
          }),
          { status: 201 }
        )
      )
      .mockResolvedValueOnce(new Response(JSON.stringify({}), { status: 200 }));

    const res = await publishRecipeToGitHub({
      token: 'github_pat_test',
      recipe: modified,
      fetchImpl: fetchMock,
    });

    expect(res.updatedIndex).toBe(true);
    const updatedIndexEntry = JSON.parse(
      postedTreeBody!.tree.find((t) => t.path === 'data/recepten/index.json')!.content
    ).recepten[0];
    expect(updatedIndexEntry.keukens).toEqual(['Hollands', 'Frans']);
  });

  it('publiceert een nieuw eigen recept (404 op receptbestand) atomair samen met een nieuwe regel in index.json', async () => {
    const base = getRecipeById('hutspot')!;
    const brandNew = {
      ...base,
      id: 'griekse-citroenkip',
      titel: 'Griekse Citroenkip uit de Oven',
      categorie: 'Ovenschotels' as const,
      keukens: ['Grieks'] as typeof base.keukens,
    };

    const mockIndex = {
      version: 1,
      recepten: [
        {
          id: base.id,
          bestand: `${base.id}.json`,
          titel: base.titel,
          categorie: base.categorie,
          keukens: base.keukens,
          effort: base.effort,
          rol: base.rol,
          basisPersonen: base.basisPersonen,
          bereidingstijd: base.bereidingstijd,
          extraKostenSchatting: base.extraKostenSchatting,
        },
      ],
    };

    let postedTreeBody: { tree: Array<{ path: string; content: string }> } | null = null;
    const fetchMock = vi
      .fn<typeof fetch>()
      // 1. GET index.json (geen onnodige 404-lookup voor een nieuw recept!)
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            sha: 'i-sha',
            content: Buffer.from(JSON.stringify(mockIndex), 'utf8').toString('base64'),
          }),
          { status: 200 }
        )
      )
      // 3-7. Git Data API atomic commit
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ object: { sha: 'head-sha' } }), { status: 200 })
      )
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ tree: { sha: 'tree-sha' } }), { status: 200 })
      )
      .mockImplementationOnce(async (_url, init) => {
        postedTreeBody = JSON.parse(String(init?.body ?? '{}'));
        return new Response(JSON.stringify({ sha: 'new-tree-sha' }), { status: 201 });
      })
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            sha: 'brand-new-sha',
            html_url: 'https://github.com/remcovolkers/v0lky1-receptenboek/commit/brand-new-sha',
          }),
          { status: 201 }
        )
      )
      .mockResolvedValueOnce(new Response(JSON.stringify({}), { status: 200 }));

    const res = await publishRecipeToGitHub({
      token: 'github_pat_test',
      recipe: brandNew,
      isNewRecipe: true,
      fetchImpl: fetchMock,
    });

    expect(res.updatedIndex).toBe(true);
    expect(res.commitSha).toBe('brand-new-sha');
    expect(
      postedTreeBody!.tree.find((t) => t.path === 'data/recepten/griekse-citroenkip.json')
    ).toBeDefined();
    const nextIndex = JSON.parse(
      postedTreeBody!.tree.find((t) => t.path === 'data/recepten/index.json')!.content
    );
    expect(nextIndex.recepten).toHaveLength(2);
    expect(nextIndex.recepten[1].id).toBe('griekse-citroenkip');
    expect(nextIndex.recepten[1].bestand).toBe('griekse-citroenkip.json');
    expect(nextIndex.recepten[1].keukens).toEqual(['Grieks']);
  });
});
