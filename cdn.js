// CDN viewer: reads a published game straight from Firestore and shows what is stored (code files, pictures, sounds, fonts).
// Read only. Everything it shows is built with DOM nodes (textContent), never innerHTML.
(function () {
  const $ = id => document.getElementById(id);
  const el = LF.el;
  const MIME = { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', bmp: 'image/bmp', tga: 'application/octet-stream',
    ogg: 'audio/ogg', wav: 'audio/wav', mp3: 'audio/mpeg', flac: 'audio/flac', ttf: 'font/ttf', otf: 'font/otf' };
  const ID = /^[A-Za-z0-9_-]{1,64}$/;
  const str = (f, k) => (f && f[k] && f[k].stringValue) || '';
  const int = (f, k) => parseInt((f && f[k] && f[k].integerValue) || '0', 10) || 0;
  const kb = n => n >= 1048576 ? (n / 1048576).toFixed(2) + ' MB' : n >= 1024 ? (n / 1024).toFixed(1) + ' KB' : n + ' B';
  const ext = p => (p.split('.').pop() || '').toLowerCase();
  let urls = [];
  let fontN = 0;

  async function get(url, opts) {
    const r = await fetch(url, opts);
    let body = null;
    try { body = await r.json(); } catch (e) { /* not json */ }
    if (!r.ok) {
      const m = body && body.error && (body.error.message || body.error.status);
      const e = new Error((m || 'request failed') + ' (HTTP ' + r.status + ')');
      e.status = r.status;
      throw e;
    }
    return body;
  }
  function unb64(t) { const b = atob(t), o = new Uint8Array(b.length); for (let i = 0; i < b.length; i++) o[i] = b.charCodeAt(i); return o; }

  // ---------- the list of games ----------
  async function loadList() {
    const box = $('games');
    box.textContent = 'Loading...';
    try {
      const rows = await get(LF.base + ':runQuery' + LF.key, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ structuredQuery: {
        from: [{ collectionId: 'games' }], orderBy: [{ field: { fieldPath: 'createdAt' }, direction: 'DESCENDING' }], limit: 60,
        select: { fields: ['title', 'assetCount', 'assetBytes', 'updatedAt'].map(f => ({ fieldPath: f })) } } }) });
      const docs = rows.filter(r => r.document).map(r => r.document);
      box.textContent = '';
      if (!docs.length) { box.textContent = 'No games published yet.'; return; }
      for (const d of docs) {
        const id = d.name.split('/').pop(), f = d.fields || {};
        const it = el('div', 'item'); it.setAttribute('role', 'listitem'); it.tabIndex = 0;
        it.append(el('span', 't', str(f, 'title') || 'Untitled'),
          el('span', 'm mono', id),
          el('span', 'm', int(f, 'assetCount') + ' file' + (int(f, 'assetCount') === 1 ? '' : 's') + ' · ' + kb(int(f, 'assetBytes'))));
        const open = () => { $('gid').value = id; show(id); };
        it.onclick = open;
        it.onkeydown = e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); open(); } };
        box.appendChild(it);
      }
    } catch (e) { box.textContent = 'Could not load the list: ' + e.message; }
  }

  // ---------- one game ----------
  async function fetchAssets(id) {
    const found = new Map();
    let page = '', docs = 0;
    do {
      const r = await get(LF.base + '/games/' + encodeURIComponent(id) + '/assets' + LF.key + '&pageSize=20' + (page ? '&pageToken=' + encodeURIComponent(page) : ''));
      for (const d of r.documents || []) {
        docs++;
        const f = d.fields || {}, p = str(f, 'path');
        if (!p) continue;
        const part = int(f, 'part'), parts = Math.max(1, int(f, 'parts'));
        if (!found.has(p)) found.set(p, { parts, chunks: new Map() });
        found.get(p).chunks.set(part, unb64(str(f, 'data')));
      }
      page = r.nextPageToken || '';
    } while (page);
    return { found, docs };
  }

  function preview(path, bytes) {
    const e = ext(path), cell = el('td', 'prev');
    const type = MIME[e];
    if (!type || !bytes) return cell;
    const url = URL.createObjectURL(new Blob([bytes], { type }));
    urls.push(url);
    if (/^(png|jpe?g|bmp)$/.test(e)) {
      const img = el('img'); img.alt = path; img.src = url;
      img.onerror = () => { img.replaceWith(el('span', 'bad', 'will not display (corrupt?)')); };
      cell.appendChild(img);
    } else if (/^(ogg|wav|mp3|flac)$/.test(e)) {
      const a = el('audio'); a.controls = true; a.preload = 'none'; a.src = url; cell.appendChild(a);
    } else if (/^(ttf|otf)$/.test(e)) {
      const name = 'cdnfont' + (fontN++);
      const s = el('span', null, 'The quick brown fox 0123');
      s.style.fontSize = '20px';
      try {
        new FontFace(name, bytes.slice().buffer).load().then(ff => { document.fonts.add(ff); s.style.fontFamily = '"' + name + '"'; }).catch(() => { s.textContent = 'font will not load'; s.className = 'bad'; });
      } catch (err) { s.textContent = 'font will not load'; s.className = 'bad'; }
      cell.appendChild(s);
    }
    return cell;
  }

  async function show(id) {
    const out = $('out');
    for (const u of urls) URL.revokeObjectURL(u);
    urls = [];
    out.textContent = '';
    history.replaceState(null, '', '?g=' + encodeURIComponent(id));
    if (!ID.test(id)) { out.appendChild(el('p', 'warn', 'That is not a valid game id.')); return; }
    out.appendChild(el('p', 'msg', 'Loading...'));
    let game;
    try { game = await get(LF.base + '/games/' + encodeURIComponent(id) + LF.key); }
    catch (e) { out.textContent = ''; out.appendChild(el('p', 'warn', 'Could not read that game: ' + e.message)); return; }

    const f = game.fields || {};
    const declaredCount = int(f, 'assetCount'), declaredBytes = int(f, 'assetBytes');
    out.textContent = '';
    out.appendChild(el('h3', null, str(f, 'title') || 'Untitled'));
    const kv = el('div', 'kv');
    const add = (k, v) => { kv.append(el('b', null, k), el('span', null, v)); };
    add('Game id', id);
    add('Publisher', (str(f, 'author') || '?') + (str(f, 'username') ? ' (@' + str(f, 'username') + ')' : ''));
    add('Last published', (f.updatedAt && f.updatedAt.timestampValue) || '?');
    add('Declared pictures/sounds', declaredCount + ' file' + (declaredCount === 1 ? '' : 's') + ', ' + kb(declaredBytes));
    out.appendChild(kv);

    // code and text files live inside the game document itself
    const code = ((f.files && f.files.arrayValue && f.files.arrayValue.values) || []).map(v => { const m = (v.mapValue && v.mapValue.fields) || {}; return { path: str(m, 'path'), size: str(m, 'text').length }; });
    out.appendChild(el('h3', null, 'Code and text files (' + code.length + ')'));
    const ct = el('table'); const cth = el('tr'); for (const h of ['File', 'Size']) cth.appendChild(el('th', null, h)); ct.appendChild(cth);
    for (const c of code) { const tr = el('tr'); tr.append(el('td', 'p', c.path), el('td', null, kb(c.size))); ct.appendChild(tr); }
    out.appendChild(ct);

    out.appendChild(el('h3', null, 'Pictures, sounds and fonts'));
    let assets;
    try { assets = await fetchAssets(id); }
    catch (e) {
      out.appendChild(el('p', 'warn', 'Could not read the assets from the server: ' + e.message + (e.status === 403 ? '. The Firestore rules are refusing reads of games/{id}/assets, so the new firestore.rules are not published (or not published to this project).' : '')));
      return;
    }
    const files = [];
    for (const [path, a] of assets.found) {
      const list = []; for (let n = 0; n < a.parts; n++) if (a.chunks.has(n)) list.push(a.chunks.get(n));
      let len = 0; for (const c of list) len += c.length;
      const bytes = new Uint8Array(len); let o = 0; for (const c of list) { bytes.set(c, o); o += c.length; }
      files.push({ path, have: list.length, parts: a.parts, bytes: list.length === a.parts ? bytes : null, size: len });
    }
    files.sort((a, b) => a.path.localeCompare(b.path));

    const complete = files.filter(x => x.bytes).length;
    if (!files.length && declaredCount === 0) {
      out.appendChild(el('p', 'warn', 'This game has no pictures or sounds on the server. Either it has none, or it was published from a LoveForge build that does not upload them. Publish it again from the newest build.'));
    } else if (!files.length) {
      out.appendChild(el('p', 'warn', 'The game says it has ' + declaredCount + ' file(s), but the server holds none (' + assets.docs + ' documents). The upload was refused or interrupted after the game itself was saved.'));
    } else if (complete !== declaredCount) {
      out.appendChild(el('p', 'warn', 'The game says it has ' + declaredCount + ' file(s), the server holds ' + complete + ' complete one(s).'));
    } else {
      out.appendChild(el('p', 'good', 'All ' + complete + ' file(s) are stored and complete (' + assets.docs + ' document' + (assets.docs === 1 ? '' : 's') + ').'));
    }

    if (files.length) {
      const t = el('table'); const h = el('tr');
      for (const x of ['File', 'Type', 'Size', 'Pieces', 'Preview', '']) h.appendChild(el('th', x === 'Type' || x === 'Pieces' ? 'hide-s' : null, x));
      t.appendChild(h);
      for (const x of files) {
        const tr = el('tr');
        tr.appendChild(el('td', 'p', x.path));
        tr.appendChild(el('td', 'hide-s', ext(x.path).toUpperCase()));
        tr.appendChild(el('td', null, kb(x.size)));
        tr.appendChild(el('td', (x.bytes ? 'ok' : 'bad') + ' hide-s', x.have + ' / ' + x.parts + (x.bytes ? '' : ' missing')));
        tr.appendChild(preview(x.path, x.bytes));
        const dl = el('td');
        if (x.bytes) {
          const a = el('a', 'dl', 'Download');
          a.href = URL.createObjectURL(new Blob([x.bytes], { type: MIME[ext(x.path)] || 'application/octet-stream' }));
          urls.push(a.href);
          a.download = x.path.split('/').pop();
          dl.appendChild(a);
        }
        tr.appendChild(dl);
        t.appendChild(tr);
      }
      out.appendChild(t);
    }
  }

  // ---------- delivery test ----------
  // Does exactly what the app does (anonymous sign-in, game document, picture in chunks), then reads it back like any visitor would.
  const CHUNK = 510000; // same as the app: raw bytes per document
  const b64 = bytes => { let s = ''; for (let i = 0; i < bytes.length; i += 8192) s += String.fromCharCode.apply(null, bytes.subarray(i, i + 8192)); return btoa(s); };
  const same = (a, b) => { if (a.length !== b.length) return false; for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return false; return true; };
  const sf = v => ({ stringValue: v });
  const nf = v => ({ integerValue: String(v) });

  function makePng() {
    return new Promise(res => {
      const c = document.createElement('canvas'); c.width = 96; c.height = 64;
      const g = c.getContext('2d');
      g.fillStyle = '#ff00e0'; g.fillRect(0, 0, 96, 64); g.fillStyle = '#fff'; g.fillRect(8, 8, 80, 48); g.fillStyle = '#222'; g.font = '16px sans-serif'; g.fillText('delivered', 14, 38);
      c.toBlob(b => b.arrayBuffer().then(ab => res(new Uint8Array(ab))), 'image/png');
    });
  }

  async function runTest() {
    const out = $('tout'), btn = $('trun');
    out.textContent = ''; btn.disabled = true;
    for (const u of urls) URL.revokeObjectURL(u);
    urls = [];
    const ul = el('ul', 'steps'); out.appendChild(ul);
    const step = (ok, text) => { const li = el('li', ok === true ? 'ok' : ok === false ? 'bad' : null, (ok === true ? '✓ ' : ok === false ? '✗ ' : '… ') + text); ul.appendChild(li); return li; };
    const api = async (url, opts) => { try { return await get(url, opts); } catch (e) { throw e; } };
    let token = '', uid = '', gameId = '', wrote = [];
    try {
      // 1. sign in the way the app does
      const au = await api('https://identitytoolkit.googleapis.com/v1/accounts:signUp' + LF.key, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ returnSecureToken: true }) });
      token = au.idToken; uid = au.localId;
      step(true, 'Signed in anonymously (like the app does).');
      const H = { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token };

      // 2. what to send
      const pick = $('tfile').files[0];
      let pic;
      if (pick) {
        if (pick.size > 3 * 1024 * 1024) throw new Error('That picture is bigger than 3 MB, the limit per file.');
        pic = new Uint8Array(await pick.arrayBuffer());
      } else pic = await makePng();
      const picName = 'selftest/' + (pick ? pick.name.replace(/[^A-Za-z0-9._-]/g, '_') : 'delivered.png');
      const big = new Uint8Array(1200000);
      for (let i = 0; i < big.length; i += 65536) crypto.getRandomValues(big.subarray(i, Math.min(i + 65536, big.length)));
      const sendList = [{ path: picName, data: pic }, { path: 'selftest/big.png', data: big }];
      step(true, 'Prepared ' + sendList.length + ' files: ' + sendList.map(x => x.path + ' (' + kb(x.data.length) + ')').join(', ') + '.');

      // 3. the game document
      const now = new Date().toISOString();
      const created = await api(LF.base + '/games' + LF.key, { method: 'POST', headers: H, body: JSON.stringify({ fields: {
        title: sf('LoveForge delivery test (temporary)'), description: sf('Deleted right after the test.'), author: sf('self-test'), username: sf('selftest'), uid: sf(uid),
        tags: { arrayValue: { values: [] } }, createdAt: { timestampValue: now }, updatedAt: { timestampValue: now },
        assetCount: nf(sendList.length), assetBytes: nf(sendList.reduce((n, x) => n + x.data.length, 0)),
        files: { arrayValue: { values: [{ mapValue: { fields: { path: sf('main.lua'), text: sf('-- test') } } }] } } } }) });
      gameId = created.name.split('/').pop();
      step(true, 'Game document accepted by the rules (id ' + gameId + ').');

      // 4. the pictures, in chunks
      for (let i = 0; i < sendList.length; i++) {
        const f = sendList[i], parts = Math.max(1, Math.ceil(f.data.length / CHUNK));
        for (let n = 0; n < parts; n++) {
          const aid = 'f' + i + 'p' + n;
          const li = step(null, 'Uploading ' + f.path + ' piece ' + (n + 1) + ' of ' + parts + '...');
          try {
            await api(LF.base + '/games/' + gameId + '/assets/' + aid + LF.key, { method: 'PATCH', headers: H, body: JSON.stringify({ fields: { path: sf(f.path), part: nf(n), parts: nf(parts), data: sf(b64(f.data.subarray(n * CHUNK, (n + 1) * CHUNK))) } }) });
          } catch (e) { li.className = 'bad'; li.textContent = '✗ ' + f.path + ' piece ' + (n + 1) + ' was refused: ' + e.message + (e.status === 403 ? ' - the rules do not allow this write. Publish the newest firestore.rules to project ' + LF.FIREBASE.projectId + '.' : ''); throw new Error('stop'); }
          wrote.push(aid);
          li.className = 'ok'; li.textContent = '✓ ' + f.path + ' piece ' + (n + 1) + ' of ' + parts + ' accepted.';
        }
      }

      // 5. read it back as a visitor (no sign-in)
      const back = await fetchAssets(gameId);
      let all = true;
      for (const f of sendList) {
        const a = back.found.get(f.path);
        let bytes = null;
        if (a) { const list = []; for (let n = 0; n < a.parts; n++) if (a.chunks.has(n)) list.push(a.chunks.get(n)); if (list.length === a.parts) { let len = 0; for (const c of list) len += c.length; bytes = new Uint8Array(len); let o = 0; for (const c of list) { bytes.set(c, o); o += c.length; } } }
        if (!bytes) { step(false, f.path + ' did not come back complete.'); all = false; continue; }
        if (!same(bytes, f.data)) { step(false, f.path + ' came back different (' + bytes.length + ' bytes, expected ' + f.data.length + ').'); all = false; continue; }
        const li = step(true, f.path + ' came back identical (' + kb(bytes.length) + ').');
        if (f === sendList[0]) {
          const url = URL.createObjectURL(new Blob([bytes], { type: MIME[ext(f.path)] || 'image/png' })); urls.push(url);
          const img = el('img'); img.alt = f.path; img.src = url; img.onerror = () => img.replaceWith(el('span', 'bad', 'the browser cannot display these bytes as a picture'));
          li.appendChild(img);
        }
      }
      out.appendChild(el('p', all ? 'good' : 'warn', all ? 'Delivery works: the server stored the picture and gave it back unchanged. If a game still shows no picture, the problem is in the app, not the server.' : 'Delivery is broken, see the lines above.'));
    } catch (e) {
      if (e.message !== 'stop') step(false, 'Stopped: ' + e.message + (e.status === 400 && !token ? ' (is Anonymous sign-in enabled in Firebase Authentication?)' : e.status === 403 ? ' - the rules refused this. Publish the newest firestore.rules.' : ''));
      out.appendChild(el('p', 'warn', 'Delivery does not work yet. The red line above is the exact reason the server gave.'));
    } finally {
      // 6. clean up the test game
      if (gameId && token) {
        try {
          const H2 = { Authorization: 'Bearer ' + token };
          for (const aid of wrote) await fetch(LF.base + '/games/' + gameId + '/assets/' + aid + LF.key, { method: 'DELETE', headers: H2 });
          const d = await fetch(LF.base + '/games/' + gameId + LF.key, { method: 'DELETE', headers: H2 });
          step(d.ok, d.ok ? 'Test game deleted again.' : 'Could not delete the test game (HTTP ' + d.status + '). Its id is ' + gameId + '; delete it from the admin page.');
        } catch (e) { step(false, 'Could not delete the test game: ' + e.message + ' (id ' + gameId + ').'); }
      }
      btn.disabled = false;
      loadList();
    }
  }
  $('trun').onclick = runTest;

  $('go').onclick = () => show($('gid').value.trim());
  $('gid').onkeydown = e => { if (e.key === 'Enter') show($('gid').value.trim()); };
  loadList();
  const q = new URLSearchParams(location.search).get('g');
  if (q) { $('gid').value = q; show(q); }
})();
