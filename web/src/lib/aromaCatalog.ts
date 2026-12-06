import type { ProjectAccess } from './projectApi';

export const flavorOptions = [
  'Abricot', 'Airelle', 'Amande', 'Ananas', 'Avocat', 'Babeurre', 'Banane', 'Beurre',
  'Bonbon', 'Café', 'Canneberge', 'Caramel', 'Cerise', 'Chocolat', 'Chocolat blanc',
  'Citron', 'Citronnelle', 'Citron vert', 'Coco', 'Crème', 'Épices', 'Érable',
  'Fraise', 'Framboise', 'Fruit de la passion', 'Fruit du dragon', 'Fruits exotiques',
  'Fruits rouges', 'Fruits secs', 'Gingembre', 'Goyave', 'Grenade', 'Guimauve',
  'Hibiscus', 'Kiwi', 'Lavande', 'Mandarine', 'Mangue', 'Melon', 'Menthe', 'Miel',
  'Mûre', 'Myrtille', 'Noisette', 'Noix de pécan', 'Orange', 'Pamplemousse',
  'Pastèque', 'Pâtisserie', 'Pêche', 'Poire', 'Pomme', 'Prune', 'Raisin', 'Root beer',
  'Spiritueux', 'Tamarin', 'Thé', 'Thé chai', 'Thé vert', 'Vanille',
] as const;

export const aromaConstraints = [
  'Naturel', 'Vegan', 'Halal', 'Casher', 'Sans allergènes', 'Bio',
] as const;

export type AromaConstraint = typeof aromaConstraints[number];
export type ManualSelection = {
  flavors: string[];
  constraints: AromaConstraint[];
  note: string;
};
export type CatalogueAroma = {
  ref: string;
  nom: string;
  famille: string;
  role: string;
  naturel: boolean | null;
  vegan: boolean | null;
  halal: boolean | null;
  casher: boolean | null;
  dosageBoissonLactee: number | null;
};
export type CatalogueSearchResult = {
  aromas: CatalogueAroma[];
  total: number;
  unverifiedConstraints: AromaConstraint[];
  demo?: boolean;
};

function isCatalogueResult(value: unknown): value is CatalogueSearchResult {
  if (!value || typeof value !== 'object' || !('aromas' in value) ||
      !Array.isArray(value.aromas) || !('total' in value) ||
      typeof value.total !== 'number' || !Number.isInteger(value.total) || value.total < 0 ||
      !('unverifiedConstraints' in value) || !Array.isArray(value.unverifiedConstraints) ||
      ('demo' in value && typeof value.demo !== 'boolean') ||
      !value.unverifiedConstraints.every((constraint) =>
        'demo' in value && value.demo === true
          ? aromaConstraints.some((option) => option === constraint)
          : constraint === 'Bio' || constraint === 'Sans allergènes')) return false;
  return value.aromas.every((aroma: unknown) =>
    !!aroma && typeof aroma === 'object' &&
    'ref' in aroma && typeof aroma.ref === 'string' &&
    'nom' in aroma && typeof aroma.nom === 'string' &&
    'famille' in aroma && typeof aroma.famille === 'string' &&
    'role' in aroma && typeof aroma.role === 'string' &&
    'naturel' in aroma && (typeof aroma.naturel === 'boolean' || aroma.naturel === null) &&
    'vegan' in aroma && (typeof aroma.vegan === 'boolean' || aroma.vegan === null) &&
    'halal' in aroma && (typeof aroma.halal === 'boolean' || aroma.halal === null) &&
    'casher' in aroma && (typeof aroma.casher === 'boolean' || aroma.casher === null) &&
    'dosageBoissonLactee' in aroma &&
    (typeof aroma.dosageBoissonLactee === 'number' || aroma.dosageBoissonLactee === null));
}

export async function searchCatalogueAromas(
  access: ProjectAccess,
  flavors: readonly string[],
  constraints: readonly AromaConstraint[],
  signal: AbortSignal,
): Promise<CatalogueSearchResult> {
  const query = new URLSearchParams();
  for (const flavor of flavors) query.append('flavor', flavor);
  for (const constraint of constraints) query.append('constraint', constraint);
  const response = await fetch(
    `/api/projects/${encodeURIComponent(access.id)}/aromas?${query.toString()}`,
    {
      headers: { Authorization: `Bearer ${access.accessToken}` },
      cache: 'no-store',
      signal: AbortSignal.any([signal, AbortSignal.timeout(15_000)]),
    },
  );
  if (!response.ok) throw new Error('Le catalogue est indisponible. Réessayez dans un instant.');
  const result: unknown = await response.json();
  if (!isCatalogueResult(result)) throw new Error('La réponse du catalogue est invalide.');
  return result;
}
