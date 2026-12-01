import type { CSSProperties } from 'react';
import type { Sliders } from '../lib/mockChat';
import { flavorPalette } from '../lib/sensory';
import './SensoryOrb.css';

type Props = { flavor: string | null; sliders?: Sliders; active: boolean };

const petals = Array.from({ length: 8 }, (_, index) => index);

export function SensoryOrb({ flavor, sliders = { sucre: 50, acidite: 50, floral: 50 }, active }: Props) {
  const palette = flavorPalette(flavor);
  const bubbles = 4 + Math.round(sliders.acidite / 12);
  const size = 0.72 + sliders.sucre / 100 * 0.38;
  const style = {
    '--orb-light': palette.light,
    '--orb-mid': palette.mid,
    '--orb-dark': palette.dark,
    '--orb-halo-size': `${size * 78}%`,
    '--orb-core-size': `${size * 62}%`,
    '--orb-petals-size': `${size * 88}%`,
    '--orb-petals': (sliders.floral / 100).toFixed(2),
  } as CSSProperties;

  return (
    <div className={`orb${active ? ' orb--active' : ''}`} style={style} aria-hidden="true">
      <div className="orb__halo" />
      <div className="orb__petals">
        {petals.map((index) => <span key={index} style={{ '--i': index } as CSSProperties} />)}
      </div>
      <div className="orb__core">
        <span className="orb__shine" />
        {Array.from({ length: bubbles }, (_, index) => (
          <span
            key={index}
            className="orb__bubble"
            style={{
              '--x': `${(index * 37) % 80 + 10}%`,
              '--d': `${3 + (index % 4) * 0.9}s`,
              '--delay': `${-index * 0.7}s`,
            } as CSSProperties}
          />
        ))}
      </div>
      <p className="orb__label">{palette.name}</p>
    </div>
  );
}
