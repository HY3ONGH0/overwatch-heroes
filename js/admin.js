/* Hero Archive — admin page.
 * Edits are kept as a draft in this browser (localStorage) and previewed live.
 * Publish by exporting JSON and committing it as data/heroes.json. */
(() => {
  const { esc } = HA;
  const root = document.getElementById('admin');
  const actions = document.getElementById('actions');
  const AUTH_KEY = 'hero-archive-admin';
  const S = { data: null, view: 'heroes', heroId: null, tab: 'profile', abIdx: 0, skinIdx: 0, query: '' };

  /* ---------- login ---------- */
  async function sha256(text) {
    const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
    return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
  }
  function loggedIn() { try { return sessionStorage.getItem(AUTH_KEY) === '1'; } catch (e) { return false; } }

  function showLogin(error) {
    actions.hidden = true;
    root.innerHTML = `<div class="login"><form class="glass" id="loginForm">
      <h1 class="t" style="margin:0;font-size:34px">Admin login</h1>
      <label class="f">Password<input type="password" id="pw" autocomplete="current-password" required></label>
      ${error ? `<p class="err" role="alert">${esc(error)}</p>` : ''}
      <button class="btn primary" type="submit">Log in</button>
      <p class="hint">Changes are saved as a draft in this browser. To publish them, export the JSON and replace <code>data/heroes.json</code> on GitHub.</p>
    </form></div>`;
    document.getElementById('pw').focus();
    document.getElementById('loginForm').addEventListener('submit', async (e) => {
      e.preventDefault();
      const ok = (await sha256(document.getElementById('pw').value)) === window.HA_CONFIG.ADMIN_PASSWORD_SHA256;
      if (!ok) return showLogin('Wrong password.');
      try { sessionStorage.setItem(AUTH_KEY, '1'); } catch (err) { /* ignore */ }
      start();
    });
  }

  async function start() {
    actions.hidden = false;
    try { S.data = await HA.loadData({ preferDraft: true }); } catch (e) { root.innerHTML = `<p class="err" style="padding:30px">${esc(e.message)}</p>`; return; }
    S.heroId = S.heroId || (S.data.heroes[0] && S.data.heroes[0].id);
    render();
  }

  /* ---------- saving ---------- */
  let saveTimer;
  function save(rerender = false) {
    S.data.meta = Object.assign({}, S.data.meta, { updatedAt: new Date().toISOString().slice(0, 10) });
    clearTimeout(saveTimer);
    saveTimer = setTimeout(() => {
      if (!HA.writeDraft(S.data)) HA.toast('Could not save the draft in this browser');
      const f = document.getElementById('previewFrame');
      if (f && f.contentWindow) f.contentWindow.postMessage('ha-refresh', '*');
      const st = document.getElementById('draftState'); if (st) st.textContent = 'Draft saved in this browser';
    }, 300);
    if (rerender) render();
  }

  document.getElementById('exportBtn').addEventListener('click', () => {
    const blob = new Blob([JSON.stringify(S.data, null, 1)], { type: 'application/json' });
    const a = Object.assign(document.createElement('a'), { href: URL.createObjectURL(blob), download: 'heroes.json' });
    document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    HA.toast('Exported heroes.json — upload it to data/ on GitHub');
  });
  document.getElementById('importFile').addEventListener('change', async (e) => {
    const file = e.target.files[0]; if (!file) return;
    try {
      const d = JSON.parse(await file.text());
      if (!Array.isArray(d.heroes) || !Array.isArray(d.roles)) throw new Error('This file is not a Hero Archive backup.');
      S.data = d; S.heroId = d.heroes[0] && d.heroes[0].id; save(true); HA.toast('Imported ' + d.heroes.length + ' heroes');
    } catch (err) { HA.toast(err.message); }
    e.target.value = '';
  });
  document.getElementById('discardBtn').addEventListener('click', async () => {
    if (!confirm('Discard all draft changes and reload the published data?')) return;
    HA.clearDraft(); S.data = await HA.loadData(); render(); HA.toast('Draft discarded');
  });
  document.getElementById('logoutBtn').addEventListener('click', () => { try { sessionStorage.removeItem(AUTH_KEY); } catch (e) { /* */ } showLogin(); });

  /* ---------- helpers ---------- */
  const hero = () => S.data.heroes.find((h) => h.id === S.heroId);
  const slug = (s) => String(s).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
  const opt = (list, val, label = (x) => x.name || x.id) => list.map((x) => `<option value="${esc(x.id)}"${x.id === val ? ' selected' : ''}>${esc(label(x))}</option>`).join('');
  const field = (label, path, val, type = 'text', extra = '') =>
    `<label class="f${extra}">${label}${type === 'textarea'
      ? `<textarea data-path="${path}">${esc(val)}</textarea>`
      : `<input type="${type}" data-path="${path}" value="${esc(val ?? '')}">`}</label>`;

  // Bind inputs with data-path="a.b.c" relative to an object.
  function bind(scope, obj, onChange) {
    scope.querySelectorAll('[data-path]').forEach((el) => {
      const ev = el.type === 'checkbox' || el.tagName === 'SELECT' ? 'change' : 'input';
      el.addEventListener(ev, () => {
        const keys = el.dataset.path.split('.'); let o = obj;
        keys.slice(0, -1).forEach((k) => { o = o[k] = o[k] ?? {}; });
        let v = el.type === 'checkbox' ? el.checked : el.value;
        if (el.type === 'number') v = el.value === '' ? null : Number(el.value);
        o[keys[keys.length - 1]] = v;
        onChange && onChange(el); save();
      });
    });
  }

  // Drag to reorder (mouse), plus up/down buttons (touch & keyboard).
  function sortable(container, arr, onDone) {
    let from = null;
    container.querySelectorAll('.row[draggable]').forEach((row) => {
      row.addEventListener('dragstart', () => { from = +row.dataset.i; });
      row.addEventListener('dragover', (e) => { e.preventDefault(); row.classList.add('drag-over'); });
      row.addEventListener('dragleave', () => row.classList.remove('drag-over'));
      row.addEventListener('drop', (e) => {
        e.preventDefault(); row.classList.remove('drag-over');
        const to = +row.dataset.i; if (from == null || from === to) return;
        arr.splice(to, 0, arr.splice(from, 1)[0]); onDone(to);
      });
    });
    container.querySelectorAll('[data-move]').forEach((b) => b.addEventListener('click', (e) => {
      e.stopPropagation();
      const i = +b.closest('.row').dataset.i, j = i + +b.dataset.move;
      if (j < 0 || j >= arr.length) return;
      [arr[i], arr[j]] = [arr[j], arr[i]]; onDone(j);
    }));
  }
  const moveBtns = '<button class="btn small" data-move="-1" aria-label="Move up">↑</button><button class="btn small" data-move="1" aria-label="Move down">↓</button>';

  /* ---------- layout ---------- */
  function render() {
    const views = [['heroes', 'Heroes'], ['roles', 'Roles'], ['types', 'Ability types'], ['rarities', 'Skin rarities'], ['help', 'Publishing']];
    root.innerHTML = `<div class="admin">
      <nav class="admin-nav t" aria-label="Admin menu">${views.map(([id, n]) => `<button data-view="${id}" aria-current="${S.view === id}">${n}</button>`).join('')}
        <p class="hint" id="draftState" style="padding:12px 6px;font-style:normal;text-transform:none">${HA.readDraft() ? 'Draft saved in this browser' : 'No unsaved draft'}</p></nav>
      ${S.view === 'heroes' ? heroList() : ''}
      <section class="admin-main" id="main"></section>
    </div>`;
    root.querySelectorAll('[data-view]').forEach((b) => b.addEventListener('click', () => { S.view = b.dataset.view; render(); }));
    const main = document.getElementById('main');
    ({ heroes: heroEditor, roles: rolesView, types: typesView, rarities: raritiesView, help: helpView })[S.view](main);
    if (S.view === 'heroes') bindHeroList();
  }

  function heroList() {
    const list = S.data.heroes.filter((h) => HA.matches(h, S.query));
    return `<aside class="admin-list" aria-label="Hero list">
      <label class="f">Find hero<input id="heroSearch" type="search" value="${esc(S.query)}" placeholder="Search ${S.data.heroes.length} heroes"></label>
      <ul>${list.map((h) => `<li><button data-hero="${esc(h.id)}" aria-current="${h.id === S.heroId}"><img src="${esc(h.portrait || h.image)}" alt="">${esc(h.name)}</button></li>`).join('')}</ul>
      <button class="btn" id="newHero" style="color:var(--orange)">+ New hero</button>
    </aside>`;
  }
  function bindHeroList() {
    const s = document.getElementById('heroSearch');
    s.addEventListener('input', () => { S.query = s.value; render(); const n = document.getElementById('heroSearch'); n.focus(); n.setSelectionRange(n.value.length, n.value.length); });
    root.querySelectorAll('[data-hero]').forEach((b) => b.addEventListener('click', () => { S.heroId = b.dataset.hero; S.abIdx = 0; S.skinIdx = 0; render(); }));
    document.getElementById('newHero').addEventListener('click', () => {
      const name = prompt('New hero name'); if (!name) return;
      let id = slug(name) || 'hero'; while (S.data.heroes.some((h) => h.id === id)) id += '-2';
      S.data.heroes.push({ id, name, role: S.data.roles[0].id, subrole: '', realName: '', affiliation: '', nationality: '', age: null, birthday: '', location: '',
        health: { total: null }, description: '', story: '', image: `images/heroes/${id}.webp`, portrait: `images/portraits/${id}.webp`,
        recent: false, patchDate: null, abilities: [], skins: [], matchups: { strong: [], weak: [], synergy: [] } });
      S.heroId = id; S.tab = 'profile'; save(true);
    });
  }

  /* ---------- hero editor ---------- */
  function heroEditor(main) {
    const h = hero(); if (!h) { main.innerHTML = '<p class="none">Pick a hero.</p>'; return; }
    const tabs = [['profile', 'Profile'], ['abilities', `Abilities (${h.abilities.length})`], ['skins', `Skins (${h.skins.length})`], ['matchups', 'Matchups']];
    main.innerHTML = `<div style="display:flex;align-items:center;gap:12px;flex-wrap:wrap">
        <h1 class="t" style="margin:0;font-size:36px">Edit ${esc(h.name)}</h1>
        <button class="btn danger" id="delHero" style="margin-left:auto">Delete hero</button></div>
      <div class="tabs" role="tablist">${tabs.map(([id, n]) => `<button class="btn" role="tab" data-tab="${id}" aria-selected="${S.tab === id}">${n}</button>`).join('')}</div>
      <div class="admin-cols"><div class="admin-form" id="form"></div>
        <aside class="admin-preview" aria-label="Live preview"><p class="t" style="margin:0;color:var(--orange);font-weight:800">Live preview</p>
          <iframe id="previewFrame" title="Live preview" src="index.html?preview=1#/hero/${esc(h.id)}"></iframe>
          <p class="hint">Shows your draft exactly as the site will. Visitors only see it after you publish.</p></aside></div>`;
    main.querySelectorAll('[data-tab]').forEach((b) => b.addEventListener('click', () => { S.tab = b.dataset.tab; render(); }));
    document.getElementById('delHero').addEventListener('click', () => {
      if (!confirm(`Delete ${h.name}? This only changes your draft until you publish.`)) return;
      S.data.heroes = S.data.heroes.filter((x) => x !== h); S.heroId = S.data.heroes[0] && S.data.heroes[0].id; save(true);
    });
    const form = document.getElementById('form');
    ({ profile: profileTab, abilities: abilitiesTab, skins: skinsTab, matchups: matchupsTab })[S.tab](form, h);
  }

  function profileTab(form, h) {
    form.innerHTML = `<div class="card grid2">
      ${field('Name', 'name', h.name)}
      <label class="f">Role<select data-path="role">${opt(S.data.roles, h.role)}</select></label>
      ${field('Sub-role', 'subrole', h.subrole)}
      ${field('Real name', 'realName', h.realName)}
      ${field('Affiliation', 'affiliation', h.affiliation)}
      ${field('Nationality', 'nationality', h.nationality)}
      ${field('Age', 'age', h.age, 'number')}
      ${field('Birthday', 'birthday', h.birthday)}
      ${field('Base / location', 'location', h.location)}
      ${field('Health (total)', 'health.total', h.health && h.health.total, 'number')}
      ${field('Hero image path', 'image', h.image)}
      ${field('Portrait path', 'portrait', h.portrait)}
      ${field('Short description', 'description', h.description, 'textarea', ' full')}
      ${field('Story', 'story', h.story, 'textarea', ' full')}
      <div class="patch-box full">
        <label class="chk"><input type="checkbox" data-path="recent"${h.recent ? ' checked' : ''}>Show “Recently changed”</label>
        <label class="f">Patch date<input type="date" data-path="patchDate" value="${esc(h.patchDate || '')}"></label>
        <p class="hint" style="flex:1;min-width:200px">The badge also shows automatically for 30 days after any stat change.</p>
      </div></div>`;
    bind(form, h, (el) => { if (['name', 'image', 'portrait'].includes(el.dataset.path)) document.querySelectorAll(`[data-hero="${h.id}"]`).forEach((b) => { if (el.dataset.path === 'name') b.lastChild.textContent = h.name; }); });
  }

  function abilitiesTab(form, h) {
    const types = S.data.abilityTypes;
    S.abIdx = Math.min(S.abIdx, Math.max(0, h.abilities.length - 1));
    const a = h.abilities[S.abIdx];
    form.innerHTML = `<div class="card" style="padding:0"><div class="rows" id="abRows">
      ${h.abilities.map((x, i) => `<div class="row${i === S.abIdx ? ' sel' : ''}" draggable="true" data-i="${i}">
        <span class="handle" aria-hidden="true">⋮⋮</span><img src="${esc(x.icon)}" alt="">
        <button class="grow" data-pick="${i}"><b>${esc(x.name)}</b> <span class="meta">${esc(HA.typeName(S.data, x.type))}${x.key ? ' · ' + esc(x.key) : ''}</span></button>
        ${moveBtns}</div>`).join('')}
      <div class="row"><button class="btn small primary" id="addAb">+ Add ability</button><span class="meta">New types can be added under “Ability types”.</span></div>
    </div></div>
    ${a ? `<div class="card grid2" id="abForm">
      ${field('Ability name', 'name', a.name)}
      <label class="f">Ability type<select data-path="type">${opt(types, a.type)}</select></label>
      ${field('Input key', 'key', a.key)}
      ${field('Icon path', 'icon', a.icon)}
      ${field('Description', 'description', a.description, 'textarea', ' full')}
      <div class="full"><p class="f" style="margin:0 0 6px">Stats</p><div class="stat-grid" id="stats">
        ${(a.stats || []).map((s, i) => `<input class="in" aria-label="Stat name" data-stat="${i}" data-k="label" value="${esc(s.label)}">
          <input class="in" aria-label="Value" data-stat="${i}" data-k="value" value="${esc(s.value)}">
          <span class="was">${s.prev ? 'was ' + esc(s.prev) : ''}</span>
          <button class="btn small danger" data-delstat="${i}" aria-label="Remove stat">×</button>`).join('')}
      </div><button class="btn small" id="addStat" style="margin-top:8px">+ Add stat</button></div>
      ${field('Tip', 'tip', a.tip, 'textarea', ' full')}
      ${field('Video / GIF path (optional)', 'video', a.video)}
      <label class="f">Last changed (patch date)<input type="date" data-path="changedAt" value="${esc(a.changedAt || '')}"></label>
      <div class="full" style="display:flex;justify-content:flex-end"><button class="btn danger" id="delAb">Delete ability</button></div>
    </div>` : ''}`;
    sortable(form.querySelector('#abRows'), h.abilities, (i) => { S.abIdx = i; save(true); });
    form.querySelectorAll('[data-pick]').forEach((b) => b.addEventListener('click', () => { S.abIdx = +b.dataset.pick; render(); }));
    form.querySelector('#addAb').addEventListener('click', () => {
      h.abilities.push({ id: 'new-ability', name: 'New ability', type: 'ability', key: '', description: '', icon: '', stats: [], tip: '', video: '', changedAt: null });
      S.abIdx = h.abilities.length - 1; save(true);
    });
    if (!a) return;
    const abForm = form.querySelector('#abForm');
    bind(abForm, a, (el) => { if (el.dataset.path === 'name') a.id = slug(a.name); });
    // Editing a value remembers the previous one and stamps today's date.
    abForm.querySelectorAll('[data-stat]').forEach((el) => {
      const s = a.stats[+el.dataset.stat]; const original = s.value;
      el.addEventListener('change', () => {
        if (el.dataset.k === 'value' && el.value !== original) { if (!s.prev) s.prev = original; a.changedAt = new Date().toISOString().slice(0, 10); }
        save(true);
      });
      el.addEventListener('input', () => { s[el.dataset.k] = el.value; save(); });
    });
    abForm.querySelectorAll('[data-delstat]').forEach((b) => b.addEventListener('click', () => { a.stats.splice(+b.dataset.delstat, 1); save(true); }));
    abForm.querySelector('#addStat').addEventListener('click', () => { (a.stats = a.stats || []).push({ label: 'Cooldown', value: '' }); save(true); });
    abForm.querySelector('#delAb').addEventListener('click', () => { if (confirm(`Delete ${a.name}?`)) { h.abilities.splice(S.abIdx, 1); S.abIdx = 0; save(true); } });
  }

  function skinsTab(form, h) {
    S.skinIdx = Math.min(S.skinIdx, Math.max(0, h.skins.length - 1));
    const s = h.skins[S.skinIdx];
    form.innerHTML = `<div class="card" style="padding:0;max-height:420px;overflow:auto"><div class="rows" id="skinRows">
      ${h.skins.map((x, i) => `<div class="row${i === S.skinIdx ? ' sel' : ''}" draggable="true" data-i="${i}">
        <span class="handle" aria-hidden="true">⋮⋮</span><img src="${esc(x.image)}" alt="" style="object-fit:cover">
        <button class="grow" data-pick="${i}"><b>${esc(x.name)}</b> <span class="meta" style="color:${HA.rarityColor(S.data, x.rarity)}">${esc(x.rarity)}</span></button>
        ${moveBtns}</div>`).join('')}
    </div></div>
    <div><button class="btn primary" id="addSkin">+ Add skin</button></div>
    ${s ? `<div class="card grid2" id="skinForm">
      ${field('Skin name', 'name', s.name)}
      <label class="f">Rarity<select data-path="rarity">${opt(S.data.rarities, s.rarity, (r) => r.id)}</select></label>
      ${field('Image path', 'image', s.image, 'text', ' full')}
      <div class="full" style="display:flex;justify-content:flex-end"><button class="btn danger" id="delSkin">Delete skin</button></div>
    </div>` : '<p class="none">No skins yet.</p>'}`;
    sortable(form.querySelector('#skinRows'), h.skins, (i) => { S.skinIdx = i; save(true); });
    form.querySelectorAll('[data-pick]').forEach((b) => b.addEventListener('click', () => { S.skinIdx = +b.dataset.pick; render(); }));
    form.querySelector('#addSkin').addEventListener('click', () => {
      h.skins.push({ name: 'New skin', rarity: 'Legendary', image: `images/skins/${h.id}/new-skin.webp` }); S.skinIdx = h.skins.length - 1; save(true);
    });
    if (!s) return;
    const sf = form.querySelector('#skinForm');
    bind(sf, s, (el) => { if (el.tagName === 'SELECT') render(); });
    sf.querySelector('#delSkin').addEventListener('click', () => { if (confirm(`Delete ${s.name}?`)) { h.skins.splice(S.skinIdx, 1); S.skinIdx = 0; save(true); } });
  }

  function matchupsTab(form, h) {
    h.matchups = h.matchups || { strong: [], weak: [], synergy: [] };
    const others = S.data.heroes.filter((x) => x.id !== h.id);
    const groups = [['strong', 'Strong against'], ['weak', 'Weak against'], ['synergy', 'Synergy']];
    form.innerHTML = groups.map(([k, label]) => `<div class="card"><p class="t" style="margin:0 0 10px;font-size:20px;font-weight:800">${label}</p>
      <div class="chips">${(h.matchups[k] || []).map((id) => { const x = S.data.heroes.find((y) => y.id === id); return x ? `<button class="chip t" data-rm="${k}:${id}" style="border:0;cursor:pointer"><img src="${esc(x.portrait || x.image)}" alt=""><span>${esc(x.name)} ×</span></button>` : ''; }).join('') || '<p class="none">None yet.</p>'}</div>
      <label class="f" style="margin-top:10px">Add hero<select data-add="${k}"><option value="">Choose…</option>${opt(others.filter((x) => !(h.matchups[k] || []).includes(x.id)), '')}</select></label></div>`).join('');
    form.querySelectorAll('[data-add]').forEach((sel) => sel.addEventListener('change', () => {
      if (!sel.value) return; (h.matchups[sel.dataset.add] = h.matchups[sel.dataset.add] || []).push(sel.value); save(true);
    }));
    form.querySelectorAll('[data-rm]').forEach((b) => b.addEventListener('click', () => {
      const [k, id] = b.dataset.rm.split(':'); h.matchups[k] = h.matchups[k].filter((x) => x !== id); save(true);
    }));
  }

  /* ---------- lists: roles, ability types, rarities ---------- */
  function listEditor(main, title, arr, cols, blank, note) {
    main.innerHTML = `<h1 class="t" style="margin:0;font-size:36px">${title}</h1>${note ? `<p class="hint">${note}</p>` : ''}
      <div class="card" style="padding:0"><div class="rows" id="lrows">${arr.map((x, i) => `<div class="row" draggable="true" data-i="${i}">
        <span class="handle" aria-hidden="true">⋮⋮</span>
        ${cols.map(([k, label, type]) => `<label class="f" style="flex:1;min-width:120px">${label}<input class="in" type="${type || 'text'}" data-i="${i}" data-k="${k}" value="${esc(x[k] ?? '')}"${type === 'color' ? ' style="padding:2px;height:44px"' : ''}></label>`).join('')}
        ${moveBtns}<button class="btn small danger" data-del="${i}" aria-label="Remove">×</button></div>`).join('')}</div></div>
      <div><button class="btn primary" id="addRow">+ Add</button></div>`;
    main.querySelectorAll('input[data-k]').forEach((el) => el.addEventListener('input', () => { arr[+el.dataset.i][el.dataset.k] = el.value || null; save(); }));
    main.querySelectorAll('[data-del]').forEach((b) => b.addEventListener('click', () => { if (confirm('Remove this item?')) { arr.splice(+b.dataset.del, 1); save(true); } }));
    main.querySelector('#addRow').addEventListener('click', () => { arr.push(blank()); save(true); });
    sortable(main.querySelector('#lrows'), arr, () => save(true));
  }
  const rolesView = (m) => listEditor(m, 'Roles', S.data.roles, [['id', 'ID'], ['name', 'Name'], ['color', 'Color', 'color'], ['parent', 'Parent role (for sub-roles)']],
    () => ({ id: 'new-role', name: 'New role', color: '#FFFFFF', parent: null }), 'Add a sub-role by setting its parent role ID. Heroes pick their role on the Profile tab.');
  const typesView = (m) => listEditor(m, 'Ability types', S.data.abilityTypes, [['id', 'ID'], ['name', 'Name']],
    () => ({ id: 'new-type', name: 'New type' }), 'Add new kinds of abilities here (for example a new perk tier). They appear in every ability’s type list.');
  const raritiesView = (m) => listEditor(m, 'Skin rarities', S.data.rarities, [['id', 'Name'], ['color', 'Border color', 'color']],
    () => ({ id: 'New rarity', color: '#FFFFFF' }));

  function helpView(main) {
    main.innerHTML = `<h1 class="t" style="margin:0;font-size:36px">Publishing your changes</h1>
      <div class="card" style="line-height:1.7">
        <ol style="margin:0;padding-left:20px">
          <li>Edit heroes here. Every change is saved as a <b>draft in this browser</b> and shown in the live preview.</li>
          <li>Press <b>Export JSON</b> to download <code>heroes.json</code>.</li>
          <li>On GitHub, open <code>data/heroes.json</code>, choose <b>Upload files</b> (or edit) and replace it with the exported file. Commit.</li>
          <li>GitHub Pages updates the site within a minute or two. Then press <b>Discard draft</b> so this browser shows the published data again.</li>
        </ol>
        <p class="hint" style="margin-top:12px">New images: upload them to the matching <code>images/</code> folder on GitHub, then type the path in the hero, skin or ability form.</p>
        <p class="hint">Use <b>Export JSON</b> regularly as a backup. <b>Import JSON</b> loads a backup into the draft.</p>
      </div>`;
  }

  if (loggedIn()) start(); else showLogin();
})();
