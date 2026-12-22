# Relevés cuisine

Web app installable sur iPhone pour remplir le tableau journalier de la cuisine
(températures, huile de friteuse, cuisson basse température, remise en température,
congélateur) et l'envoyer en **PDF dans Google Drive**, sans App Store, sans compte
développeur Apple et sans connexion Google sur le téléphone.

```
iPhone (web app)  ──JSON──▶  Google Apps Script (compte du restaurateur)  ──▶  Drive : Relevés cuisine/2026-11/Relevé 2026-11-07.pdf
```

- Le formulaire est sauvegardé à chaque frappe : rien n'est perdu si l'app est fermée.
- Sans réseau, le relevé est mis en attente et part tout seul au retour du réseau
  (ou à la prochaine ouverture de l'app).
- Renvoyer le même jour remplace le PDF du jour.
- Le jour suivant reprend automatiquement les dates d'huile et les produits encore au congélateur.

## Installation (une seule fois)

### 1. Le script Google (sur le compte Google du restaurateur)

1. Aller sur <https://script.google.com> → **Nouveau projet**, le nommer « Relevés cuisine ».
2. Remplacer le contenu de `Code.gs` par celui de [`apps-script/Code.gs`](apps-script/Code.gs).
3. **Paramètres du projet** (roue dentée) → cocher « Afficher le fichier manifeste appsscript.json »,
   puis remplacer son contenu par [`apps-script/appsscript.json`](apps-script/appsscript.json).
4. Dans l'éditeur, choisir la fonction **`setup`** → **Exécuter**.
   Google demande l'autorisation d'accéder au Drive : comme c'est un script perso,
   il affiche « Google n'a pas validé cette application » → **Paramètres avancés** → **Accéder à Relevés cuisine**.
5. Dans le **Journal d'exécution**, noter le **code secret** affiché. Le dossier « Relevés cuisine » est créé dans le Drive.
6. **Déployer** → **Nouveau déploiement** → type **Application Web** :
   - Exécuter en tant que : **Moi**
   - Qui a accès : **Tout le monde**
   Copier l'**URL de l'application Web** (elle finit par `/exec`).

> Pour mettre à jour le script plus tard sans changer d'URL : **Déployer** → **Gérer les déploiements** →
> crayon → Version : **Nouvelle version**.

### 2. Héberger la web app (gratuit, fichiers statiques)

**GitHub Pages** (le workflow [`.github/workflows/deploy.yml`](.github/workflows/deploy.yml) est fourni) :
pousser sur `main`, puis dans le dépôt GitHub **Settings → Pages → Source : GitHub Actions**.
L'app est servie sur `https://<utilisateur>.github.io/<nom-du-depot>/`.
GitHub Pages gratuit demande un dépôt public : aucune donnée ni secret n'est dans le code, seulement le formulaire.

Alternative : `npm run build` puis glisser le dossier `dist/` sur Netlify Drop ou Cloudflare Pages.

### 3. Sur l'iPhone

1. Ouvrir l'adresse de l'app dans **Safari** → bouton **Partager** → **Sur l'écran d'accueil**.
2. Ouvrir l'app depuis l'icône → **⚙︎** → coller l'URL du script et le code secret → **Enregistrer**.

Les réglages doivent être saisis **dans l'app ouverte depuis l'écran d'accueil**
(iOS sépare son stockage de celui de Safari).

## Sécurité

- Le code secret est la seule protection de l'URL du script : ne pas le partager.
  Pour le changer : dans l'éditeur Apps Script, **Paramètres du projet → Propriétés du script**,
  modifier `TOKEN`, puis le ressaisir dans l'app.
- Le script n'accepte que des champs connus, de taille limitée, et échappe tout le texte avant de générer le PDF.

## Développement

```bash
npm install
```

```bash
npm run dev
```

```bash
npm test
```

```bash
npm run build
```

- Le contenu du tableau (appareils, colonnes) est défini dans [`src/config.ts`](src/config.ts) :
  le formulaire, l'envoi et le PDF suivent automatiquement.
- La mise en page du PDF est dans `buildHtml_` de [`apps-script/Code.gs`](apps-script/Code.gs).
- `npm run icons` régénère les icônes (Python + Pillow).
