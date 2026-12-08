(function () {
  const { el, base, key } = LF;
  const $ = id => document.getElementById(id);
  const show = id => { for (const s of ['loggedOut', 'notAdmin', 'editor']) $(s).classList.toggle('hidden', s !== id); };
  let user = null, name = '', editing = null; // editing = post being edited, or null for a new one

  const status = (t, cls) => { const s = $('status'); s.textContent = t; s.className = 'status ' + (cls || ''); };

  if (location.protocol === 'file:') {
    $('loginBtn').disabled = true;
    const p = el('p', 'status err', 'Google sign-in does not work when this page is opened as a file. Double-click serve.bat (needs Node.js) and use http://localhost:8080/admin.html, or upload the site to a web host.');
    $('loggedOut').appendChild(p);
    return;
  }
  if (typeof firebase === 'undefined') {
    $('loginBtn').disabled = true;
    $('loggedOut').appendChild(el('p', 'status err', 'Could not load the sign-in library. Check your connection.'));
    return;
  }
  firebase.initializeApp(LF.FIREBASE);
  const auth = firebase.auth();

  $('loginBtn').onclick = async () => {
    try { await auth.signInWithPopup(new firebase.auth.GoogleAuthProvider()); }
    catch (e) {
      const m = e.code === 'auth/unauthorized-domain' ? 'This website\'s address is not allowed yet. Add it in Firebase: Authentication, Settings, Authorized domains.'
        : e.code === 'auth/popup-closed-by-user' ? 'Sign-in was cancelled.' : (e.message || 'Could not sign in.');
      alert(m);
    }
  };
  const logout = () => auth.signOut();
  $('out1').onclick = logout; $('out2').onclick = logout;

  async function token() { return user.getIdToken(); }
  async function api(path, opts) {
    const o = Object.assign({}, opts);
    o.headers = Object.assign({ 'Content-Type': 'application/json', Authorization: 'Bearer ' + await token() }, o.headers);
    const r = await fetch(base + path, o);
    if (!r.ok) {
      let m = 'Request failed (' + r.status + ')';
      if (r.status === 403) m = 'Firestore refused that. Are the latest firestore.rules published, and are you an admin?';
      const e = new Error(m); e.status = r.status; throw e;
    }
    return r.status === 204 ? null : r.json();
  }

  async function isAdmin() {
    try { await api('/admins?pageSize=1'); return true; } catch (e) { return false; }
  }

  auth.onAuthStateChanged(async u => {
    user = u;
    if (!u) { show('loggedOut'); return; }
    if (!(await isAdmin())) {
      $('notAdminMsg').textContent = (u.email || 'This account') + ' is not an admin. Ask an admin to add your Gmail address in the LoveForge app (Admin panel).';
      show('notAdmin'); return;
    }
    // use the display name from the LoveForge profile when there is one
    name = u.displayName || (u.email || '').split('@')[0] || 'LoveForge team';
    try {
      const r = await fetch(base + '/users/' + encodeURIComponent(u.uid) + key);
      if (r.ok) { const d = await r.json(); const n = d.fields && d.fields.displayName && d.fields.displayName.stringValue; if (n) name = n; }
    } catch (e) { /* keep the Google name */ }
    $('who').textContent = 'Signed in as ' + name;
    show('editor'); reset(); loadList();
  });

  function reset() {
    editing = null; $('pTitle').value = ''; $('pSum').value = ''; $('pBody').value = '';
    $('formTitle').textContent = 'New post'; $('save').textContent = 'Publish'; $('cancel').classList.add('hidden');
    $('preview').classList.add('hidden'); status('');
  }

  async function loadList() {
    const ul = $('list'); ul.innerHTML = '';
    let list = [];
    try { list = await LF.posts(100, false); } catch (e) { ul.appendChild(el('li', '', 'Could not load posts.')); return; }
    if (!list.length) { ul.appendChild(el('li', '', 'No posts yet.')); return; }
    for (const p of list) {
      const li = el('li');
      const t = el('span', '', p.title); const d = el('small', '', LF.date(p.createdAt));
      const ed = el('button', '', 'Edit'), view = el('button', '', 'View'), del = el('button', '', 'Delete');
      ed.onclick = async () => {
        const full = await LF.post(p.id);
        if (!full) return;
        editing = full; $('pTitle').value = full.title; $('pSum').value = full.summary; $('pBody').value = full.body;
        $('formTitle').textContent = 'Editing post'; $('save').textContent = 'Save changes'; $('cancel').classList.remove('hidden');
        status(''); scrollTo({ top: 0, behavior: 'smooth' });
      };
      view.onclick = () => { location.href = 'post.html?id=' + encodeURIComponent(p.id); };
      del.onclick = async () => {
        if (!confirm('Delete "' + p.title + '"? This cannot be undone.')) return;
        try { await api('/posts/' + encodeURIComponent(p.id), { method: 'DELETE' }); if (editing && editing.id === p.id) reset(); loadList(); }
        catch (e) { alert(e.message); }
      };
      li.append(t, d, ed, view, del); ul.appendChild(li);
    }
  }

  $('cancel').onclick = reset;
  $('prev').onclick = () => {
    const p = $('preview'); p.classList.remove('hidden');
    p.innerHTML = '';
    const h = el('h1', '', $('pTitle').value || 'Untitled'); h.style.cssText = 'font-weight:400;font-size:36px;text-align:center;margin:0 0 10px';
    const body = el('div'); LF.render($('pBody').value, body);
    p.append(h, body);
  };

  $('save').onclick = async () => {
    const title = $('pTitle').value.trim(), summary = $('pSum').value.trim(), body = $('pBody').value.trim();
    if (!title) return status('Give the post a title.', 'err');
    if (!body) return status('Write something first.', 'err');
    const S = v => ({ stringValue: v });
    const now = new Date().toISOString();
    $('save').disabled = true; status('Saving...');
    try {
      if (editing) {
        const mask = ['title', 'summary', 'body', 'updatedAt'].map(k => 'updateMask.fieldPaths=' + k).join('&');
        await api('/posts/' + encodeURIComponent(editing.id) + '?' + mask, { method: 'PATCH',
          body: JSON.stringify({ fields: { title: S(title), summary: S(summary), body: S(body), updatedAt: { timestampValue: now } } }) });
        status('Saved.', 'ok');
      } else {
        await api('/posts', { method: 'POST', body: JSON.stringify({ fields: { title: S(title), summary: S(summary), body: S(body), author: S(name.slice(0, 40)), uid: S(user.uid),
          createdAt: { timestampValue: now }, updatedAt: { timestampValue: now } } }) });
        reset(); status('Published! It is live on the home page and the blog.', 'ok');
      }
      loadList();
    } catch (e) { status(e.message, 'err'); }
    $('save').disabled = false;
  };
})();
