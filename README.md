# Relevés cuisine

Web app installable sur iPhone pour remplir le tableau journalier de la cuisine
(températures, huile de friteuse, cuisson basse température, remise en température,
congélateur) et l'envoyer en **PDF sur kDrive (Infomaniak)**, sans App Store, sans compte
développeur Apple et sans aucune connexion sur le téléphone.

```
iPhone (web app)  ──JSON──▶  Google Apps Script (relais gratuit, fabrique le PDF)  ──API Infomaniak──▶  kDrive
                                                     CUISINE/TABLEAU DE BORD/2026/DÉCEMBRE/05.pdf
```

- Le formulaire est sauvegardé à chaque frappe : rien n'est perdu si l'app est fermée.
- Sans réseau, le relevé est mis en attente et part tout seul au retour du réseau
  (ou à la prochaine ouverture de l'app).
- Un fichier par jour, nommé avec le numéro du jour (`05.pdf`) dans `<année>/<MOIS>/`.
  Les dossiers d'année et de mois sont créés au besoin ; renvoyer le même jour remplace le PDF.
- Le jour suivant reprend automatiquement les dates d'huile et les produits encore au congélateur.

## Installation (une seule fois)

### 1. Préparer l'accès kDrive (compte Infomaniak du restaurateur)

1. **Numéro du kDrive** : ouvrir kDrive dans un navigateur, c'est le nombre qui suit `/drive/`
   dans la barre d'adresse (par exemple `…/drive/123456/…` → `123456`).
2. **Jeton d'API** : dans le Manager Infomaniak, page
   [Jetons d'API](https://manager.infomaniak.com/v3/ng/accounts/token/list) → créer un jeton nommé
   « Relevés cuisine » avec la portée **drive**. Le copier tout de suite (il n'est affiché qu'une fois).
   Il se révoque depuis la même page.
3. **Dossier de base** : par défaut `CUISINE/TABLEAU DE BORD` à la racine du kDrive.
   Pas besoin de deviner : `setup` vérifie qu'il existe et, sinon, affiche les dossiers qu'il voit
   à cet endroit pour corriger `KDRIVE_DOSSIER` (par exemple `Common documents/CUISINE/TABLEAU DE BORD`).
   Les dossiers d'année et de mois sont créés automatiquement à l'envoi.

### 2. Le script Google (relais gratuit, n'importe quel compte Google)

Le script ne stocke rien dans Google Drive : il fabrique le PDF et l'envoie sur kDrive.

1. Aller sur <https://script.google.com> → **Nouveau projet**, le nommer « Relevés cuisine ».
2. Remplacer le contenu de `Code.gs` par celui de [`apps-script/Code.gs`](apps-script/Code.gs).
3. **Paramètres du projet** (roue dentée) → cocher « Afficher le fichier manifeste appsscript.json »,
   puis remplacer son contenu par [`apps-script/appsscript.json`](apps-script/appsscript.json).
4. Toujours dans **Paramètres du projet** → **Propriétés du script** → ajouter :

   | Propriété | Valeur |
   |---|---|
   | `KDRIVE_ID` | le numéro du kDrive |
   | `KDRIVE_TOKEN` | le jeton d'API Infomaniak (portée drive) |
   | `KDRIVE_DOSSIER` | facultatif, `CUISINE/TABLEAU DE BORD` par défaut |

5. Dans l'éditeur, choisir la fonction **`setup`** dans le menu à côté de « Débogage » → **Exécuter**.
   Google demande l'autorisation de se connecter à un service externe : comme c'est un script perso,
   il affiche « Google n'a pas validé cette application » → **Paramètres avancés** → **Accéder à Relevés cuisine**.
6. Dans le **Journal d'exécution** :
   - noter le **code secret** ;
   - vérifier la ligne **« kDrive OK »**. Sinon le message dit quoi corriger
     (propriété manquante, jeton refusé, dossier introuvable avec la liste des dossiers vus) :
     corriger puis relancer `setup`. `setup` ne fait que lire le kDrive, il ne crée rien.
7. **Déployer** → **Nouveau déploiement** → type **Application Web** :
   - Exécuter en tant que : **Moi**
   - Qui a accès : **Tout le monde**
   Copier l'**URL de l'application Web** (elle finit par `/exec`).

> Pour mettre à jour le script plus tard sans changer d'URL : **Déployer** → **Gérer les déploiements** →
> crayon → Version : **Nouvelle version**. Les propriétés du script sont conservées.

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
- Le jeton kDrive reste dans les propriétés du script, jamais dans le code ni sur le téléphone.
  En cas de doute, le révoquer dans le Manager Infomaniak et en créer un nouveau.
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
