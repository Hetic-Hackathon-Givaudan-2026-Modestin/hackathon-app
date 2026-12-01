import { useId } from 'react';
import './StudioRobots.css';

function Robot({ body, face, mirrored = false }: { body: string; face: string; mirrored?: boolean }) {
  return (
    <g transform={mirrored ? 'translate(400 0) scale(-1 1)' : undefined}>
      <ellipse cx="92" cy="158" rx="39" ry="7" fill="#060509" opacity=".55" />
      <g className="studio-robots__robot">
        <path d="M75 132l-3 17m37-17 3 17" stroke="#998a8c" strokeWidth="9" strokeLinecap="round" />
        <path d="M66 151h15m23 0h15" stroke="#d4c4bd" strokeWidth="8" strokeLinecap="round" />
        <rect x="61" y="91" width="62" height="48" rx="19" fill={`url(#${body})`} stroke="#e1cbc4" strokeWidth="1.5" />
        <path d="M77 98h29" stroke="#fff1df" strokeOpacity=".6" strokeWidth="2" strokeLinecap="round" />
        <circle cx="92" cy="116" r="8" fill="#4a1728" stroke="#d5aa86" />
        <circle cx="92" cy="116" r="3" fill="#f3bd72" />
        <path d="M62 105L50 119" stroke="#cdbbb4" strokeWidth="9" strokeLinecap="round" />
        <circle cx="49" cy="121" r="5" fill="#eee2d9" />
        <path d="M121 105L140 111" stroke="#cdbbb4" strokeWidth="9" strokeLinecap="round" />
        <circle cx="142" cy="111" r="6" fill="#eee2d9" stroke="#ae9993" strokeWidth="1.5" />
        <path d="M92 37V27" stroke="#cdbbb4" strokeWidth="3" strokeLinecap="round" />
        <circle cx="92" cy="24" r="4" fill="#efb86e" />
        <rect x="56" y="37" width="72" height="57" rx="23" fill={`url(#${body})`} stroke="#f3e5dc" strokeWidth="1.5" />
        <rect x="65" y="47" width="54" height="33" rx="14" fill={`url(#${face})`} />
        <circle cx="80" cy="61" r="3.5" fill="#ffdb9c" />
        <circle cx="104" cy="61" r="3.5" fill="#ffdb9c" />
        <path d="M84 71q8 6 16 0" fill="none" stroke="#f5c5a1" strokeWidth="2" strokeLinecap="round" />
        <path d="M66 48q8-9 22-9" fill="none" stroke="#fff" strokeOpacity=".6" strokeWidth="2" strokeLinecap="round" />
      </g>
    </g>
  );
}

export function StudioRobots() {
  const id = useId();
  const body = `${id}-body`;
  const face = `${id}-face`;
  const glass = `${id}-glass`;

  return (
    <div className="studio-robots" aria-hidden="true">
      <svg viewBox="0 0 400 180" className="studio-robots__scene">
        <defs>
          <linearGradient id={body} x1="0" y1="0" x2="1" y2="1">
            <stop stopColor="#fff8ee" /><stop offset=".45" stopColor="#c8b7b2" /><stop offset="1" stopColor="#826f75" />
          </linearGradient>
          <linearGradient id={face} x1="0" y1="0" x2="1" y2="1">
            <stop stopColor="#4a3440" /><stop offset="1" stopColor="#140e18" />
          </linearGradient>
          <linearGradient id={glass} x1="0" y1="0" x2="1" y2="0">
            <stop stopColor="#fff9ee" stopOpacity=".9" /><stop offset=".5" stopColor="#f4b77a" stopOpacity=".6" /><stop offset="1" stopColor="#fff9ee" stopOpacity=".8" />
          </linearGradient>
        </defs>
        <ellipse cx="200" cy="160" rx="178" ry="11" fill="#d58b7d" opacity=".1" />
        <path d="M35 158h330" stroke="#dcb49b" strokeOpacity=".25" />
        <Robot body={body} face={face} />
        <Robot body={body} face={face} mirrored />
        <g className="studio-robots__tube">
          <rect x="137" y="94" width="10" height="29" rx="4" fill={`url(#${glass})`} stroke="#ffe0bd" strokeWidth="1.5" />
          <path d="M139 111h6v7a3 3 0 0 1-6 0z" fill="#d76e62" />
          <rect x="136" y="91" width="12" height="5" rx="2" fill="#d8c6b8" />
          <path d="M140 98v9" stroke="#fff" strokeOpacity=".8" strokeLinecap="round" />
        </g>
        <g className="studio-robots__sparkles" fill="#f4c18b">
          <circle cx="189" cy="67" r="2" /><circle cx="214" cy="53" r="1.5" />
          <path d="M232 72l2 5 5 2-5 2-2 5-2-5-5-2 5-2z" />
        </g>
      </svg>
    </div>
  );
}
