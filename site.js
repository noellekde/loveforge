// LoveForge website: shared config, Firestore reading, header/footer, the 3D game box and the post renderer.
window.LF = (function () {
  // ---- change this if you host the installer somewhere else ----
  // A relative name means "next to the website". For a GitHub release use:
  //   https://github.com/YOU/REPO/releases/latest/download/lfs.exe
  const DOWNLOAD_URL = 'https://github.com/noellekde/loveforge/releases/latest/download/lfs.exe';
  const FIREBASE = { apiKey: 'AIzaSyDYasWh8mtO47n4QCwG9SFxehQekt-fUx4', authDomain: 'loveforgelua1.firebaseapp.com', projectId: 'loveforgelua1' };

  const base = 'https://firestore.googleapis.com/v1/projects/' + FIREBASE.projectId + '/databases/(default)/documents';
  const key = '?key=' + FIREBASE.apiKey;
  const JPEG = /^data:image\/jpeg;base64,[A-Za-z0-9+\/=]+$/;
  const okImg = v => typeof v === 'string' && v.length < 60000 && JPEG.test(v);
  const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
  const ID_OK = /^[A-Za-z0-9_-]{1,64}$/;
  // where the site lives (works under /loveforge/ on github pages, on a custom domain, and from the pretty /g/ and /f/ pages that set a <base>)
  const root = new URL('.', document.baseURI).href;
  const gameLink = id => root + 'g/' + id;
  const threadLink = id => root + 'f/' + id;
  const idOf = d => d.name.split('/').pop();
  const str = (f, k) => (f[k] && f[k].stringValue) || '';

  // ---------- header + footer ----------
  function chrome() {
    const h = el('header', 'bar');
    h.innerHTML = '<a class="brand" href="index.html"><img src="assets/logo.png?v=2" alt="">loveforge</a>' +
      '<nav><a href="games.html">games</a><a href="forum.html">forum</a><a href="christmas.html">christmas</a><a href="blog.html">blog</a><a data-download href="' + DOWNLOAD_URL + '" download>download</a></nav>';
    document.body.prepend(h);
    let here = location.pathname.split('/').pop() || 'index.html';
    if (!/\./.test(here)) here += '.html'; // /christmas is served for christmas.html
    for (const a of h.querySelectorAll('nav a')) if (a.getAttribute('href') === here) a.classList.add('here');
    const f = el('footer', 'foot');
    f.innerHTML = 'loveforge by KDE Software<br><a href="blog.html">blog</a><a href="games.html">games</a><a href="forum.html">forum</a><a href="christmas.html">christmas</a><a href="terms.html">terms</a><a href="privacy.html">privacy</a><a href="admin.html">admin</a>';
    document.body.appendChild(f);
    for (const a of document.querySelectorAll('[data-download]')) a.href = DOWNLOAD_URL;
  }

  // ---------- Firestore (read only) ----------
  async function query(sq) {
    const r = await fetch(base + ':runQuery' + key, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ structuredQuery: sq }) });
    if (!r.ok) throw new Error('Firestore said ' + r.status);
    return (await r.json()).filter(x => x.document).map(x => x.document);
  }
  const sel = fields => ({ fields: fields.map(f => ({ fieldPath: f })) });

  async function games(offset, limit) {
    const docs = await query({ from: [{ collectionId: 'games' }], orderBy: [{ field: { fieldPath: 'createdAt' }, direction: 'DESCENDING' }], offset: offset || 0, limit: limit || 24,
      select: sel(['title', 'description', 'author', 'username', 'uid', 'createdAt', 'cover', 'tags']) });
    return docs.map(d => { const f = d.fields || {};
      return { id: idOf(d), title: str(f, 'title') || 'untitled', description: str(f, 'description'), author: str(f, 'author') || 'unknown maker', username: str(f, 'username'),
        uid: str(f, 'uid'), cover: str(f, 'cover'), createdAt: (f.createdAt && f.createdAt.timestampValue) || '',
        tags: ((f.tags && f.tags.arrayValue && f.tags.arrayValue.values) || []).map(v => v.stringValue || '').filter(Boolean) }; });
  }
  const gameFrom = d => { const f = d.fields || {};
    return { id: idOf(d), title: str(f, 'title') || 'untitled', description: str(f, 'description'), author: str(f, 'author') || 'unknown maker', username: str(f, 'username'),
      uid: str(f, 'uid'), cover: str(f, 'cover'), createdAt: (f.createdAt && f.createdAt.timestampValue) || '',
      tags: ((f.tags && f.tags.arrayValue && f.tags.arrayValue.values) || []).map(v => v.stringValue || '').filter(Boolean) }; };
  // one game by id, without its files (they can be big)
  async function game(id) {
    if (!ID_OK.test(String(id))) return null;
    const mask = ['title', 'description', 'author', 'username', 'uid', 'createdAt', 'cover', 'tags'].map(k => 'mask.fieldPaths=' + k).join('&');
    const r = await fetch(base + '/games/' + encodeURIComponent(id) + key + '&' + mask);
    if (r.status === 404) return null;
    if (!r.ok) throw new Error('Firestore said ' + r.status);
    return gameFrom(await r.json());
  }
  async function names(collection) {
    return (await query({ from: [{ collectionId: collection }], select: sel(['__name__']), limit: 10000 })).map(idOf);
  }
  async function stats() {
    const out = { likes: {}, installs: {}, featured: new Set() };
    try {
      const [l, i, f] = await Promise.all([names('likes'), names('installs'), names('featured')]);
      for (const n of l) { const k = n.indexOf('_'); if (k > 0) out.likes[n.slice(0, k)] = (out.likes[n.slice(0, k)] || 0) + 1; }
      for (const n of i) { const k = n.indexOf('_'); if (k > 0) out.installs[n.slice(0, k)] = (out.installs[n.slice(0, k)] || 0) + 1; }
      for (const n of f) out.featured.add(n);
    } catch (e) { /* optional */ }
    return out;
  }
  // comments are written in the app; the website only shows them
  async function comments(gameId) {
    const docs = await query({ from: [{ collectionId: 'comments' }], where: { fieldFilter: { field: { fieldPath: 'gameId' }, op: 'EQUAL', value: { stringValue: String(gameId) } } }, limit: 100 });
    return docs.map(d => { const f = d.fields || {}; return { author: str(f, 'author') || 'Maker', text: str(f, 'text'), createdAt: (f.createdAt && f.createdAt.timestampValue) || '' }; })
      .sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  }

  const picCache = {};
  function authorPic(uid) {
    if (!uid) return Promise.resolve('');
    if (!picCache[uid]) picCache[uid] = fetch(base + '/users/' + encodeURIComponent(uid) + key).then(r => r.ok ? r.json() : null)
      .then(d => { const v = d && d.fields && str(d.fields, 'avatar'); return okImg(v) ? v : ''; }).catch(() => '');
    return picCache[uid];
  }
  function toPost(d) { const f = d.fields || {};
    return { id: idOf(d), title: str(f, 'title'), summary: str(f, 'summary'), body: str(f, 'body'), author: str(f, 'author'), uid: str(f, 'uid'),
      createdAt: (f.createdAt && f.createdAt.timestampValue) || '', updatedAt: (f.updatedAt && f.updatedAt.timestampValue) || '' };
  }
  async function posts(limit, withBody) {
    const docs = await query({ from: [{ collectionId: 'posts' }], orderBy: [{ field: { fieldPath: 'createdAt' }, direction: 'DESCENDING' }], limit: limit || 20,
      select: sel(['title', 'summary', 'author', 'uid', 'createdAt', 'updatedAt'].concat(withBody ? ['body'] : [])) });
    return docs.map(toPost);
  }
  async function post(id) {
    const r = await fetch(base + '/posts/' + encodeURIComponent(id) + key);
    if (!r.ok) return null;
    return toPost(await r.json());
  }

  // ---------- small helpers ----------
  const date = iso => { const d = new Date(iso); return isNaN(d) ? '' : (d.getMonth() + 1) + '-' + d.getDate() + '-' + d.getFullYear(); };
  function hash(s) { let h = 5381; for (let i = 0; i < s.length; i++) h = ((h * 33) ^ s.charCodeAt(i)) >>> 0; return h; }

  // "BY NAME // 12-7-2026" chip, with the maker's picture (or the LoveForge logo for the team)
  function chip(name, uid, iso, team) {
    const c = el('div', 'chip');
    const i = el('i');
    if (team) i.style.backgroundImage = 'url("assets/logo.png?v=2")'; // posts fall back to the LoveForge logo
    else { i.className = 'nopic'; i.textContent = (name || '?').charAt(0).toUpperCase(); }
    authorPic(uid).then(p => { if (p) { i.className = ''; i.textContent = ''; i.style.backgroundImage = 'url("' + p + '")'; } });
    c.append(i, el('span', '', 'by ' + name + (iso ? ' / ' + date(iso) : '')));
    return c;
  }

  // post text: blank line = new paragraph, # / ## headings, - lists, **bold**, [text](https://link). Built with DOM nodes, never innerHTML.
  function inline(parent, text) {
    const re = /\*\*(.+?)\*\*|\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g;
    let last = 0, m;
    while ((m = re.exec(text))) {
      if (m.index > last) parent.appendChild(document.createTextNode(text.slice(last, m.index)));
      if (m[1] != null) parent.appendChild(el('b', '', m[1]));
      else { const a = el('a', '', m[2]); a.href = m[3]; a.target = '_blank'; a.rel = 'noopener noreferrer'; parent.appendChild(a); }
      last = re.lastIndex;
    }
    if (last < text.length) parent.appendChild(document.createTextNode(text.slice(last)));
  }
  function render(text, into) {
    into.innerHTML = '';
    let list = null;
    for (const block of String(text).replace(/\r/g, '').split(/\n{2,}/)) {
      const lines = block.split('\n');
      for (const line of lines) {
        const t = line.trim();
        if (!t) continue;
        let m;
        if ((m = /^(#{1,2})\s+(.*)$/.exec(t))) { list = null; const h = el(m[1].length === 1 ? 'h2' : 'h3'); inline(h, m[2]); into.appendChild(h); }
        else if ((m = /^[-*]\s+(.*)$/.exec(t))) { if (!list) { list = el('ul'); into.appendChild(list); } const li = el('li'); inline(li, m[1]); list.appendChild(li); }
        else { list = null; const p = el('p'); inline(p, t); into.appendChild(p); }
      }
      list = null;
    }
  }

  // ---------- the 3D game box ----------
  // The box takes its colour from the cover picture.
  function colourFrom(cover, apply) {
    const img = new Image();
    img.onload = () => {
      try {
        const c = document.createElement('canvas'); c.width = c.height = 8;
        const x = c.getContext('2d'); x.drawImage(img, 0, 0, 8, 8);
        const d = x.getImageData(0, 0, 8, 8).data;
        let r = 0, g = 0, b = 0;
        for (let i = 0; i < d.length; i += 4) { r += d[i]; g += d[i + 1]; b += d[i + 2]; }
        const n = d.length / 4; r /= n * 255; g /= n * 255; b /= n * 255;
        const mx = Math.max(r, g, b), mn = Math.min(r, g, b), l = (mx + mn) / 2;
        let h = 0, s = 0;
        if (mx !== mn) {
          const dd = mx - mn; s = l > .5 ? dd / (2 - mx - mn) : dd / (mx + mn);
          h = mx === r ? (g - b) / dd + (g < b ? 6 : 0) : mx === g ? (b - r) / dd + 2 : (r - g) / dd + 4; h *= 60;
        }
        apply(Math.round(h), Math.round(Math.min(.75, Math.max(.0, s * 1.15)) * 100), Math.round(Math.min(.62, Math.max(.1, l)) * 100));
      } catch (e) { /* keep the default colour */ }
    };
    img.src = cover;
  }

  function box(g, opts) {
    opts = opts || {};
    const b = el('article', 'gbox');
    b.tabIndex = 0; b.setAttribute('role', 'button'); b.setAttribute('aria-label', g.title + ' by ' + g.author);
    const hue = hash(g.id || g.title) % 360;
    const paint = (h, s, l) => { b.style.setProperty('--c', h + ' ' + s + '% ' + l + '%'); b.style.setProperty('--ink2', l > 50 ? '#111' : '#f2f2f2'); };
    paint(hue, 45, 52);
    const cube = el('div', 'cube');
    const front = el('div', 'face front');
    front.append(el('div', 'by', 'by ' + g.author), el('div', 'ttl', g.title));
    const pfp = el('div', 'pfp', (g.author || '?').trim().charAt(0).toUpperCase());
    front.appendChild(pfp);
    const shot = el('div', 'shot');
    if (okImg(g.cover)) { shot.style.backgroundImage = 'url("' + g.cover + '")'; colourFrom(g.cover, paint); } else { shot.classList.add('empty'); shot.textContent = '♥'; }
    front.appendChild(shot);
    const spine = el('div', 'face spine'); spine.appendChild(el('span', '', g.title + ' by ' + g.author));
    cube.append(front, spine, el('div', 'face side'), el('div', 'face top'), el('div', 'face bottom'), el('div', 'face back'));
    b.append(cube, el('div', 'shadow'));
    if (opts.stats) b.appendChild(el('div', 'stats', opts.stats));
    authorPic(g.uid).then(p => { if (p) { pfp.style.backgroundImage = 'url("' + p + '")'; pfp.textContent = ''; } });
    return b;
  }

  // ---------- game popup ----------
  let statsCache = null;
  function closeModal() { const m = document.getElementById('modal'); if (m) m.remove(); document.removeEventListener('keydown', onKey); }
  function onKey(e) { if (e.key === 'Escape') closeModal(); }
  // the inside of a game page: used by the popup on the games page and by the /g/<id> page
  function gameCard(g, x) {
    const card = el('div', 'card');
    const left = el('div'); left.appendChild(box(g));
    const right = el('div');
    right.appendChild(el('h2', '', g.title));
    right.appendChild(chip(g.author + (g.username ? ' (@' + g.username + ')' : ''), g.uid, g.createdAt));
    const st = el('div', 'tags');
    const paintStats = s => { st.textContent = s ? (s.likes[g.id] || 0) + ' likes / ' + (s.installs[g.id] || 0) + ' installs' : ''; };
    paintStats(statsCache);
    if (!statsCache) stats().then(s => { statsCache = s; paintStats(s); }).catch(() => {});
    right.appendChild(st);
    if (g.description) right.appendChild(el('p', 'desc', g.description));
    if (g.tags.length) right.appendChild(el('div', 'tags', g.tags.join(' / ')));
    // loveforge://game/<id> opens the game inside the app (only works once LoveForge is installed)
    const play = el('a', 'btn', 'play in loveforge');
    if (ID_OK.test(g.id)) play.href = 'loveforge://game/' + g.id;
    const row = el('div', 'row'); row.appendChild(play);
    if (ID_OK.test(g.id)) {
      const link = gameLink(g.id);
      const copy = el('button', 'btn light', 'copy link');
      copy.onclick = async () => {
        try { await navigator.clipboard.writeText(link); copy.textContent = 'copied'; } catch (e) { window.prompt('copy this link', link); }
        setTimeout(() => { copy.textContent = 'copy link'; }, 1500);
      };
      const fo = el('a', 'btn light', 'game forum'); fo.href = root + 'forum.html?game=' + g.id;
      row.append(copy, fo);
    }
    right.appendChild(row);
    const dl = el('p', 'desc'); dl.style.marginTop = '14px';
    const dla = el('a', '', 'download loveforge'); dla.href = DOWNLOAD_URL; dla.setAttribute('download', '');
    dl.append(document.createTextNode("dont have it yet? "), dla, document.createTextNode('.'));
    right.appendChild(dl);
    const cm = el('div', 'cmwrap'); right.appendChild(cm);
    comments(g.id).then(list => {
      if (!list.length) return;
      cm.appendChild(el('div', 'tags', 'comments (' + list.length + ')'));
      for (const c of list.slice(-20)) {
        const d = el('div', 'cmt'); const w = el('b', '', c.author); const t = el('span', '', ' ' + c.text);
        d.append(w, t); cm.appendChild(d);
      }
      cm.appendChild(el('div', 'tags', 'join the conversation in the app or on the forum'));
    }).catch(() => {});
    if (x) card.appendChild(x);
    card.append(left, right);
    return card;
  }
  function openGame(g) {
    closeModal();
    const m = el('div', 'modal'); m.id = 'modal';
    m.onclick = e => { if (e.target === m) closeModal(); };
    const x = el('button', 'x', '×'); x.setAttribute('aria-label', 'close'); x.onclick = closeModal;
    m.appendChild(gameCard(g, x)); document.body.appendChild(m);
    document.addEventListener('keydown', onKey); x.focus();
  }
  function clickable(b, g) {
    b.onclick = () => openGame(g);
    b.onkeydown = e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); openGame(g); } };
    return b;
  }
  stats().then(s => { statsCache = s; });

  document.addEventListener('DOMContentLoaded', chrome);
  return { gameFrom, query, sel, idOf, str, root, gameLink, threadLink, game, gameCard, openGame, comments, FIREBASE, DOWNLOAD_URL, base, key, el, games, stats, posts, post, authorPic, box, clickable, chip, render, date, okImg, toPost };
})();
