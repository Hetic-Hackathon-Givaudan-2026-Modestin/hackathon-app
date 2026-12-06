# 0009 — PostgreSQL Supabase pour le développement

- **Statut :** En place
- **Date de rédaction :** 2026-12-01

## Contexte

L'ADR 0008 conserve une base PostgreSQL locale pour le développement.
L'équipe souhaite utiliser une base Supabase hébergée pour l'application
exécutée localement, avant son futur déploiement sur Render.

## Décision

- Connecter l'API en développement à la base Supabase de production, dans le
  schéma applicatif privé, avec vérification du certificat TLS et du nom d'hôte.
- Conserver une base isolée pour les tests automatisés, sans utiliser les
  données de production.
- Ne pas exécuter automatiquement les migrations sur la base hébergée au
  démarrage du conteneur ; les migrations de production restent contrôlées
  par la CI définie dans l'ADR 0008.
- Conserver les identifiants et certificats hors du dépôt. Ne pas transférer
  automatiquement les données locales ou le catalogue.

Le développement peut modifier ou supprimer des données réelles, notamment lors
de la reprise automatique des évaluations en attente. L'équipe accepte ce
risque. Cette décision remplace l'ADR 0008 pour la base de développement ;
ses autres dispositions, notamment pour la production et les migrations,
restent applicables.

## Alternatives de comparaison

- Conserver PostgreSQL local : travail hors ligne et isolation naturelle des
  données, mais configuration différente de l'hébergement.
- Utiliser un projet Supabase distinct pour le développement : accès en ligne
  sans mélanger les données de développement et de production, mais nécessite
  la gestion d'un second projet et de ses secrets.

## Références

- [ADR 0008](0008-postgresql-supabase-production.md)
- [Configuration de développement](../../compose.yaml)
