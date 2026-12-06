import type { ProjectValues } from './project.ts';

export type ProjectStatus = 'accepted' | 'rejected' | 'pending';
export type ProjectEvaluation = { status: ProjectStatus; score: number | null; scoreSimulated?: boolean };
export type ProjectAccess = { id: string; accessToken: string };
export type CreatedProject = ProjectAccess & ProjectEvaluation;

const STORAGE_KEY = 'givbot.project';
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const token = /^[A-Za-z0-9_-]{43}$/;

export class ProjectApiError extends Error {
  readonly uncertain: boolean;

  constructor(message: string, uncertain = false) {
    super(message);
    this.uncertain = uncertain;
  }
}

function isStatus(value: unknown): value is ProjectStatus {
  return value === 'accepted' || value === 'rejected' || value === 'pending';
}

function isScore(value: unknown): value is number | null {
  return value === null ||
    (typeof value === 'number' && Number.isInteger(value) && value >= 0 && value <= 100);
}

function projectEvaluation(data: unknown, id: string): ProjectEvaluation | null {
  if (!data || typeof data !== 'object' ||
      !('id' in data) || data.id !== id ||
      !('status' in data) || !isStatus(data.status)) return null;
  const score = 'score' in data ? data.score : null;
  const scoreSimulated = 'scoreSimulated' in data ? data.scoreSimulated : undefined;
  if (scoreSimulated !== undefined && typeof scoreSimulated !== 'boolean') return null;
  return isScore(score) ? {
    status: data.status, score,
    ...(scoreSimulated !== undefined ? { scoreSimulated } : {}),
  } : null;
}

function isAccess(value: unknown): value is ProjectAccess {
  if (!value || typeof value !== 'object') return false;
  const record = value as Record<string, unknown>;
  return typeof record.id === 'string' && uuid.test(record.id) &&
    typeof record.accessToken === 'string' && token.test(record.accessToken);
}

export function readProjectAccess(storage: Storage): ProjectAccess | null {
  const value = storage.getItem(STORAGE_KEY);
  if (value === null) return null;
  const parsed: unknown = JSON.parse(value);
  if (!isAccess(parsed)) throw new Error('Accès au projet invalide.');
  return parsed;
}

export function saveProjectAccess(storage: Storage, access: ProjectAccess): void {
  storage.setItem(STORAGE_KEY, JSON.stringify({ id: access.id, accessToken: access.accessToken }));
}

export async function createProject(values: ProjectValues): Promise<CreatedProject> {
  let response: Response;
  try {
    response = await fetch('/api/projects', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        ...values,
        budgetPerKg: values.budgetPerKg.trim() ? Number(values.budgetPerKg) : null,
        annualVolumeKg: values.annualVolumeKg.trim() ? Number(values.annualVolumeKg) : null,
        workedWithGivaudan: values.workedWithGivaudan === 'yes',
      }),
      signal: AbortSignal.timeout(135_000),
    });
  } catch {
    throw new ProjectApiError(
      'La réponse n’a pas été reçue. Le projet a peut-être été enregistré : un nouvel envoi pourrait créer un doublon.',
      true,
    );
  }
  if (!response.ok) {
    if (response.status === 400)
      throw new ProjectApiError('Les informations ont été refusées par le serveur. Vérifiez le formulaire.');
    if (response.status === 429)
      throw new ProjectApiError('Trop de demandes. Réessayez plus tard.');
    throw new ProjectApiError(
      'Le serveur n’a pas confirmé l’enregistrement. Le projet a peut-être été enregistré : un nouvel envoi pourrait créer un doublon.',
      true,
    );
  }
  let data: unknown;
  try {
    data = await response.json();
  } catch {
    throw new ProjectApiError('La réponse du serveur est illisible. Le projet a peut-être été enregistré.', true);
  }
  const evaluation = projectEvaluation(data, isAccess(data) ? data.id : '');
  if (!isAccess(data) || !evaluation) {
    throw new ProjectApiError('La réponse du serveur est invalide. Le projet a peut-être été enregistré.', true);
  }
  return { id: data.id, accessToken: data.accessToken, ...evaluation };
}

export async function getProjectStatus(access: ProjectAccess, signal?: AbortSignal): Promise<ProjectEvaluation> {
  const timeout = AbortSignal.timeout(15_000);
  const response = await fetch(`/api/projects/${encodeURIComponent(access.id)}`, {
    headers: { Authorization: `Bearer ${access.accessToken}` },
    signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
    cache: 'no-store',
  });
  if (!response.ok) throw new Error('Impossible de retrouver le statut du projet.');
  const data: unknown = await response.json();
  const evaluation = projectEvaluation(data, access.id);
  if (!evaluation) {
    throw new Error('Réponse de statut invalide.');
  }
  return evaluation;
}

export async function retryProjectEvaluation(access: ProjectAccess): Promise<ProjectEvaluation> {
  const response = await fetch(`/api/projects/${encodeURIComponent(access.id)}/retry`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${access.accessToken}` },
    signal: AbortSignal.timeout(135_000),
  });
  if (response.status === 409)
    throw new Error('Une évaluation est déjà en cours ou le projet a été évalué. Actualisez le statut.');
  if (!response.ok) throw new Error('Impossible de relancer l’évaluation. Actualisez le statut avant de réessayer.');
  const data: unknown = await response.json();
  const evaluation = projectEvaluation(data, access.id);
  if (!evaluation)
    throw new Error('Réponse de réévaluation invalide. Actualisez le statut.');
  return evaluation;
}
