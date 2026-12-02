import type { ProjectAccess } from './projectApi';
import type { ManualSelection } from './aromaCatalog';

export type OrderStatus = {
  exists: boolean;
  quantityKg: number | null;
  customerSent: boolean;
  teamSent: boolean;
  retryAllowed: boolean;
};

async function request(
  access: ProjectAccess, quantityKg?: number, signal?: AbortSignal, manualSelection?: ManualSelection,
): Promise<OrderStatus> {
  const response = await fetch(`/api/projects/${encodeURIComponent(access.id)}/order`, {
    method: quantityKg === undefined ? 'GET' : 'POST',
    headers: {
      Authorization: `Bearer ${access.accessToken}`,
      ...(quantityKg === undefined ? {} : { 'Content-Type': 'application/json' }),
    },
    ...(quantityKg === undefined ? {} : { body: JSON.stringify({ quantityKg, confirmed: true, ...(manualSelection ? { manualSelection } : {}) }) }),
    signal: signal ? AbortSignal.any([signal, AbortSignal.timeout(40_000)]) : AbortSignal.timeout(40_000),
    cache: 'no-store',
  });
  if (!response.ok) {
    const result: unknown = await response.json().catch(() => null);
    if (result && typeof result === 'object' && 'error' in result && typeof result.error === 'string')
      throw new Error(result.error);
    throw new Error('Impossible de confirmer la simulation. Actualisez son statut avant de réessayer.');
  }
  const result: unknown = await response.json();
  if (!result || typeof result !== 'object' || !('exists' in result) || typeof result.exists !== 'boolean' ||
      !('quantityKg' in result) || (result.quantityKg !== null && typeof result.quantityKg !== 'number') ||
      !('customerSent' in result) || typeof result.customerSent !== 'boolean' ||
      !('teamSent' in result) || typeof result.teamSent !== 'boolean' ||
      !('retryAllowed' in result) || typeof result.retryAllowed !== 'boolean')
    throw new Error('Statut de la simulation invalide.');
  return {
    exists: result.exists, quantityKg: result.quantityKg, customerSent: result.customerSent,
    teamSent: result.teamSent, retryAllowed: result.retryAllowed,
  };
}

export function loadOrder(access: ProjectAccess, signal?: AbortSignal) {
  return request(access, undefined, signal);
}

export function submitOrder(access: ProjectAccess, quantityKg: number, manualSelection?: ManualSelection) {
  return request(access, quantityKg, undefined, manualSelection);
}
