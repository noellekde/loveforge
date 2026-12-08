(function () {
  const { el } = LF;
  const shelf = document.getElementById('shelf');
  for (let i = 0; i < 4; i++) { const s = el('div', 'gbox skeleton'); s.appendChild(el('div', 'cube')); shelf.appendChild(s); }

  // featured games first, then the newest ones, four boxes in total
  Promise.all([LF.games(0, 24), LF.stats()]).then(([list, st]) => {
    const feat = list.filter(g => st.featured.has(g.id));
    const rest = list.filter(g => !st.featured.has(g.id));
    const pick = feat.concat(rest).slice(0, 4);
    shelf.innerHTML = '';
    if (!pick.length) { shelf.appendChild(el('p', 'msg', 'No games yet.')); return; }
    for (const g of pick) shelf.appendChild(LF.clickable(LF.box(g), g));
  }).catch(() => { shelf.innerHTML = ''; shelf.appendChild(el('p', 'msg', 'Could not load games right now.')); });

  LF.posts(5, false).then(list => {
    if (!list.length) return;
    const first = list[0];
    document.getElementById('blogSec').classList.remove('hidden');
    const t = document.getElementById('lTitle'); const a = el('a', '', first.title); a.href = 'post.html?id=' + encodeURIComponent(first.id); a.style.textDecoration = 'none'; t.appendChild(a);
    document.getElementById('lChip').appendChild(LF.chip(first.author, first.uid, first.createdAt, true));
    document.getElementById('lSum').textContent = first.summary;
    const grid = document.getElementById('posts');
    for (const p of list.slice(1, 5)) {
      const d = el('div', 'post');
      const h = el('h3'); const l = el('a', '', p.title); l.href = 'post.html?id=' + encodeURIComponent(p.id); h.appendChild(l);
      d.append(h, LF.chip(p.author, p.uid, p.createdAt, true), el('p', '', p.summary));
      const m = el('a', 'more', 'Read more'); m.href = l.href; d.appendChild(m);
      grid.appendChild(d);
    }
  }).catch(() => {});
})();
