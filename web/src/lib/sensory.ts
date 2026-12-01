import type { MockState } from './mockChat';

export type FlavorPalette = { name: string; light: string; mid: string; dark: string };

const palettes: Record<string, FlavorPalette> = {
  peche: { name: 'Pêche', light: '#ffe3c2', mid: '#ff9d6b', dark: '#c4563a' },
  fraise: { name: 'Fraise', light: '#ffd0d8', mid: '#ee4a6a', dark: '#9c1736' },
  citron: { name: 'Citron', light: '#fffbc2', mid: '#f2d935', dark: '#b08d12' },
  vanille: { name: 'Vanille', light: '#fff4dc', mid: '#e9c98c', dark: '#a8793c' },
};

const neutral: FlavorPalette = { name: 'À définir', light: '#ffe1b7', mid: '#ef8886', dark: '#ae254c' };

export function flavorPalette(flavor: string | null | undefined): FlavorPalette {
  return (flavor && palettes[flavor]) || neutral;
}

export function getSuggestionGuide(state: MockState | undefined): { question: string; suggestions: string[] } {
  if (!state) return {
    question: 'Par où commencer ?',
    suggestions: ['Saveur pêche', 'Sensation de fraîcheur', 'Récapituler mon brief'],
  };
  if (!state.saveur) return {
    question: 'Quelle saveur imaginez-vous ?',
    suggestions: ['Saveur pêche', 'Fraise gourmande', 'Citron pétillant', 'Vanille douce'],
  };
  if (!state.emotion) return {
    question: 'Quelle sensation recherchez-vous ?',
    suggestions: ['Je veux quelque chose de frais et vivifiant', 'Une sensation de fraîcheur'],
  };
  if (!state.cible) return {
    question: 'À qui s’adresse votre produit ?',
    suggestions: ['C’est pour des ados', 'Il s’adresse aux adolescents'],
  };
  if (!state.contraintes.length) return {
    question: 'Avez-vous des contraintes ?',
    suggestions: ['Ce sera bio', 'Sans sucre', 'Halal'],
  };
  return {
    question: 'On affine votre création ?',
    suggestions: ['Pouvez-vous récapituler mon brief ?', 'Je préfère une saveur citron'],
  };
}
