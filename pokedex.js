// Étape 3 : remplace charger() sans toucher au reste d’index.html
(() => {
  const el = (balise, texte = '', classe = '') => {
    const e = document.createElement(balise);
    e.textContent = texte;
    e.className = classe;
    return e;
  };
  document.head.append(el('style', `
    .inconnue{display:grid;place-items:center;aspect-ratio:3/4;font-size:3rem;opacity:.35}
    #carte{height:300px;margin:8px 0;border-radius:12px}
    table{width:100%;border-collapse:collapse}td{padding:6px;border-bottom:1px solid var(--bord)}`));
  const css = el('link');
  css.rel = 'stylesheet';
  css.href = 'https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.9.4/leaflet.min.css';
  document.head.append(css);

  const zone = el('section');
  const pseudo = el('button', 'Choisir mon pseudo', 'discret');
  const carteDiv = el('div'); carteDiv.id = 'carte';
  const tableau = el('table');
  zone.append(el('h2', 'Carte'), carteDiv, el('h2', 'Classement'), tableau, pseudo);
  $('sortir').parentElement.before(zone);

  pseudo.onclick = async () => {
    const nom = prompt('Ton pseudo ?')?.trim().slice(0, 30);
    if (!nom) return;
    const { error } = await sb.auth.updateUser({ data: { pseudo: nom } });
    if (error) return dire(error.message);
    charger();
  };

  const rarete = n => n <= 1 ? '⭐ Légendaire' : n === 2 ? 'Rare' : n === 3 ? 'Peu commune' : 'Commune';
  let carte, points, L;
  const essayees = new Set();

  async function dessinerCarte(bieres) {
    L ??= (await import('https://esm.sh/leaflet@1.9.4')).default;
    if (!carte) {
      carte = L.map(carteDiv).setView([25, 20], 1);
      fetch('https://raw.githubusercontent.com/nvkelso/natural-earth-vector/v5.1.2/geojson/ne_110m_admin_0_countries.geojson')
        .then(r => r.json())
        .then(monde => L.geoJSON(monde, {
          interactive: false,
          style: { color: '#6b8a78', weight: 1, fillColor: '#cfdccd', fillOpacity: 1 }
        }).addTo(carte).bringToBack())
        .catch(console.error);      points = L.layerGroup().addTo(carte);
    }
    carte.invalidateSize();
    points.clearLayers();
    for (const b of bieres) if (b.lat != null && b.lng != null)
      L.circleMarker([b.lat, b.lng], { color: '#b36b00' }).bindPopup(el('span', b.nom)).addTo(points);
  }

  window.charger = async () => {
    const [captures, bieres, stats, rang] = await Promise.all([
      sb.from('captures').select('beer_id, photo_path').order('created_at', { ascending: false }),
      sb.from('beers').select('*').order('id'),
      sb.rpc('stats_bieres'),
      sb.rpc('classement'),
    ]);
    const erreur = captures.error || bieres.error || stats.error || rang.error;
    if (erreur) return dire('Chargement impossible : ' + erreur.message);

    const miennes = new Map();
    for (const c of captures.data) if (!miennes.has(c.beer_id)) miennes.set(c.beer_id, c.photo_path);
    const chemins = [...miennes.values()];
    const signes = chemins.length
      ? (await sb.storage.from('photos').createSignedUrls(chemins, 3600)).data ?? [] : [];
    const urls = new Map(signes.map((s, i) => [chemins[i], s.signedUrl]));
    const nb = new Map(stats.data.map(s => [s.beer_id, s.chasseurs]));

    $('connues').replaceChildren(...bieres.data.map(b => new Option(b.nom)));
    $('total').textContent = `Beerdex : ${miennes.size} / ${nb.size}`;
    $('grille').replaceChildren(...bieres.data.filter(b => nb.has(b.id)).map(b => {
      const fiche = el('article'), texte = el('div'), numero = `n° ${String(b.id).padStart(3, '0')}`;
      const chemin = miennes.get(b.id);
      if (!chemin) { // capturée par un ami, pas encore par toi
        texte.append(el('strong', '???'), numero + ', ' + rarete(nb.get(b.id)));
        fiche.append(el('div', '?', 'inconnue'), texte);
        return fiche;
      }
      const img = el('img');
      img.src = urls.get(chemin) ?? '';
      img.alt = b.nom;
      const details = el('details');
      details.append(el('summary', 'Fiche'), el('p', [b.brasserie, b.pays, b.style,
        b.degre && `env. ${b.degre} %`, b.description].filter(Boolean).join(', ') || 'Pas encore d’infos'));
      texte.append(el('strong', b.nom), numero + ', ' + rarete(nb.get(b.id)), details);
      fiche.append(img, texte);
      return fiche;
    }));

    tableau.replaceChildren(...rang.data.map((j, i) => {
      const ligne = el('tr');
      ligne.append(el('td', `${i + 1}. ${j.pseudo}`), el('td', `${j.especes} bières`), el('td', `${j.pays} pays`));
      return ligne;
    }));
    const possedees = bieres.data.filter(b => miennes.has(b.id));
    dessinerCarte(possedees).catch(console.error);

    // Complète jusqu’à 3 fiches manquantes par chargement
    const aFaire = possedees.filter(b => !b.infos_le && !essayees.has(b.id)).slice(0, 3);
    let maj = false;
    for (const b of aFaire) {
      essayees.add(b.id);
      const { data } = await sb.functions.invoke('fiche', { body: { id: b.id } });
      maj ||= !!data?.maj;
    }
    if (maj) await window.charger();
  };

  if (userId) window.charger();
})();