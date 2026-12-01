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

const flavorNames: Record<string, string> = {
  peche: 'pêche', fraise: 'fraise', citron: 'citron', vanille: 'vanille',
};

function nextQuestion(state: MockState): string | null {
  if (!state.saveur) return 'Quelle saveur recherchez-vous ?';
  if (!state.emotion) return 'Quelle sensation souhaitez-vous évoquer ?';
  if (!state.cible) return 'À qui s’adresse le produit ?';
  if (!state.contraintes.length) return 'Avez-vous des contraintes : bio, halal, sans sucre ?';
  return null;
}

function notes(state: Partial<MockState>): string[] {
  return [
    ...(state.saveur ? [`saveur ${flavorNames[state.saveur] ?? state.saveur}`] : []),
    ...(state.emotion ? [`sensation de ${state.emotion}`] : []),
    ...(state.cible ? [`cible ${state.cible}`] : []),
    ...(state.contraintes?.length ? [`contraintes ${state.contraintes.join(', ')}`] : []),
  ];
}

export function mockChat(request: MockRequest): MockResponse {
  const patch: Partial<MockState> = {};
  let greeting = false;
  let recap = false;
  if (request.trigger === 'slider') {
    patch.sliders = request.state.sliders;
  } else {
    const text = request.message.toLocaleLowerCase('fr').normalize('NFD').replace(/[\u0300-\u036f]/g, '');
    greeting = /\b(salut|bonjour|bonsoir|hello|coucou)\b/.test(text);
    recap = text.includes('recap') || text.includes('resum');
    const flavors = ['peche', 'fraise', 'citron', 'vanille'];
    const flavor = flavors.find((item) => text.includes(item));
    if (flavor && flavor !== request.state.saveur) patch.saveur = flavor;
    if (/\b(frais|fraiche|fraicheur)\b/.test(text) && request.state.emotion !== 'fraîcheur')
      patch.emotion = 'fraîcheur';
    if (/\b(ados|adolescents)\b/.test(text) && request.state.cible !== 'adolescents')
      patch.cible = 'adolescents';
    const constraints = [
      ['bio', 'Bio'], ['halal', 'Halal'], ['sans sucre', 'Sans sucre'],
    ].filter(([term]) => text.includes(term!)).map(([, label]) => label!);
    if (constraints.some((value) => !request.state.contraintes.includes(value)))
      patch.contraintes = [...new Set([...request.state.contraintes, ...constraints])];
  }
  const merged: MockState = { ...request.state, ...patch };
  const next = request.trigger === 'chat' ? nextQuestion(merged) : null;
  const recorded = notes(patch);
  const known = notes(merged);
  let reply: string;
  if (request.trigger === 'slider') reply = 'Les réglages simulés ont été mis à jour : j’ajuste le flacon en conséquence.';
  else if (recorded.length) reply = `Très bien, j’ai noté : ${recorded.join(', ')}.`;
  else if (recap)
    reply = known.length ? `Voici votre brief simulé : ${known.join(', ')}.` : 'Votre brief est encore vide, commençons par la saveur.';
  else if (greeting) reply = 'Bonjour ! Ravi de vous accueillir dans le studio. Je prépare votre flacon au fil de notre échange.';
  else reply = 'Je n’ai pas reconnu de nouvelle information dans ce message simulé, mais je reste à l’écoute.';
  return {
    reply,
    patch,
    references: [],
    events: [],
    next_question: next,
    lead_score: { value: null, tier: null, raison: 'Score indisponible en mode simulé.' },
  };
}
