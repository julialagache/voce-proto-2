/* =========================================================
   VOCE : backoffice
   - lit js/config.js dans le dépôt GitHub
   - permet de changer les musiques, les textes et le moment où chaque musique commence
   - enregistre tout en un seul commit (API GitHub), puis GitHub Pages republie le site
   ========================================================= */
(function () {
  const $ = (id) => document.getElementById(id);
  const COTES = ['archive', 'reprise'];
  const NOM_COTE = { archive: 'Archive, mur de gauche', reprise: 'Aujourd’hui, mur de droite' };
  const STOCKAGE = 'voce-admin';
  const TAILLE_MAX = 95 * 1024 * 1024;   // GitHub refuse les fichiers de plus de 100 Mo

  let config = cloner(window.VOCE);       // ce qui est affiché et modifié
  let texteInitial = null;                // config.js tel qu'il est sur GitHub
  let audiosInitiaux = [];                // musiques utilisées avant les changements
  let connecte = false;
  let nouveaux = {};                      // "0-archive" -> fichier choisi, pas encore envoyé
  const lecteurs = [];

  function cloner(o) { return JSON.parse(JSON.stringify(o)); }

  /* ---------- outils ---------- */
  function temps(s) {
    if (!isFinite(s)) return '';
    const m = Math.floor(s / 60), r = s - m * 60;
    return m + ':' + (r < 10 ? '0' : '') + r.toFixed(1);
  }
  function mo(octets) { return (octets / 1024 / 1024).toFixed(1).replace('.', ',') + ' Mo'; }
  function nomPropre(nom) {
    const base = nom.replace(/\.[^.]+$/, '');
    const ext = (nom.match(/\.([a-z0-9]+)$/i) || [, 'mp3'])[1].toLowerCase();
    const propre = base.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()
      .replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40) || 'musique';
    return { propre, ext };
  }
  function message(id, texte, erreur) {
    $(id).textContent = texte;
    $(id).classList.toggle('erreur', !!erreur);
  }
  function lireConfig(texte) {
    const w = {};
    new Function('window', texte)(w);
    if (!w.VOCE || !Array.isArray(w.VOCE.chants)) throw new Error('js/config.js ne contient pas window.VOCE.chants');
    return w.VOCE;
  }
  function listeAudios(c) {
    const l = [];
    c.chants.forEach((ch) => COTES.forEach((k) => { if (ch[k] && ch[k].audio) l.push(ch[k].audio); }));
    return l;
  }
  function aDesChangements() {
    return Object.keys(nouveaux).length > 0 || (texteInitial !== null && genererConfig(config) !== texteInitial);
  }

  /* =========================================================
     GITHUB
     ========================================================= */
  function reglages() {
    return {
      compte: $('gh-compte').value.trim(),
      depot: $('gh-depot').value.trim(),
      branche: $('gh-branche').value.trim() || 'main',
      jeton: $('gh-jeton').value.trim()
    };
  }

  async function api(chemin, options = {}, brut = false) {
    const r = reglages();
    const rep = await fetch('https://api.github.com/repos/' + r.compte + '/' + r.depot + chemin, {
      method: options.method || 'GET',
      headers: {
        'Authorization': 'Bearer ' + r.jeton,
        'Accept': brut ? 'application/vnd.github.raw+json' : 'application/vnd.github+json',
        'X-GitHub-Api-Version': '2022-11-28',
        ...(options.body ? { 'Content-Type': 'application/json' } : {})
      },
      body: options.body ? JSON.stringify(options.body) : undefined,
      cache: 'no-store'
    });
    if (!rep.ok) {
      let detail = '';
      try { detail = (await rep.json()).message || ''; } catch (e) {}
      const err = new Error(detail || ('Erreur ' + rep.status));
      err.statut = rep.status;
      throw err;
    }
    return brut ? rep.text() : rep.json();
  }

  function expliquer(e) {
    if (e.statut === 401) return 'Jeton refusé. Il est faux ou il a expiré.';
    if (e.statut === 403) return 'Accès refusé. Le jeton doit avoir la permission « Contents : Read and write » sur ce dépôt.';
    if (e.statut === 404) return 'Dépôt introuvable. Vérifier le compte, le dépôt, la branche, et que le jeton a accès à ce dépôt.';
    if (e.statut === 409 || e.statut === 422) return 'Le dépôt a changé pendant l’enregistrement. Recharger la page et recommencer. (' + e.message + ')';
    return e.message || String(e);
  }

  async function connexion() {
    const r = reglages();
    if (!r.compte || !r.depot || !r.jeton) { message('msg-connexion', 'Remplir le compte, le dépôt et le jeton.', true); return; }
    message('msg-connexion', 'Connexion…');
    try {
      const texte = await api('/contents/js/config.js?ref=' + encodeURIComponent(r.branche), {}, true);
      config = cloner(lireConfig(texte));
      texteInitial = genererConfig(config);
      audiosInitiaux = listeAudios(config);
      nouveaux = {};
      connecte = true;
      localStorage.setItem(STOCKAGE, JSON.stringify(r));
      message('msg-connexion', 'Connecté à ' + r.compte + '/' + r.depot + ' (' + r.branche + ').');
      $('btn-deconnexion').hidden = false;
      $('btn-enregistrer').disabled = false;
      afficher();
    } catch (e) {
      connecte = false;
      $('btn-enregistrer').disabled = true;
      message('msg-connexion', expliquer(e), true);
    }
  }

  function deconnexion() {
    localStorage.removeItem(STOCKAGE);
    $('gh-jeton').value = '';
    connecte = false;
    $('btn-deconnexion').hidden = true;
    $('btn-enregistrer').disabled = true;
    message('msg-connexion', 'Déconnecté. Le jeton est effacé de ce navigateur.');
  }

  function lireFichier(fichier) {
    return new Promise((ok, ko) => {
      const lecteur = new FileReader();
      lecteur.onload = () => ok(String(lecteur.result).split(',')[1]);
      lecteur.onerror = () => ko(new Error('Impossible de lire ' + fichier.name));
      lecteur.readAsDataURL(fichier);
    });
  }

  async function enregistrer() {
    if (!connecte) { message('msg-enregistrer', 'Se connecter d’abord.', true); return; }
    if (!aDesChangements()) { message('msg-enregistrer', 'Rien à enregistrer.'); return; }
    const r = reglages();
    const bouton = $('btn-enregistrer');
    bouton.disabled = true;
    try {
      message('msg-enregistrer', 'Préparation…');
      const ref = await api('/git/ref/heads/' + encodeURIComponent(r.branche));
      const parent = ref.object.sha;
      const commit = await api('/git/commits/' + parent);
      const arbre = await api('/git/trees/' + commit.tree.sha + '?recursive=1');
      const existants = new Set(arbre.tree.filter((t) => t.type === 'blob').map((t) => t.path));

      // 1. envoyer les nouvelles musiques
      const entrees = [];
      const prochaine = cloner(config);
      const cles = Object.keys(nouveaux);
      for (let n = 0; n < cles.length; n++) {
        const [i, cote] = cles[n].split('-');
        const fichier = nouveaux[cles[n]];
        const { propre, ext } = nomPropre(fichier.name);
        const chemin = 'audio/' + (+i + 1) + '-' + cote + '-' + propre + '-' + Date.now().toString(36) + '.' + ext;
        message('msg-enregistrer', 'Envoi de la musique ' + (n + 1) + ' sur ' + cles.length + ' : ' + fichier.name + ' (' + mo(fichier.size) + ')…');
        const blob = await api('/git/blobs', { method: 'POST', body: { content: await lireFichier(fichier), encoding: 'base64' } });
        entrees.push({ path: chemin, mode: '100644', type: 'blob', sha: blob.sha });
        prochaine.chants[i][cote].audio = chemin;
      }

      // 2. la nouvelle config
      entrees.push({ path: 'js/config.js', mode: '100644', type: 'blob', content: genererConfig(prochaine) });

      // 3. supprimer les musiques remplacées qui ne servent plus (elles restent dans l'historique GitHub)
      const utilises = new Set(listeAudios(prochaine));
      new Set(audiosInitiaux).forEach((ancien) => {
        if (!utilises.has(ancien) && existants.has(ancien) && ancien.startsWith('audio/')) {
          entrees.push({ path: ancien, mode: '100644', type: 'blob', sha: null });
        }
      });

      // 4. un seul commit pour tout
      message('msg-enregistrer', 'Enregistrement…');
      const nouvelArbre = await api('/git/trees', { method: 'POST', body: { base_tree: commit.tree.sha, tree: entrees } });
      const nouveauCommit = await api('/git/commits', { method: 'POST', body: {
        message: 'Backoffice : mise à jour des chants', tree: nouvelArbre.sha, parents: [parent] } });
      await api('/git/refs/heads/' + encodeURIComponent(r.branche), { method: 'PATCH', body: { sha: nouveauCommit.sha } });

      config = prochaine;
      texteInitial = genererConfig(config);
      audiosInitiaux = listeAudios(config);
      nouveaux = {};
      afficher();
      message('msg-enregistrer', 'Enregistré. Le site sera à jour dans une à deux minutes (le temps que GitHub Pages republie).');
    } catch (e) {
      message('msg-enregistrer', expliquer(e), true);
    } finally {
      bouton.disabled = !connecte;
    }
  }

  /* =========================================================
     ÉCRIRE js/config.js (même présentation que le fichier d'origine)
     ========================================================= */
  function genererConfig(c) {
    const s = (v) => JSON.stringify(v === undefined ? '' : v);
    const nb = (v, defaut) => (typeof v === 'number' && isFinite(v) ? v : defaut);
    const connues = ['pasParChant', 'angleComplet', 'angleCache', 'volume', 'echo', 'camera', 'lienArchives', 'photoArchive', 'photoReprise', 'chants'];
    const pisteConnues = ['titre', 'qui', 'annee', 'audio', 'debut', 'vignette'];
    const chantConnues = ['phrase', 'archive', 'reprise'];
    const extra = (o, exclues, retrait) => Object.keys(o).filter((k) => !exclues.includes(k))
      .map((k) => retrait + k + ': ' + JSON.stringify(o[k]) + ',\n').join('');

    const piste = (p) => {
      const autres = Object.keys(p).filter((k) => !pisteConnues.includes(k)).map((k) => ', ' + k + ': ' + JSON.stringify(p[k])).join('');
      return '{ titre: ' + s(p.titre) + ', qui: ' + s(p.qui) + ', annee: ' + s(p.annee) + ',\n' +
        '                 audio: ' + s(p.audio) + ', debut: ' + nb(p.debut, 0) + ', vignette: ' + s(p.vignette) + autres + ' }';
    };
    const chant = (ch) => {
      const autres = Object.keys(ch).filter((k) => !chantConnues.includes(k))
        .map((k) => ',\n      ' + k + ': ' + JSON.stringify(ch[k])).join('');
      return '    {\n' +
        '      phrase: ' + s(ch.phrase) + ',\n' +
        '      archive: ' + piste(ch.archive || {}) + ',\n' +
        '      reprise: ' + piste(ch.reprise || {}) + autres + '\n' +
        '    }';
    };

    return '/* =========================================================\n' +
      '   VOCE, Face à face : RÉGLAGES ET CONTENU\n' +
      '   C\'est le seul fichier à modifier.\n' +
      '   Ce fichier peut aussi être modifié depuis admin.html (backoffice).\n' +
      '   ========================================================= */\n\n' +
      'window.VOCE = {\n\n' +
      '  // Nombre de pas pour passer au chant suivant (à régler dans le couloir).\n' +
      '  pasParChant: ' + nb(c.pasParChant, 10) + ',\n\n' +
      '  // De combien il faut tourner le téléphone (en degrés) pour n\'entendre qu\'une version.\n' +
      '  angleComplet: ' + nb(c.angleComplet, 40) + ',\n\n' +
      '  // Tant que le visiteur est tourné de moins de ce nombre de degrés, le chant reste caché à l\'écran.\n' +
      '  // Il doit se tourner vers un mur pour découvrir le titre et le chanteur.\n' +
      '  angleCache: ' + nb(c.angleCache, 12) + ',\n\n' +
      '  // Son qui « flotte » : volume général (0 à 1) et part d\'écho (0 = son sec, 1 = très lointain).\n' +
      '  volume: ' + nb(c.volume, 0.6) + ',\n' +
      '  echo: ' + nb(c.echo, 0.45) + ',\n\n' +
      '  // Fond : la caméra arrière du téléphone (on voit le couloir). Mettre false pour garder les photos.\n' +
      '  camera: ' + (c.camera === false ? 'false' : 'true') + ',\n\n' +
      '  lienArchives: ' + s(c.lienArchives) + ',\n\n' +
      '  // Photos de fond par défaut (noir et blanc). Tu peux en mettre une par chant.\n' +
      '  photoArchive: ' + s(c.photoArchive) + ',\n' +
      '  photoReprise: ' + s(c.photoReprise) + ',\n\n' +
      extra(c, connues, '  ') +
      '  // Les cinq comparaisons. Mets tes musiques dans audio/ avec ces noms.\n' +
      '  // Tant qu\'un fichier manque, un son de test le remplace.\n' +
      '  // debut : moment où la musique commence, en secondes (0 = depuis le début du fichier).\n' +
      '  chants: [\n' +
      c.chants.map(chant).join(',\n') + '\n' +
      '  ]\n' +
      '};\n';
  }

  /* =========================================================
     AFFICHAGE
     ========================================================= */
  function arreterTout(sauf) {
    lecteurs.forEach((l) => { if (l !== sauf) l.arreter(); });
  }

  function afficher() {
    arreterTout();
    lecteurs.length = 0;
    const zone = $('chants');
    zone.innerHTML = '';
    config.chants.forEach((ch, i) => {
      const bloc = $('modele-chant').content.firstElementChild.cloneNode(true);
      bloc.querySelector('.chant__num').textContent = 'Chant ' + (i + 1) + (ch.archive && ch.archive.titre ? ', ' + ch.archive.titre : '');
      const phrase = bloc.querySelector('[data-champ="phrase"]');
      phrase.value = ch.phrase || '';
      phrase.addEventListener('input', () => { ch.phrase = phrase.value; });
      COTES.forEach((cote) => {
        if (!ch[cote]) ch[cote] = { titre: '', qui: '', annee: '', audio: '', debut: 0, vignette: '' };
        bloc.querySelector('.paire').append(creerPiste(ch[cote], i, cote));
      });
      zone.append(bloc);
    });
  }

  function creerPiste(p, i, cote) {
    const cle = i + '-' + cote;
    const el = $('modele-piste').content.firstElementChild.cloneNode(true);
    el.classList.add('piste--' + cote);
    el.querySelector('.piste__cote').textContent = NOM_COTE[cote];

    el.querySelectorAll('[data-champ]').forEach((input) => {
      const champ = input.dataset.champ;
      input.value = p[champ] || '';
      input.addEventListener('input', () => { p[champ] = input.value; });
    });

    const audio = el.querySelector('audio');
    const nom = el.querySelector('.fichier__nom');
    const choix = el.querySelector('input[type="file"]');
    const lecteur = el.querySelector('.lecteur');
    const curseur = el.querySelector('input[type="range"]');
    const tDebut = el.querySelector('.t-debut');
    const tDuree = el.querySelector('.t-duree');
    const tLecture = el.querySelector('.t-lecture');
    const btnEcouter = el.querySelector('.btn-ecouter');
    const btnIci = el.querySelector('.btn-ici');
    const LIBELLE = btnEcouter.textContent;

    p.debut = +p.debut || 0;

    function majDebut() {
      curseur.value = p.debut;
      tDebut.textContent = temps(p.debut);
    }
    function charger(src, nomAffiche, estNouveau) {
      nom.textContent = nomAffiche || 'Aucune musique';
      nom.classList.toggle('nouveau', !!estNouveau);
      lecteur.setAttribute('aria-disabled', 'true');
      tDuree.textContent = '';
      if (src) audio.src = src; else audio.removeAttribute('src');
    }

    audio.addEventListener('loadedmetadata', () => {
      curseur.max = audio.duration.toFixed(1);
      if (p.debut > audio.duration) p.debut = 0;
      majDebut();
      tDuree.textContent = 'Durée : ' + temps(audio.duration);
      lecteur.removeAttribute('aria-disabled');
    });
    audio.addEventListener('error', () => {
      if (!audio.getAttribute('src')) return;
      nom.textContent = (p.audio || '') + '  (fichier introuvable sur le site)';
    });
    audio.addEventListener('timeupdate', () => { tLecture.textContent = audio.paused ? '' : 'Lecture : ' + temps(audio.currentTime); });
    audio.addEventListener('pause', () => { btnEcouter.textContent = LIBELLE; tLecture.textContent = ''; });
    audio.addEventListener('play', () => { btnEcouter.textContent = 'Arrêter'; });

    curseur.addEventListener('input', () => {
      p.debut = Math.round(+curseur.value * 10) / 10;
      tDebut.textContent = temps(p.debut);
      if (!audio.paused) audio.currentTime = p.debut;
    });
    btnEcouter.addEventListener('click', () => {
      if (!audio.paused) { audio.pause(); return; }
      arreterTout(controle);
      audio.currentTime = p.debut;
      audio.play().catch(() => {});
    });
    btnIci.addEventListener('click', () => {
      p.debut = Math.round(audio.currentTime * 10) / 10;
      majDebut();
    });

    choix.addEventListener('change', () => {
      const f = choix.files[0];
      if (!f) return;
      if (f.size > TAILLE_MAX) {
        message('msg-enregistrer', f.name + ' pèse ' + mo(f.size) + '. GitHub refuse les fichiers de plus de 100 Mo : exporter le son en mp3 plus léger.', true);
        choix.value = '';
        return;
      }
      nouveaux[cle] = f;
      p.debut = 0;
      majDebut();
      charger(URL.createObjectURL(f), f.name + ' (' + mo(f.size) + ')', true);
    });

    const controle = { arreter: () => audio.pause() };
    lecteurs.push(controle);

    if (nouveaux[cle]) charger(URL.createObjectURL(nouveaux[cle]), nouveaux[cle].name, true);
    else charger(p.audio, p.audio, false);
    majDebut();
    return el;
  }

  /* =========================================================
     DÉMARRAGE
     ========================================================= */
  // compte et dépôt devinés depuis l'adresse GitHub Pages (compte.github.io/depot/admin.html)
  const memoire = JSON.parse(localStorage.getItem(STOCKAGE) || 'null');
  const surPages = /\.github\.io$/.test(location.hostname);
  $('gh-compte').value = memoire ? memoire.compte : surPages ? location.hostname.split('.')[0] : 'julialagache';
  $('gh-depot').value = memoire ? memoire.depot : surPages ? (location.pathname.split('/')[1] || '') : 'voce-proto-2';
  $('gh-branche').value = memoire ? memoire.branche : 'main';
  if (memoire) $('gh-jeton').value = memoire.jeton;

  $('btn-connexion').addEventListener('click', connexion);
  $('btn-deconnexion').addEventListener('click', deconnexion);
  $('btn-enregistrer').addEventListener('click', enregistrer);
  window.addEventListener('beforeunload', (e) => { if (connecte && aDesChangements()) { e.preventDefault(); e.returnValue = ''; } });

  afficher();   // affiche la config locale, pour écouter même sans connexion
  if (memoire && memoire.jeton) connexion();
  else message('msg-connexion', 'Pas connecté : tu peux écouter et régler, mais pas enregistrer.');
})();
