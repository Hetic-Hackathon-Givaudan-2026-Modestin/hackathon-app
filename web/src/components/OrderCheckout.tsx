import { useEffect, useRef, useState, type FormEvent } from 'react';
import type { ProjectAccess } from '../lib/projectApi';
import type { ManualSelection } from '../lib/aromaCatalog';
import { loadOrder, submitOrder, type OrderStatus } from '../lib/order';
import { Button } from './ui/Button';
import { TextField } from './ui/TextField';
import { ProjectJourneyScene } from './ProjectJourneyScene';
import './OrderCheckout.css';

type Props = { access: ProjectAccess; budgetPerKg: number | null; manualSelection: ManualSelection; onBack: () => void };

export function OrderCheckout({ access, budgetPerKg, manualSelection, onBack }: Props) {
  const [status, setStatus] = useState<OrderStatus>();
  const [quantity, setQuantity] = useState('');
  const [loading, setLoading] = useState(true);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState('');
  const [version, setVersion] = useState(0);
  const title = useRef<HTMLHeadingElement>(null);

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setError('');
    loadOrder(access, controller.signal).then((result) => {
      setStatus(result);
      if (result.quantityKg !== null) setQuantity(String(result.quantityKg));
      setLoading(false);
    }, () => {
      if (!controller.signal.aborted) {
        setError('Impossible de vérifier le statut. Réessayez avant de valider.');
        setLoading(false);
      }
    });
    return () => controller.abort();
  }, [access.id, access.accessToken, version]);
  useEffect(() => { title.current?.focus(); }, [status?.exists]);

  const amount = Number(quantity);
  const valid = quantity.trim() !== '' && Number.isFinite(amount) && amount > 0 && amount <= 1_000_000_000;
  const estimate = valid && budgetPerKg !== null
    ? new Intl.NumberFormat('fr-FR', { style: 'currency', currency: 'EUR' }).format(amount * budgetPerKg)
    : null;

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!valid || sending) return;
    setSending(true);
    setError('');
    try {
      setStatus(await submitOrder(access, amount, status?.exists ? undefined : manualSelection));
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'La validation n’a pas pu être confirmée.');
      try {
        setStatus(await loadOrder(access));
      } catch {
        setStatus(undefined);
      }
    } finally {
      setSending(false);
    }
  }

  if (status?.exists) {
    return (
      <main className="order order--complete">
        <div className="order__wash" aria-hidden="true" />
        <ProjectJourneyScene stage="complete" />
        <svg className="order__plane" viewBox="0 0 120 90" aria-hidden="true">
          <path d="M7 41 112 4 76 82 62 54 7 41Z" fill="#f3d09a" />
          <path d="m62 54 50-50-37 60-13-10Z" fill="#d9a763" />
          <path d="m62 54-3 23 16-13" fill="#a6644e" />
        </svg>
        <section className="order__complete-content" aria-labelledby="order-complete-title">
          <p className="order__eyebrow">Givaudan · Flavour Studio</p>
          <h1 ref={title} id="order-complete-title" tabIndex={-1}>Merci, votre projet prend son envol.</h1>
          <p className="order__complete-summary">Simulation enregistrée <span aria-hidden="true">·</span> {status.quantityKg} kg</p>
          <div className="order__receipts" aria-label="Statut des récapitulatifs e-mail">
            <p className={status.customerSent ? 'is-sent' : 'is-pending'}>
              <span aria-hidden="true">{status.customerSent ? '✓' : '·'}</span>
              Votre récapitulatif <strong>{status.customerSent ? 'confirmé' : 'à vérifier'}</strong>
            </p>
            <p className={status.teamSent ? 'is-sent' : 'is-pending'}>
              <span aria-hidden="true">{status.teamSent ? '✓' : '·'}</span>
              Équipe Givaudan <strong>{status.teamSent ? 'confirmé' : 'à vérifier'}</strong>
            </p>
          </div>
          <p className="order__delivery-note">Envoi accepté par le prestataire, sans garantie de distribution.</p>
          {error && <p role="alert" className="order__alert">{error}</p>}
          {(!status.customerSent || !status.teamSent) && status.retryAllowed && (
            <form onSubmit={submit} className="order__retry">
              <Button type="submit" variant="ghost" disabled={sending}>
                {sending ? 'Envoi en cours…' : 'Réessayer les e-mails'}
              </Button>
            </form>
          )}
          {(!status.customerSent || !status.teamSent) && !status.retryAllowed &&
            <p className="order__delivery-note">Délai de nouvelle tentative dépassé ; contactez l’équipe pour vérifier.</p>}
          <Button type="button" onClick={onBack} disabled={sending}>Retour au studio <span aria-hidden="true">↗</span></Button>
          <p className="order__fine-print">
            Simulation sans commande réelle. Estimation approximative ; des frais supplémentaires peuvent s’ajouter.
          </p>
        </section>
      </main>
    );
  }

  return (
    <main className="order">
      <section className="order__card">
        <p className="order__eyebrow">Givaudan · Démonstration</p>
        <h1 ref={title} tabIndex={-1}>Finaliser votre simulation</h1>
        <p>Indiquez la quantité d’arôme souhaitée. Cette simulation ne déclenche ni commande réelle ni paiement.</p>
        <p>Le récapitulatif, y compris votre conversation, sera envoyé à votre adresse et à l’équipe Givaudan via un prestataire d’e-mail.</p>
        {(manualSelection.flavors.length > 0 || manualSelection.constraints.length > 0 || manualSelection.note.trim()) && (
          <p>Votre sélection manuelle et votre précision seront également incluses dans ce récapitulatif.</p>
        )}
        <p>L’estimation utilise votre budget indicatif par kg : elle est approximative et des frais supplémentaires peuvent s’ajouter.</p>
        {loading && <p role="status">Vérification de la simulation…</p>}
        {error && <p role="alert">{error}</p>}
        {!loading && !status && <Button type="button" onClick={() => setVersion((n) => n + 1)}>Vérifier à nouveau</Button>}
        {status && (
          <form onSubmit={submit} className="order__form">
            <TextField id="order-quantity" type="number" label="Quantité d’arôme (kg)" min="0" max="1000000000" step="any"
              value={quantity} onChange={(event) => setQuantity(event.target.value)} required disabled={sending} />
            <p>{estimate ? `Estimation indicative : ${estimate}` : 'Estimation indisponible sans quantité et budget renseignés.'}</p>
            <Button type="submit" disabled={!valid || sending}>{sending ? 'Validation en cours…' : 'Confirmer et envoyer la simulation'}</Button>
          </form>
        )}
        <Button type="button" variant="ghost" onClick={onBack} disabled={sending}>Retour au studio</Button>
      </section>
    </main>
  );
}
