/* Hero Archive — public site. Hash routes: #/ (hero select) and #/hero/<id> (detail). */
(() => {
  const { esc, ROLE_ICONS } = HA;
  const app = document.getElementById('app');
  const tip = document.getElementById('tip');
  const search = document.getElementById('search');
  const preview = new URLSearchParams(location.search).has('preview');
  const state = { data: null, role: 'all', query: '', skin: {}, ability: {} };

  HA.loadData({ preferDraft: preview })
    .then((data) => { state.data = data; route(); })
    .catch((e) => { app.innerHTML = `<p class="empty" style="padding:40px">${esc(e.message)}</p>`; });

  window.addEventListener('hashchange', route);
  // Admin preview iframe reloads data when the draft changes.
  window.addEventListener('storage', (e) => { if (preview && e.key === HA.DRAFT_KEY) { state.data = HA.readDraft() || state.data; route(); } });
  window.addEventListener('message', (e) => { if (preview && e.data === 'ha-refresh') { state.data = HA.readDraft() || state.data; route(); } });

  search.addEventListener('input', () => {
    state.query = search.value.trim();
    if (!location.hash.startsWith('#/hero/')) renderSelect(); else location.hash = '#/';
  });

  function route() {
    if (!state.data) return;
    closeTip();
    const m = location.hash.match(/^#\/hero\/([\w-]+)/);
    const hero = m && state.data.heroes.find((h) => h.id === m[1]);
    if (hero) renderDetail(hero); else renderSelect();
    window.scrollTo(0, 0);
  }

  /* ---------------- hero select ---------------- */
  function renderSelect() {
    const { data } = state;
    document.title = 'Hero Archive';
    const list = data.heroes.filter((h) => (state.role === 'all' || h.role === state.role) && HA.matches(h, state.query));
    const tabs = [{ id: 'all', name: 'All' }, ...data.roles].map((r) => {
      const count = r.id === 'all' ? data.heroes.length : data.heroes.filter((h) => h.role === r.id).length;
      return `<button class="role-tab" data-role="${esc(r.id)}" aria-pressed="${state.role === r.id}">
        <span>${ROLE_ICONS[r.id] || ''}<b>${esc(r.name)}</b><small>${count}</small></span></button>`;
    }).join('');
    const panels = list.map((h) => {
      const r = HA.role(data, h.role);
      const n = data.heroes.indexOf(h) + 1;
      return `<a class="panel" href="#/hero/${esc(h.id)}" aria-label="${esc(h.name)}, ${esc(r.name)}">
        <img class="art" src="${esc(h.image)}" alt="" loading="lazy">
        <span class="tint" aria-hidden="true"></span><span class="fade" aria-hidden="true"></span>
        <span class="stripe" style="background:${esc(r.color)}" aria-hidden="true"></span>
        <span class="no t" aria-hidden="true">${String(n).padStart(2, '0')}</span>
        ${HA.isRecent(h) ? '<span class="badge">Updated</span>' : ''}
        <span class="plate"><b>${esc(h.name)}</b><small>${esc(r.name)}${h.subrole ? ' · ' + esc(h.subrole) : ''}</small></span>
      </a>`;
    }).join('');
    app.innerHTML = `<section class="select">
      <div class="select-head">
        <div><p class="eyebrow t">Hero gallery · ${list.length} heroes</p><h1 class="select-title t">Choose your hero</h1></div>
        <div class="role-tabs" role="group" aria-label="Filter by role">${tabs}</div>
      </div>
      <div class="panels" id="panels">${panels || `<p class="empty">No hero matches “${esc(state.query)}”.</p>`}</div>
    </section>`;
    app.querySelectorAll('.role-tab').forEach((b) => b.addEventListener('click', () => { state.role = b.dataset.role; renderSelect(); }));
    const strip = document.getElementById('panels');
    // Mouse wheel scrolls the strip sideways on wide screens.
    strip.addEventListener('wheel', (e) => {
      if (strip.scrollWidth > strip.clientWidth && Math.abs(e.deltaY) > Math.abs(e.deltaX)) { strip.scrollLeft += e.deltaY; e.preventDefault(); }
    }, { passive: false });
    longPress(strip.querySelectorAll('.panel'));
  }

  // Touch: a long press shows the hover glow before opening.
  function longPress(els) {
    els.forEach((el) => {
      let timer;
      el.addEventListener('touchstart', () => { timer = setTimeout(() => el.classList.add('pressed'), 350); }, { passive: true });
      ['touchend', 'touchcancel', 'touchmove'].forEach((ev) => el.addEventListener(ev, () => { clearTimeout(timer); setTimeout(() => el.classList.remove('pressed'), 250); }, { passive: true }));
    });
  }

  /* ---------------- hero detail ---------------- */
  function renderDetail(h) {
    const { data } = state;
    document.title = h.name + ' — Hero Archive';
    const r = HA.role(data, h.role);
    const skins = h.skins && h.skins.length ? h.skins : [{ name: 'Classic', rarity: 'Common', image: h.image }];
    if (state.skin[h.id] == null) state.skin[h.id] = Math.max(0, skins.findIndex((s) => s.rarity === 'Legendary'));
    if (state.ability[h.id] == null) state.ability[h.id] = 0;
    const si = Math.min(state.skin[h.id], skins.length - 1);
    const ai = Math.min(state.ability[h.id], Math.max(h.abilities.length - 1, 0));
    const cur = skins[si];
    const facts = [['Real name', h.realName], ['Age', h.age], ['Birthday', h.birthday], ['Base', h.location],
      ['Affiliation', h.affiliation], ['Nationality', h.nationality], ['Health', h.health && h.health.total]]
      .filter(([, v]) => v !== undefined && v !== null && v !== '');
    const rarities = data.rarities.filter((x) => skins.some((s) => s.rarity === x.id));
    const rels = [['strong', 'Strong against', '#6EE08C'], ['weak', 'Weak against', '#FF5F6D'], ['synergy', 'Synergy', '#5BC8FF']];

    app.innerHTML = `<article class="detail">
      <p class="watermark t" aria-hidden="true">${esc(h.name)}</p>
      <section class="overview" aria-label="Hero overview">
        <div class="stage" id="stage">
          <div class="floor" aria-hidden="true"></div>
          <img class="skin-img" id="skinImg" src="${esc(cur.image)}" alt="${esc(h.name)} wearing the ${esc(cur.name)} skin">
          <div class="skin-label t" style="border-color:${HA.rarityColor(data, cur.rarity)}"><span>${esc(cur.name)} <small>· ${esc(cur.rarity)}</small></span></div>
          ${skins.length > 1 ? `
          <button class="arrow prev" data-step="-1" aria-label="Previous skin"><svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" aria-hidden="true"><path d="M15 5l-7 7 7 7"/></svg></button>
          <button class="arrow next" data-step="1" aria-label="Next skin"><svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" aria-hidden="true"><path d="M9 5l7 7-7 7"/></svg></button>` : ''}
        </div>
        <div class="info">
          <div>
            <p class="role-line t">${ROLE_ICONS[h.role] || ''} ${esc(r.name)}${h.subrole ? ' · ' + esc(h.subrole) : ''}
              ${HA.isRecent(h) ? `<span class="recent-chip">Recently changed${h.patchDate ? ' · ' + esc(h.patchDate) : ''}</span>` : ''}</p>
            <h1 class="hero-name t">${esc(h.name)}</h1>
          </div>
          <p class="story">${esc(h.story || h.description)}</p>
          ${facts.length ? `<dl class="facts">${facts.map(([k, v]) => `<div class="fact glass"><div><dt class="t">${esc(k)}</dt><dd>${esc(v)}</dd></div></div>`).join('')}</dl>` : ''}
          <div>
            <h2 class="section-h t">Abilities</h2>
            <div class="abilities" role="tablist" aria-label="Abilities">
              ${h.abilities.map((a, i) => `<button class="ab${HA.isPerk(a) ? ' perk' : ''}" role="tab" data-i="${i}" aria-selected="${i === ai}" aria-label="${esc(HA.typeName(data, a.type))}: ${esc(a.name)}">
                <span><img src="${esc(a.icon)}" alt=""><small>${esc(HA.shortKey(a))}</small></span></button>`).join('')}
            </div>
          </div>
          <div class="ab-panel glass" role="tabpanel" id="abPanel">${abilityPanel(h.abilities[ai])}</div>
        </div>
      </section>

      <section class="skins glass" aria-labelledby="skinsH">
        <div class="skins-head">
          <h2 id="skinsH" class="t" style="margin:0;font-size:26px;font-weight:800">Skins</h2>
          <span class="t" style="font-size:16px;font-weight:700;color:var(--sky-soft)">${si + 1} / ${skins.length}</span>
          <span class="legend">${rarities.map((x) => `<span><i style="background:${x.color}"></i>${esc(x.id)}</span>`).join('')}</span>
        </div>
        <div class="skin-row" id="skinRow">
          ${skins.map((s, i) => { const c = HA.rarityColor(data, s.rarity); return `<button class="skin" data-i="${i}" aria-pressed="${i === si}" aria-label="${esc(s.name)}, ${esc(s.rarity)}">
            <img src="${esc(s.image)}" alt="" loading="lazy"><span class="shade" aria-hidden="true"></span>
            <span class="cap t"><b>${esc(s.name)}</b><small style="color:${c}">${esc(s.rarity)}</small></span>
            <span class="bar" style="background:${c}" aria-hidden="true"></span></button>`; }).join('')}
        </div>
      </section>

      <section class="lower" aria-label="Matchups and community">
        ${rels.map(([k, title, color]) => {
          const ids = (h.matchups && h.matchups[k]) || [];
          const chips = ids.map((id) => data.heroes.find((x) => x.id === id)).filter(Boolean)
            .map((x) => `<a class="chip t" href="#/hero/${esc(x.id)}"><img src="${esc(x.portrait || x.image)}" alt=""><span>${esc(x.name)}</span></a>`).join('');
          return `<div class="glass" style="border-top-color:${color}"><h3 class="t">${title}</h3>${chips ? `<div class="chips">${chips}</div>` : '<p class="none">Not added yet.</p>'}</div>`;
        }).join('')}
        <div class="glass" style="border-top-color:var(--muted);border-top-style:dashed">
          <h3 class="t">Guides &amp; Reviews</h3>
          <p class="none">Coming soon — community comments will appear here.</p>
        </div>
      </section>
    </article>`;

    // ability tabs
    app.querySelectorAll('.ab').forEach((b) => b.addEventListener('click', () => {
      state.ability[h.id] = +b.dataset.i;
      app.querySelectorAll('.ab').forEach((x) => x.setAttribute('aria-selected', x === b));
      document.getElementById('abPanel').innerHTML = abilityPanel(h.abilities[+b.dataset.i]);
      bindDetailsBtn(h);
    }));
    bindDetailsBtn(h);

    // skins: thumbnails, arrows, swipe
    const setSkin = (i) => { state.skin[h.id] = (i + skins.length) % skins.length; const y = window.scrollY; renderDetail(h); window.scrollTo(0, y); };
    app.querySelectorAll('.skin').forEach((b) => b.addEventListener('click', () => setSkin(+b.dataset.i)));
    app.querySelectorAll('.arrow').forEach((b) => b.addEventListener('click', () => setSkin(si + +b.dataset.step)));
    const stage = document.getElementById('stage');
    let x0 = null;
    stage.addEventListener('touchstart', (e) => { x0 = e.touches[0].clientX; }, { passive: true });
    stage.addEventListener('touchend', (e) => {
      if (x0 == null) return; const dx = e.changedTouches[0].clientX - x0; x0 = null;
      if (Math.abs(dx) > 40 && skins.length > 1) setSkin(si + (dx < 0 ? 1 : -1));
    });
    const sel = app.querySelector('.skin[aria-pressed="true"]');
    if (sel) sel.scrollIntoView({ block: 'nearest', inline: 'center' });
  }

  function abilityPanel(a) {
    if (!a) return '<p class="none">No abilities listed yet.</p>';
    const { data } = state;
    return `<div class="ab-head">
        <img src="${esc(a.icon)}" alt="">
        <div class="grow"><p class="ab-type t">${esc(HA.typeName(data, a.type))}</p><h3 class="ab-name t">${esc(a.name)}</h3></div>
        ${a.key ? `<span class="key t"><span>${esc(a.key)}</span></span>` : ''}
      </div>
      <p class="ab-desc">${esc(a.description)}</p>
      ${a.stats && a.stats.length ? `<div class="stats">${a.stats.map(statHtml).join('')}</div>` : ''}
      <div class="ab-foot"><span>Text: OverFast API · Stats: Overwatch Wiki</span>
        <button class="link-btn t" id="detailsBtn">Details · Tips · Video ›</button></div>`;
  }

  function statHtml(s) {
    const changed = s.prev != null && s.prev !== '' && s.prev !== s.value;
    return `<div class="stat${changed ? ' changed' : ''}"><div class="lbl t">${esc(s.label)}</div><div class="val">${esc(s.value)}${s.unit ? ' ' + esc(s.unit) : ''}</div>
      ${changed ? `<div class="prev">was ${esc(s.prev)}</div>` : ''}</div>`;
  }

  /* ---------------- tooltip modal ---------------- */
  function bindDetailsBtn(h) {
    const b = document.getElementById('detailsBtn');
    if (b) b.addEventListener('click', () => openTip(h, h.abilities[state.ability[h.id]], b));
  }
  let lastFocus = null;
  function openTip(h, a, from) {
    const { data } = state;
    lastFocus = from;
    const media = a.video
      ? (/\.(mp4|webm)$/i.test(a.video) ? `<video src="${esc(a.video)}" controls muted playsinline loop></video>` : `<img src="${esc(a.video)}" alt="${esc(a.name)} demo">`)
      : 'Ability video / GIF — not added yet';
    tip.innerHTML = `<div class="tip-card" role="dialog" aria-modal="true" aria-labelledby="tipTitle">
      <div class="tip-head">
        <span class="ico"><img src="${esc(a.icon)}" alt=""></span>
        <div style="flex:1;min-width:0"><p class="ab-type t" style="color:var(--orange)">${esc(HA.typeName(data, a.type))} · ${esc(h.name)}</p><h2 id="tipTitle" class="t">${esc(a.name)}</h2></div>
        ${a.key ? `<span class="key t"><span>${esc(a.key)}</span></span>` : ''}
        <button class="close" id="tipClose" aria-label="Close"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" aria-hidden="true"><path d="M5 5l14 14M19 5L5 19"/></svg></button>
      </div>
      <div class="tip-body">
        <p class="ab-desc" style="font-size:16px">${esc(a.description)}</p>
        ${a.stats && a.stats.length ? `<table class="tip-table"><caption class="t">Stats</caption><tbody>${a.stats.map((s) => `<tr><th scope="row">${esc(s.label)}</th><td>${esc(s.value)}${s.unit ? ' ' + esc(s.unit) : ''}${s.prev && s.prev !== s.value ? ` <span style="color:#FFC27A;font-weight:500">(was ${esc(s.prev)})</span>` : ''}</td></tr>`).join('')}</tbody></table>` : ''}
        <div class="tip-box"><span class="tag t">Tip</span><p>${a.tip ? esc(a.tip) : 'No tip yet.'}</p></div>
        <div class="media">${media}</div>
        ${a.changedAt ? `<p class="hint">Last changed: ${esc(a.changedAt)}</p>` : ''}
        <p class="hint">Tap outside or press Esc to close.</p>
      </div></div>`;
    tip.hidden = false;
    document.getElementById('tipClose').focus();
    document.getElementById('tipClose').addEventListener('click', closeTip);
  }
  function closeTip() {
    if (tip.hidden) return;
    tip.hidden = true; tip.innerHTML = '';
    if (lastFocus && document.body.contains(lastFocus)) lastFocus.focus();
  }
  tip.addEventListener('click', (e) => { if (e.target === tip) closeTip(); });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape') closeTip(); });
})();
