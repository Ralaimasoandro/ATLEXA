# Audit technique ALTEXA — 2 décembre 2026

## Périmètre effectivement inspecté
- `altexa-source.tar.gz` : projet initial AMAZONE CITY / Node.js, fichiers `server.js`, `public/`, sauvegarde JSON et fichiers historiques.
- `ALTEXA-corrige.zip` : version `altexa-release/` avec Express, sessions, bcrypt, Helmet, demandes de dépôts/retraits et interface membre/admin.
- `Bienvenue dans ChatGPT` : export HTML de la conversation précédente.

L’archive `ALTEXA-VIP-update(2).zip` mentionnée dans l’export de conversation n’est pas jointe parmi les fichiers actuellement accessibles. Elle n’a donc pas pu être examinée ici.

## État constaté dans la version corrigée
- Inscription et connexion par téléphone/mot de passe.
- Mot de passe membre haché avec bcrypt.
- Dépôts en attente et validation manuelle par l’administration.
- Retraits en attente, réservation des montants en attente et validation manuelle.
- Bonus de premier dépôt de 10 %, stocké dans un solde séparé.
- Parrainage direct et affichage de l’équipe.
- Missions et niveaux VIP purement informatifs.

## Fonctionnalités L1–L10 non présentes dans le code fourni
- Aucun modèle de souscription/activation d’un niveau.
- Aucun compteur de durée de 60 jours.
- Aucune génération des tâches quotidiennes selon le niveau.
- Aucune validation serveur de tâche.
- Aucun calcul de récompense par tâche ni crédit correspondant au solde.
- Aucun historique de paiements de missions.

## Valeurs de récompense retrouvées dans l’export de conversation
- L1 : 1 tâche/jour, total journalier annoncé de 450 Ar.
- L2 : 2 tâches/jour, total journalier annoncé de 750 Ar.
- L3 : 3 tâches/jour, total journalier annoncé de 1 500 Ar.
- Règle confirmée : répartir le total journalier entre les tâches et ajuster la dernière tâche pour que la somme corresponde exactement au total.
- Les montants L4 à L10 ne sont pas visibles dans l’export disponible.
- Les prix d’activation des dix niveaux ne sont pas confirmés par les fichiers actuellement disponibles.

## Correctif de sécurité appliqué dans cette livraison
Les identifiants administrateur de secours codés en dur ont été retirés de `server.js`. Si `ADMIN_PHONE` ou `ADMIN_PASSWORD` n’est pas défini dans `.env`, l’accès administrateur reste fermé (HTTP 503). `.env.example` ne contient plus de numéro ni de mot de passe par défaut.

## Contrôles exécutés
- `node --check server.js` : réussi.
- `node --check public/app.js` : réussi.
- `node --check public/admin.js` : réussi.

Ces contrôles vérifient la syntaxe, pas le fonctionnement complet de l’application ni les paiements en production.

## Données et précautions
- La version corrigée ne contient pas de base membre active ; le README indique une initialisation possible depuis `data/db.backup-20261202.json` lors de la toute première création de `data/db.json`.
- Ne jamais écraser une base `data/db.json` existante lors du déploiement.
- Le stockage JSON et le stockage de session mémoire ne conviennent pas à une exploitation financière multi-utilisateur en production.
- Aucun paiement Mobile Money automatique n’est intégré.

## Pour terminer la fonctionnalité demandée sans inventer de règles
Il faut retrouver le tableau de référence des dix niveaux (prix d’activation et gains journaliers L1 à L10), ainsi que le ZIP de mise à jour VIP s’il contient des écrans ou règles supplémentaires. Le mécanisme exact de validation des tâches doit également être arrêté avant d’activer des crédits monétaires.


## Mise à jour suivant le tableau VIP fourni

La version livrée reprend les 10 lignes du tableau, avec 4 tâches par jour et 60 jours. Le gain par tâche est arrondi à l'entier inférieur ; le total correspond à gain par tâche × 4 × 60. Cela explique L1 (112 × 4 × 60 = 26 880 Ar) et L2 (187 × 4 × 60 = 44 880 Ar). Les minimums dépôt/retrait ont été alignés sur l'affiche : 3 000 Ar / 8 000 Ar.

Cette correction n'implémente pas le moteur d'activation ou de paiement des tâches ; les missions restent informatives.

## Ajout du moteur VIP en mode simulation

- Activation gratuite et sans débit du compte d'un plan L1 à L10.
- Durée simulée : 60 jours.
- Quatre missions de démonstration par jour, conformément à `vip-plans.json`.
- Récompense par mission calculée côté serveur depuis `per_task_gain_ariary` ; le client ne peut pas imposer le montant.
- Une validation par mission et par date locale de Madagascar (`Indian/Antananarivo`).
- Historique des validations et récompenses stocké séparément du solde membre.
- Les récompenses portent `mode: simulation` et `withdrawable: false` ; elles ne sont jamais ajoutées au solde utilisable pour les retraits.

Les missions actuelles sont des validations de démonstration, sans preuve externe d'une activité réelle. Le moteur n'est pas un système de paiement. Les crédits ne sont ni des ariary disponibles, ni des revenus garantis. Le stockage JSON reste réservé aux essais et n'est pas adapté à une exploitation financière multi-utilisateur.

Contrôles supplémentaires : `node --check server.js`, `node --check public/app.js` et vérification arithmétique des dix totaux du fichier `vip-plans.json` réussis. Le test HTTP complet n'a pas pu être exécuté dans cet environnement car l'installation des dépendances a expiré.
