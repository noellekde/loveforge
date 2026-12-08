(function () {
  const { el } = LF;
  const PAGE = 36;
  const all = [];
  let stats = { likes: {}, installs: {}, featured: new Set() };
  let offset = 0, done = false, loading = false;
  const $ = id => document.getElementById(id);
  const shelf = $('shelf'), msg = $('msg'), more = $('more');

  function tags() {
    const sel = $('tag'), cur = sel.value, set = new Set();
    for (const g of all) for (const t of g.tags) set.add(t);
    sel.innerHTML = '<option value="">All tags</option>';
    for (const t of [...set].sort()) { const o = el('option', '', t); o.value = t; sel.appendChild(o); }
    sel.value = set.has(cur) ? cur : '';
  }
  function visible() {
    const q = $('q').value.trim().toLowerCase(), tg = $('tag').value;
    const list = all.filter(g => (!tg || g.tags.includes(tg)) && (!q || (g.title + ' ' + g.author + ' ' + g.username + ' ' + g.tags.join(' ')).toLowerCase().includes(q)));
    const s = $('sort').value;
    if (s === 'likes') list.sort((a, b) => (stats.likes[b.id] || 0) - (stats.likes[a.id] || 0));
    else if (s === 'installs') list.sort((a, b) => (stats.installs[b.id] || 0) - (stats.installs[a.id] || 0));
    else if (s === 'az') list.sort((a, b) => a.title.localeCompare(b.title));
    else list.sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));
    return list;
  }
  function render() {
    const list = visible();
    shelf.innerHTML = '';
    for (const g of list) shelf.appendChild(LF.clickable(LF.box(g, { stats: (stats.likes[g.id] || 0) + ' likes // ' + (stats.installs[g.id] || 0) + ' installs' }), g));
    msg.classList.toggle('hidden', list.length > 0 || loading);
    if (!list.length && !loading) msg.textContent = all.length ? 'Nothing matches that.' : 'No games yet.';
    more.classList.toggle('hidden', done);
  }
  async function load() {
    if (loading || done) return;
    loading = true; more.disabled = true;
    try {
      const page = await LF.games(offset, PAGE);
      offset += page.length; if (page.length < PAGE) done = true;
      all.push(...page); tags();
    } catch (e) { msg.textContent = 'Could not load games right now.'; msg.classList.remove('hidden'); }
    loading = false; more.disabled = false; render();
  }
  for (let i = 0; i < 6; i++) { const s = el('div', 'gbox skeleton'); s.appendChild(el('div', 'cube')); shelf.appendChild(s); }
  more.onclick = load; $('q').oninput = render; $('sort').onchange = render; $('tag').onchange = render;
  LF.stats().then(s => { stats = s; render(); });
  load();
})();
