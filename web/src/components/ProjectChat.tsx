import { useEffect, useRef, useState, type FormEvent, type KeyboardEvent } from 'react';
import { SensoryOrb } from './SensoryOrb';
import { OrderCheckout } from './OrderCheckout';
import { StudioRobots, type RobotPhase } from './StudioRobots';
import { Button } from './ui/Button';
import { TextareaField } from './ui/TextareaField';
import { TextField } from './ui/TextField';
import { ManualAromaPicker } from './ManualAromaPicker';
import type { ProjectAccess } from '../lib/projectApi';
import { loadChat, sendChatMessage, type ChatData, type ChatMessage } from '../lib/chat';
import { sendMockChat, type Sliders } from '../lib/mockChat';
import { flavorPalette, getSuggestionGuide } from '../lib/sensory';
import type { ManualSelection } from '../lib/aromaCatalog';
import { selectionFromChat } from '../lib/chatSelection';
import {
  launchTimingOptions,
  marketOptions,
  positioningOptions,
  projectStageOptions,
  salesZoneOptions,
} from '../lib/project';
import './ProjectChat.css';

type Props = { access: ProjectAccess; onBack: () => void };
type StudioView = 'chat' | 'canvas' | 'brief';
type ChatMode = 'chat' | 'choose';

const MIN_TALK_MS = 700;
const WORKING_AFTER_MS = 350;
const DONE_FOR_MS = 3500;

function label(options: { value: string; label: string }[], value: string) {
  return options.find((option) => option.value === value)?.label ?? value;
}

function reducedMotion() {
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

function TypedText({ text, animate, onProgress }: { text: string; animate: boolean; onProgress: () => void }) {
  const [shown, setShown] = useState(animate && !reducedMotion() ? 0 : text.length);
  useEffect(() => {
    if (shown >= text.length) return;
    const timer = window.setTimeout(() => { setShown((count) => count + 1); onProgress(); }, 16);
    return () => window.clearTimeout(timer);
  }, [shown, text, onProgress]);
  if (shown >= text.length) return <>{text}</>;
  return <>
    <span className="studio__sr-only">{text}</span>
    <span aria-hidden="true">{text.slice(0, shown)}<span className="studio__caret" /></span>
  </>;
}

export function ProjectChat({ access, onBack }: Props) {
  const [data, setData] = useState<ChatData>();
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const [sending, setSending] = useState(false);
  const [version, setVersion] = useState(0);
  const [sliders, setSliders] = useState<Sliders>();
  const [phase, setPhase] = useState<RobotPhase>('idle');
  const [lastSent, setLastSent] = useState('');
  const [typingIndex, setTypingIndex] = useState(-1);
  const [view, setView] = useState<StudioView>('chat');
  const [chatMode, setChatMode] = useState<ChatMode>('chat');
  const [manualSelection, setManualSelection] = useState<ManualSelection>({
    flavors: [], constraints: [], note: '',
  });
  const [checkout, setCheckout] = useState(false);
  const [fromChat, setFromChat] = useState<string[]>([]);
  const suggested = useRef(new Set<string>());
  const inFlight = useRef(false);
  const phaseTimer = useRef<number | undefined>(undefined);
  const messages = useRef<HTMLDivElement>(null);

  useEffect(() => () => window.clearTimeout(phaseTimer.current), []);

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setError('');
    loadChat(access, controller.signal).then(
      (result) => { setData(result); setSliders(result.state?.sliders); setLoading(false); },
      () => {
        if (!controller.signal.aborted) {
          setError('Impossible de charger la conversation. Vérifiez votre connexion.');
          setLoading(false);
        }
      },
    );
    return () => controller.abort();
  }, [access.id, access.accessToken, version]);

  const messageCount = data?.messages.length ?? 0;
  const keepBottom = useRef(() => {
    if (messages.current) messages.current.scrollTop = messages.current.scrollHeight;
  }).current;
  useEffect(() => { keepBottom(); }, [messageCount, sending, keepBottom]);

  function finish() {
    setPhase('done');
    phaseTimer.current = window.setTimeout(() => setPhase('idle'), DONE_FOR_MS);
  }

  async function send(raw: string) {
    const text = raw.trim();
    if (!text || text.length > 4000 || inFlight.current || !data) return;
    inFlight.current = true;
    window.clearTimeout(phaseTimer.current);
    const start = data.messages.length;
    setSending(true);
    setError('');
    setMessage('');
    setLastSent(text);
    setPhase('talking');
    setData({ ...data, messages: [...data.messages, { role: 'user', content: text }] });
    const working = window.setTimeout(() => setPhase('working'), WORKING_AFTER_MS);
    try {
      const pause = new Promise((resolve) => window.setTimeout(resolve, MIN_TALK_MS));
      const mockResult = data.mock ? await sendMockChat(access, text, 'chat') : null;
      const answer = mockResult
        ? [mockResult.reply, mockResult.next_question].filter(Boolean).join(' ')
        : await sendChatMessage(access, text);
      await pause;
      const reply: ChatMessage = { role: 'assistant', content: answer };
      setData((current) => current && {
        ...current,
        messages: [...current.messages, reply],
        ...(mockResult && current.state ? { state: { ...current.state, ...mockResult.patch } } : {}),
      });
      setTypingIndex(start + 1);
      finish();
    } catch {
      setData((current) => current && { ...current, messages: current.messages.slice(0, start) });
      setMessage(text);
      setPhase('idle');
      setError("La réponse n'a pas été reçue. Actualisez la conversation avant de renvoyer votre message, pour éviter un doublon.");
    } finally {
      window.clearTimeout(working);
      inFlight.current = false;
      setSending(false);
    }
  }

  function submit(event: FormEvent) {
    event.preventDefault();
    void send(message);
  }

  function onKeyDown(event: KeyboardEvent<HTMLTextAreaElement>) {
    if (event.key === 'Enter' && !event.shiftKey) {
      event.preventDefault();
      void send(message);
    }
  }

  async function applySliders() {
    if (!sliders || inFlight.current) return;
    inFlight.current = true;
    window.clearTimeout(phaseTimer.current);
    setLastSent('');
    setSending(true);
    setError('');
    setPhase('working');
    try {
      const result = await sendMockChat(access, '', 'slider', sliders);
      setData((current) => current && current.state
        ? { ...current, state: { ...current.state, ...result.patch } } : current);
      finish();
    } catch {
      setPhase('idle');
      setError('Les réglages n’ont pas pu être confirmés. Actualisez le projet avant de réessayer.');
    } finally {
      inFlight.current = false;
      setSending(false);
    }
  }

  // En passant au choix des saveurs, reprend ce que le client a déjà dit à GivBot (une seule fois par élément).
  function prefillFromChat() {
    if (!data) return;
    const found = selectionFromChat(data.messages, data.state?.saveur, data.state?.contraintes);
    const flavors = found.flavors.filter((f) => !suggested.current.has(`f:${f}`) && !manualSelection.flavors.includes(f));
    const constraints = found.constraints.filter((c) => !suggested.current.has(`c:${c}`) && !manualSelection.constraints.includes(c));
    flavors.forEach((f) => suggested.current.add(`f:${f}`));
    constraints.forEach((c) => suggested.current.add(`c:${c}`));
    if (!flavors.length && !constraints.length) return;
    setFromChat((list) => [...list, ...flavors]);
    setManualSelection({
      ...manualSelection,
      flavors: [...manualSelection.flavors, ...flavors].slice(0, 3),
      constraints: [...manualSelection.constraints, ...constraints],
    });
  }

  function updateManualSelection(next: ManualSelection) {
    const flavorsChanged = next.flavors.join('\0') !== manualSelection.flavors.join('\0');
    const constraintsChanged = next.constraints.join('\0') !== manualSelection.constraints.join('\0');
    setManualSelection(next);
    if (!flavorsChanged && !constraintsChanged) return;
    window.clearTimeout(phaseTimer.current);
    const speech = [
      next.flavors.length ? `Saveurs : ${next.flavors.join(', ')}` : 'Je choisis mes saveurs',
      next.constraints.length ? `Contraintes : ${next.constraints.join(', ')}` : '',
    ].filter(Boolean).join(' · ');
    setLastSent(speech);
    setPhase('talking');
    phaseTimer.current = window.setTimeout(() => {
      setPhase('working');
      phaseTimer.current = window.setTimeout(finish, 1000);
    }, WORKING_AFTER_MS);
  }

  const activeFlavor = chatMode === 'choose'
    ? manualSelection.flavors[manualSelection.flavors.length - 1] ?? null
    : data?.state?.saveur ?? null;
  const palette = flavorPalette(activeFlavor);
  const robotPhase: RobotPhase = phase !== 'idle' ? phase : chatMode === 'chat' && message.trim() ? 'talking' : 'idle';
  const speech = phase !== 'idle' ? lastSent : chatMode === 'chat' ? message.trim() : '';
  const guide = getSuggestionGuide(data?.state);
  const pendingSliders = !!(sliders && data?.state &&
    (['sucre', 'acidite', 'floral'] as const).some((key) => sliders[key] !== data.state!.sliders[key]));

  if (checkout && data) return <OrderCheckout access={access} budgetPerKg={data.project.budgetPerKg}
    manualSelection={manualSelection} onBack={() => setCheckout(false)} />;

  return (
    <main className="studio" data-view={view}>
      <header className="studio__header">
        <div><p className="studio__brand">Givaudan · Flavour Studio</p><h1>Votre espace de création</h1></div>
        <Button type="button" variant="ghost" onClick={onBack} disabled={sending}>Retour au projet</Button>
      </header>
      <p className="studio__notice">Écrivez à GivBot ou choisissez directement vos saveurs : ce que vous dites à GivBot est repris dans votre sélection.</p>
      {loading && <p role="status">Chargement de votre projet…</p>}
      {error && <p role="alert" className="studio__error">{error}</p>}
      {!data && !loading && <Button onClick={() => setVersion((value) => value + 1)}>Réessayer</Button>}
      {data && (
        <>
        <nav className="studio__navigation" aria-label="Espaces du studio">
          {([
            ['chat', 'Conversation'],
            ['canvas', 'Sensoriel'],
            ['brief', 'Brief'],
          ] as const).map(([name, text]) => (
            <button key={name} type="button" aria-pressed={view === name}
              onClick={() => setView(name)}>{text}</button>
          ))}
        </nav>
        <div className="studio__grid">
          <section className="studio__panel studio__chat" aria-labelledby="chat-title">
            <div className="studio__chat-heading">
              <h2 id="chat-title">{chatMode === 'chat' ? '01 · Brief avec GivBot' : '01 · Votre sélection'}</h2>
              <button type="button" className="studio__mode-toggle" aria-pressed={chatMode === 'choose'}
                onClick={() => {
                  window.clearTimeout(phaseTimer.current);
                  setPhase('idle');
                  if (chatMode === 'chat') prefillFromChat();
                  setChatMode((mode) => mode === 'chat' ? 'choose' : 'chat');
                }} disabled={sending}>
                {chatMode === 'chat' ? 'Choisir mes saveurs' : 'Revenir au chat'}
                <span aria-hidden="true">{chatMode === 'chat' ? '✦' : '↗'}</span>
              </button>
            </div>
            <div className="studio__chat-content" hidden={chatMode !== 'chat'}>
              <div className="studio__messages" aria-live="polite" ref={messages}>
                <p className="studio__bubble studio__bubble--assistant"><span className="studio__bubble-label">GivBot</span>Bonjour ! Je suis GivBot. Parlons ensemble de votre projet.</p>
                {data.messages.map((item, index) => (
                  <p key={index} className={`studio__bubble studio__bubble--${item.role}`}>
                    <span className="studio__bubble-label">{item.role === 'assistant' ? 'GivBot' : 'Vous'}</span>
                    {item.role === 'assistant'
                      ? <TypedText text={item.content} animate={index === typingIndex} onProgress={keepBottom} />
                      : item.content}
                  </p>
                ))}
                {sending && (
                  <p className="studio__bubble studio__bubble--thinking" role="status">
                    <span className="studio__dots" aria-hidden="true"><i /><i /><i /></span>
                    GivBot prépare votre flacon…
                  </p>
                )}
              </div>
              <form onSubmit={submit} className="studio__form">
                <div className="studio__guide" role="group" aria-label="Suggestions pour guider la conversation">
                  <p className="studio__guide-title"><span aria-hidden="true">✦</span> {guide.question}</p>
                  <div className="studio__suggestions" key={guide.question}>
                    {guide.suggestions.map((text, index) => (
                      <button key={text} type="button" className="studio__chip" style={{ animationDelay: `${index * -0.5}s` }}
                        disabled={sending} onClick={() => void send(text)}>
                        {text}
                      </button>
                    ))}
                  </div>
                </div>
                <TextareaField id="chat-message" label="Votre message" value={message} maxLength={4000}
                  onChange={(event) => setMessage(event.target.value)} onKeyDown={onKeyDown} disabled={sending} rows={2} />
                <div className="studio__actions">
                  <Button type="button" variant="ghost" onClick={() => setVersion((value) => value + 1)} disabled={sending}>Actualiser</Button>
                  <Button type="submit" disabled={sending || !message.trim()}>Envoyer</Button>
                </div>
              </form>
            </div>
            <div className="studio__picker-content" hidden={chatMode !== 'choose'}>
              <ManualAromaPicker access={access} disabled={sending} fromChat={fromChat}
                selection={manualSelection} onChange={updateManualSelection} />
            </div>
          </section>
          <section className="studio__panel studio__canvas" aria-labelledby="canvas-title">
            <h2 id="canvas-title">02 · Univers sensoriel</h2>
            <div className="studio__visual">
              <SensoryOrb flavor={activeFlavor} sliders={sliders} active={robotPhase === 'working'} />
            </div>
            <div className="studio__robots">
              <StudioRobots phase={robotPhase} speech={speech} liquid={palette.mid} sugar={sliders?.sucre ?? 50} />
            </div>
            {data.mock && sliders ? (
              <div className="studio__sliders">
                {(['sucre', 'acidite', 'floral'] as const).map((key) => (
                  <TextField key={key} id={`slider-${key}`} type="range"
                    label={`${key === 'acidite' ? 'Acidité' : key === 'floral' ? 'Floral' : 'Sucre'} : ${sliders[key]}`}
                    min={0} max={100} step={1} value={sliders[key]} disabled={sending}
                    onChange={(event) => setSliders({ ...sliders, [key]: Number(event.target.value) })} />
                ))}
                <Button type="button" onClick={applySliders} disabled={sending}>Appliquer</Button>
              </div>
            ) : null}
          </section>
          <section className="studio__panel studio__side" aria-labelledby="brief-title">
            <h2 id="brief-title">03 · Votre brief</h2>
            <dl className="studio__brief">
              <div><dt>Produit</dt><dd>{data.project.productType}</dd></div>
              <div><dt>Secteur</dt><dd>{label(marketOptions, data.project.market)}</dd></div>
              <div><dt>Budget / kg</dt><dd>{data.project.budgetPerKg === null ? 'Non défini' : `${data.project.budgetPerKg} €/kg`}</dd></div>
              <div><dt>Volume annuel</dt><dd>{data.project.annualVolumeKg === null ? 'Non défini' : `${data.project.annualVolumeKg} kg/an`}</dd></div>
              <div><dt>Zone de vente</dt><dd>{label(salesZoneOptions, data.project.salesZone)}</dd></div>
              <div><dt>Avancement</dt><dd>{label(projectStageOptions, data.project.projectStage)}</dd></div>
              <div><dt>Lancement</dt><dd>{label(launchTimingOptions, data.project.launchTiming)}</dd></div>
              <div><dt>Positionnement</dt><dd>{label(positioningOptions, data.project.positioning)}</dd></div>
            </dl>
            {data.mock && data.state && (
              <>
                <h3>Ce que GivBot a retenu</h3>
                <dl className="studio__brief">
                  <div><dt>Saveur</dt><dd>{data.state.saveur ? flavorPalette(data.state.saveur).name : 'Non définie'}</dd></div>
                  <div><dt>Émotion</dt><dd>{data.state.emotion ?? 'Non définie'}</dd></div>
                  <div><dt>Public cible</dt><dd>{data.state.cible ?? 'Non défini'}</dd></div>
                  <div><dt>Contraintes</dt><dd>{data.state.contraintes.join(', ') || 'Non définies'}</dd></div>
                </dl>
              </>
            )}
            {(manualSelection.flavors.length > 0 || manualSelection.constraints.length > 0 || manualSelection.note.trim()) && (
              <>
                <h3>Votre sélection</h3>
                <dl className="studio__brief">
                  <div><dt>Saveurs</dt><dd>{manualSelection.flavors.join(', ') || 'Non définies'}</dd></div>
                  <div><dt>Contraintes</dt><dd>{manualSelection.constraints.join(', ') || 'Non définies'}</dd></div>
                  {manualSelection.note.trim() && <div><dt>Précision</dt><dd>{manualSelection.note}</dd></div>}
                </dl>
              </>
            )}
            {pendingSliders && <p>Appliquez vos réglages sensoriels avant de finaliser.</p>}
            <Button type="button" disabled={sending || pendingSliders} onClick={() => setCheckout(true)}>Finaliser ma demande</Button>
          </section>
        </div>
        </>
      )}
    </main>
  );
}
