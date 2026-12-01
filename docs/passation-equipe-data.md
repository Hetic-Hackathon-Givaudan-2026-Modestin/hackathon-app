# GivBot — passation à l'équipe data

Document de travail pour préparer une intégration entre l'application et le service IA. L'état décrit ici a été actualisé le 27 novembre 2026 ; les règles métier, le contrat structuré et les choix de déploiement restent à valider ensemble.

## 1. Objectif

Permettre à un client de décrire son projet d'arôme, d'obtenir une qualification, puis, si son projet est accepté, d'échanger avec GivBot. À terme, le bot doit s'appuyer sur des données produit autorisées et fiables pour aider à préciser le besoin et, si le périmètre est validé, proposer des références adaptées.

**Demande à l'équipe data :** fournir un service IA documenté, testable et accessible par notre API, avec une base documentaire exploitable, une évaluation mesurée et des réponses dont la provenance est identifiable. Les propositions de ce document ne sont pas des décisions métier déjà validées.

## 2. Ce qui existe aujourd'hui

```text
Client → application React → API métier Node/Express → service IA Python
                                   │                   ├─ POST /score → règles de démonstration
                                   │                   └─ POST /ask → recherche ChromaDB + Ollama
                                   └─ PostgreSQL
```

| Élément | État observé |
| --- | --- |
| Questionnaire | Informations de contact, produit, budget €/kg d'arôme, volume d'arôme acheté en kg/an, zone de vente, avancement, lancement et positionnement. Budget et volume peuvent être inconnus. |
| API métier | Valide les réponses, construit un brief textuel et l'enregistre avec le projet et son statut dans PostgreSQL. |
| Qualification | Pour un nouveau client, appelle `/score`, puis applique des règles provisoires et accepte à partir de 60/100. Un client déclarant avoir déjà travaillé avec Givaudan est accepté directement. |
| Chat réel actuel | Réservé aux projets acceptés ; l'API envoie le message et le brief à `/ask`, puis stocke l'échange dans PostgreSQL. Le service IA conserve également son propre historique dans SQLite, mais n'exploite pas actuellement le brief `context`. |
| Chat simulé | Mode local explicitement activé avec `CHAT_PROVIDER=mock`, sans appel à l'IA. Il utilise un format structuré provisoire décrit ci-dessous et conserve son état et ses messages en PostgreSQL, séparément du chat réel. |
| RAG | Le prototype Python utilise Ollama et ChromaDB ; il recherche des extraits de texte pour répondre. Le scoring, lui, **n'utilise pas** la recherche documentaire. |
| Données | Le service data observé indique utiliser des données fictives de démonstration. Cela ne démontre ni les droits d'utilisation ni la fiabilité d'un catalogue de production. |
| Interface | Le chat réel fonctionne lorsque les dépendances répondent ; sa visualisation sensorielle reste statique. En mode simulé, le brief s'enrichit et trois curseurs sont modifiables. Les recommandations intégrées, les fiches et la commande ne sont pas encore disponibles. |
| Tests | Des tests automatisés couvrent notamment les contrats avec un service IA ou un LLM simulé ; ils ne démontrent pas la qualité du modèle ou du catalogue réel. |

Un mode de démonstration peut accepter les projets sans scoring ; un autre mode peut remplacer uniquement le scoring par un fournisseur externe. **Ces modes ne sont pas une qualification métier validée** et ne remplacent pas le service de chat.

Le service data observé est dans un dossier Python distinct du dépôt principal.
Il faut convenir de sa version de référence et de la manière de la partager avec l'équipe data.

## 3. Priorités demandées à l'équipe data

### P0 — Faire fonctionner et stabiliser le service actuel

1. **Fournir le service et ses instructions de démarrage** : dépôt et version, dépendances, modèles, configuration, commandes, point d'accès, authentification et procédure de mise à jour. Confirmer l'environnement visé : local, serveur d'équipe ou autre. Aucun tunnel ngrok n'est imposé ; l'URL doit simplement être joignable depuis l'API métier et sécurisée selon l'environnement.
2. **Convenir des contrats** : `/score` et `/ask` décrivent le fonctionnement actuel ; le nouveau format structuré du chat est provisoire et nécessite une adaptation coordonnée entre les équipes.
3. **Diagnostiquer les lenteurs et blocages** : mesurer séparément recherche, chargement de modèle et génération ; identifier la cause des délais dépassés. L'API métier attend actuellement au maximum 120 secondes par appel : le service doit répondre avant cette limite, y compris en cas d'erreur. Convenir d'une cible de latence adaptée au matériel et la mesurer ; 120 secondes est une limite technique, pas un objectif d'expérience utilisateur.
4. **Rendre les erreurs explicites** : service indisponible, modèle absent, base vide, réponse invalide, surcharge et délai dépassé. Fournir des logs exploitables sans y exposer de secrets ni de données personnelles.
5. **Tester de bout en bout** avec le vrai modèle et une collection connue : création d'un projet non client, réponse `/score`, puis échange `/ask` pour un projet accepté. Inclure un test d'erreur et un test de reprise de conversation.

### P1 — Fiabiliser les données et le chat

1. Identifier avec Givaudan les sources réellement utilisables : catalogue, descriptions, applications, attributs sensoriels, contraintes et documents techniques. Obtenir les droits, le niveau de confidentialité, les conditions d'utilisation et la fréquence de mise à jour.
2. Proposer un format de données avec au minimum un identifiant stable, une source, une version ou date de mise à jour et les attributs disponibles. Signaler les données manquantes plutôt que les inventer. Les champs métiers exacts sont à valider.
3. Fournir une procédure reproductible d'ingestion et de mise à jour, avec contrôle de qualité, nombre de documents et suivi des versions.
4. Évaluer la recherche et la génération avec un jeu de questions validées : pertinence des sources, fidélité des réponses, cas sans réponse dans les données et limites. Fournir les résultats et les cas d'échec.
5. Faire répondre le bot à partir des sources autorisées, en indiquant explicitement lorsqu'une information manque. Définir comment transmettre des références traçables au front.

### P1 — Revoir ensemble la qualification

- Définir avec l'équipe métier les critères, leur importance, les cas inconnus, le seuil, les explications attendues et les cas nécessitant une revue humaine. Le scoring data observé utilise sept critères pondérés et indique que ses règles ne sont pas validées.
- Tester des exemples annotés par le métier, y compris proches du seuil, incomplets et contradictoires. Livrer les résultats, limites et version du barème.
- Éviter les doubles pénalités : l'API métier applique actuellement **−10 points** si volume ≤100 kg/an et entrée de gamme, ou volume ≥5 000 kg/an et premium. Ces valeurs sont provisoires. Si la règle change ou passe dans le service data, coordonner la suppression de l'ancienne règle.
- `quantity` est `null` car la quantité par commande n'est pas collectée ; `annualVolumeKg` et `budgetPerKg` sont numériques ou `null`. Confirmer le sens et l'unité de `quantity` avec la data.
- Le service observé attribue des points au positionnement renseigné, mais ne calcule pas encore sa cohérence avec le volume. La pénalité ROI reste appliquée séparément par l'API métier.

### P2 — Préparer la suite, après validation du périmètre

- Définir si les recommandations doivent être de simples réponses textuelles ou des objets structurés avec identifiants, preuves et contraintes ; toute évolution nécessitera aussi du travail côté application.
- Définir avec Givaudan les contenus et interfaces des fiches Pegasus et Atlas, les droits et les responsabilités. Elles ne sont pas intégrées aujourd'hui ; ne pas supposer qu'une API existe.
- Définir un éventuel e-mail de confirmation et les étapes de validation humaine. Aucun envoi réel n'est établi dans le parcours actuel.

## 4. Contrats d'intégration actuels

Ces exemples sont fictifs. L'application contacte le service côté serveur via `SCORING_BASE_URL`, avec `Authorization: Bearer <clé>` si `SCORING_API_KEY` est configurée. Le navigateur n'appelle pas directement le service IA. Le service Python local vérifie une clé si sa variable `API_KEY` est définie ; les deux valeurs doivent alors correspondre. Ne jamais transmettre de clé dans un document, un dépôt ou le navigateur.

### `POST /score` — qualification

Requête actuellement envoyée par l'API métier :

```json
{
  "role": "marketing",
  "salesZone": "europe",
  "market": "agro",
  "quantity": null,
  "positioning": "mid",
  "productType": "boisson fruitée",
  "budgetPerKg": 5,
  "annualVolumeKg": 500,
  "projectStage": "Prototype",
  "launchTiming": "6 à 12 mois",
  "workedWithGivaudan": false,
  "description": "Type de produit : boisson fruitée\nSecteur : Agroalimentaire\nBudget prévu par kg d'arôme : 5 €/kg\nVolume annuel d'arôme acheté : 500 kg/an\nZone de vente : Europe\nAvancement du projet : Prototype ou tests\nLancement souhaité : Dans 6 à 12 mois\nPositionnement : Milieu de gamme"
}
```

`budgetPerKg` et `annualVolumeKg` peuvent être `null`. `quantity` est `null` : le formulaire ne demande pas de quantité par commande. Les choix de stade et de délai sont traduits vers les valeurs reconnues par le service data. Les anciens projets en attente avec une valeur ambiguë ne sont pas évalués sans clarification.

Réponse minimale consommée par l'API métier :

```json
{ "score": 72 }
```

Le score doit être un nombre fini entre 0 et 100 ; l'API métier l'arrondit, applique sa pénalité éventuelle puis décide. Le service data renvoie aussi les détails, la version et des indicateurs de validation humaine, non exploités actuellement par notre API. Son barème est expérimental et non validé.

Le nom, l'email et l'entreprise ne sont pas ajoutés par l'API métier à l'appel de scoring. En revanche, les champs en texte libre peuvent contenir des données personnelles : définir les consignes et protections adaptées.

### `POST /ask` — conversation réelle actuelle

Ce contrat est celui du service Python existant, **pas** le nouveau format structuré envisagé ci-dessous. Le mode réel n'est pas encore connecté à ce nouveau format.

Premier échange :

```json
{
  "question": "Je cherche une saveur fruitée pour ma boisson.",
  "context": "Type de produit : boisson fruitée\nSecteur : Agroalimentaire",
  "conversation_id": null
}
```

Réponse attendue au minimum par l'API métier :

```json
{
  "conversation_id": 123,
  "answer": "Quelles notes fruitées recherchez-vous ?"
}
```

L'identifiant doit être un entier positif. Au premier échange, le service le crée ; aux échanges suivants, l'API métier renvoie le même `conversation_id` et attend qu'il reste identique. Les métadonnées supplémentaires du service ne sont pas transmises à l'interface actuelle.

La question et le contexte peuvent chacun aller jusqu'à 4 000 caractères. Le contexte est le brief du projet, mais le service data actuel indique `contexte_utilise: false` et ne l'exploite pas. Les messages et le brief peuvent contenir des données sensibles ou personnelles : convenir des règles de traitement, conservation et suppression.

### Chat structuré — mock local et contrat cible à confirmer

L'équipe technique a ajouté un mock local pour avancer sans attendre le service data. Il construit en interne l'objet suivant : **ce n'est pas encore une requête HTTP envoyée à l'équipe data**, et aucune route data pour ce format n'a été choisie.

Exemple fictif d'entrée construite par l'API métier pour une interaction de chat :

```json
{
  "session_id": "550e8400-e29b-41d4-a716-446655440000",
  "client": {
    "name": "Camille Exemple",
    "company": "Maison Exemple",
    "sector": "agro",
    "role": "marketing"
  },
  "message": "Une pêche fraîche bio pour des ados",
  "trigger": "chat",
  "state": {
    "application": "boisson",
    "saveur": null,
    "emotion": null,
    "cible": null,
    "contraintes": [],
    "ph": null,
    "sliders": { "sucre": 50, "acidite": 50, "floral": 50 },
    "reference": null
  }
}
```

Le mock utilise l'identifiant UUID du projet comme `session_id`. Les valeurs `sector` et `role` sont actuellement les codes enregistrés par l'application, pas leurs libellés. L'application initialise `application` à partir du type de produit et les trois curseurs à 50. Pour un `trigger: "slider"`, le mock reçoit `message: ""` et l'état contient déjà les nouvelles valeurs des curseurs, entiers de 0 à 100.

Exemple de sortie du mock pour le message ci-dessus :

```json
{
  "reply": "J’ai ajouté les éléments reconnus au brief simulé.",
  "patch": {
    "saveur": "peche",
    "emotion": "fraîcheur",
    "cible": "adolescents",
    "contraintes": ["Bio"]
  },
  "references": [],
  "events": [],
  "next_question": null,
  "lead_score": {
    "value": null,
    "tier": null,
    "raison": "Score indisponible en mode simulé."
  }
}
```

Le `patch` contient uniquement les champs modifiés ; s'il inclut `sliders`, le mock renvoie les trois valeurs et l'objet entier remplace les curseurs précédents. `references` et `events` sont toujours vides ; le mock ne calcule aucun score commercial et ne change pas la qualification du projet. Il reconnaît seulement quelques mots et ne comprend pas les négations : ce n'est pas une évaluation du futur modèle.

**À confirmer avec l'équipe data avant l'intégration :**

- la route, la méthode HTTP, l'authentification, les limites, les délais et les erreurs ;
- le format de `session_id`, les valeurs de `sector` et `role`, et les champs client réellement nécessaires : le format envisagé inclut le nom et l'entreprise, contrairement à l'appel `/score` ; leur transmission au futur service doit être autorisée et justifiée ;
- les types, valeurs possibles et unités de chaque champ, notamment `ph`, `match`, `lead_score.value`, `tier`, les valeurs inconnues et les identifiants de références ;
- les règles d'application du `patch`, en particulier la différence entre champ absent et `null`, les listes et les modifications partielles des curseurs ;
- la structure et le sens des références (`id`, `nom`, `match`, `raison`), des événements ordonnés (`bot` : `scan`, `doser` ou `quality`, et `text`) et de `next_question`, ainsi que les cas où ils sont absents ou vides ;
- qui conserve l'état et l'historique, comment une session est reprise, et comment éviter doublons ou divergences après une erreur.

**Travail restant côté technique :** remplacer l'appel local au mock par un appel HTTP au service data, valider et appliquer sa réponse, puis transmettre et afficher les références, événements et éventuel score selon le contrat convenu. Il faudra aussi tester la persistance, la reprise et les erreurs de bout en bout. Le chat réel actuel continue d'utiliser `/ask` ; un changement d'URL seul ne suffit pas.

Dans le mock, le navigateur envoie seulement le message, le type d'interaction et, pour les curseurs, leurs valeurs à notre API ; celle-ci construit l'objet complet et enregistre le résultat. Les données client ne sont pas transmises à un service externe dans ce mode. Le mock est activé uniquement par configuration et interdit lorsque `NODE_ENV=production`.

### Santé et réseau

Le service data expose `GET /health`, qui indique notamment l'état d'Ollama,
des modèles et du catalogue. Un état opérationnel ne garantit ni la qualité des
données ni une réponse fonctionnelle du modèle : tester aussi `/ask` et
`/score`. L'API métier utilise actuellement le même `SCORING_BASE_URL` pour
les deux routes ; deux services distincts demanderaient une adaptation côté
technique.

## 5. Comportement en cas d'échec et sécurité

- Si `/score` échoue ou dépasse 120 secondes, le projet est enregistré `pending`. L'API métier programme jusqu'à deux réévaluations automatiques espacées d'au moins une minute après un échec ; une reprise manuelle du même projet est aussi possible. Une nouvelle soumission du formulaire peut toujours créer un doublon.
- Si `/ask` échoue, l'application affiche une erreur. Comme l'historique existe à la fois dans PostgreSQL et dans SQLite, une réponse perdue ou un échec d'enregistrement peut faire diverger les deux copies. Définir ensemble une stratégie de reprise, d'idempotence et une source de vérité.
- Protéger les communications et les clés, limiter l'accès au service et convenir des durées de conservation, de suppression et des personnes autorisées à accéder aux données. Le jeton projet stocké côté navigateur reste une solution provisoire.
- Ne pas produire de promesse de prix, disponibilité, délai, conformité ou de commande sans source et sans fonctionnalité validées.

## 6. Livrables et critères de réception proposés

- [ ] Code et version du service accessibles à l'équipe technique, avec procédure de démarrage, configuration, authentification et exploitation.
- [ ] Documentation des routes, formats, limites, erreurs et exemples ; compatibilité vérifiée avec les contrats actuels ou changements convenus.
- [ ] Contrat de chat structuré confirmé, avec exemples de requêtes et réponses pour un message, un curseur, une valeur inconnue et une erreur.
- [ ] Jeu de données autorisé et versionné, dictionnaire des champs, sources identifiables, procédure d'ingestion et état de qualité.
- [ ] Tests automatisés des contrats et tests de bout en bout sur le modèle réel, incluant reprise de conversation, base vide, modèle indisponible et délai dépassé.
- [ ] Mesures de latence sur le matériel cible et démonstration que les appels restent sous le délai de l'API métier ; cible utilisateur à convenir.
- [ ] Jeu d'évaluation et résultats pour la pertinence des sources, la fidélité des réponses et les cas sans réponse.
- [ ] Proposition de qualification relue avec le métier, avec exemples attendus, gestion des valeurs inconnues et responsabilité explicite de chaque règle.
- [ ] Documentation des limites, mesures de protection des données et procédure de mise à jour / retour arrière.

## 7. Questions à trancher ensemble

1. Quelles données Givaudan ou Knowde avons-nous réellement le droit d'utiliser, et dans quel environnement ? Les 83 arômes évoqués en présentation sont-ils disponibles, vérifiés et maintenables ?
2. Quelles sont les règles de qualification validées, qui les maintient et qui décide des cas incertains ?
3. Le bot doit-il uniquement aider à rédiger un brief, ou aussi recommander des références ? À quel niveau de preuve et avec quelle validation humaine ?
4. Où le service sera-t-il hébergé, avec quel matériel, quelle authentification, quelle disponibilité et quelle cible de latence ?
5. Quel système est responsable de l'historique des conversations, des suppressions, de la traçabilité et de la reprise après erreur ?
6. Quel périmètre et quelles interfaces sont réellement disponibles pour Pegasus, Atlas et les e-mails ?

## 8. Références techniques

- Application : [`README.md`](../README.md), [`api/src/project.ts`](../api/src/project.ts), [`api/src/projects.ts`](../api/src/projects.ts), [`api/src/scoring.ts`](../api/src/scoring.ts), [`api/src/chat.ts`](../api/src/chat.ts), [`api/src/mockChat.ts`](../api/src/mockChat.ts) et [`web/src/components/ProjectChat.tsx`](../web/src/components/ProjectChat.tsx).
- Service data à partager séparément : documentation et code Python de l'équipe data ; version de référence à convenir.
- Les ADR Ollama et ngrok sont indiqués « En cours », pas comme décisions validées. Voir [`docs/adr/README.md`](adr/README.md).
