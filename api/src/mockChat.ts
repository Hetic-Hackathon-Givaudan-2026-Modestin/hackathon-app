export type Sliders = { sucre: number; acidite: number; floral: number };
export type MockState = {
  application: string | null;
  saveur: string | null;
  emotion: string | null;
  cible: string | null;
  contraintes: string[];
  ph: number | null;
  sliders: Sliders;
  reference: string | null;
};
export type MockRequest = {
  session_id: string;
  client: { name: string; company: string; sector: string; role: string };
  message: string;
  trigger: 'chat' | 'slider';
  state: MockState;
};
export type MockResponse = {
  reply: string;
  patch: Partial<MockState>;
  references: { id: string; nom: string; match: number; raison: string }[];
  events: { bot: 'scan' | 'doser' | 'quality'; text: string }[];
  next_question: string | null;
  lead_score: { value: number | null; tier: string | null; raison: string };
};

export function initialMockState(application: string): MockState {
  return {
    application, saveur: null, emotion: null, cible: null, contraintes: [],
    ph: null, sliders: { sucre: 50, acidite: 50, floral: 50 }, reference: null,
  };
}

export function isSliders(value: unknown): value is Sliders {
  if (!value || typeof value !== 'object') return false;
  return ['sucre', 'acidite', 'floral'].every((key) => {
    const n = (value as Record<string, unknown>)[key];
    return typeof n === 'number' && Number.isInteger(n) && n >= 0 && n <= 100;
  });
}

export function mockChat(request: MockRequest): MockResponse {
  const patch: Partial<MockState> = {};
  if (request.trigger === 'slider') {
    patch.sliders = request.state.sliders;
  } else {
    const text = request.message.toLocaleLowerCase('fr').normalize('NFD').replace(/[\u0300-\u036f]/g, '');
    const flavors = ['peche', 'fraise', 'citron', 'vanille'];
    const flavor = flavors.find((item) => text.includes(item));
    if (flavor && flavor !== request.state.saveur) patch.saveur = flavor;
    if ((text.includes('frais') || text.includes('fraiche')) && request.state.emotion !== 'fraîcheur')
      patch.emotion = 'fraîcheur';
    if (/\b(ados|adolescents)\b/.test(text) && request.state.cible !== 'adolescents')
      patch.cible = 'adolescents';
    const constraints = [
      ['bio', 'Bio'], ['halal', 'Halal'], ['sans sucre', 'Sans sucre'],
    ].filter(([term]) => text.includes(term!)).map(([, label]) => label!);
    if (constraints.some((value) => !request.state.contraintes.includes(value)))
      patch.contraintes = [...new Set([...request.state.contraintes, ...constraints])];
  }
  const next = request.trigger === 'chat' && !patch.saveur && !request.state.saveur
    ? 'Quelle saveur recherchez-vous ?' : null;
  return {
    reply: request.trigger === 'slider'
      ? 'Les réglages simulés ont été mis à jour.'
      : Object.keys(patch).length
        ? 'J’ai ajouté les éléments reconnus au brief simulé.'
        : 'Je n’ai reconnu aucune nouvelle information dans ce message simulé.',
    patch,
    references: [],
    events: [],
    next_question: next,
    lead_score: { value: null, tier: null, raison: 'Score indisponible en mode simulé.' },
  };
}
