import { useEffect, useMemo, useState } from 'react';
import type { ProjectAccess } from '../lib/projectApi';
import {
  aromaConstraints,
  flavorOptions,
  searchCatalogueAromas,
  type AromaConstraint,
  type CatalogueSearchResult,
  type ManualSelection,
} from '../lib/aromaCatalog';
import { TextField } from './ui/TextField';

type Props = {
  access: ProjectAccess;
  disabled: boolean;
  selection: ManualSelection;
  onChange: (selection: ManualSelection) => void;
  fromChat?: string[];
};
const favorites = ['Pêche', 'Fraise', 'Citron', 'Vanille'];
const emptyResult: CatalogueSearchResult = { aromas: [], total: 0, unverifiedConstraints: [] };

export function ManualAromaPicker({ access, disabled, selection, onChange, fromChat = [] }: Props) {
  const { flavors: selectedFlavors, constraints: selectedConstraints } = selection;
  const [search, setSearch] = useState('');
  const [showAll, setShowAll] = useState(false);
  const [result, setResult] = useState(emptyResult);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const visibleFlavors = useMemo(() => {
    const normalized = search.trim().toLocaleLowerCase('fr');
    if (normalized) {
      return flavorOptions.filter((flavor) =>
        flavor.toLocaleLowerCase('fr').includes(normalized)).slice(0, 12);
    }
    return showAll ? flavorOptions : favorites;
  }, [search, showAll]);

  useEffect(() => {
    if (!selectedFlavors.length) {
      setResult(emptyResult);
      setLoading(false);
      setError('');
      return;
    }
    const controller = new AbortController();
    setLoading(true);
    setError('');
    searchCatalogueAromas(access, selectedFlavors, selectedConstraints, controller.signal).then(
      (data) => { if (!controller.signal.aborted) setResult(data); },
      (reason: unknown) => {
        if (!controller.signal.aborted) {
          setResult(emptyResult);
          setError(reason instanceof Error ? reason.message : 'Le catalogue est indisponible.');
        }
      },
    ).finally(() => {
      if (!controller.signal.aborted) setLoading(false);
    });
    return () => controller.abort();
  }, [access.id, access.accessToken, selectedFlavors, selectedConstraints]);

  function toggleFlavor(flavor: string) {
    onChange({
      ...selection,
      flavors: selectedFlavors.includes(flavor)
        ? selectedFlavors.filter((value) => value !== flavor)
        : selectedFlavors.length < 3 ? [...selectedFlavors, flavor] : selectedFlavors,
    });
  }

  function toggleConstraint(constraint: AromaConstraint) {
    onChange({
      ...selection,
      constraints: selectedConstraints.includes(constraint)
        ? selectedConstraints.filter((value) => value !== constraint)
        : [...selectedConstraints, constraint],
    });
  }

  return (
    <div className="studio__picker">
      <section className="studio__picker-section" aria-labelledby="picker-flavors-title">
        <div className="studio__picker-heading">
          <h3 id="picker-flavors-title"><span>01</span> Vos saveurs</h3>
          <span className="studio__picker-count">{selectedFlavors.length} / 3</span>
        </div>
        <p className="studio__picker-hint">
          {selectedFlavors.some((flavor) => fromChat.includes(flavor))
            ? 'Repris de votre conversation avec GivBot. Ajoutez ou retirez des saveurs, jusqu’à trois.'
            : 'Choisissez jusqu’à trois saveurs.'}
        </p>
        <div className="studio__selected-flavors" aria-live="polite">
          {selectedFlavors.length
            ? selectedFlavors.map((flavor) => (
              <button key={flavor} type="button" className="studio__selected-chip"
                aria-label={`Retirer ${flavor}`} disabled={disabled} onClick={() => toggleFlavor(flavor)}>
                {flavor}{fromChat.includes(flavor) && <small className="studio__chip-source"> · GivBot</small>}<span aria-hidden="true"> ×</span>
              </button>
            ))
            : <span className="studio__empty-selection">Vos saveurs apparaîtront ici.</span>}
        </div>
        <TextField id="aroma-search" label="Rechercher une saveur" type="search"
          placeholder="Ex. mangue, citron vert…" value={search}
          onChange={(event) => setSearch(event.target.value)} disabled={disabled} />
        <div className={`studio__flavor-options${showAll && !search.trim() ? ' is-expanded' : ''}`}
          role="group" aria-label="Saveurs disponibles">
          {visibleFlavors.map((flavor) => {
            const selected = selectedFlavors.includes(flavor);
            return (
              <button key={flavor} type="button" className="studio__flavor-option"
                aria-pressed={selected} disabled={disabled || (!selected && selectedFlavors.length === 3)}
                onClick={() => toggleFlavor(flavor)}>
                {flavor}<span aria-hidden="true">{selected ? ' ✓' : '+'}</span>
              </button>
            );
          })}
          {search && visibleFlavors.length === 0 &&
            <p className="studio__empty-selection">Aucune saveur ne correspond à « {search} ».</p>}
        </div>
        {!search.trim() && (
          <button type="button" className="studio__show-flavors" aria-expanded={showAll}
            onClick={() => setShowAll((value) => !value)}>
            {showAll ? 'Réduire la liste' : `Voir les ${flavorOptions.length} saveurs`}
            <span aria-hidden="true">{showAll ? '⌃' : '⌄'}</span>
          </button>
        )}
      </section>

      <section className="studio__picker-section" aria-labelledby="picker-constraints-title">
        <div className="studio__picker-heading">
          <h3 id="picker-constraints-title"><span>02</span> Vos contraintes</h3>
          <span className="studio__picker-optional">Facultatif</span>
        </div>
        <div className="studio__constraint-options" role="group" aria-label="Contraintes souhaitées">
          {aromaConstraints.map((constraint) => (
            <button key={constraint} type="button" className="studio__constraint-option"
              aria-pressed={selectedConstraints.includes(constraint)} disabled={disabled}
              onClick={() => toggleConstraint(constraint)}>
              {constraint}
            </button>
          ))}
        </div>
        <p className="studio__picker-hint">Les indicateurs du catalogue ne constituent pas des certifications.</p>
        {result.demo && selectedConstraints.length > 0 ? (
          <p className="studio__unverified-note">
            En démonstration, aucune contrainte n’est vérifiée ni utilisée pour filtrer les résultats.
          </p>
        ) : selectedConstraints.some((constraint) => constraint === 'Bio' || constraint === 'Sans allergènes') && (
          <p className="studio__unverified-note">
            Bio et sans allergènes ne sont pas vérifiables avec les données actuelles ; ces demandes ne filtrent pas les résultats.
          </p>
        )}
      </section>

      <div className="studio__picker-note">
        <TextField id="aroma-note" label="Une précision ? (facultatif)"
          placeholder="Ex. une note plus gourmande…" maxLength={1000}
          value={selection.note} disabled={disabled}
          onChange={(event) => onChange({ ...selection, note: event.target.value })} />
      </div>

      <section className="studio__picker-section studio__aroma-results" aria-labelledby="picker-results-title">
        <div className="studio__picker-heading">
          <h3 id="picker-results-title"><span>03</span> Arômes proposés</h3>
          {result.total > 0 && <span className="studio__picker-count">{result.total}</span>}
        </div>
        {result.demo && <p className="studio__unverified-note">Catalogue fictif de démonstration : ces arômes ne sont pas des références réelles.</p>}
        {!selectedFlavors.length
          ? <p className="studio__picker-hint">Choisissez une saveur pour consulter les références du catalogue.</p>
          : loading
            ? <p className="studio__picker-hint" role="status">Recherche dans le catalogue…</p>
            : error
              ? <p className="studio__catalogue-error" role="alert">{error}</p>
              : result.aromas.length
                ? (
                  <ul className="studio__aroma-list">
                    {result.aromas.map((aroma) => (
                      <li key={aroma.ref}>
                        <span><strong>{aroma.nom}</strong><small>{aroma.ref} · {aroma.famille} · {aroma.role}</small></span>
                        <span className="studio__aroma-badges">
                          {aroma.naturel && <span>Naturel</span>}
                          {aroma.vegan && <span>Vegan</span>}
                          {aroma.halal && <span>Halal</span>}
                          {aroma.casher && <span>Casher</span>}
                        </span>
                      </li>
                    ))}
                    {result.total > result.aromas.length &&
                      <li className="studio__catalogue-more">Affichage de {result.aromas.length} références sur {result.total}.</li>}
                  </ul>
                )
                : <p className="studio__picker-hint">Aucune référence ne correspond à ces saveurs et contraintes.</p>}
      </section>
    </div>
  );
}
