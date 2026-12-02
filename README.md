# ALTEXA — application Node.js pour Termux

Cette version utilise **Node.js + Express**. Le dossier `public/` contient le site servi par `server.js`. Les anciens fichiers Python/Flask et les anciens modèles `templates/` ne sont pas utilisés par cette application Node.js. Ne démarrez pas `app.py` en parallèle.

## Installation / mise à jour dans Termux

Depuis le dossier du projet :

```bash
cd ~/projects/altexa
cp -n .env.example .env
nano .env
npm install
npm start
```

Dans `.env`, définissez une vraie valeur `SESSION_SECRET` longue et aléatoire, `ADMIN_PHONE` et `ADMIN_PASSWORD`. Pour générer un secret :

```bash
node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"
```

Ouvrir `http://127.0.0.1:3000/`. Administration : `http://127.0.0.1:3000/admin.html`.

## Données

Les données sont stockées dans `data/db.json`. Avant toute mise à jour, faites une copie de ce fichier. Le serveur crée le fichier s'il est absent et peut initialiser les données depuis `data/db.backup-20261202.json` uniquement lors de la première création de `db.json`. Il ne remplace jamais une base existante au démarrage.

Sauvegarde manuelle :

```bash
cp data/db.json data/db.json.backup
```

## Fonctionnement actuel

- Inscription et connexion par téléphone et mot de passe (hachage bcrypt).
- Session membre et session administrateur séparées, avec renouvellement de session à la connexion.
- Dépôts en attente jusqu'à vérification manuelle par l'administrateur. Référence de dépôt non réutilisable pour le même compte.
- Retraits en attente. Les retraits en attente sont réservés dans le calcul du solde disponible afin d'éviter les demandes cumulées excessives.
- Bonus promotionnel unique de 10 % après validation du premier dépôt ; stocké dans un solde distinct non retirable dans cette version.
- Parrainage direct et affichage de l'équipe. Aucune commission multiniveau ni aucun revenu automatique n'est simulé.
- Espace VIP en mode simulation : activation gratuite d’un niveau L1–L10, quatre missions de démonstration par jour et historique de récompenses fictives séparé du solde réel.

## Important avant toute utilisation réelle

Cette application reste un prototype local. Elle n'intègre aucun paiement automatique MVola, Orange Money ou Airtel Money. Un administrateur doit vérifier les transferts réellement reçus avant de valider une demande. Ne demandez jamais de PIN ni de code secret Mobile Money.

Les identifiants administrateur par défaut ont été supprimés : si `ADMIN_PHONE` ou `ADMIN_PASSWORD` manque, la connexion admin renvoie une erreur 503 et reste fermée. Le fichier `.env.example` ne contient aucun mot de passe par défaut.

Pour une mise en ligne réelle, il faut notamment HTTPS, une base de données transactionnelle (SQLite/PostgreSQL plutôt que le fichier JSON), un magasin de sessions durable, une revue de sécurité, une politique de sauvegarde, un journal d'audit et une validation juridique/comptable des opérations. En production, configurez `NODE_ENV=production`, `SESSION_SECRET` (32 caractères minimum), `ADMIN_PHONE` et `ADMIN_PASSWORD`. Le cookie de session devient alors `Secure` : HTTPS est obligatoire.


## Mise à jour des plans VIP (tableau de référence)

- Les 10 plans L1 à L10 sont affichés dans l'espace VIP.
- Minimum de dépôt : 3 000 Ar (contrôle serveur et formulaire).
- Minimum de retrait : 8 000 Ar (contrôle serveur et formulaire).
- La table de référence est conservée dans `vip-plans.json`.
- Hypothèse de calcul explicitée : 4 tâches par jour pendant 60 jours ; gain par tâche arrondi à l'entier inférieur ; total = gain par tâche × 4 × 60.
- L1 et L2 ont donc un total de tâches quotidien effectif de 448 Ar et 748 Ar, légèrement inférieur au gain journalier de référence affiché (450 Ar et 750 Ar).

**Important :** les récompenses affichées sont des simulations de test et ne constituent pas des revenus réels ou garantis.


## Moteur VIP — mode simulation

La version comprend maintenant un moteur de démonstration VIP :
- activation gratuite d'un plan L1 à L10 (aucun débit du solde membre) ;
- durée de 60 jours ;
- quatre missions de démonstration par jour ;
- récompense calculée avec `per_task_gain_ariary` du fichier `vip-plans.json` ;
- une seule validation par mission et par jour ;
- historique séparé des récompenses de simulation ;
- aucune récompense de simulation n'est ajoutée au solde retirable.

Les missions actuelles sont des interactions de démonstration (lecture/consultation) et ne prouvent pas une activité commerciale réelle. Le système ne doit pas être présenté comme un revenu garanti ni converti en paiements réels sans tâches vérifiables, financement documenté, contrôles antifraude et validation juridique. La base JSON convient uniquement aux essais locaux, pas à une exploitation financière en production.

Les nouvelles propriétés de base sont `vipSubscriptions`, `vipTaskCompletions` et `vipSimulationRewards`. Elles sont ajoutées automatiquement sans supprimer les tableaux de données existants.
