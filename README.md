# Stade d'Honneur d'Oujda — prototype de billetterie 3D

Vue 3D du stade où le supporter choisit un secteur, puis un siège, et voit
**la vue réelle depuis ce siège**, assis, à hauteur des yeux.

```bash
cd app
npm install
npm run dev
```

Puis ouvrez l'adresse affichée par Vite (http://localhost:5173).

---

## Ce qui marche

| Étape | État |
|---|---|
| Vue d'ensemble du stade, rotation, zoom | ✅ |
| 22 secteurs cliquables, étiquettes avec prix | ✅ |
| Vol de caméra stade → secteur → siège | ✅ |
| **19 092 sièges individuellement sélectionnables** | ✅ |
| Survol d'un siège : rang, numéro, prix, « VENDU » | ✅ |
| Vue première personne assise, regard libre | ✅ |
| Objectif fixe (52°) — deux sièges comparables honnêtement | ✅ |
| Couvert / plein air calculé par siège | ✅ |
| Liste des secteurs, retour, Échap, flèches, `prefers-reduced-motion` | ✅ |
| Billet de démonstration | ✅ (aucun paiement) |

~57 fps sur cette machine. Tous les sièges sont dessinés en **un seul draw call**
(`InstancedMesh`).

## Ce qui n'est PAS réel

> ⚠️ Les noms de tribunes, les numéros de secteurs, les prix, la disponibilité
> et le match sont **inventés** pour la démo.

À remplacer par les vraies données du MC Oujda avant toute vente :

- noms réels des tribunes et numérotation des secteurs
- nombre exact de rangs par tribune (à compter sur photos / Street View)
- grille tarifaire réelle
- inventaire réel (ici : 22 % de sièges « vendus », tirés d'un hash déterministe)

## Mesures et sources

| Mesure | Valeur | Source |
|---|---|---|
| Terrain | 105 × 68 m | standard FIFA, confirmé au satellite |
| Piste d'athlétisme | 400 m — lignes droites 84,39 m, rayon intérieur 36,5 m, 8 couloirs × 1,22 m | standard World Athletics, confirmé au satellite |
| Rayon intérieur du bol | 50 m | **estimé** d'après les photos drone |
| Rang : hauteur / profondeur | 0,42 m / 0,80 m | **estimé** |
| Nombre de rangs | 26 / 22 / 20 / 20 | **estimé** d'après les photos |

**La piste de 400 m est la règle graduée du projet.** Comme ses dimensions sont
normalisées, elle donne l'échelle en mètres réels à partir de la seule image
satellite — aucun plan d'architecte n'est nécessaire.

## Structure

```
src/
  venues/oujda.js      ← LE stade : dimensions, tribunes, secteurs, prix
  geometry/bowl.js     ← maths du bol + registre des sièges
  geometry/props.js    ← pelouse, piste, toiture, projecteurs, tableau, ville
  camera.js            ← 3 états + vols interruptibles, objectif fixe
  main.js              ← scène, sélection, interface
```

### Ajouter un autre stade

Écrire **un seul fichier** sur le modèle de `src/venues/oujda.js`. Pas de
modélisation 3D, pas de nouveau code. C'est ce qui rend le produit vendable à
plusieurs clubs.

Le bol est un « capsule » (deux lignes droites + deux demi-cercles) paramétré par
`t ∈ [0,4)`, indépendant du rang : un secteur défini par un intervalle de `t` est
donc un vrai coin radial traversant tous les rangs — c'est ce qui garde les
identifiants de sièges stables.

## Pas encore fait

- Verrouillage des sièges (deux acheteurs simultanés)
- Paiement réel (CMI / Payzone / Cash Plus)
- QR e-billet + scan aux portes
- Panneau d'administration (créer un match, fixer les prix)
- Multi-tenant
- Comparaison côte à côte de 2–3 sièges
- Repli 2D accessible au clavier
- Public et joueurs

## Licence et origine

Code **original**, écrit pour ce projet. Rien n'est copié de
`C:\ME\WORK\2027\football-stadium` (StadiView), qui est sous **PolyForm
Noncommercial** et dont la licence exclut explicitement les plateformes de
billetterie.

Dépendances : [three.js](https://threejs.org) (MIT), [Vite](https://vite.dev) (MIT).

## Corrections d'apres la visite video du stade

Source : `media/FDownloader.Net_AQOHhDiD…_720p_(HD).mp4` (50 s, drone + visite
interieure, « Maroc vs Centrafrique »). Ce que la video a corrige :

| Element | Avant | Maintenant |
|---|---|---|
| Couleur des sieges | vert + blanc | **tout vert**, lettres **OUJDA en noir** |
| Mosaique | une seule tribune | **trois tribunes** : laterale + les deux virages |
| Tribune d'honneur | sieges verts ordinaires | **presse (blanc) / VIP (vert fonce, capitonne) / premium**, loges vitrees au fond |
| Mats d'eclairage | a l'exterieur du bol | **a l'interieur**, aux quatre coins de la pelouse, tours treillis a rack 4x4 |
| Couverture | creme dessus et dessous | **creme dessus, sombre dessous**, fermes transversales |
| Ecran geant | panneau au bord du bol | **dalle LED sur deux piliers**, derriere le virage nord |
| Pelouse | pas de publicite | **panneaux publicitaires sur les quatre cotes** |
| Bord du terrain | rien | **bancs de touche rouges couverts**, drapeaux de corner |
| Exterieur | rien | **esplanade, mur d'enceinte, quatre portails** dont le portail principal « المركب الرياضي الشرفي », parking, pylone telecom |
| Allees | beton plat | **escaliers en beton clair** entre les secteurs |

Les lettres de la mosaique gardent desormais leur proportion reelle : le mot
est dessine a sa largeur naturelle puis cadre sur la tribune, au lieu d'etre
etire sur toute sa longueur (il etait illisible).

### Piege de performance a ne pas refaire

Les vitres des loges et des bancs utilisaient `MeshPhysicalMaterial` avec
`transmission`. Three.js re-rend alors **toute la scene** dans une cible
intermediaire a chaque image : 52 fps -> 26 fps. Remplacer par une simple
transparence (`transparent: true, opacity`) a tout rendu.

## Mesures relevees sur Google Maps (satellite + photo aerienne)

Methode : l'outil « Mesurer une distance » de Google Maps, sur la vue
satellite 2026 (piste bleue, etat actuel).

| Mesure | Valeur |
|---|---|
| Longueur hors-tout du stade (nord -> sud) | **212,3 m** |
| Largeur hors-tout (est -> ouest, avec la tribune) | **207,2 m** |
| Echelle de l'image a ce zoom | **0,594 m / pixel** |
| Orientation du grand axe | NNO - SSE, ~14 deg du nord |
| Tribune couverte | cote **ouest** |
| Entree principale | **Boulevard Faycal Ibn Abdul Aziz**, a l'ouest |

### Ce que la photo aerienne a corrige dans le modele

1. **Les sieges ne montent pas jusqu'au bord du bol.** Au-dessus du dernier
   rang il y a une large **coursive en beton** (~11 m) bordee d'un acrotere.
   C'est la silhouette la plus reconnaissable du stade, et elle manquait.
2. **La face exterieure est nervuree** : contreforts verticaux tous les ~7 m,
   cages d'escalier plus epaisses au milieu de chaque secteur, et un
   soubassement sombre au niveau des entrees.
3. **La couverture ne va pas d'un bout a l'autre** de la tribune d'honneur :
   elle couvre la partie centrale (~78 %) de la ligne droite.
4. **Eclairage public** sur l'esplanade.

### Ce qu'on ne peut PAS faire avec Google

Les images Google (satellite, aeriennes, photospheres) sont sous droits : on
peut **les regarder pour mesurer**, pas **les integrer dans le produit**. Tout
ce qui est dans l'app reste de la geometrie calculee ici.

Pour du vrai photorealisme il y a deux voies licites :
- **Google Maps Platform — Photorealistic 3D Tiles** : maillage 3D reel,
  utilisable dans three.js, payant a l'usage, avec attribution. Il faut
  d'abord verifier que Oujda est couverte.
- **Photogrammetrie a partir de nos propres images** : une orbite drone de
  2-3 min autour du stade, a deux altitudes, avec 70-80 % de recouvrement
  entre les prises, traitee par RealityCapture / Meshroom / Polycam. Le
  resultat nous appartient.

## Corrections d'architecture (visite guidee par le client)

Quatre erreurs de fond, signalees apres la vue aerienne.

### 1. Le stade est CREUSE

C'est la correction la plus importante. Le point le plus haut du stade, ce
n'est pas le sommet des gradins : **c'est le sol**. Le bol est excave, la
pelouse est ~10 m plus bas, et les spectateurs **entrent par le haut et
descendent** vers leur place.

Dans le code : `bowl.sunken: true` dans la fiche du stade, et dans `main.js`
un `GROUND_Y` calcule sur le haut des virages. Toute la couche exterieure
(esplanade, mur, portails, parking, lampadaires, ville) est montee a ce
niveau, et la fosse du bol est **percee** dans l'esplanade *et* dans le
terrain lointain (`buildCity(..., hx, PIT_R)`) : sans ce second percage, le
plan de terrain de 3000 m recouvre tout le bol et le stade parait noir.

### 2. Les gradins sont continus

Aucun vide entre les secteurs. Le seul separateur est un **escalier d'une
largeur fixe (~1,5 m)**, pas une fraction du secteur : `bowl.aisleWidth`
remplace l'ancien `aisleFraction`. Les quatre angles sont eux aussi remplis :
les tribunes couvrent maintenant `t = 0..1`, `1..2`, `2..3`, `3..4`, sans
trou, donc le bol est un anneau continu.

### 3. La tribune d'honneur est coupee en deux

Une coursive horizontale separe le bas et le haut : `tierBreak`
(`afterRow`, `gapM`, `riseM`). Les rangs au-dessus de la coupure reculent et
montent, et le beton est construit en **deux volees** au lieu d'une.

### 4. Tunnel des joueurs

Au centre de la tribune d'honneur, les premiers rangs sont percés
(`stand.tunnel = { widthM, rows }`) et `buildTunnel()` pose la gaine sombre,
l'encadrement et la bache bleue de la sortie des joueurs.

### Piege rencontre

Le ruban de la coursive est oriente vers le bas. Sans `side: DoubleSide`, la
lumiere hemispherique lui donne la couleur du sol : il parait **noir** alors
que la geometrie est juste.

## Escaliers et bloc central (photo aerienne de la tribune)

### Le bug des allees

Les allees etaient une **rampe lisse** posee 8 cm au-dessus de la dalle, mais
les deux plans n'avaient pas la meme pente d'origine : ils se **croisaient**
en cours de montee. En dessous du croisement la dalle sombre l'emportait, au
dessus c'etait la rampe claire — d'ou la cassure nette de couleur au milieu
de l'allee.

Remplace par `buildStairs()` : de **vraies marches** (deux par rang, marche +
contremarche), construites en une seule geometrie par tribune, nettement
au-dessus de la dalle. Plus de croisement, plus de cassure, et les escaliers
se lisent depuis la vue aerienne comme sur la photo.

### Le bloc central

Releve sur la photo : le protocole et les VIP n'occupent **que la partie
centrale** de la tribune, pas toute sa largeur. Les zones acceptent donc
maintenant une liste `sections`.

| | rangs | secteurs | sieges |
|---|---|---|---|
| Presse & Protocole | 1–4 | 102 · 103 · 104 | 280 |
| VIP | 5–14 | 102 · 103 · 104 | 880 |
| reste de la tribune | — | 101 … 105 | vert, 320 DH |

`buildTribune()` ajoute ce que montre la photo : les deux **joues blanches**
qui encadrent le bloc, la **balustrade vitree** en facade sur son socle, la
**cabine de regie** posee sur le toit et le **drapeau**.

Le toit couvre de nouveau toute la tribune (`coverFraction: 1`) et tient
compte de la coursive intermediaire, qui le recule et le sureleve.

### Deuxieme piege d'orientation

`trimRibbon` oriente ses normales **vers le bas**. La face « dessus » d'un
ruban est donc la `BackSide`. Le toit etait monte a l'envers : vu d'en haut
on voyait le plafond sombre. Meme cause que la coursive qui paraissait noire.

## Le vrai quartier : donnees OpenStreetMap

> « now remove this containers and tell me if we can make houses outside stadium real like google map ? »

**Les « containers » (les voitures du parking) sont supprimes.** Le parking garde son
revetement et ses 92 marques de stationnement peintes, sans les boites grises.

**Oui, les maisons autour du stade sont desormais reelles** — mais venues
d'OpenStreetMap, pas de Google. Google ne concede pas ses empreintes de batiments
pour un produit tiers : son imagerie ne sert que de reference de mesure. OSM est
ouvert sous licence ODbL, a condition de citer la source.

### Extraction

Requete Overpass (rayon 750 m autour de 34.6596, -1.9345) :

```
[out:json][timeout:90];
(way["building"](around:750,34.6596,-1.9345);
 relation["building"](around:750,34.6596,-1.9345);
 way["highway"](around:750,34.6596,-1.9345););
out geom;
```

Resultat brut : **1002 batiments, 440 rues, 1 contour de stade**.

### Calage du repere

L'axe du complexe est obtenu par analyse des directions d'aretes ponderees par leur
longueur (une ACP donnait un resultat faux, le polygone OSM etant presque carre) :

| Source | Azimut |
| --- | --- |
| Aretes du complexe OSM (mod 90) | 14 - 18 deg |
| Trame des rues voisines | 16 - 17 deg |
| Ma mesure independante sur Google Maps | 14,2 deg |

Repere retenu : **15,5 deg**. Le complexe OSM mesure alors **294 x 226 m** contre
**296 x 232 m** pour le mur d'enceinte du modele, soit une echelle de **1,006** :
le modele est deja au 1:1, aucune mise a l'echelle n'est appliquee.

### Donnees embarquees

`src/data/oujda-osm.json` (100 ko) : **993 batiments** (ceux a l'interieur de
l'enceinte sont exclus) et **440 rues**, en metres dans le repere du stade.
`buildNeighbourhood()` les fusionne en deux geometries — un maillage pour les murs
et les terrasses (couleurs par sommet, teintes beton sombres pour la nuit), un
maillage plat pour la chaussee. Deux appels de rendu pour tout le quartier.
`buildCity()` ne remplit plus que l'horizon au-dela de 790 m.

Le quartier et l'horizon sont rendus **sans eclairage** (`MeshBasicMaterial`) :
les projecteurs du stade ne doivent pas illuminer des maisons a 500 m, et les
facades gardent exactement la teinte de nuit voulue.

**Piege rencontre** : les couleurs par sommet sont lues par three.js en espace
**lineaire**, pas en sRGB. Un gris 0,20 ecrit tel quel ressort a l'ecran autour
de 0,48 — tout le quartier paraissait blanc. La conversion se fait explicitement :
`color.setRGB(r, g, b, THREE.SRGBColorSpace)`.

### Licence — obligation

Les donnees sont sous **ODbL 1.0**. L'attribution **« (c) les contributeurs
OpenStreetMap »** est affichee en bas a droite de l'interface et doit y rester
dans toute version publiee du produit.

### Note de performance

La boucle de rendu ne redessine que lorsque la camera bouge : au repos le compteur
de frames parait tres bas, c'est normal. Mesure en rotation continue : **49 fps**
(Intel HD Graphics 530, 1219 x 845, ~612 appels de rendu, 593 000 triangles ;
un appel de rendu complet coute 8,4 ms). Les releves faits dans un panneau de
navigateur embarque varient beaucoup — a verifier dans un vrai onglet Chrome.

## Corrections d'apres la vue aerienne et le Street View (13/12/2026)

Trois retours du client, verifies sur la photo Google Street View de la tribune
d'honneur (avr. 2019) et sur la vue aerienne.

**1. Une rue traversait l'esplanade.** OpenStreetMap ne stocke que l'axe des
voies : certaines passaient en plein sur le parvis, au nord et a l'ouest.
`buildNeighbourhood()` recoit maintenant l'emprise de l'esplanade
(`PLAZA = { hx: 149, hz: 117, r: 22 }`) et decoupe chaque segment de rue par pas
de 3 m, ne gardant que les portions exterieures. Meme test sur le centroide des
batiments.

**2. Plus de panneaux devant la tribune d'honneur.** C'est le cote du tunnel des
joueurs et des bancs de touche ; sur les photos du stade cette ligne de touche est
nue. La ligne de panneaux cote +Z est supprimee, les trois autres restent.

**3. La tribune d'honneur n'a pas d'etage superieur.** Le `tierBreak`
(`afterRow: 15, gapM: 3.4, riseM: 2.0`) est retire : la tribune est un seul
gradin continu de 26 rangs sous le toit, avec le bloc central VIP / presse et le
tunnel au milieu — conforme au Street View. Le toit, la coursive et les escaliers
s'adaptent automatiquement (tout le code teste `stand.tierBreak`).

Registre inchange : **20 732 places, 22 secteurs, 16 130 disponibles**.
"# Stade-d-Honneur-d-Oujda" 
