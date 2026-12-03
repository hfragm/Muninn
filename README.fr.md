<p align="center">
  <img src="mobile/assets/icon.png" alt="" width="140" height="140">
</p>

<h1 align="center">Muninn</h1>

<p align="center">
  <strong>Un gestionnaire de marque-pages auto-hébergé, pensé pour la mémoire plutôt que pour l'accumulation.</strong><br>
  Site web, application Android et extension de navigateur, sur un serveur à toi.
</p>

<p align="center">
  <a href="README.md">English</a> ·
  <a href="docs/self-hosting.md">Auto-hébergement</a> ·
  <a href="docs/concepts.md">Concepts</a> ·
  <a href="https://github.com/hfragm/Muninn/releases/latest">Application Android</a> ·
  <a href="LICENSE">PolyForm Shield 1.0.0</a>
</p>

---

Odin avait deux corbeaux. Huginn portait la pensée ; Muninn portait la
*mémoire*. Tout le projet tient dans cette idée.

La plupart des outils de marque-pages sont faits pour découvrir ou pour
stocker, et tous deux poussent à accumuler. Muninn part du principe que tu as
déjà trop enregistré : il garde ce qui compte et t'aide à jeter le reste.

<p align="center">
  <img src="public/vitrine/02-accueil.png" alt="La grille d'accueil et le spectre des couleurs" width="200">
  <img src="public/vitrine/03-collections.png" alt="Les collections" width="200">
  <img src="public/vitrine/04-plume.png" alt="Une plume" width="200">
  <img src="public/vitrine/07-plus.png" alt="Réglages et outils" width="200">
</p>

> La documentation technique (guides d'installation, référence) est en
> anglais, pour être lisible du plus grand nombre ; l'interface de Muninn est
> en français.

## Fonctionnalités

- **Tes images survivent.** Les images d'aperçu et les icônes de sites sont
  téléchargées et gardées sur ton serveur ou dans ton propre bucket S3. Le
  site d'origine peut disparaître ou bloquer le hotlinking : ta grille
  s'affiche toujours.
- **Naviguer par couleur.** Chaque image reçoit une couleur dominante et une
  empreinte perceptuelle : fais glisser le spectre pour filtrer par teinte, ou
  ouvre une plume pour voir ce qui lui ressemble, sans modèle ni API externe.
- **Une archive des pages qui dit ce qui a changé** (optionnelle) : chaque
  capture est comparée à la précédente.
- **Lentilles** : des contextes d'affichage nommés, qui peuvent s'activer
  selon un horaire (NSFW coupé aux heures de bureau, appliqué côté serveur).
- **Élagage** : cinq plumes enregistrées il y a plus d'un mois et jamais
  ouvertes ; garder, reporter ou supprimer.
- **Statistiques en carotte**, **fils de provenance**, **mur** d'ambiance
  pour une tablette ou une télé.
- **Un filtre NSFW qui cache vraiment**, dans la requête SQL, partout, sur
  tous les appareils.
- **Listes** (à acheter, à cuisiner, à visiter…), **tags**, **collections**,
  recherche, graphe, « ce jour-là ».
- **Un compte ou plusieurs** : serveur personnel par défaut, ou ouvert à la
  famille et aux amis, avec partages, amis, signalements et modération.
- **Clients** : application Android (lecture hors ligne, partage depuis
  n'importe quelle app, widget, mode panique) et extension pour Chrome, Edge,
  Brave et Firefox, plus un bookmarklet.

Auto-hébergé, Muninn n'a ni offre, ni quota, ni paiement : tout est inclus.

## Démarrage rapide

Avec Docker et Docker Compose, deux fichiers et rien à compiler : Muninn est
publié en image prête à l'emploi, `ghcr.io/hfragm/muninn`, pour x86-64 et
ARM64 (Raspberry Pi, NAS ARM).

```bash
mkdir muninn && cd muninn
curl -fsSLO https://raw.githubusercontent.com/hfragm/Muninn/main/docker-compose.yml
curl -fsSL -o .env https://raw.githubusercontent.com/hfragm/Muninn/main/.env.docker.example
nano .env                      # renseigner POSTGRES_PASSWORD, AUTH_SECRET, MUNINN_EMAIL, MUNINN_PASSWORD
docker compose up -d
```

Ouvre <http://localhost:3000> et connecte-toi avec `MUNINN_EMAIL` et
`MUNINN_PASSWORD`. Le schéma de la base est créé automatiquement.

Mise à jour : `docker compose pull && docker compose up -d`. Pour rester sur
une version, mets `MUNINN_VERSION=0.5.6` dans `.env`. Pour faire tourner une
version modifiée, [construis l'image toi-même](docs/install/docker-linux.md#building-the-image-yourself).

Tu obtiens Muninn et PostgreSQL 16 avec des volumes persistants. Pour le
mettre sur Internet en HTTPS, suis un guide (en anglais) :

| Où | Guide |
|---|---|
| Serveur Linux avec Docker Compose + HTTPS (Caddy, nginx, Traefik) | [docs/install/docker-linux.md](docs/install/docker-linux.md) |
| Sans Docker (Node.js 22, PostgreSQL, systemd) | [docs/install/manual.md](docs/install/manual.md) |
| Dokploy · Coolify | [dokploy.md](docs/install/dokploy.md) · [coolify.md](docs/install/coolify.md) |
| Synology · Unraid | [docs/install/nas.md](docs/install/nas.md) |
| Raspberry Pi et ARM64 | [docs/install/raspberry-pi.md](docs/install/raspberry-pi.md) |
| macOS · Windows (Docker Desktop) | [docs/install/desktop.md](docs/install/desktop.md) |

Ensuite : [sauvegardes](docs/self-hosting.md#backups),
[mises à jour](docs/self-hosting.md#updates) et la
[référence des réglages](docs/configuration.md).

## Application et extension

- **Android** : télécharge l'APK depuis la
  [dernière version publiée](https://github.com/hfragm/Muninn/releases/latest),
  puis indique l'adresse de ton serveur à l'écran de connexion. Code et
  compilation : [mobile/](mobile/README.md).
- **Extension de navigateur** : charge [`extension/`](extension/README.md)
  en mode développeur et indique l'adresse de ton serveur dans ses options.

Voir [connecter les clients](docs/self-hosting.md#phone-app-and-browser-extension).

## Contribuer

Les tickets et les pull requests sont bienvenus. [CONTRIBUTING.md](CONTRIBUTING.md)
explique comment installer l'environnement de développement et ce qu'on
attend d'une modification ; merci de respecter le
[code de conduite](CODE_OF_CONDUCT.md).

## Sécurité

Signale une faille en privé, pas dans un ticket public : voir
[SECURITY.md](SECURITY.md).

## Service hébergé

Si tu préfères ne pas gérer de serveur, une instance hébergée est exploitée
sur [muninn.asgard-ht.eu](https://muninn.asgard-ht.eu) par Helptech
Informatique. Ses conditions et sa facturation ne concernent que ce service,
jamais une instance que tu installes toi-même.

## Licence

Le code de Muninn est **disponible** sous la **[licence PolyForm Shield 1.0.0](LICENSE)**
(texte officiel en anglais). Les composants tiers et leurs licences sont
listés dans [NOTICE.md](NOTICE.md).

En résumé (seul le texte de la licence fait foi) :

- **Tu peux** utiliser Muninn, l'auto-héberger pour toi, ta famille, ton
  association ou ton entreprise, lire et modifier son code, et le partager
  avec la licence.
- **Tu ne peux pas** t'en servir pour proposer un produit **concurrent** de
  Muninn ou du service hébergé qui l'utilise : vendre Muninn, vendre ou louer
  de l'hébergement de Muninn, ou proposer un service équivalent, payant ou
  gratuit.

Les versions publiées auparavant sous AGPL-3.0 restent sous cette licence pour
qui les a obtenues ; la présente licence s'applique à partir de la 0.5.6.
Pour tout autre usage : support@helptech-info.fr.
