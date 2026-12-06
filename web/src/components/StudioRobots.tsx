import { useId, type CSSProperties } from 'react';
import './StudioRobots.css';

export type RobotPhase = 'idle' | 'talking' | 'working' | 'done';

type Props = {
  phase: RobotPhase;
  speech: string;
  liquid: string;
  sugar: number;
};

const caption: Record<RobotPhase, string> = {
  idle: 'Je prépare le flacon…',
  talking: 'J’écoute attentivement…',
  working: 'Je dose et je mélange…',
  done: 'Voilà, goûtez ça !',
};

const flaskPath = 'M141 80h10v10l9 18a3 3 0 0 1-3 4h-22a3 3 0 0 1-3-4l9-18z';

type RobotProps = {
  body: string;
  face: string;
  client?: boolean;
  flask?: { clip: string; liquid: string; sugar: number };
};

function Robot({ body, face, client = false, flask }: RobotProps) {
  const liquidTop = 108 - Math.round(Math.max(0, Math.min(100, flask?.sugar ?? 50)) / 100 * 14);
  return (
    <g className={client ? 'sr__client' : 'sr__lab'}>
      <ellipse cx="92" cy="158" rx="39" ry="7" fill="#060509" opacity=".55" />
      <g className="sr__robot">
        <path d="M75 132l-3 17m37-17 3 17" stroke="#998a8c" strokeWidth="9" strokeLinecap="round" />
        <path d="M66 151h15m23 0h15" stroke="#d4c4bd" strokeWidth="8" strokeLinecap="round" />
        <rect x="61" y="91" width="62" height="48" rx="19" fill={`url(#${body})`} stroke="#e1cbc4" strokeWidth="1.5" />
        <path d="M77 98h29" stroke="#fff1df" strokeOpacity=".6" strokeWidth="2" strokeLinecap="round" />
        <circle className="sr__chest" cx="92" cy="116" r="8" fill="#4a1728" stroke="#d5aa86" />
        <circle cx="92" cy="116" r="3" fill="#f3bd72" />
        <path d="M62 105L50 119" stroke="#cdbbb4" strokeWidth="9" strokeLinecap="round" />
        <circle cx="49" cy="121" r="5" fill="#eee2d9" />
        <g className="sr__arm" style={{ transformOrigin: '121px 105px' }}>
          <path d="M121 105L140 111" stroke="#cdbbb4" strokeWidth="9" strokeLinecap="round" />
          {flask && (
            <g className="sr__flask">
              <clipPath id={flask.clip}><path d={flaskPath} /></clipPath>
              <path d={flaskPath} fill="#fff9ee" fillOpacity=".18" />
              <g clipPath={`url(#${flask.clip})`}>
                <rect className="sr__liquid" x="130" y={liquidTop} width="32" height="30" style={{ fill: flask.liquid }} />
                <circle className="sr__fizz sr__fizz--1" cx="143" cy="108" r="1.6" fill="#fff" />
                <circle className="sr__fizz sr__fizz--2" cx="149" cy="108" r="1.2" fill="#fff" />
                <circle className="sr__fizz sr__fizz--3" cx="154" cy="108" r="1.8" fill="#fff" />
              </g>
              <path d={flaskPath} fill="none" stroke="#ffe0bd" strokeWidth="1.5" />
              <rect x="140" y="77" width="12" height="4" rx="2" fill="#d8c6b8" />
            </g>
          )}
          <circle cx="142" cy="111" r="6" fill="#eee2d9" stroke="#ae9993" strokeWidth="1.5" />
        </g>
        <g className="sr__head" style={{ transformOrigin: '92px 94px' }}>
          <path d="M92 37V27" stroke="#cdbbb4" strokeWidth="3" strokeLinecap="round" />
          <circle className="sr__antenna" cx="92" cy="24" r="4" fill="#efb86e" />
          <rect x="56" y="37" width="72" height="57" rx="23" fill={`url(#${body})`} stroke="#f3e5dc" strokeWidth="1.5" />
          <rect x="65" y="47" width="54" height="33" rx="14" fill={`url(#${face})`} />
          <g className="sr__eyes">
            <circle cx="80" cy="61" r="3.5" fill="#ffdb9c" />
            <circle cx="104" cy="61" r="3.5" fill="#ffdb9c" />
          </g>
          <path className="sr__smile" d="M84 71q8 6 16 0" fill="none" stroke="#f5c5a1" strokeWidth="2" strokeLinecap="round" />
          <ellipse className="sr__mouth" cx="92" cy="72" rx="5" ry="2" fill="#f5c5a1" style={{ transformOrigin: '92px 72px' }} />
          <path d="M66 48q8-9 22-9" fill="none" stroke="#fff" strokeOpacity=".6" strokeWidth="2" strokeLinecap="round" />
        </g>
      </g>
    </g>
  );
}

export function StudioRobots({ phase, speech, liquid, sugar }: Props) {
  const id = useId();
  const body = `${id}-body`;
  const face = `${id}-face`;
  const clip = `${id}-clip`;
  const showSpeech = (phase === 'talking' || phase === 'working') && speech.trim();

  return (
    <div className={`studio-robots studio-robots--${phase}`} aria-hidden="true">
      <svg viewBox="0 0 400 180" className="studio-robots__scene" preserveAspectRatio="xMidYMax meet">
        <defs>
          <linearGradient id={body} x1="0" y1="0" x2="1" y2="1">
            <stop stopColor="#fff8ee" /><stop offset=".45" stopColor="#c8b7b2" /><stop offset="1" stopColor="#826f75" />
          </linearGradient>
          <linearGradient id={face} x1="0" y1="0" x2="1" y2="1">
            <stop stopColor="#4a3440" /><stop offset="1" stopColor="#140e18" />
          </linearGradient>
        </defs>
        <ellipse cx="200" cy="160" rx="178" ry="11" fill="#d58b7d" opacity=".1" />
        <path d="M35 158h330" stroke="#dcb49b" strokeOpacity=".25" />
        <Robot body={body} face={face} client />
        <g transform="translate(400 0) scale(-1 1)">
          <Robot body={body} face={face} flask={{ clip, liquid, sugar }} />
        </g>
        <g className="studio-robots__waves" fill="none" stroke="#f4c18b" strokeLinecap="round" strokeWidth="2.5">
          <path d="M136 58q9 9 0 18" /><path d="M145 52q14 15 0 30" /><path d="M154 46q19 21 0 42" />
        </g>
        <g className="studio-robots__sparkles" fill="#f4c18b">
          <circle cx="189" cy="67" r="2" /><circle cx="214" cy="53" r="1.5" />
          <path d="M232 72l2 5 5 2-5 2-2 5-2-5-5-2 5-2z" />
        </g>
      </svg>
      {showSpeech && <p className="studio-robots__speech" key={speech}>« {speech} »</p>}
      <p className="studio-robots__caption" style={{ '--liquid': liquid } as CSSProperties}>{caption[phase]}</p>
    </div>
  );
}
