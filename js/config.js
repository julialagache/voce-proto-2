/* =========================================================
   VOCE, Face à face : RÉGLAGES ET CONTENU
   C'est le seul fichier à modifier.
   Ce fichier peut aussi être modifié depuis admin.html (backoffice).
   ========================================================= */

window.VOCE = {

  // Nombre de pas pour passer au chant suivant (à régler dans le couloir).
  pasParChant: 10,

  // De combien il faut tourner le téléphone (en degrés) pour n'entendre qu'une version.
  angleComplet: 40,

  // Tant que le visiteur est tourné de moins de ce nombre de degrés, le chant reste caché à l'écran.
  // Il doit se tourner vers un mur pour découvrir le titre et le chanteur.
  angleCache: 12,

  // Son qui « flotte » : volume général (0 à 1) et part d'écho (0 = son sec, 1 = très lointain).
  volume: 0.6,
  echo: 0.45,

  // Fond : la caméra arrière du téléphone (on voit le couloir). Mettre false pour garder les photos.
  camera: true,

  lienArchives: "https://risorse.patrimoniu.isula.corsica/",

  // Photos de fond par défaut (noir et blanc). Tu peux en mettre une par chant.
  photoArchive: "img/photo-archive.jpg",
  photoReprise: "img/photo-reprise.jpg",

  // Les cinq comparaisons. Mets tes musiques dans audio/ avec ces noms.
  // Tant qu'un fichier manque, un son de test le remplace.
  // debut : moment où la musique commence, en secondes (0 = depuis le début du fichier).
  chants: [
    {
      phrase: "Trois voix qui tiennent ensemble depuis toujours",
      archive: { titre: "Padre", qui: "Chanteurs de Tagliu", annee: "1960",
                 audio: "audio/1-padre-archive.mp3", debut: 0, vignette: "img/1-archive.jpg" },
      reprise: { titre: "Padre", qui: "ECCO BELLA", annee: "2019",
                 audio: "audio/1-reprise-ecco-bella-reprise-mxpz5l4n.mp3", debut: 0, vignette: "img/1-reprise.jpg" }
    },
    {
      phrase: "Une voix de village devenue une voix d’opéra",
      archive: { titre: "U lamentu di Fasgianu", qui: "Jean Simon Raffaelli", annee: "1948",
                 audio: "audio/2-lamentu-archive.mp3", debut: 0, vignette: "img/2-archive.jpg" },
      reprise: { titre: "U lamentu di Fasgianu", qui: "Ghjuvanpetru Lanfranchi", annee: "1991",
                 audio: "audio/2-reprise-lamentu-di-fasgianu-mxpz5rzz.mp3", debut: 0, vignette: "img/2-reprise.jpg" }
    },
    {
      phrase: "Une lettre d’amour qui change d’un village à l’autre",
      archive: { titre: "U pinu tunisianu", qui: "J. Mondoloni", annee: "1949",
                 audio: "audio/3-pinu-archive.mp3", debut: 0, vignette: "img/3-archive.jpg" },
      reprise: { titre: "U pinu tunisianu", qui: "A CUMPAGNIA · HENRI AGNEL", annee: "2006",
                 audio: "audio/3-reprise-u-pinu-tunisianu-mxpz5z3z.mp3", debut: 0, vignette: "img/3-reprise.jpg" }
    },
    {
      phrase: "Un chant de deuil devenu un chant de joie",
      archive: { titre: "O zia Maria", qui: "GhjuvanAndria Culioli", annee: "1962",
                 audio: "audio/4-ziamaria-archive.mp3", debut: 0, vignette: "img/4-archive.jpg" },
      reprise: { titre: "A Ballata", qui: "Zamballarana", annee: "1999",
                 audio: "audio/4-reprise-a-ballata-mxpz6chw.mp3", debut: 30.3, vignette: "img/4-reprise.jpg" }
    },
    {
      phrase: "Le grand-père, puis son petit-fils",
      archive: { titre: "U Catagnonu", qui: "GhjuvanAndria Culioli", annee: "1962",
                 audio: "audio/5-catagnonu-archive.mp3", debut: 0, vignette: "" },
      reprise: { titre: "U Catagnonu", qui: "Jacques Culioli", annee: "2000",
                 audio: "audio/5-reprise-u-catagnonu-mxpyt6g3.mp3", debut: 10.2, vignette: "" }
    }
  ]
};
