import type { Option } from '../components/ui/SelectField';

export type ProjectValues = {
  fullName: string;
  company: string;
  role: string;
  email: string;
  salesZone: string;
  market: string;
  productType: string;
  budgetPerKg: string;
  annualVolumeKg: string;
  positioning: string;
  workedWithGivaudan: string;
  projectStage: string;
  launchTiming: string;
};

export type ProjectErrors = Partial<Record<keyof ProjectValues, string>>;
export type ProjectStep =
  | 'general'
  | 'product'
  | 'salesZone'
  | 'stage'
  | 'launch'
  | 'positioning';

export const initialProject: ProjectValues = {
  fullName: '',
  company: '',
  role: '',
  email: '',
  salesZone: '',
  market: '',
  productType: '',
  // Valeurs provisoires : budget et volume ne sont plus demandés.
  budgetPerKg: '25',
  annualVolumeKg: '500',
  positioning: '',
  workedWithGivaudan: '',
  projectStage: '',
  launchTiming: '',
};

export const projectSteps: ProjectStep[] = [
  'general',
  'product',
  'salesZone',
  'stage',
  'launch',
  'positioning',
];

export const projectStepLabels = [
  'Votre projet',
  'Produit',
  'Zone de vente',
  'Avancement',
  'Lancement',
  'Positionnement',
];

export type ProjectQuestion = { step: ProjectStep; field: keyof ProjectValues; with?: (keyof ProjectValues)[] };

export const projectQuestions: ProjectQuestion[] = [
  { step: 'general', field: 'fullName', with: ['company'] },
  { step: 'general', field: 'role', with: ['email'] },
  { step: 'general', field: 'workedWithGivaudan' },
  { step: 'product', field: 'market', with: ['productType'] },
  { step: 'salesZone', field: 'salesZone' },
  { step: 'stage', field: 'projectStage' },
  { step: 'launch', field: 'launchTiming' },
  { step: 'positioning', field: 'positioning' },
];


// Les listes d'options sont provisoires, à confirmer avec le produit.
export const roleOptions: Option[] = [
  { value: 'rd', label: 'R&D / Formulation' },
  { value: 'marketing', label: 'Marketing / Produit' },
  { value: 'purchasing', label: 'Achats' },
  { value: 'management', label: 'Direction' },
  { value: 'other', label: 'Autre' },
];

export const marketOptions: Option[] = [
  { value: 'agro', label: 'Agroalimentaire' },
  { value: 'perfume', label: 'Parfumerie' },
  { value: 'beauty', label: 'Beauté et soins' },
  { value: 'home', label: 'Entretien et maison' },
  { value: 'other', label: 'Autre' },
];

export const salesZoneOptions: Option[] = [
  { value: 'france', label: 'France' },
  { value: 'europe', label: 'Europe' },
  { value: 'north-america', label: 'Amérique du Nord' },
  { value: 'asia', label: 'Asie' },
  { value: 'other', label: 'Autre zone' },
];

export const positioningOptions: Option[] = [
  { value: 'entry', label: 'Entrée de gamme' },
  { value: 'mid', label: 'Milieu de gamme' },
  { value: 'premium', label: 'Premium' },
];

export const projectStageOptions: Option[] = [
  { value: 'idea', label: 'Idée en cours de définition' },
  { value: 'research-development', label: 'Recherche et développement' },
  { value: 'testing', label: 'Prototype ou tests' },
  { value: 'validation', label: 'Validation' },
  { value: 'industrialisation', label: 'Industrialisation' },
  { value: 'unknown', label: 'Pas encore défini' },
];

export const launchTimingOptions: Option[] = [
  { value: 'under-3-months', label: 'Dans moins de 3 mois' },
  { value: '3-6-months', label: 'Dans 3 à 6 mois' },
  { value: '6-12-months', label: 'Dans 6 à 12 mois' },
  { value: 'over-12-months', label: 'Dans plus de 12 mois' },
  { value: 'unknown', label: 'Date pas encore définie' },
];

export const workedWithOptions: Option[] = [
  { value: 'yes', label: 'Oui' },
  { value: 'no', label: 'Non' },
];

const MAX_PRODUCT_TYPE_LENGTH = 200;

function isOneOf(options: Option[], value: string) {
  return options.some((option) => option.value === value);
}

export function validateGeneral(values: ProjectValues): ProjectErrors {
  const errors: ProjectErrors = {};
  const text = (value: string) => value.trim().length;
  const email = values.email.trim();

  if (!text(values.fullName) || text(values.fullName) > 200)
    errors.fullName = 'Indiquez votre prénom et votre nom.';
  if (!text(values.company) || text(values.company) > 200)
    errors.company = "Indiquez le nom de votre entreprise.";
  if (!isOneOf(roleOptions, values.role))
    errors.role = 'Choisissez votre rôle.';
  if (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))
    errors.email = 'Indiquez un email professionnel valide.';
  if (!isOneOf(workedWithOptions, values.workedWithGivaudan))
    errors.workedWithGivaudan = 'Répondez à cette question.';
  return errors;
}

export function validateProjectStep(
  step: Exclude<ProjectStep, 'general'>,
  values: ProjectValues,
): ProjectErrors {
  switch (step) {
    case 'product':
      return {
        ...(!isOneOf(marketOptions, values.market)
          ? { market: 'Choisissez le secteur du produit.' }
          : {}),
        ...(!values.productType.trim() || values.productType.trim().length > MAX_PRODUCT_TYPE_LENGTH
          ? { productType: 'Précisez le type de produit (200 caractères maximum).' }
          : {}),
      };
    case 'salesZone':
      return isOneOf(salesZoneOptions, values.salesZone)
        ? {}
        : { salesZone: 'Choisissez où le produit sera vendu.' };
    case 'stage':
      return isOneOf(projectStageOptions, values.projectStage)
        ? {}
        : { projectStage: 'Indiquez l’avancement du projet.' };
    case 'launch':
      return isOneOf(launchTimingOptions, values.launchTiming)
        ? {}
        : { launchTiming: 'Indiquez quand vous souhaitez lancer le produit.' };
    case 'positioning':
      return isOneOf(positioningOptions, values.positioning)
        ? {}
        : { positioning: 'Choisissez le positionnement du produit.' };
  }
}

export function validateStep(step: ProjectStep, values: ProjectValues): ProjectErrors {
  return step === 'general' ? validateGeneral(values) : validateProjectStep(step, values);
}

export function validateQuestion(question: ProjectQuestion, values: ProjectValues): ProjectErrors {
  const all = projectSteps.reduce<ProjectErrors>(
    (errors, step) => ({ ...errors, ...validateStep(step, values) }), {});
  return [question.field, ...(question.with ?? [])].reduce<ProjectErrors>(
    (errors, field) => (all[field] ? { ...errors, [field]: all[field] } : errors), {});
}