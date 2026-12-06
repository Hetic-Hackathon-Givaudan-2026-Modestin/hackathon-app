# Rétrospective — IA

**Auteur :** Modestin HOUNGA

## L'IA dans le produit

Je n'ai pas construit moi-même le RAG de l'équipe data et je ne peux pas
expliquer ses choix internes à leur place. J'ai travaillé sur l'intégration
et la communication avec leur service. J'ai retenu qu'obtenir des réponses
utiles n'allait pas de soi : au début, l'IA avait tendance à s'éparpiller.
Pour avancer sans bloquer la démonstration, nous avons aussi prévu un mode
simulé. Dans le code actuel, il reconnaît des termes, quelques variantes et
certaines fautes de frappe, j'ai essayé de mettre en plaace le calcul de similarité qui reconnait des thèemes qui se rejoingent pour le même résultat; il ne comprend pas toutes les formulations.
Ce n'est ni le RAG ni un cache sémantique. Le catalogue peut lui aussi être
fictif. Il faut présenter ces limites, et vérifier les modes réellement
activés, plutôt que laisser croire à une IA connectée dans tous les cas.

## L'IA pour coder

J'ai utilisé Copilot en essayant de formuler des demandes aussi claires que
possible. Avant de développer, nous avions déjà des instructions de projet
et des ADR pour guider les changements. Je demandais aussi des tests unitaires
et d'intégration lors de l'ajout de fonctionnalités.
Par exemple, quand la sélection manuelle a été ajoutée au studio, j'ai
signalé que le sensoriel et les robots ne réagissaient pas encore aux choix,
et qu'il manquait une précision facultative. Ce retour a conduit à une
[évolution du parcours le 2 décembre](https://github.com/Hetic-Hackathon-Givaudan-2026-Modestin/hackathon-app/commit/87d2afb).
Le besoin venait de l'observation du produit; l'outil ne remplaçait pas
cette vérification.

Je me suis davantage attardé sur les vérifications côté API que sur les
erreurs côté front. Je n'ai pas d'erreur précise de l'assistant à documenter
ici; cela ne prouve pas que toutes ses propositions étaient correctes. Juste que si on prend le temps qui nous était donné, qe j'était le seul dev et que le besoin des products changeait rapidement, j'avais pas vraiment le temps de me pronger dans le code
La compilation et les tests aident, mais ne remplacent ni une relecture ni
un essai du parcours.

## Ce que je ferais autrement

Je garderais l'assistant pour accélérer une tâche bien définie, mais je
prendrais davantage de temps pour comprendre et relire le résultat. Avant
une fusion, je vérifierais le comportement demandé, les tests et les données
transmises aux services. J'ajouterais aussi des essais du front, notamment
les erreurs et le parcours sur mobile.
Pour l'IA du produit, je demanderais à l'équipe data d'expliquer les
sources, les limites et la façon d'évaluer ses réponses avant de promettre
un comportement au jury ou à un client. Je ne mettrais pas de secrets ni
de données client dans les prompts.
