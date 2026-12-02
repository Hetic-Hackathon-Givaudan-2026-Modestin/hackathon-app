import { useEffect, useRef, useState } from 'react';
import { ProjectJourneyScene } from './ProjectJourneyScene';
import './ProjectOpening.css';

type Props = { onComplete: () => void };

const story = [
  { title: 'Givaudan', caption: 'Une idée, une rencontre, une création.' },
  { title: 'Vous racontez', caption: 'Votre idée et votre univers.' },
  { title: 'GivBot imagine', caption: 'Une création prend forme.' },
  { title: 'Vous découvrez', caption: 'Un premier aperçu, ensemble.' },
] as const;

export function ProjectOpening({ onComplete }: Props) {
  const [stage, setStage] = useState(0);
  const [showGuide, setShowGuide] = useState(false);
  const complete = useRef(onComplete);
  const timers = useRef<number[]>([]);
  complete.current = onComplete;

  useEffect(() => {
    const preference = window.matchMedia('(prefers-reduced-motion: reduce)');
    if (preference.matches) {
      setStage(3);
      setShowGuide(true);
      return;
    }
    const changePreference = (event: MediaQueryListEvent) => {
      if (event.matches) {
        timers.current.forEach(window.clearTimeout);
        setStage(3);
        setShowGuide(true);
      }
    };
    preference.addEventListener('change', changePreference);
    timers.current = [
      window.setTimeout(() => setStage(1), 2200),
      window.setTimeout(() => setStage(2), 5400),
      window.setTimeout(() => setStage(3), 10200),
      window.setTimeout(() => setShowGuide(true), 14500),
    ];
    return () => {
      timers.current.forEach(window.clearTimeout);
      preference.removeEventListener('change', changePreference);
    };
  }, []);

  return (
    <main className={`opening${showGuide ? ' opening--guide' : ''}`} data-stage={stage}>
      {!showGuide && (
        <button className="opening__skip" type="button" onClick={() => {
          timers.current.forEach(window.clearTimeout);
          setStage(3);
          setShowGuide(true);
        }}>
          Passer l’animation
        </button>
      )}
      <p className="opening__label">Une expérience imaginée par Givaudan · Démonstration</p>
      <div className="opening__content">
        <div className="opening__brand" aria-hidden="true">Givaudan<span>✦</span></div>
        <ProjectJourneyScene stage={showGuide ? 'complete' : stage === 1 ? 'conversation' : stage === 2 ? 'creation' : 'handoff'} />
        {showGuide ? (
          <section className="opening__guide" aria-labelledby="opening-title">
            <p className="opening__eyebrow">Votre parcours, en trois temps</p>
            <h1 id="opening-title">Une idée. Une création. Une découverte.</h1>
            <ol className="opening__steps">
              {story.slice(1).map((item, index) => (
                <li key={item.title}>
                  <span className="opening__step-number">0{index + 1}</span>
                  <strong>{item.title}</strong>
                  <span>{item.caption}</span>
                </li>
              ))}
            </ol>
            <p className="opening__guide-note">
              Quelques questions pour comprendre votre projet. Si son score de démonstration est inférieur à 60, cap sur Knowde.
            </p>
            <button className="opening__continue" type="button" onClick={() => complete.current()}>
              Découvrir mon parcours <span aria-hidden="true">↗</span>
            </button>
            <p className="opening__disclaimer">Démo simulée · Aucun résultat ne constitue une décision commerciale.</p>
          </section>
        ) : (
          <div className="opening__words" aria-live="polite" aria-atomic="true">
            <h1>{story[stage]!.title}</h1>
            <p>{story[stage]!.caption}</p>
          </div>
        )}
      </div>
      {!showGuide && <div className="opening__progress" aria-label={`Étape ${Math.min(stage + 1, 3)} sur 3`}>
        {story.slice(1).map((item, index) => <span key={item.title} className={index === Math.max(0, Math.min(stage - 1, 2)) ? 'is-active' : ''} />)}
      </div>}
    </main>
  );
}
