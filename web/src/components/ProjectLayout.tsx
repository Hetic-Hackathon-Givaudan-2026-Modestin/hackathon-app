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
}: ProjectLayoutProps) {
  return (
    <div className={`project${immersive ? ' project--immersive' : ''}${accepted ? ' project--accepted' : ''}${animateAcceptance ? ' project--acceptance-transition' : ''}`}>
      <aside className="project__hero">
        {immersive && <ProjectShader />}
        <p className="project__brand">Givaudan</p>
        <h1>{title}</h1>
        <p className="project__bubble" role="status" aria-live="polite">
          {bubble}
        </p>
        <GivBot mood={mood} />
        <p className="project__footer">
          Évaluation de projet · Création sur mesure · Parfumerie et arômes
        </p>
      </aside>
      <main className="project__card">{children}</main>
      {accepted && animateAcceptance && <ProjectFireworks />}
    </div>
  );
}
