/**
 * VENUE DEFINITION — Stade d'Honneur d'Oujda
 * =========================================================================
 * Corrigé d'après la visite vidéo du stade (media/…AQOHhDiD….mp4, 50 s) :
 *
 *  - sièges VERTS partout, lettres « OUJDA » en sièges BLEU MARINE (rénovation)
 *  - « OUJDA » sur TROIS tribunes : latérale + les deux virages
 *  - la tribune d'honneur (couverte) n'a pas de mosaïque : elle contient
 *    la presse, les loges vitrées, le VIP et le premium
 *  - mâts d'éclairage À L'INTÉRIEUR du bol, aux quatre coins de la pelouse
 *  - écran géant sur deux piliers, DERRIÈRE le virage nord
 *  - panneaux publicitaires tout autour de la pelouse
 *  - bancs de touche rouges couverts
 *  - mur d'enceinte, parking et portail d'entrée « المركب الرياضي الشرفي »
 *
 * MESURES
 *  [vérifié]  pelouse 105 x 68 m — standard FIFA, confirmé au satellite
 *  [vérifié]  piste 400 m : droites 84,39 m, rayon 36,5 m, 8 x 1,22 m
 *  [estimé]   rayon du bol, nombre de rangs, hauteurs — d'après photos et vidéo
 *  [FICTIF]   noms de secteurs, prix, disponibilité, affiche du match
 */

export const SEG = { A: 0, B: 1, C: 2, D: 3 }; // A:+Z droite  B:-X virage  C:-Z droite  D:+X virage

/* palette relevée sur la vidéo */
export const C = {
  seatGreen: 0x1d7a46,
  seatGreenDark: 0x176038,
  seatBlack: 0x16191c,
  // the renovated stands spell OUJDA in navy seats (2024 photos)
  seatNavy: 0x262c5e,
  seatWhite: 0xe4e8e6,
  /** VIP : fauteuils rembourres bordeaux, pour que le bloc central se detache */
  seatVip: 0x8e1b28,
  seatCream: 0xe6d6b4,
  concrete: 0x8d8778,
  stepTerracotta: 0xa96a4a,
  stairGreen: 0x2f9a52,
  roofTop: 0xbfb49c,
  roofUnder: 0x1b1e21,
  wallWhite: 0xe8e6df,
  wallBlue: 0x2c3f5c,
  trackBlue: 0x2f6fa8,
  gateDark: 0x3c454e,
};

export const OUJDA = {
  id: 'oujda-honneur',
  name: "Stade d'Honneur d'Oujda",
  nameAr: 'المركب الرياضي الشرفي بوجدة',
  city: 'Oujda',
  currency: 'DH',

  /** affiche — FICTIVE */
  fixture: {
    home: 'MC Oujda',
    away: 'Raja CA',
    homeColor: '#1d7a46',
    awayColor: '#2bb3e0',
    date: 'Samedi 13 mars 2027 · 19:45',
    competition: 'Botola Pro',
  },

  pitch: { length: 105, width: 68 },
  track: { straight: 84.39, innerRadius: 36.5, lanes: 8, laneWidth: 1.22 },

  bowl: {
    spineHalfLength: 84.39 / 2,
    innerRadius: 50,
    seatWidth: 0.5,
    rowDepth: 0.8,
    rowRise: 0.42,
    /* Les gradins sont CONTINUS : aucun vide entre les secteurs.
       Le seul separateur est un escalier d'environ 1,5 m. */
    aisleWidth: 1.5,
    /* Le stade est CREUSE : le haut des virages est au niveau du sol,
       la pelouse est ~10 m plus bas. On entre par le haut et on descend. */
    sunken: true,
  },

  roof: { frontOffset: 5, coverFraction: 1 },

  stands: [
    /* ---------------- TRIBUNE D'HONNEUR — couverte, VIP / presse ------- */
    {
      id: 'honneur',
      name: "Tribune d'Honneur",
      nameAr: 'المنصة الشرفية',
      t0: 0, t1: 1,
      rows: 26,
      firstRowHeight: 2.4,
      covered: true,
      sectionPrefix: 1,
      sections: 5,
      color: C.seatGreen,
      /** prix de base de la tribune couverte, hors bloc central */
      price: 320,
      /** bandes de rangs : c'est ce qui fait le premium de cette tribune */
      /* Releve sur la photo aerienne : le bloc protocole/VIP n'occupe que
         la partie CENTRALE de la tribune. Les ailes sont en vert ordinaire. */
      zones: [
        {
          from: 1, to: 4, sections: [2, 3, 4],
          id: 'presse', name: 'Presse & Protocole',
          color: C.seatWhite, price: 250, desk: true,
        },
        /* loge presidentielle : la section du milieu, sous son auvent,
           fauteuils cuir creme (voir buildVipBox dans props.js) */
        {
          from: 5, to: 14, sections: [3],
          id: 'presidentielle', name: 'Tribune Présidentielle',
          color: C.seatCream, price: 1200, padded: true,
        },
        {
          from: 5, to: 14, sections: [2, 4],
          id: 'vip', name: 'VIP',
          color: C.seatVip, price: 600, padded: true,
        },
      ],
      /** la tribune d'honneur est coupee en deux par une coursive */
      // pas de tierBreak : sur les photos, la tribune d'honneur est un seul
      // gradin continu sous le toit, sans etage superieur
      /** tunnel des joueurs, au centre, sous les premiers rangs */
      tunnel: { widthM: 10, rows: 5 },
      /** loges vitrées au fond du secteur central */
      lounge: { section: 3, fromRow: 23 },
    },

    /* ---------------- TRIBUNE LATÉRALE — « OUJDA » -------------------- */
    {
      id: 'laterale',
      name: 'Tribune Latérale',
      nameAr: 'المنصة الجانبية',
      t0: 2, t1: 3,
      rows: 22,
      firstRowHeight: 1.6,
      covered: false,
      sectionPrefix: 2,
      sections: 5,
      color: C.seatGreen,
      price: 150,
      mosaic: { text: 'OUJDA', rowFrom: 0.3, rowTo: 0.84, color: C.seatNavy },
    },

    /* ---------------- VIRAGE NORD — « OUJDA » ------------------------- */
    {
      id: 'virage-nord',
      name: 'Virage Nord',
      nameAr: 'المنعرج الشمالي',
      t0: 1, t1: 2,
      rows: 20,
      firstRowHeight: 1.6,
      covered: false,
      sectionPrefix: 3,
      sections: 6,
      color: C.seatGreen,
      price: 80,
      mosaic: { text: 'OUJDA', rowFrom: 0.32, rowTo: 0.82, color: C.seatNavy },
    },

    /* ---------------- VIRAGE SUD — « OUJDA » -------------------------- */
    {
      id: 'virage-sud',
      name: 'Virage Sud',
      nameAr: 'المنعرج الجنوبي',
      t0: 3, t1: 4,
      rows: 20,
      firstRowHeight: 1.6,
      covered: false,
      sectionPrefix: 4,
      sections: 6,
      color: C.seatGreen,
      price: 80,
      mosaic: { text: 'OUJDA', rowFrom: 0.32, rowTo: 0.82, color: C.seatNavy },
    },
  ],

  props: {
    /** mâts treillis À L'INTÉRIEUR du bol, aux coins de la pelouse */
    masts: [
      { x: 68, z: 44, height: 34 },
      { x: -68, z: 44, height: 34 },
      { x: -68, z: -44, height: 34 },
      { x: 68, z: -44, height: 34 },
    ],
    /** écran géant sur deux piliers, derrière le virage nord */
    scoreboard: { t: 1.5, width: 17, height: 9.5, standHeight: 22 },
    /** pylône télécom aperçu dans la vidéo */
    telecomTower: { t: 1.28, height: 46 },
    /** panneaux publicitaires autour de la pelouse — FICTIFS */
    ads: [
      'MC OUJDA', 'BOTOLA PRO', 'VISIT OUJDA', 'MAROC TELECOM',
      'ROYAL AIR MAROC', 'ONCF', 'BANQUE POPULAIRE', 'ORIENTAL',
    ],
    /** enceinte et entrées du complexe */
    perimeter: { radiusX: 148, radiusZ: 116 },
    gates: [
      { t: 0.5, main: true, label: 'المركب الرياضي الشرفي' },
      { t: 1.5 }, { t: 2.5 }, { t: 3.5 },
    ],
  },

  soldRatio: 0.22,
};

export default OUJDA;
