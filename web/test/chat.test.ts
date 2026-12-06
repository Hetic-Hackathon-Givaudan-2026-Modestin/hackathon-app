import assert from 'node:assert/strict';
import { test } from 'node:test';
import { loadChat, sendChatMessage } from '../src/lib/chat.ts';
import { sendMockChat } from '../src/lib/mockChat.ts';
import { flavorPalette, getSuggestionGuide } from '../src/lib/sensory.ts';
import { aromaConstraints, flavorOptions, searchCatalogueAromas } from '../src/lib/aromaCatalog.ts';
import { loadOrder, submitOrder } from '../src/lib/order.ts';

const access = { id: '550e8400-e29b-41d4-a716-446655440000', accessToken: 'a'.repeat(43) };
const project = {
  market: 'agro', productType: 'boisson gazeuse', budgetPerKg: 5,
  annualVolumeKg: 100, salesZone: 'europe', positioning: 'mid',
  projectStage: 'testing', launchTiming: '6-12-months', description: 'Une boisson.',
};

test('charge le brief et les messages avec le jeton du projet', async (t) => {
  const messages = [{ role: 'user', content: 'Bonjour' }, { role: 'assistant', content: 'Bonjour !' }];
  const fetchMock = t.mock.method(globalThis, 'fetch', async () => Response.json({ project, messages }));
  assert.deepEqual(await loadChat(access, new AbortController().signal), { project, messages });
  const [url, options] = fetchMock.mock.calls[0].arguments;
  assert.equal(url, `/api/projects/${access.id}/chat`);
  assert.deepEqual(options?.headers, { Authorization: `Bearer ${access.accessToken}` });
  assert.equal(options?.cache, 'no-store');
  fetchMock.mock.mockImplementation(async () => Response.json({ project, messages: [{ role: 'system', content: 'x' }] }));
  await assert.rejects(loadChat(access, new AbortController().signal), /invalide/);
});

test('envoie une interaction simulée et refuse un patch invalide', async (t) => {
  const mock = t.mock.method(globalThis, 'fetch', async () => Response.json({
    reply: 'Noté.', patch: { saveur: 'peche' }, references: [], events: [],
    next_question: null, lead_score: { value: null, tier: null, raison: 'Simulé' },
  }));
  const result = await sendMockChat(access, 'Une pêche', 'chat');
  assert.deepEqual(result.patch, { saveur: 'peche' });
  assert.deepEqual(JSON.parse(String(mock.mock.calls[0].arguments[1]?.body)), {
    message: 'Une pêche', trigger: 'chat',
  });
  mock.mock.mockImplementation(async () => Response.json({
    reply: 'Noté.', patch: { sliders: { sucre: 101, acidite: 50, floral: 50 } },
    references: [], events: [], next_question: null,
    lead_score: { value: null, tier: null, raison: 'Simulé' },
  }));
  await assert.rejects(sendMockChat(access, 'test', 'chat'), /invalide/);
});

test('envoie un message et rejette une réponse IA invalide ou une erreur HTTP', async (t) => {
  const fetchMock = t.mock.method(globalThis, 'fetch', async () => Response.json({ answer: 'Bonjour !' }));
  assert.equal(await sendChatMessage(access, 'Bonjour'), 'Bonjour !');
  const [url, options] = fetchMock.mock.calls[0].arguments;
  assert.equal(url, `/api/projects/${access.id}/chat`);
  assert.equal(options?.method, 'POST');
  assert.deepEqual(JSON.parse(String(options?.body)), { message: 'Bonjour' });
  assert.deepEqual(options?.headers, {
    Authorization: `Bearer ${access.accessToken}`, 'Content-Type': 'application/json',
  });
  fetchMock.mock.mockImplementation(async () => Response.json({ answer: ' ' }));
  await assert.rejects(sendChatMessage(access, 'Bonjour'), /invalide/);
  fetchMock.mock.mockImplementation(async () => new Response(null, { status: 502 }));
  await assert.rejects(sendChatMessage(access, 'Bonjour'), /impossible/);
});

test('palette neutre par défaut et suggestions adaptées au brief', () => {
  assert.equal(flavorPalette(undefined).name, flavorPalette('inconnu').name);
  assert.equal(flavorPalette('peche').name, 'Pêche');
  assert.equal(flavorPalette('Citron vert').name, 'Citron vert');
  assert.equal(flavorPalette('mangue').name, 'Mangue');
  assert.notEqual(flavorPalette('Citron vert').mid, flavorPalette('Fraise').mid);
  assert.ok(getSuggestionGuide(undefined).suggestions.length > 0);
  const state = {
    application: null, saveur: null, emotion: null, cible: null, contraintes: [],
    ph: null, sliders: { sucre: 50, acidite: 50, floral: 50 }, reference: null,
  };
  assert.match(getSuggestionGuide(state).question, /saveur/i);
  assert.match(getSuggestionGuide({ ...state, saveur: 'peche' }).question, /sensation/i);
  assert.match(getSuggestionGuide({ ...state, saveur: 'peche', emotion: 'fraîcheur' }).question, /adresse/i);
  assert.match(getSuggestionGuide({ ...state, saveur: 'peche', emotion: 'fraîcheur', cible: 'adolescents' }).question, /contraintes/i);
  assert.match(getSuggestionGuide({ ...state, saveur: 'peche', emotion: 'fraîcheur', cible: 'adolescents', contraintes: ['Bio'] }).question, /affine/i);
});

test('propose les 61 saveurs et recherche le catalogue avec les contraintes choisies', async (t) => {
  assert.equal(flavorOptions.length, 61);
  assert.deepEqual(aromaConstraints, ['Naturel', 'Vegan', 'Halal', 'Casher', 'Sans allergènes', 'Bio']);
  const result = {
    aromas: [{
      ref: 'REF-1', nom: 'Arôme fraise', famille: 'Fraise', role: 'Arôme',
      naturel: true, vegan: true, halal: null, casher: null, dosageBoissonLactee: 0.1,
    }],
    total: 1,
    unverifiedConstraints: ['Bio'],
  };
  const fetchMock = t.mock.method(globalThis, 'fetch', async () => Response.json(result));
  assert.deepEqual(await searchCatalogueAromas(
    access, ['Fraise', 'Citron vert'], ['Vegan', 'Bio'], new AbortController().signal,
  ), result);
  const [url, options] = fetchMock.mock.calls[0].arguments;
  assert.equal(
    url,
    `/api/projects/${access.id}/aromas?flavor=Fraise&flavor=Citron+vert&constraint=Vegan&constraint=Bio`,
  );
  assert.deepEqual(options?.headers, { Authorization: `Bearer ${access.accessToken}` });
  assert.equal(options?.cache, 'no-store');
  fetchMock.mock.mockImplementation(async () => Response.json({ aromas: 'invalid' }));
  await assert.rejects(searchCatalogueAromas(
    access, ['Fraise'], [], new AbortController().signal,
  ), /réponse du catalogue est invalide/);
  const demo = {
    aromas: [{ ref: 'DEMO-1', nom: 'Arôme Fraise fictif', famille: 'Fraise', role: 'Simulation',
      naturel: null, vegan: null, halal: null, casher: null, dosageBoissonLactee: null }],
    total: 1, unverifiedConstraints: ['Vegan'], demo: true,
  };
  fetchMock.mock.mockImplementation(async () => Response.json(demo));
  assert.deepEqual(await searchCatalogueAromas(
    access, ['Fraise'], ['Vegan'], new AbortController().signal,
  ), demo);
  fetchMock.mock.mockImplementation(async () => Response.json({ ...demo, demo: false }));
  await assert.rejects(searchCatalogueAromas(
    access, ['Fraise'], ['Vegan'], new AbortController().signal,
  ), /réponse du catalogue est invalide/);
});

test('vérifie et confirme la simulation avec le jeton du projet', async (t) => {
  const pending = { exists: true, quantityKg: 5, customerSent: true, teamSent: false, retryAllowed: true };
  const mock = t.mock.method(globalThis, 'fetch', async () => Response.json(pending, { status: 202 }));
  assert.deepEqual(await submitOrder(access, 5), pending);
  const [url, options] = mock.mock.calls[0].arguments;
  assert.equal(url, `/api/projects/${access.id}/order`);
  assert.deepEqual(JSON.parse(String(options?.body)), { quantityKg: 5, confirmed: true });
  const manualSelection = { flavors: ['Fraise'], constraints: ['Bio'] as const, note: 'Plus doux' };
  await submitOrder(access, 5, { ...manualSelection, constraints: [...manualSelection.constraints] });
  assert.deepEqual(JSON.parse(String(mock.mock.calls[1].arguments[1]?.body)), {
    quantityKg: 5, confirmed: true, manualSelection,
  });
  assert.deepEqual(await loadOrder(access), pending);
  mock.mock.mockImplementation(async () => Response.json({ error: 'Service indisponible' }, { status: 503 }));
  await assert.rejects(submitOrder(access, 5), /Service indisponible/);
});
