import { useEffect, useRef, useState } from 'react';
import type { ProjectValues } from '../lib/project';
import { globeDestinations, projectGlobePoint, type GlobePoint } from '../lib/projectGlobe';
import './ProjectIllustration.css';

type Props = {
  field: keyof ProjectValues;
  values: ProjectValues;
};

const continents: GlobePoint[][] = [
  [[-168, 70], [-140, 72], [-125, 60], [-125, 50], [-115, 32], [-105, 23], [-97, 19], [-88, 30], [-80, 25], [-80, 34], [-66, 45], [-60, 53], [-80, 58], [-95, 73], [-140, 75]],
  [[-81, 12], [-70, 10], [-61, 8], [-50, 2], [-35, -8], [-42, -24], [-53, -33], [-69, -55], [-76, -40], [-72, -20], [-80, -5]],
  [[-11, 36], [-17, 15], [-10, 4], [4, -2], [12, -18], [18, -35], [30, -30], [40, -12], [51, 11], [42, 14], [34, 30], [24, 32], [10, 37]],
  [[-10, 36], [-9, 43], [-2, 44], [2, 51], [-5, 58], [9, 59], [18, 70], [32, 70], [40, 60], [60, 58], [85, 72], [125, 70], [165, 60], [150, 45], [135, 35], [120, 25], [108, 8], [100, 4], [80, 8], [72, 22], [55, 25], [45, 37], [35, 40], [28, 36], [20, 42], [12, 45], [6, 43]],
  [[112, -11], [130, -12], [140, -16], [153, -27], [147, -39], [130, -35], [115, -34], [113, -22]],
  [[-53, 60], [-45, 60], [-25, 70], [-35, 80], [-55, 82], [-62, 72]],
];

function landPath(points: GlobePoint[], center: number) {
  const projected = points.map((point) => projectGlobePoint(point, center));
  const visible: { x: number; y: number }[] = [];
  projected.forEach((point, index) => {
    const previous = projected[(index + projected.length - 1) % projected.length]!;
    if ((point.depth >= 0) !== (previous.depth >= 0)) {
      const ratio = previous.depth / (previous.depth - point.depth);
      visible.push({
        x: previous.x + (point.x - previous.x) * ratio,
        y: previous.y + (point.y - previous.y) * ratio,
      });
    }
    if (point.depth >= 0) visible.push(point);
  });
  return visible.length > 2
    ? `M ${visible.map((point) => `${point.x.toFixed(1)} ${point.y.toFixed(1)}`).join(' L ')} Z`
    : '';
}

function Globe({ zone }: { zone: string }) {
  const destination = globeDestinations[zone];
  const target = destination?.longitude ?? 15;
  const [longitude, setLongitude] = useState(target);
  const current = useRef(target);

  useEffect(() => {
    const motion = window.matchMedia('(prefers-reduced-motion: reduce)');
    let frame = 0;
    const finish = () => {
      cancelAnimationFrame(frame);
      current.current = target;
      setLongitude(target);
    };
    const onMotionChange = () => {
      if (motion.matches) finish();
    };
    motion.addEventListener('change', onMotionChange);
    if (motion.matches) {
      finish();
      return () => motion.removeEventListener('change', onMotionChange);
    }
    const start = current.current;
    const distance = ((target - start + 540) % 360) - 180;
    const started = performance.now();
    const draw = (time: number) => {
      const progress = Math.min((time - started) / 750, 1);
      current.current = start + distance * (1 - (1 - progress) ** 3);
      setLongitude(current.current);
      if (progress < 1) frame = requestAnimationFrame(draw);
    };
    frame = requestAnimationFrame(draw);
    return () => {
      cancelAnimationFrame(frame);
      motion.removeEventListener('change', onMotionChange);
    };
  }, [target]);

  const marker = destination && projectGlobePoint([destination.longitude, destination.latitude], longitude);

  return (
    <svg viewBox="0 0 160 160" className="project-illustration__svg" aria-hidden="true">
      <circle cx="80" cy="80" r="67" fill="#f3d9d3" />
      <circle cx="80" cy="80" r="64" fill="#f8eeea" stroke="#b56675" strokeWidth="1.5" />
      <g fill="none" stroke="#d7aeb0" strokeWidth="1">
        <ellipse cx="80" cy="80" rx="33" ry="64" />
        <path d="M16 80h128M23 51h114M23 109h114" />
      </g>
      <g fill="#c9838a">
        {continents.map((points, index) => <path key={index} d={landPath(points, longitude)} />)}
      </g>
      {marker && marker.depth > 0 && (
        <g transform={`translate(${marker.x} ${marker.y})`}>
          <circle r="7" fill="#fff5e3" opacity=".8" className="project-illustration__marker" />
          <circle r="3.5" fill="#8a1538" />
        </g>
      )}
      <circle cx="80" cy="80" r="64" fill="none" stroke="#8a1538" strokeWidth="1.5" />
    </svg>
  );
}

function Bottle({ value, kind }: { value: string; kind: 'budget' | 'volume' }) {
  const amount = Number(value);
  const level = Number.isFinite(amount) && amount > 0
    ? Math.min(1, Math.max(0.12, Math.log10(amount + 1) / (kind === 'budget' ? 3 : 6)))
    : 0;
  return (
    <svg viewBox="0 0 160 160" className="project-illustration__svg" aria-hidden="true">
      <circle cx="80" cy="80" r="67" fill="#f6e5dc" />
      <path d="M65 31h30v18l12 15v55a9 9 0 0 1-9 9H62a9 9 0 0 1-9-9V64l12-15z" fill="#fff9f5" stroke="#8a1538" strokeWidth="3" />
      <path d="M64 31h32v9H64z" fill="#8a1538" />
      <rect x="57" y={124 - level * 55} width="46" height={level * 55} rx="4" fill="#d89a6c" className="project-illustration__liquid" />
      <path d="M118 70h10m-10 15h7m-7 15h10m-10 15h7" stroke="#b56675" strokeWidth="2" strokeLinecap="round" />
      <path d="M37 50l2 5 5 2-5 2-2 5-2-5-5-2 5-2z" fill="#d79c4f" />
    </svg>
  );
}

function Scene({ field, values }: Props) {
  if (field === 'salesZone') return <Globe zone={values.salesZone} />;
  if (field === 'budgetPerKg') return <Bottle value={values.budgetPerKg} kind="budget" />;
  if (field === 'annualVolumeKg') return <Bottle value={values.annualVolumeKg} kind="volume" />;

  if (field === 'market' || field === 'productType') {
    const icons: Record<string, string> = { agro: '◒', perfume: '✿', beauty: '✦', home: '⌂', other: '✧' };
    return (
      <svg viewBox="0 0 160 160" className="project-illustration__svg" aria-hidden="true">
        <circle cx="80" cy="80" r="67" fill="#f6e5dc" />
        <circle cx="80" cy="80" r="46" fill="#fff9f5" stroke="#c9838a" strokeWidth="2" />
        <text key={values.market} className="project-illustration__symbol" x="80" y="97" textAnchor="middle" fontSize="56" fill="#8a1538">{icons[values.market] ?? '✧'}</text>
        <circle cx="34" cy="42" r="4" fill="#d79c4f" /><circle cx="128" cy="112" r="3" fill="#d79c4f" />
      </svg>
    );
  }

  if (field === 'projectStage' || field === 'launchTiming' || field === 'positioning') {
    const options = field === 'projectStage'
      ? ['idea', 'research-development', 'testing', 'validation', 'industrialisation']
      : field === 'launchTiming'
        ? ['under-3-months', '3-6-months', '6-12-months', 'over-12-months']
        : ['entry', 'mid', 'premium'];
    const selected = options.indexOf(values[field]);
    return (
      <svg viewBox="0 0 160 160" className="project-illustration__svg" aria-hidden="true">
        <circle cx="80" cy="80" r="67" fill="#f6e5dc" />
        <path d="M28 105C44 105 53 89 68 89s20-22 35-22 18-12 28-12" fill="none" stroke="#d3a6a7" strokeWidth="4" strokeLinecap="round" />
        {options.map((option, index) => {
          const x = 33 + index * (94 / (options.length - 1));
          const y = 104 - index * (49 / (options.length - 1));
          return <circle key={option} cx={x} cy={y} r={index === selected ? 8 : 5} fill={index <= selected ? '#8a1538' : '#fff9f5'} stroke="#8a1538" strokeWidth="2" className="project-illustration__point" />;
        })}
        <path d="M115 30l3 7 7 3-7 3-3 7-3-7-7-3 7-3z" fill="#d79c4f" />
      </svg>
    );
  }

  const symbols: Partial<Record<keyof ProjectValues, string>> = {
    fullName: '✦', company: '⌂', role: '✧', email: '✉', workedWithGivaudan: '♡',
  };
  return (
    <svg viewBox="0 0 160 160" className="project-illustration__svg" aria-hidden="true">
      <circle cx="80" cy="80" r="67" fill="#f6e5dc" />
      <circle cx="80" cy="80" r="46" fill="#fff9f5" stroke="#c9838a" strokeWidth="2" />
      <text className="project-illustration__symbol" x="80" y="99" textAnchor="middle" fontSize="58" fill="#8a1538">{symbols[field]}</text>
      <circle cx="36" cy="41" r="4" fill="#d79c4f" /><circle cx="125" cy="113" r="3" fill="#d79c4f" />
    </svg>
  );
}

export function ProjectIllustration(props: Props) {
  return <div className="project-illustration" aria-hidden="true"><Scene key={props.field} {...props} /></div>;
}
