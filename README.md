<div align="center">
  <img src="docs/logo.svg" width="84" height="84" alt="" />
  <h1>Livebox Pulse</h1>
  <p><strong>Le pouls de ta Livebox, en direct.</strong></p>
  <p>L’interface moderne, rapide et en temps réel que la Livebox d’Orange n’a jamais eue :<br/>trafic en direct, carte complète du réseau, appareils, Wi-Fi, redirections de ports, téléphone, diagnostic fibre et sauvegarde complète de la configuration.</p>

  <p>
    <img alt="Next.js 16" src="https://img.shields.io/badge/Next.js-16-000?logo=nextdotjs&logoColor=white" />
    <img alt="React 19" src="https://img.shields.io/badge/React-19-149eca?logo=react&logoColor=white" />
    <img alt="UI SDK" src="https://img.shields.io/badge/UI%20SDK-vercel--labs%2Fui-000?logo=vercel&logoColor=white" />
    <img alt="TypeScript" src="https://img.shields.io/badge/TypeScript-strict-3178c6?logo=typescript&logoColor=white" />
    <img alt="Licence MIT" src="https://img.shields.io/badge/licence-MIT-22c55e" />
  </p>

  <img src="docs/overview.png" alt="Vue d’ensemble : débit Internet en direct, état des services et de la Livebox" width="100%" />
</div>

<br/>

Livebox Pulse tourne chez toi, sur ton réseau, et parle directement à la Livebox. Il n’y a ni cloud ni compte à créer : on se connecte avec le mot de passe administrateur de la box, comme sur `192.168.1.1`, mais on arrive sur une vraie app.

Les appels à la Livebox reprennent ceux de [LiveboxMonitor](https://github.com/p-dor/LiveboxMonitor), réécrits en TypeScript. L’interface est construite entièrement avec [UI SDK](https://github.com/vercel-labs/ui) de Vercel Labs, sans autre bibliothèque de composants. Les graphes sont dessinés en SVG, sans bibliothèque de graphiques.

## Ce que ça fait

### Carte du réseau

Tout le réseau en arbre dépliable, tel que la Livebox le voit : chaque port Ethernet, chaque bande Wi-Fi, les **CPL** (et le lien CPL entre eux), les **répéteurs** avec leurs propres bandes Wi-Fi, puis chaque appareil.

- Les liens sont différenciés : fibre, Ethernet, Wi-Fi en pointillés, CPL en points. Ils s’animent quand du trafic passe.
- On déplie et replie chaque branche, et l’app s’en souvient.
- On peut zoomer et se déplacer à la souris.
- Une recherche ouvre le chemin jusqu’à n’importe quel appareil.
- Une vue liste, accessible au clavier, prend le relais sur mobile.

<img src="docs/map.png" alt="Carte du réseau : Livebox, ports, bandes Wi-Fi, chaîne CPL vers un répéteur et ses appareils" width="100%" />

### Appareils

- Recherche par nom, IP, MAC ou fabricant, avec filtres et tri.
- Qualité du signal Wi-Fi, débit en direct et historique sur 6 h, 24 h ou 3 jours.
- Depuis la liste ou la fiche de l’appareil, en un clic :
  - **couper ou rétablir Internet** ;
  - **fixer l’adresse IP** (avec détection des conflits) ;
  - réveiller l’appareil à distance (Wake-on-LAN) ;
  - l’oublier.
- **Nom et icône personnalisés** (« iPhone de Marie », 25 icônes) :
  - gardés par Livebox Pulse, et prioritaires sur ce qu’affiche la box ;
  - envoyés aussi à la Livebox ;
  - remis automatiquement si la box les oublie.

| Liste | Fiche |
| --- | --- |
| <img src="docs/devices.png" alt="Liste des appareils" /> | <img src="docs/device.png" alt="Fiche d’un appareil avec historique de trafic" /> |

### Sauvegarde et déménagement

Toute la configuration de la box tient dans un fichier `.json`. On le remet sur une autre Livebox après un déménagement, une résiliation ou un échange de box.

- **Ce qui est sauvegardé** :
  - le Wi-Fi : noms, clés (en option), sécurité, bandes, réseau invités ;
  - les noms et icônes des appareils ;
  - les appareils dont l’accès à Internet est coupé, avec leurs plages horaires ;
  - les adresses IP réservées ;
  - les redirections de ports IPv4 et les ouvertures IPv6 ;
  - le pare-feu, la réponse au ping, la DMZ et la plage DHCP.
- **Restauration avec aperçu** : chaque réglage s’affiche (ajout, modification, identique, ignoré) avant de valider, partie par partie, puis s’applique en direct.
- Rien n’est supprimé sur la box d’arrivée. Si l’ancien réseau était en `10.0.0.x` et le nouveau en `192.168.1.x`, les adresses sont adaptées.
- Les appareils pas encore connectés à la nouvelle box reçoivent leur nom et leurs règles dès leur première connexion.
- **Copies automatiques** : une par jour tant que l’app tourne, une avant chaque restauration pour pouvoir revenir en arrière. Les 30 dernières sont gardées.

| Sauvegarde | Restauration |
| --- | --- |
| <img src="docs/backup.png" alt="Page Sauvegarde : contenu de la configuration, export et copies automatiques" /> | <img src="docs/restore.png" alt="Aperçu d’une restauration : changements par partie, adresses adaptées au nouveau réseau" /> |

### Trafic, Wi-Fi et le reste

- **Trafic** : chaque interface, en direct ou sur 1 h à 3 jours, avec pics, moyennes et volumes.
- **Wi-Fi** :
  - interrupteur général et activation par bande ;
  - canal, largeur et nombre de clients ;
  - nom et clé modifiables ;
  - réseau invités avec durée limitée, partage par QR code.
- **Réseau** :
  - redirections de ports (ajout, modification, activation, suppression) ;
  - adresses IP réservées ;
  - réglages DHCP et pare-feu.
- **Téléphone** : journal des appels, groupé par jour et filtrable.
- **Livebox** :
  - infos matérielles et mémoire ;
  - diagnostic fibre (puissances optiques, température, tension, avec les seuils de LiveboxMonitor) ;
  - redémarrage avec suivi de la reconnexion.
- Palette de commandes **⌘K / Ctrl+K**, thème clair, sombre ou système, toasts, et **mode démo** sans Livebox.

| Trafic | Wi-Fi |
| --- | --- |
| <img src="docs/traffic.png" alt="Trafic d’une interface sur 24 heures" /> | <img src="docs/wifi.png" alt="Réglages Wi-Fi et partage par QR code" /> |

<p align="center">
  <img src="docs/mobile-overview.png" alt="Vue d’ensemble sur mobile" width="260" />
  &nbsp;&nbsp;
  <img src="docs/mobile-map.png" alt="Carte du réseau sur mobile" width="260" />
</p>

## Démarrer

Il faut Node.js 20 ou plus récent et [pnpm](https://pnpm.io).

```bash
git clone https://github.com/qberal/livebox-pulse.git
cd livebox-pulse
pnpm install
pnpm build
pnpm start            # http://localhost:3000
```

Ouvre la page et connecte-toi avec le mot de passe administrateur de la Livebox. La box est détectée toute seule ; une autre adresse se règle dans « Options avancées ».

**Pas de Livebox sous la main ?** Le bouton « Explorer en mode démo » montre toute l’app avec des données simulées.

Pour développer : `pnpm dev`.

<img src="docs/login.png" alt="Écran de connexion avec détection automatique de la Livebox" width="100%" />

## Configuration

Tout est facultatif. Copie `.env.example` en `.env.local` :

| Variable | Rôle |
| --- | --- |
| `LIVEBOX_URL` | Adresse de la Livebox (par défaut `http://192.168.1.1`). |
| `LIVEBOX_USER` | Identifiant (par défaut `admin`). |
| `LIVEBOX_PASSWORD` | Connexion automatique, sans écran de connexion. **Toute personne qui peut ouvrir l’app a alors les droits d’administration de la box.** Réserve ce mode à une machine que toi seul peux joindre. |
| `APP_SECRET` | Clé qui chiffre le cookie de session. Sans elle, une clé aléatoire est créée dans `.data/app-secret`. |
| `LIVEBOX_DEMO=1` | Force le mode démo. |
| `COOKIE_SECURE=1` | Cookie `Secure`, si l’app est servie en HTTPS. |

Le dossier `.data/` contient aussi les noms et icônes personnalisés et les copies automatiques de la configuration (`.data/backups/`). Garde-le pour les conserver d’une installation à l’autre.

## Sécurité

- Le navigateur ne parle jamais directement à la Livebox : le serveur ouvre la session et relaie les appels.
- Le mot de passe reste sur ton réseau, dans un cookie `httpOnly` chiffré en AES-256-GCM.
- Les routes qui modifient la box exigent un en-tête propre à l’app et refusent les requêtes d’une autre origine : une page web tierce ne peut pas redémarrer ta Livebox à ta place.
- Les sauvegardes contiennent les clés Wi-Fi en clair, sauf si tu décoches l’option à l’export. Les copies automatiques de `.data/backups/` les contiennent toujours et ne sont lisibles que par ton compte. Range les fichiers exportés en lieu sûr.
- L’app écoute sur toutes les interfaces : `pnpm start -H 127.0.0.1` la limite à ta machine.

## Compatibilité

Testé sur **Livebox 6**. Les Livebox 4, 5, 7, W7 et S utilisent la même API, d’après LiveboxMonitor, mais n’ont pas été vérifiées. Les retours sont bienvenus dans les issues.

## Sous le capot

```
app/
  (app)/          pages : vue d’ensemble, appareils, carte, trafic, wifi, réseau, téléphone, Livebox, sauvegarde
  login/          écran de connexion
  api/            routes serveur vers la Livebox (sysbus)
components/
  ui/             composants stylés au-dessus de @ui-sdk/react
  charts/         graphes SVG : aire avec survol, sparkline, donut, topologie
  map/            carte du réseau (graphe et liste)
lib/livebox/      session sysbus, fournisseur réel, mode démo, échantillonneur temps réel, topologie, sauvegarde
proxy.ts          protection CSRF des routes d’écriture
```

- **Temps réel** : le serveur lit les compteurs des interfaces (`NeMo.Intf.*:getNetDevStats`) et des stations Wi-Fi (`getStationStats`) toutes les 3 secondes, seulement tant qu’une page est ouverte, et garde 30 minutes en mémoire. Les historiques plus longs viennent de `HomeLan:getResults`, que la box enregistre toutes les 30 secondes.
- **Carte** : construite à partir de `TopologyDiagnostics:buildTopology`, la topologie que la Livebox calcule elle-même.
- **Sauvegarde** : la restauration compare le fichier à la box, puis envoie chaque étape au navigateur en flux (NDJSON). Le Wi-Fi passe en dernier, car il peut couper la connexion de la page.
- **Composants UI SDK utilisés** : Button, Switch, SegmentedControl, Select, Combobox, Command, Menu, Tabs, Tree, Radio, Checkbox, Field, Input, PasswordInput, FileInput, Collapsible, Dialog, AlertDialog, Drawer, Tooltip, Toast, Meter, Progress, Preferences.
- **Stack** : Next.js 16 (App Router, Turbopack), React 19, Tailwind CSS 4, SWR, Lucide.

## Crédits

- [LiveboxMonitor](https://github.com/p-dor/LiveboxMonitor) de Pierre Dor (MIT), pour la connaissance de l’API Livebox.
- [UI SDK](https://github.com/vercel-labs/ui) de Vercel Labs, pour les comportements de l’interface.

Livebox Pulse est un projet indépendant, sans lien avec Orange. « Livebox » est une marque d’Orange.

## Licence

[MIT](LICENSE)
