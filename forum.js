// the forum page. anyone can read. posting needs a google sign in (same account as the app)
(function () {
  const { el, base, key, query, idOf, str } = LF;
  const root = document.getElementById('forum');
  const CATS = ['general', 'help', 'showcase', 'ideas', 'bugs'];
  const ID_OK = /^[A-Za-z0-9_-]{1,64}$/;
  // forum.html?game=<id> shows one game's own forum (threads carrying that hidden gameId)
  const gp = new URLSearchParams(location.search).get('game');
  const gameId = gp && ID_OK.test(gp) ? gp : '';
  let user = null, profile = { name: '', username: '' }, admin = false, threads = null, cat = '', lastPost = 0;
  let auth = null;

  const ts = (f, k) => (f[k] && f[k].timestampValue) || '';
  const S = v => ({ stringValue: v });
  const thread = d => { const f = d.fields || {}; return { id: idOf(d), title: str(f, 'title'), body: str(f, 'body'), category: str(f, 'category') || 'general', gameId: str(f, 'gameId'), uid: str(f, 'uid'), author: str(f, 'author') || 'maker', createdAt: ts(f, 'createdAt'), lastAt: ts(f, 'lastAt'), pinned: !!(f.pinned && f.pinned.booleanValue), locked: !!(f.locked && f.locked.booleanValue) }; };
  const reply = d => { const f = d.fields || {}; return { id: idOf(d), threadId: str(f, 'threadId'), uid: str(f, 'uid'), author: str(f, 'author') || 'maker', text: str(f, 'text'), createdAt: ts(f, 'createdAt') }; };
  function when(iso) {
    if (!iso) return '';
    const m = Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 60000));
    return m < 1 ? 'just now' : m < 60 ? m + 'm ago' : m < 1440 ? Math.round(m / 60) + 'h ago' : new Date(iso).toLocaleDateString();
  }

  // ---------- talking to firestore ----------
  async function send(path, method, body) {
    const h = { 'Content-Type': 'application/json' };
    if (user) h.Authorization = 'Bearer ' + await user.getIdToken();
    const r = await fetch(base + path, { method, headers: h, body: body ? JSON.stringify(body) : undefined });
    if (!r.ok) {
      const e = new Error(r.status === 403 ? 'the server said no. are you signed in, not banned, and is the thread unlocked' : 'that didnt work (' + r.status + ')');
      e.status = r.status; throw e;
    }
    return r.status === 204 ? null : r.json();
  }
  const loadThreads = async () => (await query(gameId
    ? { from: [{ collectionId: 'threads' }], where: { fieldFilter: { field: { fieldPath: 'gameId' }, op: 'EQUAL', value: S(gameId) } }, limit: 100 }
    : { from: [{ collectionId: 'threads' }], orderBy: [{ field: { fieldPath: 'lastAt' }, direction: 'DESCENDING' }], limit: 100 }))
    .map(thread).sort((a, b) => (b.pinned - a.pinned) || b.lastAt.localeCompare(a.lastAt));
  const loadReplies = async id => (await query({ from: [{ collectionId: 'replies' }], where: { fieldFilter: { field: { fieldPath: 'threadId' }, op: 'EQUAL', value: S(id) } }, limit: 300 }))
    .map(reply).sort((a, b) => a.createdAt.localeCompare(b.createdAt));

  // ---------- signing in ----------
  async function signIn() {
    try { await auth.signInWithPopup(new firebase.auth.GoogleAuthProvider()); }
    catch (e) {
      alert(e.code === 'auth/unauthorized-domain' ? 'this address isnt allowed in firebase yet (authentication, settings, authorized domains)'
        : e.code === 'auth/popup-closed-by-user' ? 'sign in was cancelled' : (e.message || 'couldnt sign in'));
    }
  }
  function authBox() {
    const w = el('span', 'fwho');
    if (user) {
      w.append('signed in as ' + (profile.name || 'maker') + ' ');
      const o = el('button', 'btn light small', 'sign out'); o.onclick = () => auth.signOut(); w.appendChild(o);
    } else {
      const b = el('button', 'btn small', 'sign in with google'); b.onclick = signIn; w.appendChild(b);
    }
    return w;
  }

  // ---------- list ----------
  async function showList() {
    if (window.LF_THREAD) { location.href = LF.root + 'forum.html'; return; } // opened from a /f/<id> link
    location.hash = '';
    root.innerHTML = '';
    const bar = el('div', 'fbar');
    const sel = el('select'); sel.setAttribute('aria-label', 'topic');
    for (const c of gameId ? [] : [''].concat(CATS, ['in-game'])) { const o = el('option', '', c || 'all topics'); o.value = c; sel.appendChild(o); }
    sel.value = cat; sel.onchange = () => { cat = sel.value; draw(); };
    const nb = el('button', 'btn small', 'new thread'); nb.onclick = showCompose;
    if (gameId) { const gb = el('p', 'fgame', 'you are looking at one games forum. '); const al = el('a', '', 'see the whole forum'); al.href = 'forum.html'; gb.appendChild(al); root.appendChild(gb); }
    if (!gameId) bar.appendChild(sel);
    bar.append(nb, el('span', 'grow'), authBox());
    const msg = el('p', 'msg', 'loading threads'); msg.id = 'fmsg';
    const rows = el('ul', 'frows');
    root.append(bar, msg, rows);
    function draw() {
      rows.innerHTML = '';
      const list = (threads || []).filter(t => !cat || t.category === cat);
      msg.textContent = threads && !list.length ? 'no threads here yet. start one' : '';
      for (const t of list) {
        const li = el('li', 'frow' + (t.pinned ? ' pinned' : '')); li.tabIndex = 0;
        const top = el('div', 'ft', ''); top.append(el('span', 'fcat ' + t.category, t.category));
        if (t.pinned) top.appendChild(el('span', 'fflag', 'pinned'));
        if (t.locked) top.appendChild(el('span', 'fflag', 'locked'));
        top.appendChild(el('b', '', t.title));
        li.append(top, el('div', 'fmeta', 'by ' + t.author + ' / ' + when(t.lastAt)));
        li.onclick = () => showThread(t); li.onkeydown = e => { if (e.key === 'Enter') showThread(t); };
        rows.appendChild(li);
      }
    }
    try { threads = await loadThreads(); draw(); }
    catch (e) { msg.textContent = 'couldnt load the forum right now (pbird)'; }
  }

  // ---------- new thread ----------
  function showCompose() {
    if (!user) { signIn(); return; }
    root.innerHTML = '';
    const back = el('a', 'fback', 'back'); back.href = '#'; back.onclick = e => { e.preventDefault(); showList(); };
    const f = el('form', 'fform');
    const c = el('select'); if (gameId) c.style.display = 'none'; for (const x of CATS) { const o = el('option', '', x); o.value = x; c.appendChild(o); }
    const t = el('input'); t.type = 'text'; t.maxLength = 80; t.placeholder = 'title'; t.setAttribute('aria-label', 'title');
    const b = el('textarea'); b.maxLength = 2000; b.placeholder = 'what do you wanna talk about'; b.setAttribute('aria-label', 'thread text');
    const go = el('button', 'btn', 'post'); go.type = 'submit';
    const st = el('span', 'status'); const row = el('div', 'row'); row.append(go, st);
    f.append(c, t, b, row);
    f.onsubmit = async e => {
      e.preventDefault();
      const ti = t.value.trim(), bo = b.value.trim();
      if (ti.length < 3) { st.textContent = 'give it a title (at least 3 letters)'; st.className = 'status err'; return; }
      if (!bo) { st.textContent = 'write something first'; st.className = 'status err'; return; }
      if (Date.now() - lastPost < 15000) { st.textContent = 'slow down a little and wait a few seconds'; st.className = 'status err'; return; }
      go.disabled = true;
      try {
        const now = { timestampValue: new Date().toISOString() };
        const fields = { title: S(ti), body: S(bo), category: S(gameId ? 'in-game' : c.value), uid: S(user.uid), author: S(profile.name.slice(0, 30)), username: S(profile.username.slice(0, 20)), createdAt: now, lastAt: now };
        if (gameId) fields.gameId = S(gameId);
        const d = await send('/threads', 'POST', { fields });
        lastPost = Date.now(); threads = null; showThread(thread(d));
      } catch (err) { st.textContent = err.message; st.className = 'status err'; go.disabled = false; }
    };
    root.append(back, el('h2', '', 'new thread'), f);
  }

  // ---------- one thread ----------
  async function showThread(t) {
    if (!window.LF_THREAD) location.hash = 't=' + t.id;
    root.innerHTML = '';
    const back = el('a', 'fback', 'back to the forum'); back.href = '#'; back.onclick = e => { e.preventDefault(); showList(); };
    const wrap = el('div', 'fthread');
    root.append(back, wrap);
    const note = el('p', 'status'); const box = el('div');
    function head() {
      wrap.innerHTML = '';
      wrap.append(el('span', 'fcat ' + t.category, t.category), el('h1', '', t.title), el('div', 'fmeta', 'by ' + t.author + ' / ' + when(t.createdAt) + (t.pinned ? ' / pinned' : '') + (t.locked ? ' / locked' : '')), el('div', 'fbody', t.body));
      const acts = el('div', 'fact');
      const cp = el('button', '', 'copy link');
      cp.onclick = async () => { try { await navigator.clipboard.writeText(LF.threadLink(t.id)); cp.textContent = 'copied'; setTimeout(() => { cp.textContent = 'copy link'; }, 1500); } catch (e) { note.textContent = LF.threadLink(t.id); } };
      acts.appendChild(cp);
      if (user && (user.uid === t.uid || admin)) {
        const d = el('button', '', 'delete thread');
        d.onclick = async () => {
          if (!confirm('delete this thread and its replies')) return;
          try {
            for (const r of await loadReplies(t.id)) { try { await send('/replies/' + r.id, 'DELETE'); } catch (e) { /* not ours */ } }
            await send('/threads/' + t.id, 'DELETE'); threads = null; showList();
          } catch (e) { note.textContent = e.message; note.className = 'status err'; }
        };
        acts.appendChild(d);
      }
      if (admin) for (const [k, on, off] of [['pinned', 'pin', 'unpin'], ['locked', 'lock', 'unlock']]) {
        const b = el('button', '', t[k] ? off : on);
        b.onclick = async () => {
          try { await send('/threads/' + t.id + '?updateMask.fieldPaths=' + k, 'PATCH', { fields: { [k]: { booleanValue: !t[k] } } }); t[k] = !t[k]; threads = null; head(); form(); }
          catch (e) { note.textContent = e.message; note.className = 'status err'; }
        };
        acts.appendChild(b);
      }
      wrap.appendChild(acts);
    }
    let list = [];
    function drawReplies() {
      box.innerHTML = '';
      if (!list.length) box.appendChild(el('p', 'msg', 'no replies yet'));
      for (const r of list) {
        const d = el('div', 'freply'); d.append(el('b', '', r.author), el('span', 'when', when(r.createdAt)));
        if (user && (user.uid === r.uid || admin)) {
          const x = el('button', '', 'delete');
          x.onclick = async () => {
            if (!confirm('delete this reply')) return;
            try { await send('/replies/' + r.id, 'DELETE'); list = list.filter(y => y.id !== r.id); drawReplies(); }
            catch (e) { note.textContent = e.message; note.className = 'status err'; }
          };
          d.appendChild(x);
        }
        d.appendChild(el('div', 'txt', r.text)); box.appendChild(d);
      }
    }
    const formBox = el('div');
    function form() {
      formBox.innerHTML = '';
      if (t.locked) { formBox.appendChild(el('p', 'msg', 'this thread is locked')); return; }
      if (!user) { const b = el('button', 'btn', 'sign in with google to reply'); b.onclick = signIn; formBox.appendChild(b); return; }
      const f = el('form', 'fform');
      const ta = el('textarea'); ta.maxLength = 1500; ta.placeholder = 'write a reply'; ta.setAttribute('aria-label', 'reply');
      const go = el('button', 'btn', 'reply'); go.type = 'submit'; const row = el('div', 'row'); row.append(go);
      f.append(ta, row);
      f.onsubmit = async e => {
        e.preventDefault();
        const text = ta.value.trim(); if (!text) return;
        if (Date.now() - lastPost < 8000) { note.textContent = 'slow down a little and wait a few seconds'; note.className = 'status err'; return; }
        go.disabled = true;
        try {
          const now = new Date().toISOString();
          const d = await send('/replies', 'POST', { fields: { threadId: S(t.id), uid: S(user.uid), author: S(profile.name.slice(0, 30)), username: S(profile.username.slice(0, 20)), text: S(text), createdAt: { timestampValue: now } } });
          try { await send('/threads/' + t.id + '?updateMask.fieldPaths=lastAt', 'PATCH', { fields: { lastAt: { timestampValue: now } } }); } catch (e) { /* the reply is in anyway */ }
          lastPost = Date.now(); note.textContent = ''; ta.value = ''; list.push(reply(d)); threads = null; drawReplies();
        } catch (err) { note.textContent = err.message; note.className = 'status err'; }
        go.disabled = false;
      };
      formBox.appendChild(f);
    }
    head(); root.append(box, note, formBox); form();
    try { list = await loadReplies(t.id); drawReplies(); } catch (e) { box.innerHTML = ''; box.appendChild(el('p', 'msg', 'couldnt load replies (pbird)')); }
  }

  // a link like forum.html#t=abc opens that thread
  async function openFromHash() {
    const m = window.LF_THREAD ? ['', window.LF_THREAD] : location.hash.match(/^#t=([A-Za-z0-9_-]{1,64})$/);
    if (!m || !ID_OK.test(m[1])) return showList();
    try {
      const r = await fetch(base + '/threads/' + m[1] + key);
      if (!r.ok) return showList();
      showThread(thread(await r.json()));
    } catch (e) { showList(); }
  }

  // ---------- start ----------
  if (location.protocol === 'file:' || typeof firebase === 'undefined') {
    // reading still works without the sign in library, posting just isn't offered
    auth = { signInWithPopup: async () => { alert('signing in needs the website to be online (not opened as a file)'); }, signOut() {} };
    openFromHash();
    return;
  }
  firebase.initializeApp(LF.FIREBASE);
  auth = firebase.auth();
  let first = true;
  auth.onAuthStateChanged(async u => {
    user = u; admin = false; profile = { name: '', username: '' };
    if (u) {
      profile.name = u.displayName || (u.email || '').split('@')[0] || 'maker';
      try {
        const r = await fetch(base + '/users/' + encodeURIComponent(u.uid) + key);
        if (r.ok) { const d = (await r.json()).fields || {}; profile.name = str(d, 'displayName') || profile.name; profile.username = str(d, 'username'); }
      } catch (e) { /* keep the google name */ }
      try { await send('/admins?pageSize=1', 'GET'); admin = true; } catch (e) { /* not an admin */ }
    }
    if (first) { first = false; openFromHash(); } else if (/^#t=/.test(location.hash)) openFromHash(); else showList();
  });
})();
