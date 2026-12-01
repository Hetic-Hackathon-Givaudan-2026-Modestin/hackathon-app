import type { ReactNode } from 'react';
import { GivBot, type GivBotMood } from './GivBot';
import { ProjectFireworks } from './ProjectFireworks';
import { ProjectShader } from './ProjectShader';
import './ProjectLayout.css';

type ProjectLayoutProps = {
  title: string;
  bubble: string;
  mood: GivBotMood;
  children: ReactNode;
  immersive?: boolean;
  accepted?: boolean;
  animateAcceptance?: boolean;
  inQuestionnaire?: boolean;
  illustration?: ReactNode;
  reactionKey?: string;
};

// Deux colonnes : GivBot et son message à gauche, contenu de l'étape à droite.
export function ProjectLayout({
  title,
  bubble,
  mood,
  children,
  immersive = false,
  accepted = false,
  animateAcceptance = false,
  inQuestionnaire = false,
  illustration,
  reactionKey,
}: ProjectLayoutProps) {
  return (
    <div className={`project${immersive ? ' project--immersive' : ''}${accepted ? ' project--accepted' : ''}${animateAcceptance ? ' project--acceptance-transition' : ''}${inQuestionnaire ? ' project--questionnaire' : ''}`}>
      {immersive && !accepted && <ProjectShader light />}
      <aside className="project__hero">
        {immersive && !accepted && <ProjectShader />}
        <p className="project__brand">Givaudan</p>
        {immersive && <p className="project__hero-kicker">Imaginons la suite ensemble <span aria-hidden="true">✦</span></p>}
        <h1>{title}</h1>
        <p className="project__bubble" role="status" aria-live="polite">
          {bubble}
        </p>
        {illustration ? (
          <div className="project__scene">
            <span className="project__scene-orbit" aria-hidden="true" />
            <div className="project__scene-bot" key={reactionKey}>
              <GivBot mood={mood} />
            </div>
            {illustration}
            <span className="project__scene-spark project__scene-spark--one" aria-hidden="true">✦</span>
            <span className="project__scene-spark project__scene-spark--two" aria-hidden="true">✧</span>
          </div>
        ) : <GivBot mood={mood} />}
        <p className="project__footer">
          Évaluation de projet · Création sur mesure · Parfumerie et arômes
        </p>
      </aside>
      <main className="project__card">{children}</main>
      {accepted && animateAcceptance && <ProjectFireworks />}
    </div>
  );
}
