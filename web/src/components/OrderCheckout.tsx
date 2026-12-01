import { useEffect, useRef, useState, type FormEvent } from 'react';
import type { ProjectAccess } from '../lib/projectApi';
import { loadOrder, submitOrder, type OrderStatus } from '../lib/order';
import { Button } from './ui/Button';
import { TextField } from './ui/TextField';
import './OrderCheckout.css';

type Props = { access: ProjectAccess; budgetPerKg: number | null; onBack: () => void };

export function OrderCheckout({ access, budgetPerKg, onBack }: Props) {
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
      setStatus(await submitOrder(access, amount));
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'La validation n’a pas pu être confirmée.');
      setStatus(undefined);
    } finally {
      setSending(false);
    }
  }

  if (status?.exists) {
    return (
      <main className="order order--complete">
        <div className="order__wash" aria-hidden="true" />
        <svg className="order__plane" viewBox="0 0 120 90" aria-hidden="true">
          <path d="M7 41 112 4 76 82 62 54 7 41Z" fill="#f3d09a" />
          <path d="m62 54 50-50-37 60-13-10Z" fill="#d9a763" />
          <path d="m62 54-3 23 16-13" fill="#a6644e" />
        </svg>
        <section className="order__card">
          <p className="order__eyebrow">Givaudan · Démonstration</p>
          <h1 ref={title} tabIndex={-1}>Merci pour votre projet !</h1>
          <p>Votre commande simulée de {status.quantityKg} kg est enregistrée. Elle ne constitue pas une commande réelle.</p>
          <p>L’estimation est approximative : des frais supplémentaires peuvent s’ajouter après étude.</p>
          <p role="status">
            {status.customerSent && status.teamSent
              ? 'Les deux récapitulatifs ont été acceptés par le service d’e-mail ; leur réception n’est pas garantie.'
              : `Envoi client : ${status.customerSent ? 'accepté' : 'non confirmé'} · Envoi équipe : ${status.teamSent ? 'accepté' : 'non confirmé'}.`}
          </p>
          {error && <p role="alert">{error}</p>}
          {(!status.customerSent || !status.teamSent) && status.retryAllowed && (
            <form onSubmit={submit}><Button type="submit" disabled={sending}>{sending ? 'Envoi en cours…' : 'Réessayer les envois non confirmés'}</Button></form>
          )}
          {(!status.customerSent || !status.teamSent) && !status.retryAllowed &&
            <p>La période de nouvelle tentative est dépassée. Contactez l’équipe pour vérifier les envois.</p>}
          <Button type="button" variant="ghost" onClick={onBack} disabled={sending}>Retour au studio</Button>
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
