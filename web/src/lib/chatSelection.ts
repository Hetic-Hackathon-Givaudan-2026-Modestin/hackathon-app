import { aromaConstraints, flavorOptions, type AromaConstraint } from './aromaCatalog';
import type { ChatMessage } from './chat';

// Retrouve, dans ce que le client a écrit à GivBot, les saveurs et contraintes du sélecteur.
function plain(text: string) {
  return ` ${text.toLocaleLowerCase('fr').normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, ' ')} `;
}

const constraintTerms: Record<AromaConstraint, string[]> = {
  Naturel: ['naturel', 'naturelle', 'naturels', 'naturelles'],
  Vegan: ['vegan', 'vegane', 'vegetalien'],
  Halal: ['halal'],
  Casher: ['casher', 'kasher', 'cacher'],
  'Sans allergènes': ['sans allergene', 'sans allergenes'],
  Bio: ['bio', 'biologique'],
};

const byLength = [...flavorOptions].sort((a, b) => b.length - a.length);

export function selectionFromChat(messages: ChatMessage[], saveur?: string | null, contraintes: string[] = []) {
  let text = plain([...messages.filter((m) => m.role === 'user').map((m) => m.content), saveur ?? '', ...contraintes].join(' '));
  const found: { flavor: string; at: number }[] = [];
  for (const flavor of byLength) {
    const term = plain(flavor);
    const at = text.indexOf(term);
    if (at === -1) continue;
    found.push({ flavor, at });
    text = text.split(term).join(' '.repeat(term.length)); // « citron vert » ne compte pas aussi comme « citron »
  }
  const flavors = found.sort((a, b) => a.at - b.at).map((item) => item.flavor).slice(0, 3);
  const all = plain([...contraintes, ...messages.filter((m) => m.role === 'user').map((m) => m.content)].join(' '));
  const constraints = aromaConstraints.filter((c) => constraintTerms[c].some((term) => all.includes(` ${term} `)));
  return { flavors, constraints };
}
