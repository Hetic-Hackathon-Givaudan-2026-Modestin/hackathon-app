import './ProjectJourneyScene.css';

type Props = { stage: 'conversation' | 'creation' | 'handoff' | 'complete' };

export function ProjectJourneyScene({ stage }: Props) {
  return (
    <svg className={`journey-scene journey-scene--${stage}`} viewBox="0 0 800 430" aria-hidden="true">
      <defs>
        <linearGradient id="journey-backdrop" x1="0" x2="1" y1="0" y2="1">
          <stop stopColor="#e9b77f" stopOpacity=".25" />
          <stop offset="1" stopColor="#f4d8c6" stopOpacity=".03" />
        </linearGradient>
        <linearGradient id="journey-glass" x1="0" x2="1" y1="0" y2="1">
          <stop stopColor="#fff8e8" stopOpacity=".9" />
          <stop offset="1" stopColor="#e7ae6f" stopOpacity=".45" />
        </linearGradient>
      </defs>
      <ellipse cx="400" cy="374" rx="310" ry="25" fill="#430b20" opacity=".45" />
      <circle cx="400" cy="198" r="175" fill="url(#journey-backdrop)" />
      <path d="M92 375h616" stroke="#eec7a0" strokeOpacity=".4" strokeWidth="2" />

      <g className="journey-scene__client">
        <ellipse cx="175" cy="375" rx="75" ry="10" fill="#390b1d" opacity=".5" />
        <path d="M160 300v58m39-58v58" stroke="#eed4c3" strokeWidth="20" strokeLinecap="round" />
        <path d="M128 205q-12 11-11 45v49q55 23 111 0v-47q0-34-19-47z" fill="#e1b17e" />
        <path d="M129 223 97 275" stroke="#e1b17e" strokeWidth="20" strokeLinecap="round" />
        <path d="M97 275 120 291" stroke="#f3c6a9" strokeWidth="14" strokeLinecap="round" />
        <g className="journey-scene__client-arm">
          <path d="M213 225q18 26 37 32" fill="none" stroke="#e1b17e" strokeWidth="20" strokeLinecap="round" />
          <path d="M250 257l39-13" fill="none" stroke="#f3c6a9" strokeWidth="14" strokeLinecap="round" />
        </g>
        <path d="M142 166q0-39 33-39t33 39v20q-4 30-33 30t-33-30z" fill="#f3c6a9" />
        <path d="M140 166q-3-47 34-48 38 0 36 42-19 0-28-15-16 20-42 21" fill="#38232b" />
        <circle cx="186" cy="175" r="3" fill="#513037" />
        <path d="M187 192q8 6 15-1" fill="none" stroke="#9d5860" strokeWidth="2.5" strokeLinecap="round" />
      </g>

      <g className="journey-scene__expert">
        <ellipse cx="625" cy="375" rx="75" ry="10" fill="#390b1d" opacity=".5" />
        <path d="M607 300v58m39-58v58" stroke="#e5c4ba" strokeWidth="20" strokeLinecap="round" />
        <path d="M582 206q-15 12-15 45v48q57 24 115 0v-49q-1-32-20-44z" fill="#f4e8df" />
        <path d="M624 211v88m-16-77 16 15 16-15" fill="none" stroke="#bd9b94" strokeWidth="2" />
        <path d="M673 223l31 47" fill="none" stroke="#e5d1c8" strokeWidth="20" strokeLinecap="round" />
        <path d="M704 270l-17 20" fill="none" stroke="#c98f75" strokeWidth="14" strokeLinecap="round" />
        <g className="journey-scene__expert-arm">
          <path d="M584 225q-18 25-41 31" fill="none" stroke="#e5d1c8" strokeWidth="20" strokeLinecap="round" />
          <path d="M543 256l-36-14" fill="none" stroke="#c98f75" strokeWidth="14" strokeLinecap="round" />
        </g>
        <path d="M591 168q0-39 34-39t34 39v18q-4 29-34 29t-34-29z" fill="#c98f75" />
        <path d="M589 162q1-45 38-45 40 4 35 48-15-2-26-19-20 16-47 16" fill="#30232b" />
        <circle cx="612" cy="176" r="3" fill="#39242a" />
        <path d="M597 191q8 6 15 0" fill="none" stroke="#85494a" strokeWidth="2.5" strokeLinecap="round" />
        <rect x="639" y="247" width="18" height="10" rx="5" fill="#8a1538" opacity=".8" />
      </g>

      <g className="journey-scene__conversation">
        <path d="M208 65h152a18 18 0 0 1 18 18v48a18 18 0 0 1-18 18h-92l-20 17 4-17h-44a18 18 0 0 1-18-18V83a18 18 0 0 1 18-18z" fill="#fff5e8" />
        <path d="M222 96h120m-120 19h88" stroke="#9c4660" strokeWidth="6" strokeLinecap="round" />
        <path d="M402 105q15 14 0 28m13-37q24 24 0 47" fill="none" stroke="#e9bd87" strokeWidth="4" strokeLinecap="round" />
      </g>
      <g className="journey-scene__bench">
        <path d="M341 302h117v14H341z" fill="#e8c29e" />
        <path d="M354 316v55m92-55v55" stroke="#e8c29e" strokeWidth="8" />
        <path d="M365 273h9v8l8 13q2 5-4 5h-17q-6 0-4-5l8-13z" fill="#f2d5a5" stroke="#fff4e2" strokeWidth="2" />
        <path d="M401 266h10v11l10 16q3 6-4 6h-22q-7 0-4-6l10-16z" fill="#d58c73" stroke="#fff4e2" strokeWidth="2" />
        <path d="M437 273h8v9l8 13q2 4-4 4h-16q-6 0-4-4l8-13z" fill="#e2bb75" stroke="#fff4e2" strokeWidth="2" />
        <g className="journey-scene__sparkles" fill="#f5d399">
          <path d="m402 217 3 8 8 3-8 3-3 8-3-8-8-3 8-3z" />
          <circle cx="383" cy="248" r="3" /><circle cx="426" cy="245" r="3" />
        </g>
      </g>
      <g className="journey-scene__handoff">
        <path d="M395 233h10v12l9 15q3 6-4 6h-20q-7 0-4-6l9-15z" fill="url(#journey-glass)" stroke="#fff2df" strokeWidth="2" />
        <path d="M389 255h22" stroke="#d78968" strokeWidth="7" />
        <path d="M393 231h14" stroke="#e8c29e" strokeWidth="4" strokeLinecap="round" />
      </g>
      <g className="journey-scene__scent" fill="none" stroke="#f4d4a3" strokeWidth="3" strokeLinecap="round">
        <path d="M210 130q-8-10 0-20t0-20" /><path d="M224 126q-7-10 1-20" />
      </g>
      <g className="journey-scene__thumb" transform="translate(260 155)">
        <circle r="30" fill="#f4d5a7" />
        <path d="M-12 4h6v13h-6zM-4 4l6-12q3-5 5-1l-1 7h8q4 0 3 4l-3 11q-1 4-5 4H-4z" fill="#8a1538" />
      </g>
    </svg>
  );
}
