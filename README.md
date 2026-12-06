# Hackathon

## Démonstration en ligne

**[Ouvrir Givaudan Flavour Studio](https://givbot-web.onrender.com/)**

Ce site est un prototype, pas un service commercial. Le scoring et le chat
peuvent fonctionner en mode simulé ; le chat simulé repose sur des règles et
une reconnaissance limitée de variantes, pas sur un modèle ni un cache
sémantique. Le catalogue peut également être fictif (`CATALOGUE_PROVIDER=demo`).
La simulation de commande ne déclenche ni commande réelle ni paiement.
L'aperçu sensoriel et les réglages sont fictifs.

Le formulaire utilise actuellement un budget par défaut de 25 €/kg et un
volume annuel de 500 kg, sans les demander au client. Ces hypothèses peuvent
influencer le score et l'estimation ; elles ne sont pas encore modifiables
depuis le studio ni identifiées comme estimées dans le brief. Les modes
effectivement activés sur les services en ligne restent à vérifier.

## Stack

- **API :** Node.js 24 et Express, sur le port 3000.
- **Front :** React (Vite, TypeScript et React Router), sur le port 5173.
- **Base de données :** PostgreSQL 17 ; **IA :** service de scoring et Ollama.

## Démarrer en trois étapes

1. Clonez le dépôt et ouvrez le dossier dans VS Code.
2. Lancez **Dev Containers: Reopen in Container** depuis la palette de commandes. À la création du conteneur, les dépendances sont installées et `api/.env` est copié depuis `api/.env.example`. Si ce fichier existait déjà, retirez ses anciennes variables `AI_*` qui visaient le conteneur Ollama local.
3. Configurez `SUPABASE_DATABASE_URL` dans `api/.env` avec l'URL Supabase du pooler de
   session et le paramètre `?sslmode=verify-full`. Copiez le certificat racine
   téléchargé depuis Supabase dans `api/supabase-ca.crt` : ce fichier est ignoré
   par Git. Reconstruisez le Dev Container après modification de Compose, puis
   lancez `npm run dev` et ouvrez [http://localhost:5173](http://localhost:5173).

L'API locale utilise la **base Supabase de production** et son schéma
`hackathon_private` : les projets, messages et réévaluations modifient les
données en ligne. Ne lancez pas de tests ou d'imports de démonstration sur cette
base. Le certificat et le nom d'hôte PostgreSQL sont vérifiés. Le conteneur ne
lance plus les migrations au démarrage ; elles passent par la CI sur `preprod`.
La base PostgreSQL Compose reste disponible uniquement pour les tests isolés.

Pour le scoring en local, démarrez séparément votre service IA sur la machine
hôte, port 8000, ainsi qu'Ollama. Dans le Dev Container, l'adresse du service est
`http://host.docker.internal:8000`, et non `localhost:8000`. Configurez
`SCORING_BASE_URL` dans `api/.env` ; pour un fichier déjà créé, ajoutez cette
variable manuellement, car modifier `api/.env.example` ne le met pas à jour.
Si le service exige une clé, configurez aussi `SCORING_API_KEY` avec sa clé.
Redémarrez `npm run dev` après modification de la configuration.
Si l'API Node tourne directement sur la même machine que le service data,
utilisez plutôt `http://127.0.0.1:8000`. Vérifiez `/health` sur le service data.
Pour utiliser ce service pour le scoring et le chat, ne définissez ni
`SCORING_PROVIDER=claude` ni `CHAT_PROVIDER=mock`.

Le parcours projet, sans compte, est sur `/` : après les informations générales
(dont « avez-vous déjà travaillé avec Givaudan ? »), le formulaire demande
le type de produit, la zone de vente, l'avancement, la date de lancement et le
positionnement. Le budget et le volume utilisent les valeurs provisoires
indiquées ci-dessus. Le brief
structuré est envoyé à notre API, qui affiche ensuite le statut accepté, refusé
ou en attente.
Les projets acceptés peuvent ouvrir le chat avec GivBot ; les projets refusés
sont orientés vers Knowde. Les critères sont provisoires.
Le questionnaire utilise un fond WebGL décoratif avec un dégradé CSS de secours.
Les animations sont désactivées si le navigateur demande une réduction des
mouvements. À l’acceptation d’un projet, un feu d’artifice bref accompagne la
transition de couleur.

### Import local du catalogue de démonstration

Pour une démonstration sans données réelles, configurez l'API avec
`CATALOGUE_PROVIDER=demo` et redémarrez-la. Le sélecteur affiche un arôme
fictif par saveur, clairement identifié ; les contraintes ne sont ni vérifiées
ni appliquées. Ce mode ne modifie pas la base et ne crée aucune référence réelle.
Sans cette variable, l'API recherche exclusivement dans le catalogue en base.

Le fichier `aromes_laitiers_knowde.csv` est volontairement exclu de Git en
attendant la confirmation des droits. Il contient des relevés manuels Knowde,
pas des données officielles Givaudan. Ne pas publier ni diffuser ces données
avant autorisation. L'import n'est pas lancé automatiquement par Compose.

Après confirmation des droits, importez uniquement dans une base de
démonstration isolée ; ne lancez pas cette commande sur la base de production.
Depuis le Dev Container, après migration de cette base de démonstration :

```sh
npm run build -w api
DATABASE_TARGET=local DATABASE_URL=postgres://app:app@db:5432/app npm run migrate -w api
DATABASE_TARGET=local DATABASE_URL=postgres://app:app@db:5432/app npm run import:catalogue -w api -- /workspace/aromes_laitiers_knowde.csv
```

Le CSV UTF-8 séparé par des points-virgules doit contenir les colonnes du fichier
fourni. L'import valide tout le fichier puis ajoute ou met à jour les références
en une transaction ; il ne supprime pas les références absentes. Une valeur
inconnue reste inconnue et les mentions enregistrées ne sont pas des
certifications. Le dosage est un pourcentage indicatif pour boisson lactée,
à vérifier par le laboratoire. Bio et sans allergènes ne figurent pas dans le
catalogue et doivent être confirmés. Le studio permet de rechercher des
références par famille de saveur et filtre uniquement les critères documentés ;
Bio et sans allergènes restent des demandes non vérifiées. Cette recherche ne
crée pas de demande d'échantillons et ne valide pas les droits ou la qualité.

### Migrations Supabase en production

Après une CI réussie, un push sur `preprod` exécute les migrations sur la
**base de production**, malgré le nom de la branche. Les pull requests et les
autres branches ne déploient rien. La CI teste toujours une base PostgreSQL
éphémère distincte. Protégez `preprod` par pull request et contrôles obligatoires.

Avant le premier déploiement :

1. Créez et sauvegardez le projet Supabase de production. Vérifiez la
   restauration des sauvegardes. Le déploiement ne copie aucune donnée locale
   et n'importe pas le CSV. Le schéma doit être créé sur une base vide de
   données applicatives : une base déjà utilisée nécessite un plan de migration.
2. Dans l'éditeur SQL Supabase, avec un rôle administrateur, créez un schéma
   privé et retirez les accès publics :

   ```sql
   CREATE SCHEMA hackathon_private;
   REVOKE ALL ON SCHEMA hackathon_private FROM PUBLIC, anon, authenticated;
   ```

   Ne configurez pas ce schéma comme schéma exposé par l'API de données
   Supabase. Utilisez de préférence un rôle de migration dédié, autorisé à se
   connecter et à créer et modifier les objets de ce schéma. Ne donnez pas ce
   rôle ni sa clé au navigateur. Revérifiez ces droits après toute modification
   de la configuration Supabase.
3. Créez l'environnement GitHub `production` et ses secrets
   `SUPABASE_DATABASE_URL` et `SUPABASE_CA_CERT` dans les paramètres du dépôt.
   Pour le second, copiez le contenu complet du certificat racine téléchargé
   depuis les paramètres Database de Supabase. Utilisez pour le premier l'URL de
   connexion PostgreSQL Supabase (connexion directe ou pooler de session), avec
   `sslmode=verify-full` comme seul paramètre d'URL. Encodez les caractères
   spéciaux du mot de passe dans l'URL. Ne collez jamais le secret dans le
   dépôt, les journaux ou une conversation. Le workflow fournit le certificat à
   Node.js via un fichier temporaire privé, supprimé après la migration ; le
   certificat et le nom d'hôte restent vérifiés.
4. Configurez les restrictions de branche et, si souhaité, les approbateurs de
   l'environnement GitHub. Les approbations rendent alors le déploiement
   conditionnel à une validation humaine. Vérifiez les règles effectivement
   disponibles pour votre dépôt et protégez l'accès aux secrets.

La migration force le `search_path` sur `hackathon_private,pg_catalog` et refuse
de démarrer si TLS vérifié n'est pas demandé, si les rôles `anon` ou
`authenticated` ont accès au schéma ou si le rôle de migration ne peut pas y
créer des objets. L'API locale utilise le même `search_path` ; son rôle doit
disposer des droits nécessaires. Le workflow ne déploie ni l'API ni le front.
La migration 009 crée aussi la table utilisée par les anciennes routes
`/api/questions`, sans importer les données de démonstration locales.

Le navigateur conserve localement l'identifiant et le jeton du dernier projet
pour retrouver son statut après fermeture ou rechargement. Un nouvel envoi
remplace cet accès ; effacer les données du navigateur le supprime également.
Le jeton est accessible aux scripts de la page : ce mécanisme est provisoire et
nécessite un environnement sécurisé. Si une réponse réseau est perdue, l'envoi
peut avoir été enregistré et un nouvel essai peut créer un doublon.

Côté API, `POST /api/projects` enregistre le projet et le décide : un client déjà
passé chez Givaudan est accepté directement ; sinon le projet, sans nom, email ni
entreprise, est envoyé au service de scoring (`SCORING_BASE_URL`, `SCORING_API_KEY`, voir
`api/.env.example`), qui retourne un score de 0 à 100. À partir de 60, il est
accepté, sinon refusé ; si l'évaluation échoue, il reste `pending`. La réponse
contient un jeton d'accès secret, affiché une seule fois (seul son hash est stocké),
à envoyer en `Authorization: Bearer` sur `GET /api/projects/{id}` pour lire le
statut. Le contrat de scoring (`POST /score`, réponse `{ "score": n }`) est
provisoire. Le nom, l'email et l'entreprise ne sont pas transmis au scoring ;
les nouvelles réponses de brief le sont. À titre provisoire, un projet à moins
ou égal à 100 kg d'arôme/an positionné entrée de gamme, ou à partir de 5 000 kg/an
positionné premium, perd 10 points. Le service data tient aussi compte du budget
et du volume annuel. Ces seuils et pénalités sont à faire
valider par l'équipe métier. Les migrations de production passent par la CI.
La quantité par commande n'étant pas demandée, `quantity` est envoyée à `null` ;
le volume annuel est transmis séparément. Les choix d'avancement et de délai
correspondent au barème data. Les anciens projets en attente avec un avancement
ou un délai ambigu ne sont pas rescorrés automatiquement : leur clarification
nécessite une intervention ; une simple relance ne suffit pas.

L'évaluation initiale est synchrone et attend au plus 120 secondes. En cas de
délai dépassé ou d'erreur, le projet reste en attente. L'API programme jusqu'à
deux réévaluations automatiques, chacune au moins une minute après l'échec
précédent, tant que l'API fonctionne ; leur programmation est conservée après
un redémarrage. L'utilisateur peut aussi relancer manuellement l'évaluation du
même projet avec son jeton et actualiser son statut. Deux évaluations d'un même
projet ne sont pas exécutées simultanément. La migration programme également les
projets déjà en attente. Le mode démo désactive les réévaluations.
Les scores et critères sont provisoires et destinés
à la démonstration ; ils ne constituent pas une décision métier validée.
Le service data indique que ses règles de scoring ne sont pas validées et
nécessitent une validation humaine ; le résultat automatique ne remplace pas
cette validation.

Pour une démonstration, il est possible de remplacer temporairement uniquement le
scoring par Claude : ajoutez `SCORING_PROVIDER=claude` et
`ANTHROPIC_API_KEY=...` dans `api/.env` (avec `ANTHROPIC_MODEL` facultatif).
La clé reste côté API, et le chat continue d'utiliser le service configuré par
`SCORING_BASE_URL`. Retirez `SCORING_PROVIDER` pour rétablir le service de
scoring habituel.

Pour une présentation uniquement, `DEMO_ACCEPT_PROJECTS=true npm run dev`
accepte les projets sans évaluation ni score. La réponse de création contient
`demoMode: true` et ces projets sont enregistrés sans score ni motif de décision.
Ne pas utiliser ce mode pour des projets réels ; redémarrer sans cette variable
pour rétablir l'évaluation normale.

Le chat utilise le même service IA (`POST /ask`), avec le jeton du projet et
uniquement si son statut est accepté. La description du projet et les messages
sont transmis au service IA : évitez d'y saisir des informations sensibles.
Les messages sont enregistrés dans PostgreSQL et l'historique du service IA est
lié au projet. La base documentaire de l'IA doit être chargée pour répondre.
Le service data actuel accepte le brief dans `context` mais ne l'exploite pas :
ne supposez pas que le chat connaît les réponses du questionnaire.
Le contenu et l'aperçu sensoriel sont fictifs ; aucune fiche ou commande
commerciale réelle n'est créée. Dans le studio, le chat s'ouvre par défaut et
le bouton « Choisir mes saveurs » ouvre une recherche manuelle dans le catalogue
Knowde importé. Les filtres Naturel, Vegan, Halal et Casher utilisent les
indicateurs de ce catalogue ; Bio et sans allergènes sont affichés comme non
vérifiés. La dernière saveur choisie colore l'aperçu fictif et anime les robots ;
les saveurs, contraintes et la précision facultative sont un brouillon dans la
page, ajouté au récapitulatif lors de la validation de la simulation. Un
rechargement avant validation efface ce brouillon. Les migrations de production
passent par la CI.
En cas d'erreur après l'envoi, actualisez la conversation avant de réessayer :
le service IA et PostgreSQL tiennent chacun un historique, qui peut diverger
si une réponse est perdue ou si l'enregistrement échoue.

### Scoring et chat simulés sans service IA

À l'ouverture sans projet enregistré, une courte animation illustre la
rencontre et la création d'un flacon avant un guide plein écran du parcours.
Elle peut être passée et ne se joue pas si l'utilisateur préfère les
animations réduites ; un projet déjà enregistré reste accessible directement.

Pour une démonstration sans service data, configurez `SCORING_PROVIDER=mock`
et `CHAT_PROVIDER=mock`, puis redémarrez l'API. Sur un déploiement avec
`NODE_ENV=production`, il faut aussi définir explicitement
`ALLOW_SIMULATED_AI_IN_PRODUCTION=true`. Appliquez d'abord les migrations,
notamment 010, via la CI. Ces modes ne sont ni une IA ni une décision métier :
leur utilisation en production doit être limitée à une démonstration.

Le scoring simulé donne 75 aux nouveaux clients, ou 65 si la pénalité
provisoire volume-positionnement s'applique : tous sont donc acceptés, sauf si
l'entreprise s'appelle `Knowde` ou `Kwnode`, qui obtient 40 (refusé, redirection
vers le catalogue Knowde). Les
clients existants restent acceptés sans score. Le caractère simulé du score est
enregistré et affiché même après rechargement. Les réévaluations automatiques
sont désactivées avec ce scoring pour ne pas modifier les projets en attente ;
une relance manuelle utilise le score simulé. Le chat reste réservé aux projets
acceptés. Les routes d'inscription et de connexion restent accessibles.

En démonstration uniquement, `DEMO_ACCEPT_PROJECTS=true` permet aussi d'accepter
les projets sans score et désactive la réévaluation.

Le mock est local et déterministe : il reconnaît plusieurs saveurs et variantes,
des sensations, publics et contraintes, ainsi que certaines fautes de frappe
près d'un nom de saveur. Il détecte des négations simples et demande une
précision si plusieurs saveurs sont citées. Il ne comprend pas toutes les
formulations, ne répond pas aux questions documentaires et ne remplace pas l'IA.
Ces règles se trouvent dans `api/src/mockChat.ts` ; les suggestions affichées
dans le studio sont dans `web/src/lib/sensory.ts`. Les curseurs et le brief
simulés sont enregistrés pour le projet ; l'historique simulé est séparé du
chat réel. Le studio propose des réponses flottantes adaptées aux informations
déjà reconnues ; hors mode simulé, il affiche des suggestions générales.
Aucune référence, aucun événement de laboratoire ni score commercial
ne sont inventés : les listes sont vides et le score est indéfini. Le contrat
structuré du mock est provisoire ; sa sortie contient `reply`, `patch`,
`references`, `events`, `next_question` et `lead_score`. Pour retrouver le chat
réel, retirez `CHAT_PROVIDER` et redémarrez l'API.

### Commande simulée et e-mails

Le bouton « Finaliser la simulation » demande une quantité d'arôme en kg.
Lorsque le budget/kg est renseigné, l'estimation est le produit de ce budget
et de la quantité : ce n'est pas un devis ni un tarif garanti, et des frais
peuvent s'ajouter. Aucune commande réelle ni paiement n'est effectué.
Après confirmation, le récapitulatif et la conversation sont transmis au
client et à l'équipe ; le client en est informé avant l'envoi.

Pour activer l'envoi, créez un compte [Resend](https://resend.com/), vérifiez
un domaine expéditeur et configurez uniquement côté API `RESEND_API_KEY`,
`ORDER_EMAIL_FROM` (adresse de ce domaine) et `ORDER_EMAIL_TEAM` (destinataire
de l'équipe). Voir `api/.env.example`. Ne mettez jamais la clé dans le dépôt
ou le front. Resend peut exiger un domaine vérifié pour envoyer à d'autres
adresses ; une adresse Gmail peut recevoir les messages mais ne remplace pas
ce domaine expéditeur. Sur Render, définissez ces variables dans le service API.
La migration 011 doit être appliquée par la CI avant d'utiliser cette fonction
sur Supabase ; ne la lancez pas automatiquement au démarrage.

Pour une démonstration **locale** dans une vraie boîte Gmail, activez la
validation en deux étapes du compte Google puis créez un mot de passe
d'application dans ses paramètres de sécurité. Dans `api/.env` (jamais dans
le dépôt ni dans le front), ajoutez :

```dotenv
NODE_ENV=development
ORDER_EMAIL_PROVIDER=gmail
GMAIL_USER=votre-adresse@gmail.com
GMAIL_APP_PASSWORD=votre-mot-de-passe-d-application
ORDER_EMAIL_FROM=Givaudan Studio <votre-adresse@gmail.com>
ORDER_EMAIL_TEAM=votre-adresse@gmail.com
```

Le compte expéditeur doit correspondre à `GMAIL_USER` ou à un alias autorisé
par Gmail. L'adresse du client saisie dans le questionnaire recevra également
le récapitulatif : utilisez uniquement des adresses de test avec leur accord.
Redémarrez l'API après modification. Gmail peut refuser l'envoi ou ne pas
proposer les mots de passe d'application selon le type de compte et sa
configuration. Ce mode utilise Nodemailer et SMTP chiffré, uniquement hors
production (`NODE_ENV=development` est obligatoire) ; ne configurez pas ces variables sur Render. Pour revenir à Resend,
retirez `ORDER_EMAIL_PROVIDER=gmail` et redémarrez l'API.

Une seule simulation est enregistrée par projet. Les e-mails non confirmés
peuvent être retentés depuis le studio pendant 23 heures ; passé ce délai, une
vérification manuelle est requise. Resend utilise des clés de déduplication ;
Gmail SMTP ne garantit pas cette déduplication : après une erreur incertaine,
vérifiez les boîtes avant de réessayer pour éviter les doublons.
Le statut « accepté » indique que le prestataire a accepté l'envoi, pas que le message
a été distribué. Sans configuration d'e-mail, la validation est indisponible.
Les tests utilisent une base isolée et un expéditeur simulé : aucun vrai e-mail
n'est envoyé. Avant une ouverture publique, prévoir une protection anti-abus
adaptée et confirmer la politique de conservation et de partage des conversations.

L'ancienne démo reste sur `/demo`. Les routes `/api/users` et `/api/session`
existent toujours côté API mais ne sont plus utilisées par le front.

Les cookies de session sont HttpOnly et SameSite=Strict, et Secure lorsque
`NODE_ENV=production` : dans ce cas, HTTPS est nécessaire. La limitation de
connexion est en mémoire par adresse IP (10 essais par 15 minutes et par
processus) ; elle doit être remplacée par une protection partagée adaptée au
déploiement et aux éventuels proxies avant une mise en production.

Pour vérifier l’API et la base, ouvrez [http://localhost:3000/api/health](http://localhost:3000/api/health) ; les questions enregistrées sont visibles sur [http://localhost:3000/api/questions](http://localhost:3000/api/questions).

## Intégration continue et tests

GitHub Actions construit l'API et le front, vérifie la configuration Compose et
exécute les tests d'intégration à chaque push et pull request. Les tests utilisent
PostgreSQL 17 et un service IA simulé : ils ne contactent pas le modèle réel.

Pour les lancer localement, démarrez le service Compose `db`, puis dans le
Dev Container exécutez :

```sh
npm run build
DATABASE_TARGET=local DATABASE_URL=postgres://app:app@db:5432/app npm test
```

Les tests créent puis suppriment un schéma temporaire sur cette base isolée ;
ne les lancez jamais avec l'URL Supabase de production.

Ce workflow ne déploie pas l'application : une cible et des paramètres de
déploiement restent à définir.

## Décisions d'architecture

Les choix techniques et leurs compromis sont documentés dans les [ADR](docs/adr/README.md).
