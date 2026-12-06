# Décisions d'architecture

Les ADR (Architecture Decision Records) documentent les choix structurants du
projet, leur contexte et leurs compromis. Les dates indiquent la rédaction,
pas nécessairement la date à laquelle le choix a été fait.

Les décisions existantes sont décrites rétrospectivement ; les alternatives
présentées sont des points de comparaison, pas nécessairement des solutions
effectivement évaluées par l'équipe. Lorsqu'une décision change, on ajoute un
nouvel ADR et on indique dans l'ancien par lequel il est remplacé.

| ADR | Décision | Statut |
| --- | --- | --- |
| [0001](0001-environnement-dev-container.md) | Environnement de développement avec Dev Containers | En place |
| [0002](0002-ia-application-ollama.md) | Ollama pour l'IA de l'application | En cours |
| [0003](0003-codage-assiste-ia.md) | Codage assisté par l'IA | Proposé |
| [0004](0004-organisation-stack.md) | Organisation et technologies de l'application | En place |
| [0005](0005-base-postgresql.md) | PostgreSQL pour les données | Remplacé par [0008](0008-postgresql-supabase-production.md) |
| [0006](0006-integration-api-data-ngrok.md) | Intégration API data via ngrok | En cours |
| [0007](0007-choix-sgbd.md) | Réévaluation du choix du SGBD | Proposé |
| [0008](0008-postgresql-supabase-production.md) | PostgreSQL Supabase en production | Remplacé par [0009](0009-supabase-developpement.md) |
| [0009](0009-supabase-developpement.md) | PostgreSQL Supabase pour le développement | En place |
| [0010](0010-deploiement.md) | Déploiement de la démonstration | En cours de vérification |
