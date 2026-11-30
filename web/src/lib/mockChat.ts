import type { ProjectAccess } from './projectApi';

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
export type MockResponse = {
  reply: string;
  patch: Partial<MockState>;
  references: { id: string; nom: string; match: number; raison: string }[];
  events: { bot: 'scan' | 'doser' | 'quality'; text: string }[];
  next_question: string | null;
  lead_score: { value: number | null; tier: string | null; raison: string };
};

function record(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}
function nullableText(value: unknown): value is string | null {
  return value === null || typeof value === 'string';
}
export function isSliders(value: unknown): value is Sliders {
  return record(value) && ['sucre', 'acidite', 'floral'].every((key) =>
    typeof value[key] === 'number' && Number.isInteger(value[key]) &&
    value[key] >= 0 && value[key] <= 100);
}
export function isMockState(value: unknown): value is MockState {
  return record(value) && ['application', 'saveur', 'emotion', 'cible', 'reference']
    .every((key) => nullableText(value[key])) &&
    Array.isArray(value.contraintes) && value.contraintes.every((v: unknown) => typeof v === 'string') &&
    (value.ph === null || (typeof value.ph === 'number' && Number.isFinite(value.ph))) &&
    isSliders(value.sliders);
}
function isMockPatch(value: unknown): value is Partial<MockState> {
  if (!record(value)) return false;
  return Object.entries(value).every(([key, item]) => {
    if (['application', 'saveur', 'emotion', 'cible', 'reference'].includes(key)) return nullableText(item);
    if (key === 'contraintes') return Array.isArray(item) && item.every((v: unknown) => typeof v === 'string');
    if (key === 'ph') return item === null || (typeof item === 'number' && Number.isFinite(item));
    if (key === 'sliders') return isSliders(item);
    return false;
  });
}

export async function sendMockChat(
  access: ProjectAccess, message: string, trigger: 'chat' | 'slider', sliders?: Sliders,
): Promise<MockResponse> {
  const response = await fetch(`/api/projects/${encodeURIComponent(access.id)}/chat`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${access.accessToken}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ message, trigger, ...(sliders ? { sliders } : {}) }),
    signal: AbortSignal.timeout(135_000),
  });
  if (!response.ok) throw new Error('Envoi impossible.');
  const data: unknown = await response.json();
  if (!record(data) || typeof data.reply !== 'string' || !data.reply.trim() ||
      !isMockPatch(data.patch) || !Array.isArray(data.references) ||
      !data.references.every((r: unknown) => record(r) && typeof r.id === 'string' &&
        typeof r.nom === 'string' && typeof r.match === 'number' && Number.isFinite(r.match) &&
        typeof r.raison === 'string') ||
      !Array.isArray(data.events) || !data.events.every((e: unknown) => record(e) &&
        (e.bot === 'scan' || e.bot === 'doser' || e.bot === 'quality') && typeof e.text === 'string') ||
      !nullableText(data.next_question) || !record(data.lead_score) ||
      (data.lead_score.value !== null &&
        (typeof data.lead_score.value !== 'number' || !Number.isFinite(data.lead_score.value))) ||
      !nullableText(data.lead_score.tier) || typeof data.lead_score.raison !== 'string')
    throw new Error('Réponse simulée invalide.');
  return {
    reply: data.reply, patch: data.patch, references: data.references,
    events: data.events, next_question: data.next_question,
    lead_score: {
      value: data.lead_score.value, tier: data.lead_score.tier, raison: data.lead_score.raison,
    },
  };
}
