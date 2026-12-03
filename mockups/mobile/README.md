# Muninn mobile — mockup

`index.html` est un mockup **statique** de l'app téléphone, tracé sur le design
web : tokens de `app/globals.css`, police Archivo Black, bande spectrale de
`components/ColorFilter.tsx`, icônes Lucide. Ouvrir le fichier directement dans
un navigateur depuis ce dossier (il charge les logos depuis `../../public`).

Écrans : connexion, accueil, filtre couleur, fiche bookmark, ajout depuis le
partage du téléphone, élagage, discover, « Plus », deux écrans en sombre, et le
mode panique (geste, résultat, réglage).

## Refonte « Clear »

La section « Refonte Clear » en bas de `index.html` montre les planches de la
refonte graphique, exportées en PNG dans `clear/` (charte, connexion, accueil,
collections, fiche d'une plume, listes, choix de l'icône, Plus), suivies de
captures de l'app implémentée sur l'émulateur Android.

## Principe retenu pour la suite

- **Une seule base.** L'app ne parle jamais à Postgres. Elle appelle les mêmes
  routes `/api/*` que le site, sur le même serveur. Web et téléphone voient donc
  exactement les mêmes données.
- **Ce qui manque côté serveur.** L'auth actuelle est un cookie de session
  NextAuth (JWT). Une app native a besoin d'un jeton porteur
  (`Authorization: Bearer …`) accepté par `proxy.ts` et les routes API, à
  côté du cookie pour le web.
- **Navigation.** La sidebar devient une barre d'onglets (Accueil, Discover,
  Ajouter, Élagage, Plus) ; les autres pages passent sous « Plus ».

## Mode panique

Trois taps rapides sur l'onglet Élagage (bouton et nombre de taps réglables)
remettent le filtre NSFW sur « masqué », vident recherche et filtres et
reviennent à l'accueil. Ni toast ni message : seulement une vibration.

- Le masquage est appliqué **localement d'abord**, sans attendre le réseau, puis
  écrit dans `settings.nsfwEnabled`. Comme ce réglage est en base, le web est
  masqué aussi.
- Il passe par-dessus une lentille programmée qui force l'affichage
  (`nsfwLockedBy` en mode `show`).
- Réafficher le NSFW demande Face ID / empreinte.
