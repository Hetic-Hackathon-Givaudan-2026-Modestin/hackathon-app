# 0008 — PostgreSQL Supabase en production

- **Statut :** Remplacé par [l'ADR 0009](0009-supabase-developpement.md)
- **Date de rédaction :** 2026-11-30

## Contexte

L'ADR 0005 prévoit PostgreSQL dans Docker Compose. Une base hébergée est
envisagée pour la production, sans changer l'environnement de développement.

## Décision

- Conserver PostgreSQL 17 dans Docker Compose pour le développement et les
  tests, et utiliser PostgreSQL hébergé par Supabase pour la production.
- Exécuter automatiquement les migrations de production après une CI réussie
  sur la branche `preprod`. Les tests continuent d'utiliser une base isolée.
- Stocker les identifiants de connexion dans les secrets GitHub, jamais dans le
  dépôt. Le déploiement de l'API et du front reste hors de cette décision.
- Ne transférer ni données locales ni catalogue vers Supabase automatiquement.
- Isoler les tables applicatives dans le schéma `hackathon_private`, inaccessible
  aux rôles Supabase `anon` et `authenticated`.

Cette décision remplace l'ADR 0005 pour le choix de l'hébergement. La
configuration locale de PostgreSQL, de `DATABASE_URL` et des scripts
d'initialisation reste celle décrite dans cet ADR.

## Conditions avant la mise en service

- Vérifier la connexion TLS, les droits du rôle de migration et la compatibilité
  des migrations avec la base Supabase.
- Empêcher l'accès non autorisé aux tables de l'application par l'API de
  données Supabase, notamment aux données personnelles et aux sessions.
- Prévoir les sauvegardes et la restauration avant toute migration en production.
- Protéger la branche et l'accès aux secrets de production.

## Alternatives de comparaison

- Conserver une base PostgreSQL autohébergée : moins de dépendance à un
  fournisseur, mais exploitation et sauvegardes à assurer par l'équipe.
- Exécuter les migrations manuellement : contrôle explicite à chaque changement,
  mais une étape opérationnelle supplémentaire.

## Références

- [ADR 0005](0005-base-postgresql.md)
- [CI actuelle](../../.github/workflows/ci.yml)
- [Migrations](../../db/migrations/)
