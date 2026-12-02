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

const flavors: { value: string; terms: string[] }[] = [
  { value: 'citron vert', terms: ['citron vert', 'lime'] },
  { value: 'fruit de la passion', terms: ['fruit de la passion', 'fruit passion', 'saveur passion', 'arome passion'] },
  { value: 'fruits rouges', terms: ['fruits rouges'] },
  { value: 'chocolat blanc', terms: ['chocolat blanc'] },
  { value: 'peche', terms: ['peche'] },
  { value: 'fraise', terms: ['fraise'] },
  { value: 'citron', terms: ['citron'] },
  { value: 'vanille', terms: ['vanille'] },
  ...['abricot', 'amande', 'ananas', 'banane', 'cafe', 'caramel', 'cerise', 'chocolat',
    'coco', 'framboise', 'gingembre', 'goyave', 'grenade', 'kiwi', 'mangue', 'melon',
    'menthe', 'miel', 'mure', 'myrtille', 'noisette', 'orange', 'pamplemousse',
    'pasteque', 'poire', 'pomme', 'raisin'].map((value) => ({ value, terms: [value] })),
];

function normalize(text: string): string {
  return text.toLocaleLowerCase('fr').normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .replace(/[’'-]/g, ' ');
}

function isNegated(text: string, index: number): boolean {
  const before = text.slice(0, index).match(/(?:^|[.!?;,])([^.!?;,]*)$/)?.[1] ?? '';
  return /\b(?:pas|sans|ni|aucun|aucune|evite|eviter)\s+(?:de\s+|d\s+|du\s+|la\s+|le\s+|l\s+)?(?:(?:saveur|arome|gout)\s+(?:de\s+|d\s+)?)?$/.test(before);
}

function findTerm(text: string, term: string): number {
  const escaped = term.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const regex = new RegExp(`\\b${escaped}(?:s)?\\b`, 'g');
  for (const match of text.matchAll(regex)) {
    if (!isNegated(text, match.index)) return match.index;
  }
  return -1;
}

function oneTypo(a: string, b: string): boolean {
  if (Math.abs(a.length - b.length) > 1 || a === b) return false;
  if (a.length === b.length) {
    const differences = [...a].map((letter, index) => letter !== b[index] ? index : -1)
      .filter((index) => index >= 0);
    if (differences.length === 2 && differences[1] === differences[0]! + 1 &&
        a[differences[0]!] === b[differences[1]!] && a[differences[1]!] === b[differences[0]!]) return true;
  }
  let i = 0;
  let j = 0;
  let edits = 0;
  while (i < a.length && j < b.length) {
    if (a[i] === b[j]) { i++; j++; continue; }
    if (++edits > 1) return false;
    if (a.length >= b.length) i++;
    if (b.length >= a.length) j++;
  }
  return edits + Number(i < a.length || j < b.length) === 1;
}

function findFlavors(text: string): string[] {
  const matches: { start: number; end: number; value: string }[] = [];
  for (const flavor of flavors) {
    for (const term of flavor.terms) {
      const start = findTerm(text, term);
      if (start >= 0) matches.push({ start, end: start + term.length, value: flavor.value });
    }
  }
  matches.sort((a, b) => a.start - b.start || b.end - a.end);
  const selected: typeof matches = [];
  for (const match of matches) {
    if (!selected.some((other) => match.start < other.end && match.end > other.start)) selected.push(match);
  }
  if (selected.length) return [...new Set(selected.map((match) => match.value))];

  const typoText = text.trim();
  const singleWord = /^[a-z]{5,}$/.test(typoText);
  for (const word of text.matchAll(/\b[a-z]{5,}\b/g)) {
    if (isNegated(text, word.index)) continue;
    if (!singleWord && !/\b(?:saveur|arome|gout)\s+(?:de\s+|d\s+)?$/.test(text.slice(0, word.index))) continue;
    if (/^(frais|fraiche|gourmande|douce|acidulee)$/.test(word[0])) continue;
    const candidates = flavors.filter((flavor) =>
      flavor.terms.some((term) => !term.includes(' ') && term.length >= 5 && oneTypo(word[0], term)));
    if (candidates.length === 1) return [candidates[0]!.value];
  }
  return [];
}

function nextQuestion(state: MockState): string | null {
  if (!state.saveur) return 'Quelle saveur recherchez-vous ?';
  if (!state.emotion) return 'Quelle sensation souhaitez-vous évoquer ?';
  if (!state.cible) return 'À qui s’adresse le produit ?';
  if (!state.contraintes.length) return 'Avez-vous des contraintes : bio, halal, sans sucre ?';
  return null;
}

function notes(state: Partial<MockState>): string[] {
  return [
    ...(state.saveur ? [`saveur ${state.saveur === 'peche' ? 'pêche' : state.saveur}`] : []),
    ...(state.emotion ? [`sensation de ${state.emotion}`] : []),
    ...(state.cible ? [`cible ${state.cible}`] : []),
    ...(state.contraintes?.length ? [`contraintes ${state.contraintes.join(', ')}`] : []),
  ];
}

export function mockChat(request: MockRequest): MockResponse {
  const patch: Partial<MockState> = {};
  let greeting = false;
  let recap = false;
  let recognized = false;
  let ambiguousFlavors = false;
  let informationQuestion = false;
  if (request.trigger === 'slider') {
    patch.sliders = request.state.sliders;
  } else {
    const text = normalize(request.message);
    greeting = /\b(salut|bonjour|bonsoir|hello|coucou)\b/.test(text);
    recap = text.includes('recap') || text.includes('resum');
    informationQuestion = !recap && /^(?:bonjour\s+|salut\s+)?(?:quel(?:le)?s?\b|qu est ce\b|comment\b|pourquoi\b|combien\b|est ce que\b|pouvez vous\b|avez vous\b)/.test(text.trim());
    const foundFlavors = informationQuestion ? [] : findFlavors(text);
    ambiguousFlavors = foundFlavors.length > 1;
    if (foundFlavors.length === 1) {
      recognized = true;
      if (foundFlavors[0] !== request.state.saveur) patch.saveur = foundFlavors[0];
    }
    const emotion = informationQuestion ? undefined : [
      { value: 'fraîcheur', terms: ['frais', 'fraiche', 'fraicheur', 'rafraichissant', 'rafraichissante'] },
      { value: 'gourmandise', terms: ['gourmand', 'gourmande', 'gourmandise'] },
      { value: 'douceur', terms: ['doux', 'douce', 'douceur'] },
      { value: 'acidité', terms: ['acide', 'acidule', 'acidulee', 'acidite'] },
    ].find((item) => item.terms.some((term) => findTerm(text, term) >= 0));
    if (emotion) {
      recognized = true;
      if (request.state.emotion !== emotion.value) patch.emotion = emotion.value;
    }
    const target = informationQuestion ? undefined : [
      { value: 'adolescents', terms: ['ado', 'adolescent', 'teenager'] },
      { value: 'enfants', terms: ['enfant', 'bebe', 'petit enfant'] },
      { value: 'adultes', terms: ['adulte'] },
      { value: 'familles', terms: ['famille', 'familial', 'familiale'] },
    ].find((item) => item.terms.some((term) => findTerm(text, term) >= 0));
    if (target) {
      recognized = true;
      if (request.state.cible !== target.value) patch.cible = target.value;
    }
    const constraints = informationQuestion ? [] : [
      { label: 'Bio', terms: ['bio', 'biologique'] },
      { label: 'Halal', terms: ['halal'] },
      { label: 'Vegan', terms: ['vegan', 'vegetalien', 'vegetalienne'] },
      { label: 'Casher', terms: ['casher', 'kosher'] },
      { label: 'Sans sucre', terms: ['sans sucre', 'sans sucres'] },
      { label: 'Sans allergènes', terms: ['sans allergene', 'sans allergenes'] },
    ].filter((item) => item.terms.some((term) => findTerm(text, term) >= 0)).map((item) => item.label);
    if (constraints.length) recognized = true;
    if (constraints.some((value) => !request.state.contraintes.includes(value)))
      patch.contraintes = [...new Set([...request.state.contraintes, ...constraints])];
  }
  const merged: MockState = { ...request.state, ...patch };
  const next = request.trigger === 'chat'
    ? ambiguousFlavors ? 'Quelle saveur principale souhaitez-vous retenir ?' : nextQuestion(merged)
    : null;
  const recorded = notes(patch);
  const known = notes(merged);
  let reply: string;
  if (request.trigger === 'slider') reply = 'Les réglages simulés ont été mis à jour : j’ajuste le flacon en conséquence.';
  else if (recorded.length) reply = `Très bien, j’ai noté : ${recorded.join(', ')}.`;
  else if (recap)
    reply = known.length ? `Voici votre brief simulé : ${known.join(', ')}.` : 'Votre brief est encore vide, commençons par la saveur.';
  else if (ambiguousFlavors) reply = 'J’ai repéré plusieurs saveurs, mais ce brief simulé en conserve une seule.';
  else if (recognized) reply = 'C’est bien noté, ces éléments figurent déjà dans votre brief.';
  else if (informationQuestion) reply = 'Dans cette démonstration, je ne peux pas répondre aux questions documentaires. Indiquez-moi plutôt la saveur ou les caractéristiques souhaitées.';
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
