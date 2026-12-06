import type { MockState } from './mockChat';
import { flavorOptions } from './aromaCatalog.ts';

export type FlavorPalette = { name: string; light: string; mid: string; dark: string };

const palettes: Record<string, FlavorPalette> = {
  peche: { name: 'Pêche', light: '#ffe3c2', mid: '#ff9d6b', dark: '#c4563a' },
  fraise: { name: 'Fraise', light: '#ffd0d8', mid: '#ee4a6a', dark: '#9c1736' },
  citron: { name: 'Citron', light: '#fffbc2', mid: '#f2d935', dark: '#b08d12' },
  vanille: { name: 'Vanille', light: '#fff4dc', mid: '#e9c98c', dark: '#a8793c' },
};

const neutral: FlavorPalette = { name: 'À définir', light: '#ffe1b7', mid: '#ef8886', dark: '#ae254c' };

export function flavorPalette(flavor: string | null | undefined): FlavorPalette {
  if (!flavor) return neutral;
  const key = flavor.toLocaleLowerCase('fr').normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  const name = flavorOptions.find((option) =>
    option.toLocaleLowerCase('fr').normalize('NFD').replace(/[\u0300-\u036f]/g, '') === key);
  if (palettes[key]) return palettes[key];
  if (!name) return neutral;

  const groups = [
    { words: ['citron', 'pomme', 'kiwi', 'menthe', 'the vert', 'avocat'], palette: { light: '#e5f6c6', mid: '#9abf65', dark: '#5d803b' } },
    { words: ['fraise', 'framboise', 'cerise', 'rouge', 'canneberge', 'grenade', 'mure', 'myrtille', 'raisin', 'prune', 'hibiscus', 'airelle'], palette: { light: '#ffd0d8', mid: '#d75d76', dark: '#942949' } },
    { words: ['chocolat', 'cafe', 'caramel', 'noix', 'noisette', 'amande', 'erable', 'miel', 'beurre', 'patisserie'], palette: { light: '#f5dcba', mid: '#bd8861', dark: '#79503d' } },
    { words: ['coco', 'vanille', 'creme', 'lait', 'guimauve'], palette: { light: '#fff4dc', mid: '#e9c98c', dark: '#a8793c' } },
  ];
  const color = groups.find((group) => group.words.some((word) => key.includes(word)))?.palette
    ?? { light: '#ffe3c2', mid: '#e9a46c', dark: '#a95b3a' };
  return { name, ...color };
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
