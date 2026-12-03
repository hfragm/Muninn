# Extension Muninn (Chrome, Edge, Brave, Firefox)

Enregistre la page ouverte, une image ou un lien dans ton serveur Muninn — y
compris sur les sites que le serveur ne peut pas lire (boutiques derrière
Cloudflare : La Redoute, Savage X Fenty…), puisque c'est ton navigateur qui
lit la page et télécharge les images.

- **Bouton de la barre d'outils** (ou **Alt+Maj+M**) : un panneau avec le titre,
  les médias de la page à cocher (une plume par média), tags, collections,
  listes, « Déjà dans ta collection », Enregistrer. Les **vidéos** de la page
  (og:video, chaque `<video>` tel que le navigateur le lit) y figurent avec un
  badge ▶ ; en cocher une crée une plume vidéo : l'extension envoie
  l'**adresse** du fichier et c'est le serveur qui le copie (2 Go au plus, comme
  un lien direct vers une vidéo), jamais les octets de la vidéo. L'affiche est
  celle de la page, sinon une image de la vidéo lue sur la page quand le site
  l'autorise (vidéo du même site ou servie avec CORS) ; sinon la plume vidéo
  n'a pas d'affiche. Ne sont pas proposés : les lecteurs alimentés par script
  (source `blob:` — YouTube, la plupart des sites de streaming), les flux
  HLS/DASH (`.m3u8`, `.mpd`) et les lecteurs embarqués (iframes) : il n'y a
  pas de fichier à copier derrière.
- **Clic droit sur une image** : « Enregistrer l'image dans Muninn », directement,
  avec la page comme lien et titre. Une notification confirme.
- **Clic droit sur la page** : « Enregistrer la page dans Muninn » (avec son image
  principale) ; **sur un lien** : « Enregistrer le lien dans Muninn ».

Un seul code pour tous les navigateurs, en JavaScript simple, sans dépendance
ni étape de construction ; seul le manifeste diffère pour Firefox (voir plus bas).

## Installer pour tester (mode développeur)

D'abord, dans Muninn : **Réglages → Enregistrer depuis le navigateur** donne
l'adresse exacte du serveur à indiquer.

### Chrome, Edge, Brave

1. Ouvre `chrome://extensions` (`edge://extensions`, `brave://extensions`).
2. Active le **Mode développeur** (en haut à droite).
3. **Charger l'extension non empaquetée** → choisis le dossier `extension/` de ce dépôt.
4. La page d'options s'ouvre : adresse du serveur, e-mail, mot de passe →
   **Se connecter**.
5. Épingle l'icône Muninn dans la barre d'outils (icône puzzle → épingle).

Après une modification du code : bouton ↻ de l'extension dans `chrome://extensions`.

### Firefox (128 ou plus récent)

1. Dans le dossier du dépôt : `npm run extension:zip`.
2. Ouvre `about:debugging#/runtime/this-firefox`.
3. **Charger un module complémentaire temporaire…** → choisis
   `extension/dist/muninn-firefox-<version>.zip` (ou le fichier
   `extension/dist/firefox/manifest.json`).
4. Ouvre les options (`about:addons` → Muninn → Options) et connecte-toi.

Un module temporaire disparaît quand Firefox se ferme ; c'est la règle de
Firefox pour une extension non signée.

## Ce que l'extension demande, et pourquoi

| Permission | Pourquoi |
|---|---|
| `activeTab` + `scripting` | Lire la page **seulement** quand tu cliques sur le bouton, le raccourci ou le menu : aucun script n'est injecté ailleurs, ni en permanence. |
| `contextMenus` | Les trois entrées du clic droit. |
| `notifications` | Confirmer un enregistrement fait depuis le clic droit. |
| `storage` | L'adresse du serveur, le jeton de connexion et ton nom. **Jamais le mot de passe** : il est envoyé une fois à `/api/mobile/token` puis oublié. |
| `<all_urls>` **optionnelle** | Demandée seulement si tu coches « Télécharger les images depuis le navigateur sur tous les sites » dans les options. Elle permet de récupérer une image hébergée sur un autre domaine que la page (le CDN d'une boutique) avec tes cookies, quand le serveur, lui, se fait refuser. Sans elle, l'extension télécharge l'image quand le site l'autorise (même domaine que la page, ou en-têtes CORS) et, sinon, envoie seulement l'adresse : le serveur essaie, et garde l'adresse distante s'il échoue. |

Aucune permission sur l'adresse de ton serveur n'est nécessaire : Muninn répond
aux appels de l'extension avec des en-têtes CORS (pour les origines
`chrome-extension://` et `moz-extension://` uniquement, authentifiées par le
jeton, jamais par un cookie).

### Le raccourci

**Alt+Maj+M** : Alt+M seul est souvent déjà pris (menus de certaines pages,
lecteurs d'écran, gestionnaires de fenêtres). Pour le changer :
`chrome://extensions/shortcuts`, ou dans Firefox `about:addons` → roue dentée →
**Gérer les raccourcis**. Si le navigateur trouve le raccourci déjà utilisé à
l'installation, il le laisse vide : définis-le là.

## Fabriquer les paquets

```bash
npm run extension:zip
```

produit, dans `extension/dist/` (ignoré par git) :

- `muninn-chrome-<version>.zip` — Chrome Web Store, Edge Add-ons ;
- `muninn-firefox-<version>.zip` — addons.mozilla.org ;
- `firefox/` — le même, décompressé, pour `about:debugging`.

Le script (`scripts/extension-zip.mjs`) n'a pas de dépendance. Pour Firefox il
remplace le service worker par `background.scripts` (Firefox exécute le fond de
l'extension comme une page d'événements), ajoute l'identifiant
`capture@muninn.extension` et la version minimale.

## Publication (plus tard)

- **Chrome Web Store, non répertorié** : compte développeur (frais uniques),
  téléverser `muninn-chrome-<version>.zip`, visibilité **Non répertorié** :
  installable par lien, absent des recherches. Il faudra une politique de
  confidentialité (les données vont uniquement vers le serveur que la personne
  configure) et justifier `activeTab`, `scripting` et `<all_urls>` optionnelle.
  Edge Add-ons accepte le même paquet.
- **addons.mozilla.org, non répertorié** (« On your own ») : téléverser
  `muninn-firefox-<version>.zip` ; Mozilla le signe et rend un `.xpi`
  installable de façon permanente. `web-ext lint` signale qu'il faudra déclarer
  `browser_specific_settings.gecko.data_collection_permissions` : à choisir au
  moment de publier (l'extension envoie le contenu des pages choisies au
  serveur Muninn de la personne, à personne d'autre).
- Penser à monter `version` dans `manifest.json` à chaque envoi.

## Fichiers

- `manifest.json` — manifeste Chrome (Manifest V3), utilisé tel quel en mode développeur.
- `background.js` — menus du clic droit, enregistrement direct, notifications.
- `popup.html` / `popup.js` — le panneau.
- `options.html` / `options.js` — serveur, connexion, autorisation optionnelle.
- `lib/api.js` — réglages, appels au serveur, envoi des images (octets ou adresse).
- `lib/read-page.js` — lecture de la page (même logique que le bouton « + Muninn » du site).
- `icons/` — tirées de l’icône de l’app (`mobile/assets/icon.png`).
