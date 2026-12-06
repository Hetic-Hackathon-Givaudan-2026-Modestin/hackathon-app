# 0010 — Déploiement de la démonstration

- **Statut :** En cours de vérification
- **Rédaction :** 6 décembre 2026, après le déploiement initial

## Contexte

Nous devions rendre le parcours accessible par un lien HTTPS, avec un budget
de 0 €, sans dépendre de l'ordinateur de l'équipe. Il fallait héberger un
front React, une API Node, PostgreSQL et pouvoir présenter le parcours même
si le service data n'était pas disponible. L'environnement de développement
est conteneurisé ; cela ne signifie pas que le déploiement actuel utilise une
image Docker.

Je connaissais déjà Supabase : le garder pour la base réduisait le temps de
prise en main. Je ne connaissais pas Render ; le choisir permettait aussi
d'apprendre un nouvel outil sans changer toute la stack. J'avais envisagé
Firebase Hosting pour le front, que je connaissais également. Pour l'API,
Cloud Functions impose le plan Blaze : avec la contrainte de 0 €, je ne
voulais pas dépendre d'un compte nécessitant une carte de paiement, qui
n'était pas autorisée pour le projet.

## Critères et options

Le budget et l'accès à une API sont éliminatoires. Les critères suivants
reconstituent notre raisonnement : la grille et ses notes ont été établies
après le choix, pas avant.

| Critère | Poids | Render + Supabase | Firebase Hosting + Cloud Functions + Supabase |
| --- | ---: | ---: | ---: |
| Rester dans les offres gratuites | 3 | 3 | 1 |
| Délai de mise en place | 3 | 3 | 2 |
| Réutilisation de la base connue | 2 | 3 | 3 |
| Apprentissage d'un nouvel outil | 1 | 3 | 2 |
| **Total pondéré** | | **27/27** | **17/27** |

Notes de 1 à 3 : elles reflètent notre appréciation pour cette démonstration,
pas un benchmark. Firebase propose des quotas gratuits sur Blaze, mais ce
plan reste à facturation à l'usage et demande un compte de facturation, ce
qui ne convenait pas à notre contrainte. J'ai retenu les offres gratuites
pour ce prototype. Les offres ont été vérifiées le **6 décembre 2026** :
[Render gratuit](https://render.com/docs/free),
[Cloud Functions et plan Blaze](https://firebase.google.com/docs/functions/get-started)
et [tarifs Supabase](https://supabase.com/pricing). Elles peuvent changer.

## Décision et architecture

- Front statique : [givbot-web.onrender.com](https://givbot-web.onrender.com/).
- API Node : [givbot-api.onrender.com](https://givbot-api.onrender.com/).
- Base : PostgreSQL Supabase, schéma privé `hackathon_private`.
- L'API peut appeler le service data ou fonctionner avec des modes simulés ;
  les modes réellement activés en ligne sont à confirmer sur Render.
- Le front appelle `/api` ; le proxy Vite concerne le développement. Le
  routage `/api` configuré sur Render doit être vérifié avant le tag.

Les services front et API sont distincts, malgré leur dépôt commun. Le
déploiement observé de l'API utilise une compilation Node sur Render, pas un
Dockerfile de production. Ce compromis doit être dit : le conteneur fourni
par le projet sert au développement et ne prouve pas une production
conteneurisée.

## Déploiement et exploitation

- Les déploiements présentés jusqu'ici partent de `preprod`. Avant le tag,
  vérifier les commits affichés pour les deux services et leur configuration
  de déploiement : `main` et la production doivent désigner le même commit.
- La CI compile et teste sur les push et les pull requests. Les migrations
  Supabase s'exécutent après la CI sur un push de `preprod`, **pas de
  `main`**. Un passage sur `main` ne déclenche donc pas automatiquement
  ces migrations dans la configuration actuelle.
- Les secrets sont configurés côté hébergeur ou dans les secrets GitHub ;
  le certificat Supabase et les fichiers `.env` restent hors du dépôt.
  Les exemples de configuration ne contiennent pas de valeurs réelles.
- Le mode `CHAT_PROVIDER=mock` est déterministe ; ce n'est pas un cache de
  réponses IA. `CATALOGUE_PROVIDER=demo` produit des références fictives et
  ne vérifie pas les contraintes. Il reste à vérifier les variables actives
  sans en divulguer les valeurs sensibles.
- Avant de figer la version : contrôler le lien public, `/api/health`, le
  parcours, les simulations, le commit de chaque service et l'accès du jury.
  Le seul résultat HTTP 200 ne valide pas le parcours de bout en bout.
- En cas de retour arrière nécessaire, utiliser un déploiement précédent
  compatible avec le schéma de base. Le rollback du code ne défait pas
  automatiquement une migration ; vérifier les données et le schéma avant
  toute intervention. Ne pas déplacer le tag après la date limite.

## Conséquences

Render gratuit peut mettre l'API en veille après 15 minutes et son réveil
peut prendre environ une minute selon la documentation consultée. Supabase gratuit peut être mis en pause
après une semaine d'inactivité. Il faut donc surveiller les quotas et la
disponibilité jusqu'au 31 décembre ; une URL HTTPS n'est pas une garantie
de disponibilité. Les données durables restent en base, pas sur le système
de fichiers éphémère de Render.

Le développement utilise actuellement la base Supabase de production
([ADR 0009](0009-supabase-developpement.md)) : un projet distinct serait
plus sûr. Le catalogue réel n'a pas été importé automatiquement et ses droits
restent à confirmer. Les hypothèses de budget et volume et les règles de
scoring sont provisoires. À revoir avant un usage réel : isolation des
environnements, hébergement pérenne, données et validation métier.
