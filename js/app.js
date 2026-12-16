/* =========================================================
   VOCE, Face à face : fonctionnement
   - boussole : tourné à gauche = archive, à droite = reprise
   - pas : au bout de N pas, on passe à la comparaison suivante
   ========================================================= */
(function () {
  const C = window.VOCE;
  const $ = (id) => document.getElementById(id);
  const params = new URLSearchParams(location.search);
  const N = C.chants.length;

  /* ---------- état ---------- */
  let indexChant = 0;          // chant en cours
  let pas = 0;                 // pas faits dans ce chant
  let melange = 0.5;           // 0 = archive, 1 = reprise
  let capReference = null;     // direction "face au couloir"
  let capActuel = null;
  let angleSim = 0;
  let simulation = params.get('sim') === '1';
  let capteursRecus = false;
  let enTransition = false;
  let astuceVue = false;
  // pour le bilan de fin
  let tempsArchive = 0, tempsReprise = 0;
  const tempsParChant = new Array(N).fill(0);

  /* ---------- stories ---------- */
  function montrer(id) {
    document.querySelectorAll('.story').forEach((s) => s.classList.toggle('actif', s.id === id));
    $('progression').hidden = id !== 'chant';
    $('sim').hidden = !(simulation && id === 'chant');
  }

  /* barre de progression : un segment par chant */
  const segments = [];
  $('progression').style.gridTemplateColumns = 'repeat(' + N + ', minmax(0, 1fr))';
  for (let i = 0; i < N; i++) {
    const s = document.createElement('span'), b = document.createElement('i');
    s.append(b); $('progression').append(s); segments.push(b);
  }
  // photos de fond dès l'accueil
  $('photo-archive').style.backgroundImage = 'url(' + C.photoArchive + ')';
  $('photo-reprise').style.backgroundImage = 'url(' + C.photoReprise + ')';

  function afficherProgression() {
    segments.forEach((b, i) => {
      b.style.width = i < indexChant ? '100%' : i > indexChant ? '0%' : Math.min(100, (pas / C.pasParChant) * 100) + '%';
    });
  }

  /* =========================================================
     SON : deux pistes mélangées selon l'orientation
     ========================================================= */
  let ctx = null;
  let bus = null;            // toutes les voix passent par ici avant l'écho
  const pistes = {};

  // Écho : une salle imaginaire, fabriquée avec du bruit qui s'éteint doucement
  function creerEcho(duree) {
    const n = Math.floor(ctx.sampleRate * duree);
    const buffer = ctx.createBuffer(2, n, ctx.sampleRate);
    for (let c = 0; c < 2; c++) {
      const d = buffer.getChannelData(c);
      for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / n, 3);
    }
    const conv = ctx.createConvolver();
    conv.buffer = buffer;
    return conv;
  }

  function creerBus() {
    const echo = Math.min(1, Math.max(0, C.echo ?? 0.45));
    const entree = ctx.createGain();
    // on adoucit les aigus : le son paraît plus loin, moins « dans la tête »
    const doux = ctx.createBiquadFilter();
    doux.type = 'lowpass'; doux.frequency.value = 6500;
    const sortie = ctx.createGain();
    sortie.gain.value = C.volume ?? 0.6;
    const sec = ctx.createGain(); sec.gain.value = 1 - echo * 0.6;
    const mouille = ctx.createGain(); mouille.gain.value = echo;
    const salle = creerEcho(3);
    entree.connect(doux);
    doux.connect(sec).connect(sortie);
    doux.connect(salle).connect(mouille).connect(sortie);
    sortie.connect(ctx.destination);
    return entree;
  }

  function creerPiste(cote) {
    const el = new Audio();
    // le chant recommence à la fin, au moment choisi (debut) : seule la marche fait passer au suivant
    el.loop = false;
    el.preload = 'auto';
    el.setAttribute('playsinline', '');
    const source = ctx.createMediaElementSource(el);
    const gain = ctx.createGain();
    gain.gain.value = 0;
    if (ctx.createStereoPanner) {
      const pan = ctx.createStereoPanner();
      const base = cote === 'archive' ? -0.35 : 0.35;   // archive un peu à gauche, reprise un peu à droite
      pan.pan.value = base;
      // le son dérive lentement autour de sa place : il flotte
      const lfo = ctx.createOscillator(), ampleur = ctx.createGain();
      lfo.frequency.value = cote === 'archive' ? 0.07 : 0.09;
      ampleur.gain.value = 0.15;
      lfo.connect(ampleur).connect(pan.pan);
      lfo.start();
      source.connect(gain).connect(pan).connect(bus);
    } else {
      source.connect(gain).connect(bus);
    }
    const piste = { el, gain, test: null, cote, debut: 0 };
    el.addEventListener('error', () => lancerSonTest(piste));  // fichier absent : son de test
    el.addEventListener('ended', () => {                        // boucle à partir du moment choisi
      try { el.currentTime = piste.debut; } catch (e) {}
      el.play().catch(() => {});
    });
    return piste;
  }

  // Son de test, tant que les vraies musiques ne sont pas dans audio/
  function lancerSonTest(piste) {
    arreterSonTest(piste);
    const base = [196, 220, 247, 262, 294][indexChant] || 220;
    const o1 = ctx.createOscillator(), o2 = ctx.createOscillator(), f = ctx.createBiquadFilter(), g = ctx.createGain();
    if (piste.cote === 'archive') {
      o1.type = 'triangle'; o1.frequency.value = base; o2.type = 'sine'; o2.frequency.value = base * 1.5;
      f.type = 'lowpass'; f.frequency.value = 900; g.gain.value = 0.12;
    } else {
      o1.type = 'sawtooth'; o1.frequency.value = base * 2; o2.type = 'square'; o2.frequency.value = base * 2.52;
      f.type = 'lowpass'; f.frequency.value = 2400; g.gain.value = 0.05;
    }
    o1.connect(f); o2.connect(f); f.connect(g).connect(piste.gain);
    o1.start(); o2.start();
    piste.test = [o1, o2];
  }
  function arreterSonTest(piste) {
    if (piste.test) { piste.test.forEach((o) => { try { o.stop(); } catch (e) {} }); piste.test = null; }
  }

  function demarrerAudio() {
    ctx = new (window.AudioContext || window.webkitAudioContext)();
    bus = creerBus();
    pistes.archive = creerPiste('archive');
    pistes.reprise = creerPiste('reprise');
    ctx.resume();
  }

  function chargerSons() {
    const chant = C.chants[indexChant];
    ['archive', 'reprise'].forEach((cote) => {
      const p = pistes[cote];
      arreterSonTest(p);
      p.debut = Math.max(0, +chant[cote].debut || 0);
      p.el.src = chant[cote].audio;
      // on attend de connaître la durée pour sauter au moment choisi
      p.el.addEventListener('loadedmetadata', () => {
        try { p.el.currentTime = Math.min(p.debut, Math.max(0, p.el.duration - 1)); } catch (e) {}
      }, { once: true });
      p.el.play().catch(() => lancerSonTest(p));
    });
  }

  function appliquerVolumes() {
    if (!ctx) return;
    // mélange à puissance constante
    pistes.archive.gain.gain.setTargetAtTime(Math.cos(melange * Math.PI / 2), ctx.currentTime, 0.08);
    pistes.reprise.gain.gain.setTargetAtTime(Math.sin(melange * Math.PI / 2), ctx.currentTime, 0.08);
  }

  /* =========================================================
     AFFICHAGE D'UN CHANT
     ========================================================= */
  function afficherChant() {
    const chant = C.chants[indexChant];
    $('phrase').textContent = chant.phrase;
    $('photo-archive').style.backgroundImage = 'url(' + (chant.photoArchive || C.photoArchive) + ')';
    $('photo-reprise').style.backgroundImage = 'url(' + (chant.photoReprise || C.photoReprise) + ')';
    afficherProgression();
    afficherMelange(true);
  }

  let coteAffiche = null;
  function afficherMelange(forcer) {
    const chant = C.chants[indexChant];
    $('photo-reprise').style.opacity = melange;
    // la carte glisse vers le mur que regarde le visiteur
    const x = (melange - 0.5) * 2 * Math.min(60, window.innerWidth * 0.12);
    // la carte apparaît peu à peu entre angleCache et angleComplet
    const A = C.angleComplet, cache = Math.min(C.angleCache || 0, A - 1);
    const angle = Math.abs(melange - 0.5) * 2 * A;
    const revelation = Math.min(1, Math.max(0, (angle - cache) / (A - cache)));
    const echelle = 0.92 + 0.08 * revelation;
    $('carte').style.transform = 'translateX(' + x.toFixed(1) + 'px) rotate(' + ((melange - 0.5) * 4).toFixed(2) + 'deg) scale(' + echelle.toFixed(3) + ')';
    // face au couloir, on ne voit pas le chant : il faut se tourner pour le découvrir
    $('carte').style.opacity = enTransition ? 0 : revelation;
    const cote = melange < 0.5 ? 'archive' : 'reprise';
    if (cote !== coteAffiche || forcer) {
      coteAffiche = cote;
      const v = chant[cote];
      $('carte').classList.toggle('reprise', cote === 'reprise');
      $('carte-titre').textContent = v.titre;
      $('carte-qui').textContent = v.qui + ', ' + v.annee;
      $('vignette').style.backgroundImage = v.vignette ? 'url(' + v.vignette + ')' : 'none';
    }
  }

  /* =========================================================
     CHANGER DE CHANT
     ========================================================= */
  function allerAuChant(n) {
    if (enTransition) return;
    if (n >= N) { terminer(); return; }
    if (n < 0) return;
    enTransition = true;
    $('phrase').style.opacity = 0;
    $('carte').style.opacity = 0;
    if (ctx) Object.values(pistes).forEach((p) => p.gain.gain.setTargetAtTime(0, ctx.currentTime, 0.15));
    setTimeout(() => {
      indexChant = n; pas = 0;
      enTransition = false;
      afficherChant();
      if (ctx) { chargerSons(); appliquerVolumes(); }
      $('phrase').style.opacity = 1;
      history.replaceState(null, '', '?zone=' + (n + 1) + (simulation ? '&sim=1' : ''));
    }, 600);
  }

  function terminer() {
    if (ctx) Object.values(pistes).forEach((p) => p.gain.gain.setTargetAtTime(0, ctx.currentTime, 0.4));
    setTimeout(() => Object.values(pistes).forEach((p) => { p.el.pause(); arreterSonTest(p); }), 1500);
    // bilan façon Wrapped, calculé avec la boussole
    const total = tempsArchive + tempsReprise || 1;
    const partArchive = Math.round((tempsArchive / total) * 100);
    const plusArchive = partArchive >= 50;
    $('bilan-chiffre').textContent = (plusArchive ? partArchive : 100 - partArchive) + ' %';
    let max = 0;
    tempsParChant.forEach((t, i) => { if (t > tempsParChant[max]) max = i; });
    $('bilan-phrase').textContent = (plusArchive
      ? 'du temps, tu écoutais les archives.'
      : 'du temps, tu écoutais aujourd’hui.') + ' Tu t’es arrêté le plus longtemps sur ' + C.chants[max].archive.titre + '.';
    $('photo-reprise').style.opacity = plusArchive ? 0 : 1;
    montrer('bilan');
  }

  // compte le temps passé de chaque côté (pour le bilan)
  setInterval(() => {
    if (!$('chant').classList.contains('actif') || enTransition) return;
    tempsArchive += 0.25 * (1 - melange);
    tempsReprise += 0.25 * melange;
    tempsParChant[indexChant] += 0.25;
  }, 250);

  /* =========================================================
     BOUSSOLE
     ========================================================= */
  // formule du W3C : cap de la boussole, même téléphone tenu droit (Android)
  function capDepuisAngles(alpha, beta, gamma) {
    const d = Math.PI / 180;
    const x = (beta || 0) * d, y = (gamma || 0) * d, z = (alpha || 0) * d;
    const cX = Math.cos(x), cY = Math.cos(y), cZ = Math.cos(z), sX = Math.sin(x), sY = Math.sin(y), sZ = Math.sin(z);
    const Vx = -cZ * sY - sZ * sX * cY;
    const Vy = -sZ * sY + cZ * sX * cY;
    let cap = Math.atan(Vx / Vy);
    if (Vy < 0) cap += Math.PI; else if (Vx < 0) cap += 2 * Math.PI;
    return cap * 180 / Math.PI;
  }
  // différence d'angle entre -180 et 180 (négatif = tourné à gauche)
  const difference = (a, b) => ((a - b + 540) % 360) - 180;

  let capLisse = null;
  function nouveauCap(cap) {
    capteursRecus = true;
    capLisse = capLisse === null ? cap : capLisse + 0.25 * difference(cap, capLisse);   // lissage
    capActuel = (capLisse + 360) % 360;
    if (capReference !== null && !simulation) majMelange(difference(capActuel, capReference));
  }

  function majMelange(angle) {
    const A = C.angleComplet;
    melange = Math.min(1, Math.max(0, (angle + A) / (2 * A)));
    if (!astuceVue && Math.abs(angle) > A * 0.6) { astuceVue = true; $('astuce').classList.add('cache'); }
    appliquerVolumes();
    afficherMelange();
  }

  function ecouterBoussole() {
    let absolu = false;
    window.addEventListener('deviceorientationabsolute', (e) => {
      if (e.alpha === null) return;
      absolu = true;
      nouveauCap(capDepuisAngles(e.alpha, e.beta, e.gamma));
    });
    window.addEventListener('deviceorientation', (e) => {
      if (typeof e.webkitCompassHeading === 'number') { nouveauCap(e.webkitCompassHeading); return; }   // iPhone
      if (absolu || e.alpha === null) return;
      nouveauCap(capDepuisAngles(e.alpha, e.beta, e.gamma));
    });
  }

  /* =========================================================
     PAS (accéléromètre)
     ========================================================= */
  function ecouterPas() {
    let gravite = 9.81, dernierPas = 0, dernierPic = 0, arme = true;
    window.addEventListener('devicemotion', (e) => {
      const a = e.accelerationIncludingGravity;
      if (!a || a.x === null) return;
      const m = Math.sqrt(a.x * a.x + a.y * a.y + a.z * a.z);
      gravite = gravite * 0.92 + m * 0.08;
      const dyn = m - gravite;
      const t = performance.now();
      if (arme && dyn > 1.3 && t - dernierPas > 330) {
        arme = false;
        // un pas ne compte que s'il suit un autre pas de près (rythme de marche).
        // Une secousse seule (toucher l'écran, bouger la main) ne compte pas.
        if (t - dernierPic < 1500) unPas();
        dernierPic = t; dernierPas = t;
      }
      if (dyn < 0.3) arme = true;
    });
  }

  function unPas() {
    if (!$('chant').classList.contains('actif') || enTransition) return;
    pas++;
    afficherProgression();
    if (pas >= C.pasParChant) allerAuChant(indexChant + 1);
  }

  /* =========================================================
     CAMÉRA EN FOND (on voit le couloir)
     Si elle est refusée ou absente, les photos restent.
     ========================================================= */
  async function demarrerCamera() {
    if (C.camera === false || !navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) return;
    try {
      const flux = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: 'environment' } }, audio: false });
      const v = $('camera');
      v.srcObject = flux;
      await v.play().catch(() => {});
      document.querySelector('.fond').classList.add('camera-active');
    } catch (e) { /* refusée : on garde les photos */ }
  }

  /* =========================================================
     DÉMARRAGE (autorisations iPhone)
     ========================================================= */
  async function demanderCapteurs() {
    try {
      if (typeof DeviceOrientationEvent !== 'undefined' && typeof DeviceOrientationEvent.requestPermission === 'function') {
        if ((await DeviceOrientationEvent.requestPermission()) !== 'granted') return false;
      }
      if (typeof DeviceMotionEvent !== 'undefined' && typeof DeviceMotionEvent.requestPermission === 'function') {
        await DeviceMotionEvent.requestPermission();
      }
      return true;
    } catch (e) { return false; }
  }

  $('btn-commencer').addEventListener('click', async () => {
    demarrerAudio();                         // dans le clic, obligatoire sur iPhone
    const ok = await demanderCapteurs();
    demarrerCamera();
    ecouterBoussole();
    ecouterPas();
    montrer('calibrage');
    if (!ok) simulation = true;
    setTimeout(() => {
      if (!capteursRecus) { simulation = true; $('etat').textContent = 'Pas de boussole sur cet appareil : mode simulation.'; }
    }, 1500);
  });

  $('btn-pret').addEventListener('click', () => {
    capReference = capActuel;                // la direction actuelle = face au couloir
    const zone = parseInt(params.get('zone') || (location.hash.match(/zone-(\d+)/) || [])[1], 10);
    indexChant = zone >= 1 && zone <= N ? zone - 1 : 0;
    montrer('chant');
    afficherChant();
    chargerSons();
    majMelange(0);
  });

  // Pas de toucher pour changer de chant : on avance seulement en marchant.

  /* simulation : curseur, ou flèches du clavier */
  $('sim-angle').addEventListener('input', (e) => { angleSim = +e.target.value; majMelange(angleSim); });
  $('sim-pas').addEventListener('click', unPas);
  window.addEventListener('keydown', (e) => {
    if (!$('chant').classList.contains('actif')) return;
    if (e.key === 'ArrowLeft') angleSim = Math.max(-90, angleSim - 10);
    else if (e.key === 'ArrowRight') angleSim = Math.min(90, angleSim + 10);
    else if (e.key === 'ArrowUp' || e.key === ' ') { e.preventDefault(); unPas(); return; }
    else return;
    $('sim-angle').value = angleSim; majMelange(angleSim);
  });

  /* =========================================================
     FIN
     ========================================================= */
  $('btn-question').addEventListener('click', () => montrer('question'));
  $('lien-archives').href = C.lienArchives;
  document.querySelectorAll('[data-choix]').forEach((b) => b.addEventListener('click', () => {
    try {
      const v = JSON.parse(localStorage.getItem('voce-votes') || '{"garder":0,"transformer":0}');
      v[b.dataset.choix]++; localStorage.setItem('voce-votes', JSON.stringify(v));
    } catch (e) {}
    // À FAIRE : envoyer le vote à un formulaire en ligne ou à Firebase pour le bilan de l'expo.
    montrer('merci');
  }));
})();
