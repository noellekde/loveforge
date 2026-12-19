(function () {
  const { el } = LF;
  const TAG = 'lfc26';
  // all times are est (utc-5 in december)
  const CLOSE = Date.UTC(2026, 11, 24, 5, 0, 0);   // dec 24 12:00 am est, entries close
  const WINNERS = Date.UTC(2027, 0, 1, 5, 0, 0);    // jan 1 2027 12:00 am est, winners go up
  const $ = id => document.getElementById(id);

  function left(ms) {
    const s = Math.max(0, Math.floor(ms / 1000));
    const d = Math.floor(s / 86400), h = Math.floor(s % 86400 / 3600), m = Math.floor(s % 3600 / 60), x = s % 60;
    return (d ? d + 'd ' : '') + h + 'h ' + m + 'm ' + x + 's';
  }
  function tick() {
    const now = Date.now(), c = $('clock');
    if (now < CLOSE) c.textContent = 'entries close in ' + left(CLOSE - now);
    else if (now < WINNERS) c.textContent = 'entries are closed. judging until new years (' + left(WINNERS - now) + ')';
    else c.textContent = 'judging is done';
  }
  tick(); setInterval(tick, 1000);

  async function entries() {
    // the tag is typed by hand in the app so a few spellings are accepted
    const docs = await LF.query({
      from: [{ collectionId: 'games' }],
      where: { fieldFilter: { field: { fieldPath: 'tags' }, op: 'ARRAY_CONTAINS_ANY', value: { arrayValue: { values: [TAG, TAG.toUpperCase(), 'Lfc26', ' ' + TAG].map(v => ({ stringValue: v })) } } } },
      select: LF.sel(['title', 'description', 'author', 'username', 'uid', 'createdAt', 'cover', 'tags']),
      limit: 300
    });
    return docs.map(LF.gameFrom)
      .filter(g => !g.createdAt || Date.parse(g.createdAt) < CLOSE)
      .sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));
  }

  (async function () {
    const shelf = $('shelf'), msg = $('msg');
    try {
      const list = await entries();
      let stats = { likes: {}, installs: {} };
      try { stats = await LF.stats(); } catch (e) { /* optional */ }
      shelf.innerHTML = '';
      for (const g of list) shelf.appendChild(LF.clickable(LF.box(g, { stats: (stats.likes[g.id] || 0) + ' likes / ' + (stats.installs[g.id] || 0) + ' installs' }), g));
      if (list.length) msg.classList.add('hidden'); else msg.textContent = 'no entries yet. be the first';
    } catch (e) { msg.textContent = 'couldnt load entries right now'; }
  })();
})();
