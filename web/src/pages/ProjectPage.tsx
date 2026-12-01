import { useEffect, useRef, useState, type FormEvent } from 'react';
import { ProjectLayout } from '../components/ProjectLayout';
import { ProjectChat } from '../components/ProjectChat';
import { ProjectIllustration } from '../components/ProjectIllustration';
import { Button } from '../components/ui/Button';
import { RadioGroupField } from '../components/ui/RadioGroupField';
import { Stepper } from '../components/ui/Stepper';
import { TextField } from '../components/ui/TextField';
import { useFormValues } from '../hooks/useFormValues';
import { getBotSpeech, type FlowState } from '../lib/givbotSpeech';
import {
  createProject,
  getProjectStatus,
  ProjectApiError,
  readProjectAccess,
  retryProjectEvaluation,
  saveProjectAccess,
  type ProjectAccess,
  type ProjectStatus,
} from '../lib/projectApi';
import {
  initialProject,
  launchTimingOptions,
  marketOptions,
  positioningOptions,
  projectQuestions,
  projectStageOptions,
  projectStepLabels,
  projectSteps,
  roleOptions,
  salesZoneOptions,
  validateQuestion,
  workedWithOptions,
  type ProjectValues,
} from '../lib/project';

const knowdeUrl = 'https://www.knowde.com/search';

const questionTitles: Record<keyof ProjectValues, string> = {
  fullName: 'Comment pouvons-nous vous appeler ?',
  company: 'Pour quelle entreprise imaginez-vous ce projet ?',
  role: 'Quel est votre rôle dans cette aventure ?',
  email: 'Comment pouvons-nous vous contacter ?',
  workedWithGivaudan: 'Nous connaissons-nous déjà ?',
  market: 'Dans quel univers votre projet prend-il vie ?',
  productType: 'Quel produit imaginez-vous ?',
  budgetPerKg: 'Quel budget imaginez-vous pour votre arôme ?',
  annualVolumeKg: 'Quel volume d’arôme envisagez-vous sur un an ?',
  salesZone: 'Où le produit sera-t-il vendu ?',
  projectStage: 'Où en êtes-vous dans votre projet ?',
  launchTiming: 'Quand souhaitez-vous donner vie à votre projet ?',
  positioning: 'Comment positionnez-vous le produit ?',
};

export function ProjectPage() {
  const { values, onChange, reset } = useFormValues(initialProject);
  const [stepIndex, setStepIndex] = useState(0);
  const [flow, setFlow] = useState<FlowState>('loading');
  const [attempted, setAttempted] = useState(false);
  const [access, setAccess] = useState<ProjectAccess | null>(null);
  const [status, setStatus] = useState<ProjectStatus>();
  const [score, setScore] = useState<number | null>(null);
  const [scoreSimulated, setScoreSimulated] = useState(false);
  const [message, setMessage] = useState('');
  const [storageWarning, setStorageWarning] = useState('');
  const [restoreVersion, setRestoreVersion] = useState(0);
  const [showChat, setShowChat] = useState(false);
  const [animateAcceptance, setAnimateAcceptance] = useState(false);
  const submitting = useRef(false);
  const question = projectQuestions[stepIndex]!;
  const step = question.step;
  const heading = useRef<HTMLHeadingElement>(null);

  useEffect(() => {
    let saved: ProjectAccess | null;
    try {
      saved = readProjectAccess(window.localStorage);
    } catch {
      setStorageWarning('Impossible de lire l’accès enregistré dans ce navigateur.');
      setFlow('restore-error');
      return;
    }
    if (!saved) {
      setFlow('intro');
      return;
    }
    setAccess(saved);
    setFlow('loading');
    const controller = new AbortController();
    getProjectStatus(saved, controller.signal).then(
      (result) => {
        setStatus(result.status);
        setScore(result.score);
        setScoreSimulated(result.scoreSimulated === true);
        setFlow('done');
      },
      () => {
        if (!controller.signal.aborted) setFlow('restore-error');
      },
    );
    return () => controller.abort();
  }, [restoreVersion]);

  useEffect(() => {
    if (flow !== 'submitting') return;
    function warnBeforeLeaving(event: BeforeUnloadEvent) {
      event.preventDefault();
      event.returnValue = '';
    }
    window.addEventListener('beforeunload', warnBeforeLeaving);
    return () => window.removeEventListener('beforeunload', warnBeforeLeaving);
  }, [flow]);

  useEffect(() => {
    if (!animateAcceptance) return;
    const timeout = window.setTimeout(() => setAnimateAcceptance(false), 3500);
    return () => window.clearTimeout(timeout);
  }, [animateAcceptance]);

  const errors = attempted ? validateQuestion(question, values) : {};
  const hasErrors = Object.keys(errors).length > 0;
  const speech = getBotSpeech(flow, step, values, hasErrors, status);

  function goTo(index: number) {
    setStepIndex(index);
    setAttempted(false);
  }

  useEffect(() => {
    if (flow === 'form' && stepIndex > 0) heading.current?.focus();
  }, [flow, stepIndex]);

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    if (submitting.current) return;
    if (Object.keys(validateQuestion(question, values)).length > 0) {
      setAttempted(true);
      return;
    }
    if (stepIndex < projectQuestions.length - 1) {
      goTo(stepIndex + 1);
      return;
    }
    const invalidIndex = projectQuestions.findIndex((item) =>
      Object.keys(validateQuestion(item, values)).length > 0);
    if (invalidIndex !== -1) {
      setStepIndex(invalidIndex);
      setAttempted(true);
      return;
    }
    submitting.current = true;
    setAnimateAcceptance(false);
    setMessage('');
    setFlow('submitting');
    try {
      const created = await createProject(values);
      setAnimateAcceptance(created.status === 'accepted');
      setAccess({ id: created.id, accessToken: created.accessToken });
      setStatus(created.status);
      setScore(created.score);
      setScoreSimulated(created.scoreSimulated === true);
      try {
        saveProjectAccess(window.localStorage, created);
        setStorageWarning('');
      } catch {
        setStorageWarning(
          'L’accès au projet n’a pas pu être enregistré dans ce navigateur. Vous risquez de le perdre en quittant cette page.',
        );
      }
      setFlow('done');
    } catch (error) {
      setMessage(error instanceof ProjectApiError ? error.message : 'Une erreur inattendue est survenue.');
      setFlow('form');
    } finally {
      submitting.current = false;
    }
  }

  function restart() {
    reset();
    setAnimateAcceptance(false);
    goTo(0);
    setMessage('');
    setFlow('intro');
  }

  async function refreshStatus() {
    if (!access) {
      setRestoreVersion((value) => value + 1);
      return;
    }
    setFlow('loading');
    try {
      const result = await getProjectStatus(access);
      setAnimateAcceptance(status === 'pending' && result.status === 'accepted');
      setStatus(result.status);
      setScore(result.score);
      setScoreSimulated(result.scoreSimulated === true);
      setFlow('done');
    } catch {
      setFlow('restore-error');
    }
  }

  async function retryEvaluation() {
    if (!access || submitting.current) return;
    submitting.current = true;
    setAnimateAcceptance(false);
    setMessage('');
    setFlow('submitting');
    try {
      const result = await retryProjectEvaluation(access);
      setAnimateAcceptance(result.status === 'accepted');
      setStatus(result.status);
      setScore(result.score);
      setScoreSimulated(result.scoreSimulated === true);
      if (result.status === 'pending')
        setMessage('L’évaluation est toujours indisponible. Vous pourrez réessayer plus tard.');
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'La réévaluation a échoué. Actualisez le statut.');
    } finally {
      submitting.current = false;
      setFlow('done');
    }
  }

  function retrySavingAccess() {
    if (!access) return;
    try {
      saveProjectAccess(window.localStorage, access);
      setStorageWarning('');
    } catch {
      setStorageWarning('Impossible d’enregistrer l’accès. Vous risquez de le perdre en quittant cette page.');
    }
  }

  const title =
    flow === 'done' ? 'Merci pour votre projet'
      : flow === 'intro' ? 'Bienvenue chez Givaudan' : 'Définissons votre projet';
  const response = values[question.field];
  const reaction = ['fullName', 'company', 'email', 'productType', 'budgetPerKg', 'annualVolumeKg']
    .includes(question.field) ? String(Boolean(response)) : response;

  if (showChat && access) {
    return <ProjectChat access={access} onBack={() => setShowChat(false)} />;
  }

  return (
    <ProjectLayout
      title={title}
      bubble={speech.message}
      mood={speech.mood}
      immersive={flow === 'intro' || flow === 'form' || flow === 'submitting' ||
        (flow === 'loading' && status === 'pending') || (flow === 'done' && status === 'accepted')}
      accepted={flow === 'done' && status === 'accepted'}
      animateAcceptance={flow === 'done' && status === 'accepted' && animateAcceptance}
      inQuestionnaire={flow === 'form'}
      illustration={flow === 'form' ? <ProjectIllustration field={question.field} values={values} /> : undefined}
      reactionKey={`${question.field}-${reaction}`}
    >
      {flow === 'intro' && (
        <section className="project__intro" aria-labelledby="intro-title">
          <p className="project__intro-badge">Démo simulée · concept</p>
          <h2 id="intro-title">Faisons connaissance</h2>
          <p className="project__intro-copy">
            Je vais prendre connaissance de vous et vous poser quelques questions
            pour bien préparer votre projet et le jauger.
          </p>
          <ol className="project__intro-steps">
            <li>
              <strong>Quelques infos</strong>
              <span>Vous, votre entreprise et votre idée de produit.</span>
            </li>
            <li>
              <strong>Un premier regard</strong>
              <span>Un très bon projet est approfondi avec moi, dans un chat.</span>
            </li>
            <li>
              <strong>Un projet qui existe déjà ?</strong>
              <span>
                Si Givaudan a déjà travaillé dessus, je vous renvoie simplement vers le catalogue{' '}
                <a href={knowdeUrl} target="_blank" rel="noopener noreferrer">Knowde</a>.
              </span>
            </li>
          </ol>
          <p className="project__muted">
            Il s’agit d’une démonstration simulée : le score et les échanges sont fictifs
            et ne remplacent aucune décision de Givaudan.
          </p>
          <div className="project__actions">
            <Button type="button" onClick={() => setFlow('form')}>Commencer</Button>
          </div>
        </section>
      )}
      {flow === 'form' && (
        <>
          <div className="project__progress">
            <p>Votre parcours <span>{String(stepIndex + 1).padStart(2, '0')} / {projectQuestions.length}</span></p>
            <Stepper steps={projectStepLabels} current={projectSteps.indexOf(step)} />
          </div>
          {message && <p className="ui-field__error" role="alert">{message}</p>}
          {storageWarning && <p className="ui-field__error" role="alert">{storageWarning}</p>}
          {access && <p className="project__muted">Un nouvel envoi remplacera l’accès au projet précédent dans ce navigateur.</p>}
          <form key={question.field} onSubmit={onSubmit} noValidate>
            <div className="project__question-heading">
              <span className="project__eyebrow">{projectStepLabels[projectSteps.indexOf(step)]}</span>
              <h2 ref={heading} tabIndex={-1}>{questionTitles[question.field]}</h2>
              <p>Prenons le temps de dessiner votre projet, ensemble.</p>
            </div>
            {question.field === 'fullName' && (
              <TextField
                id="fullName"
                name="fullName"
                label="Prénom et nom"
                autoComplete="name"
                value={values.fullName}
                onChange={onChange}
                error={errors.fullName}
                placeholder="Votre prénom et votre nom"
              />
            )}
            {question.field === 'company' && (
              <TextField
                id="company"
                name="company"
                label="Entreprise"
                autoComplete="organization"
                value={values.company}
                onChange={onChange}
                error={errors.company}
                placeholder="Le nom de votre entreprise"
              />
            )}
            {question.field === 'role' && (
              <RadioGroupField
                name="role"
                label="Votre rôle"
                options={roleOptions}
                value={values.role}
                onChange={onChange}
                error={errors.role}
              />
            )}
            {question.field === 'email' && (
              <TextField
                id="email"
                name="email"
                type="email"
                label="Email professionnel"
                autoComplete="email"
                value={values.email}
                onChange={onChange}
                error={errors.email}
                placeholder="vous@entreprise.fr"
              />
            )}
            {question.field === 'workedWithGivaudan' && (
              <RadioGroupField
                name="workedWithGivaudan"
                label="Avez-vous déjà travaillé avec Givaudan ?"
                options={workedWithOptions}
                value={values.workedWithGivaudan}
                onChange={onChange}
                error={errors.workedWithGivaudan}
              />
            )}
            {question.field === 'market' && (
              <RadioGroupField
                name="market"
                label="Secteur du produit"
                options={marketOptions}
                value={values.market}
                onChange={onChange}
                error={errors.market}
              />
            )}
            {question.field === 'productType' && (
              <TextField
                id="productType"
                name="productType"
                label="Type de produit (ex. boisson gazeuse, yaourt)"
                value={values.productType}
                onChange={onChange}
                error={errors.productType}
                maxLength={200}
                placeholder="Par exemple : une boisson pétillante"
              />
            )}
            {step === 'budget' && (
              <>
                <TextField
                  id="budgetPerKg"
                  name="budgetPerKg"
                  label="Budget prévu par kg d’arôme"
                  type="number"
                  min="0.01"
                  max="1000000"
                  step="0.01"
                  value={values.budgetPerKg}
                  onChange={onChange}
                  error={errors.budgetPerKg}
                  trailing={<span>€/kg</span>}
                />
                <p className="project__muted">Laissez vide si le budget n’est pas encore défini.</p>
              </>
            )}
            {step === 'volume' && (
              <>
                <TextField
                  id="annualVolumeKg"
                  name="annualVolumeKg"
                  label="Volume d’arôme acheté en un an"
                  type="number"
                  min="0.01"
                  max="1000000000"
                  step="0.01"
                  value={values.annualVolumeKg}
                  onChange={onChange}
                  error={errors.annualVolumeKg}
                  trailing={<span>kg/an</span>}
                />
                <p className="project__muted">Il s’agit du volume d’arôme acheté, pas du volume de produit fabriqué. Laissez vide si vous ne le connaissez pas encore.</p>
              </>
            )}
            {step === 'salesZone' && (
              <RadioGroupField
                name="salesZone"
                label="Zone géographique de vente"
                options={salesZoneOptions}
                value={values.salesZone}
                onChange={onChange}
                error={errors.salesZone}
              />
            )}
            {step === 'stage' && (
              <RadioGroupField
                name="projectStage"
                label="Avancement du projet"
                options={projectStageOptions}
                value={values.projectStage}
                onChange={onChange}
                error={errors.projectStage}
              />
            )}
            {step === 'launch' && (
              <RadioGroupField
                name="launchTiming"
                label="Date de lancement souhaitée"
                options={launchTimingOptions}
                value={values.launchTiming}
                onChange={onChange}
                error={errors.launchTiming}
              />
            )}
            {step === 'positioning' && (
              <RadioGroupField
                name="positioning"
                label="Positionnement prix / gamme"
                options={positioningOptions}
                value={values.positioning}
                onChange={onChange}
                error={errors.positioning}
              />
            )}
            <div className="project__actions">
              {stepIndex > 0 && (
                <Button type="button" variant="ghost" onClick={() => goTo(stepIndex - 1)}>
                  Retour
                </Button>
              )}
              <Button type="submit">
                {stepIndex === projectQuestions.length - 1 ? 'Envoyer mon projet' : 'Continuer'}
              </Button>
            </div>
          </form>
        </>
      )}
      {(flow === 'submitting' || flow === 'loading') && (
        <p className="project__muted" role="status">
          {flow === 'submitting'
            ? 'Envoi et évaluation en cours. Cela peut prendre jusqu’à deux minutes ; veuillez garder cette page ouverte.'
            : 'Récupération de votre projet…'}
        </p>
      )}
      {flow === 'restore-error' && (
        <>
          <h2>Statut indisponible</h2>
          <p role="alert">
            {storageWarning || 'Impossible de retrouver votre projet. Vérifiez votre connexion puis réessayez.'}
          </p>
          <div className="project__actions">
            <Button type="button" onClick={refreshStatus}>
              Réessayer
            </Button>
            <Button type="button" variant="ghost" onClick={restart}>
              Nouveau projet
            </Button>
          </div>
        </>
      )}
      {flow === 'done' && status === 'accepted' && (
        <section className="project__celebration" aria-labelledby="accepted-title">
          <p className="project__celebration-eyebrow">Une nouvelle histoire commence</p>
          <h2 id="accepted-title">Votre projet est accepté<span aria-hidden="true">.</span></h2>
          <p className="project__celebration-copy">
            Votre projet répond aux critères provisoires de la démonstration.
            Continuons à l’imaginer ensemble avec GivBot.
          </p>
          {score !== null && (
            <div className="project__score">
              <p className="project__score-label">{scoreSimulated ? 'Score simulé' : 'Votre score final'}</p>
              <p className="project__score-number">
                <strong>{score}</strong><span> / 100</span>
              </p>
              <p className="project__score-note">
                {scoreSimulated
                  ? 'Résultat fictif de démonstration, sans décision métier.'
                  : 'Barème provisoire, incluant la pénalité éventuelle.'}
              </p>
            </div>
          )}
          {message && <p className="project__celebration-alert" role="alert">{message}</p>}
          {storageWarning && <p className="project__celebration-alert" role="alert">{storageWarning}</p>}
          <div className="project__celebration-actions">
            {access && <Button type="button" onClick={() => setShowChat(true)}>Discuter avec GivBot <span aria-hidden="true">↗</span></Button>}
            {storageWarning && <Button type="button" variant="ghost" onClick={retrySavingAccess}>Enregistrer l’accès</Button>}
            <div className="project__celebration-secondary">
              <Button type="button" variant="ghost" onClick={refreshStatus}>Actualiser le statut</Button>
              <Button type="button" variant="ghost" onClick={restart}>Déposer un autre projet</Button>
            </div>
          </div>
        </section>
      )}
      {flow === 'done' && status !== 'accepted' && (
        <>
          <h2>{status === 'rejected' ? 'Cela existe déjà chez nous' : 'Projet en attente'}</h2>
          <p className="project__muted">
            {status === 'rejected'
              ? 'Givaudan a déjà travaillé sur un projet très proche du vôtre. Retrouvez directement les arômes correspondants dans le catalogue Knowde.'
              : 'Votre projet a été enregistré, mais son évaluation n’a pas pu être terminée. Des tentatives automatiques peuvent être prévues ; vous pouvez aussi réessayer manuellement.'}
          </p>
          {message && <p className="ui-field__error" role="alert">{message}</p>}
          {storageWarning && <p className="ui-field__error" role="alert">{storageWarning}</p>}
          <div className="project__actions">
            {status === 'rejected' && (
              <a className="ui-button ui-button--primary" href={knowdeUrl} target="_blank" rel="noopener noreferrer">
                Ouvrir le catalogue Knowde <span aria-hidden="true">↗</span>
              </a>
            )}
            {status === 'pending' && access && <Button type="button" onClick={retryEvaluation}>Réessayer l’évaluation</Button>}
            {storageWarning && <Button type="button" onClick={retrySavingAccess}>Enregistrer l’accès</Button>}
            <Button type="button" variant="ghost" onClick={refreshStatus}>Actualiser le statut</Button>
            <Button type="button" variant="ghost" onClick={restart}>
              Déposer un autre projet
            </Button>
          </div>
        </>
      )}
    </ProjectLayout>
  );
}
