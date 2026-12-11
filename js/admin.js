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
      <h1 class="t" style="margin:0;font-size:34px">관리자 로그인</h1>
      <label class="f">비밀번호<input type="password" id="pw" autocomplete="current-password" required></label>
      ${error ? `<p class="err" role="alert">${esc(error)}</p>` : ''}
      <button class="btn primary" type="submit">로그인</button>
      <p class="hint">수정한 내용은 이 브라우저에 임시 저장돼요. 사이트에 반영하려면 JSON으로 내보낸 뒤 GitHub의 <code>data/heroes.json</code>을 바꿔 주세요.</p>
    </form></div>`;
    document.getElementById('pw').focus();
    document.getElementById('loginForm').addEventListener('submit', async (e) => {
      e.preventDefault();
      const ok = (await sha256(document.getElementById('pw').value)) === window.HA_CONFIG.ADMIN_PASSWORD_SHA256;
      if (!ok) return showLogin('비밀번호가 틀렸어요.');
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
      if (!HA.writeDraft(S.data)) HA.toast('이 브라우저에 임시 저장하지 못했어요');
      const f = document.getElementById('previewFrame');
      if (f && f.contentWindow) f.contentWindow.postMessage('ha-refresh', '*');
      const st = document.getElementById('draftState'); if (st) st.textContent = '이 브라우저에 임시 저장됨';
    }, 300);
    if (rerender) render();
  }

  document.getElementById('exportBtn').addEventListener('click', () => {
    const blob = new Blob([JSON.stringify(S.data, null, 1)], { type: 'application/json' });
    const a = Object.assign(document.createElement('a'), { href: URL.createObjectURL(blob), download: 'heroes.json' });
    document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    HA.toast('heroes.json을 내보냈어요 — GitHub의 data/ 폴더에 올려 주세요');
  });
  document.getElementById('importFile').addEventListener('change', async (e) => {
    const file = e.target.files[0]; if (!file) return;
    try {
      const d = JSON.parse(await file.text());
      if (!Array.isArray(d.heroes) || !Array.isArray(d.roles)) throw new Error('Hero Archive 백업 파일이 아니에요.');
      S.data = d; S.heroId = d.heroes[0] && d.heroes[0].id; save(true); HA.toast('영웅 ' + d.heroes.length + '명을 불러왔어요');
    } catch (err) { HA.toast(err.message); }
    e.target.value = '';
  });
  document.getElementById('discardBtn').addEventListener('click', async () => {
    if (!confirm('임시 저장한 수정 내용을 모두 지우고 공개된 데이터를 다시 불러올까요?')) return;
    HA.clearDraft(); S.data = await HA.loadData(); render(); HA.toast('임시 저장을 지웠어요');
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
  const moveBtns = '<button class="btn small" data-move="-1" aria-label="위로">↑</button><button class="btn small" data-move="1" aria-label="아래로">↓</button>';

  /* ---------- layout ---------- */
  function render() {
    const views = [['heroes', '영웅'], ['roles', '역할군'], ['types', '스킬 종류'], ['rarities', '스킨 등급'], ['update', '데이터 업데이트'], ['help', '사이트 반영 방법']];
    root.innerHTML = `<div class="admin">
      <nav class="admin-nav t" aria-label="관리 메뉴">${views.map(([id, n]) => `<button data-view="${id}" aria-current="${S.view === id}">${n}</button>`).join('')}
        <p class="hint" id="draftState" style="padding:12px 6px;font-style:normal;text-transform:none">${HA.readDraft() ? '이 브라우저에 임시 저장됨' : '임시 저장 없음'}</p></nav>
      ${S.view === 'heroes' ? heroList() : ''}
      <section class="admin-main" id="main"></section>
    </div>`;
    root.querySelectorAll('[data-view]').forEach((b) => b.addEventListener('click', () => { S.view = b.dataset.view; render(); }));
    const main = document.getElementById('main');
    ({ heroes: heroEditor, roles: rolesView, types: typesView, rarities: raritiesView, update: updateView, help: helpView })[S.view](main);
    if (S.view === 'heroes') bindHeroList();
  }

  function heroList() {
    const list = S.data.heroes.filter((h) => HA.matches(h, S.query));
    return `<aside class="admin-list" aria-label="영웅 목록">
      <label class="f">영웅 찾기<input id="heroSearch" type="search" value="${esc(S.query)}" placeholder="영웅 ${S.data.heroes.length}명 검색"></label>
      <ul>${list.map((h) => `<li><button data-hero="${esc(h.id)}" aria-current="${h.id === S.heroId}"><img src="${esc(h.portrait || h.image)}" alt="">${esc(h.name)}</button></li>`).join('')}</ul>
      <button class="btn" id="newHero" style="color:var(--orange)">+ 새 영웅</button>
    </aside>`;
  }
  function bindHeroList() {
    const s = document.getElementById('heroSearch');
    s.addEventListener('input', () => { S.query = s.value; render(); const n = document.getElementById('heroSearch'); n.focus(); n.setSelectionRange(n.value.length, n.value.length); });
    root.querySelectorAll('[data-hero]').forEach((b) => b.addEventListener('click', () => { S.heroId = b.dataset.hero; S.abIdx = 0; S.skinIdx = 0; render(); }));
    document.getElementById('newHero').addEventListener('click', () => {
      const name = prompt('새 영웅 이름'); if (!name) return;
      let id = slug(name) || 'hero'; while (S.data.heroes.some((h) => h.id === id)) id += '-2';
      S.data.heroes.push({ id, name, role: S.data.roles[0].id, subrole: '', realName: '', affiliation: '', nationality: '', age: null, birthday: '', location: '',
        health: { total: null }, description: '', story: '', image: `images/heroes/${id}.webp`, portrait: `images/portraits/${id}.webp`,
        recent: false, patchDate: null, abilities: [], skins: [], matchups: { strong: [], weak: [], synergy: [] } });
      S.heroId = id; S.tab = 'profile'; save(true);
    });
  }

  /* ---------- hero editor ---------- */
  function heroEditor(main) {
    const h = hero(); if (!h) { main.innerHTML = '<p class="none">영웅을 선택하세요.</p>'; return; }
    const tabs = [['profile', '기본 정보'], ['abilities', `스킬 (${h.abilities.length})`], ['skins', `스킨 (${h.skins.length})`], ['matchups', '영웅 관계']];
    main.innerHTML = `<div style="display:flex;align-items:center;gap:12px;flex-wrap:wrap">
        <h1 class="t" style="margin:0;font-size:36px">${esc(h.name)} 편집</h1>
        <button class="btn danger" id="delHero" style="margin-left:auto">영웅 삭제</button></div>
      <div class="tabs" role="tablist">${tabs.map(([id, n]) => `<button class="btn" role="tab" data-tab="${id}" aria-selected="${S.tab === id}">${n}</button>`).join('')}</div>
      <div class="admin-cols"><div class="admin-form" id="form"></div>
        <aside class="admin-preview" aria-label="실시간 미리보기"><p class="t" style="margin:0;color:var(--orange);font-weight:800">실시간 미리보기</p>
          <iframe id="previewFrame" title="실시간 미리보기" src="index.html?preview=1#/hero/${esc(h.id)}"></iframe>
          <p class="hint">사이트에 보일 모습 그대로예요. 방문자에게는 사이트에 반영한 뒤에 보여요.</p></aside></div>`;
    main.querySelectorAll('[data-tab]').forEach((b) => b.addEventListener('click', () => { S.tab = b.dataset.tab; render(); }));
    document.getElementById('delHero').addEventListener('click', () => {
      if (!confirm(`${h.name}을(를) 삭제할까요? 사이트에 반영하기 전까지는 임시 저장에만 적용돼요.`)) return;
      S.data.heroes = S.data.heroes.filter((x) => x !== h); S.heroId = S.data.heroes[0] && S.data.heroes[0].id; save(true);
    });
    const form = document.getElementById('form');
    ({ profile: profileTab, abilities: abilitiesTab, skins: skinsTab, matchups: matchupsTab })[S.tab](form, h);
  }

  function profileTab(form, h) {
    form.innerHTML = `<div class="card grid2">
      ${field('이름', 'name', h.name)}
      ${field('영문 이름', 'nameEn', h.nameEn)}
      <label class="f">역할군<select data-path="role">${opt(S.data.roles, h.role)}</select></label>
      ${field('세부 역할', 'subrole', h.subrole)}
      ${field('본명', 'realName', h.realName)}
      ${field('소속', 'affiliation', h.affiliation)}
      ${field('출신 국가', 'nationality', h.nationality)}
      ${field('나이', 'age', h.age, 'number')}
      ${field('생일', 'birthday', h.birthday)}
      ${field('거주지', 'location', h.location)}
      ${field('생명력 (합계)', 'health.total', h.health && h.health.total, 'number')}
      ${field('영웅 이미지 경로', 'image', h.image)}
      ${field('초상화 경로', 'portrait', h.portrait)}
      ${field('짧은 소개', 'description', h.description, 'textarea', ' full')}
      ${field('배경 스토리', 'story', h.story, 'textarea', ' full')}
      <div class="patch-box full">
        <label class="chk"><input type="checkbox" data-path="recent"${h.recent ? ' checked' : ''}>'최근 변경됨' 표시</label>
        <label class="f">패치 날짜<input type="date" data-path="patchDate" value="${esc(h.patchDate || '')}"></label>
        <p class="hint" style="flex:1;min-width:200px">수치를 바꾸면 30일 동안 자동으로도 표시돼요.</p>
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
      <div class="row"><button class="btn small primary" id="addAb">+ 스킬 추가</button><span class="meta">새 종류는 ‘스킬 종류’ 메뉴에서 추가할 수 있어요.</span></div>
    </div></div>
    ${a ? `<div class="card grid2" id="abForm">
      ${field('스킬 이름', 'name', a.name)}
      <label class="f">스킬 종류<select data-path="type">${opt(types, a.type)}</select></label>
      ${field('입력 키', 'key', a.key)}
      ${field('아이콘 경로', 'icon', a.icon)}
      ${field('상세 설명', 'description', a.description, 'textarea', ' full')}
      <div class="full"><p class="f" style="margin:0 0 6px">수치 (행 추가 가능)</p><div class="stat-grid" id="stats">
        ${(a.stats || []).map((s, i) => `<input class="in" aria-label="항목" data-stat="${i}" data-k="label" value="${esc(s.label)}">
          <input class="in" aria-label="값" data-stat="${i}" data-k="value" value="${esc(s.value)}">
          <span class="was">${s.prev ? '이전 ' + esc(s.prev) : ''}</span>
          <button class="btn small danger" data-delstat="${i}" aria-label="항목 삭제">×</button>`).join('')}
      </div><button class="btn small" id="addStat" style="margin-top:8px">+ 수치 추가</button></div>
      ${field('활용 팁', 'tip', a.tip, 'textarea', ' full')}
      ${field('시연 영상 · GIF 주소 (mp4/webm/gif)', 'video', a.video)}
      ${field('영상 미리보기 이미지 주소', 'poster', a.poster)}
      <label class="f">최근 변경일 (패치 날짜)<input type="date" data-path="changedAt" value="${esc(a.changedAt || '')}"></label>
      <div class="full" style="display:flex;justify-content:flex-end"><button class="btn danger" id="delAb">스킬 삭제</button></div>
    </div>` : ''}`;
    sortable(form.querySelector('#abRows'), h.abilities, (i) => { S.abIdx = i; save(true); });
    form.querySelectorAll('[data-pick]').forEach((b) => b.addEventListener('click', () => { S.abIdx = +b.dataset.pick; render(); }));
    form.querySelector('#addAb').addEventListener('click', () => {
      h.abilities.push({ id: 'new-ability', name: '새 스킬', type: 'ability', key: '', description: '', icon: '', stats: [], tip: '', video: '', changedAt: null });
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
    abForm.querySelector('#addStat').addEventListener('click', () => { (a.stats = a.stats || []).push({ label: '재사용 대기시간', value: '' }); save(true); });
    abForm.querySelector('#delAb').addEventListener('click', () => { if (confirm(`${a.name}을(를) 삭제할까요?`)) { h.abilities.splice(S.abIdx, 1); S.abIdx = 0; save(true); } });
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
    <div><button class="btn primary" id="addSkin">+ 스킨 추가</button></div>
    ${s ? `<div class="card grid2" id="skinForm">
      ${field('스킨 이름', 'name', s.name)}
      <label class="f">등급<select data-path="rarity">${opt(S.data.rarities, s.rarity, (r) => r.id)}</select></label>
      ${field('이미지 경로', 'image', s.image, 'text', ' full')}
      <div class="full" style="display:flex;justify-content:flex-end"><button class="btn danger" id="delSkin">스킨 삭제</button></div>
    </div>` : '<p class="none">아직 스킨이 없어요.</p>'}`;
    sortable(form.querySelector('#skinRows'), h.skins, (i) => { S.skinIdx = i; save(true); });
    form.querySelectorAll('[data-pick]').forEach((b) => b.addEventListener('click', () => { S.skinIdx = +b.dataset.pick; render(); }));
    form.querySelector('#addSkin').addEventListener('click', () => {
      h.skins.push({ name: '새 스킨', rarity: '전설', image: `images/skins/${h.id}/new-skin.webp` }); S.skinIdx = h.skins.length - 1; save(true);
    });
    if (!s) return;
    const sf = form.querySelector('#skinForm');
    bind(sf, s, (el) => { if (el.tagName === 'SELECT') render(); });
    sf.querySelector('#delSkin').addEventListener('click', () => { if (confirm(`${s.name}을(를) 삭제할까요?`)) { h.skins.splice(S.skinIdx, 1); S.skinIdx = 0; save(true); } });
  }

  function matchupsTab(form, h) {
    h.matchups = h.matchups || { strong: [], weak: [], synergy: [] };
    const others = S.data.heroes.filter((x) => x.id !== h.id);
    const groups = [['strong', '강한 상대'], ['weak', '약한 상대'], ['synergy', '잘 맞는 조합']];
    form.innerHTML = groups.map(([k, label]) => `<div class="card"><p class="t" style="margin:0 0 10px;font-size:20px;font-weight:800">${label}</p>
      <div class="chips">${(h.matchups[k] || []).map((id) => { const x = S.data.heroes.find((y) => y.id === id); return x ? `<button class="chip t" data-rm="${k}:${id}" style="border:0;cursor:pointer"><img src="${esc(x.portrait || x.image)}" alt=""><span>${esc(x.name)} ×</span></button>` : ''; }).join('') || '<p class="none">아직 없어요.</p>'}</div>
      <label class="f" style="margin-top:10px">영웅 추가<select data-add="${k}"><option value="">선택…</option>${opt(others.filter((x) => !(h.matchups[k] || []).includes(x.id)), '')}</select></label></div>`).join('');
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
        ${moveBtns}<button class="btn small danger" data-del="${i}" aria-label="삭제">×</button></div>`).join('')}</div></div>
      <div><button class="btn primary" id="addRow">+ 추가</button></div>`;
    main.querySelectorAll('input[data-k]').forEach((el) => el.addEventListener('input', () => { arr[+el.dataset.i][el.dataset.k] = el.value || null; save(); }));
    main.querySelectorAll('[data-del]').forEach((b) => b.addEventListener('click', () => { if (confirm('이 항목을 삭제할까요?')) { arr.splice(+b.dataset.del, 1); save(true); } }));
    main.querySelector('#addRow').addEventListener('click', () => { arr.push(blank()); save(true); });
    sortable(main.querySelector('#lrows'), arr, () => save(true));
  }
  const rolesView = (m) => listEditor(m, '역할군', S.data.roles, [['id', 'ID'], ['name', '이름'], ['color', '색', 'color'], ['parent', '상위 역할 ID (세부 역할일 때)']],
    () => ({ id: 'new-role', name: '새 역할', color: '#FFFFFF', parent: null }), '세부 역할은 상위 역할 ID를 적어서 추가해요. 영웅의 역할은 ‘기본 정보’ 탭에서 골라요.');
  const typesView = (m) => listEditor(m, '스킬 종류', S.data.abilityTypes, [['id', 'ID'], ['name', '이름']],
    () => ({ id: 'new-type', name: '새 종류' }), '새로운 스킬 종류(예: 새 특전 단계)를 여기서 추가하면 모든 스킬의 종류 목록에 나타나요.');
  const raritiesView = (m) => listEditor(m, '스킨 등급', S.data.rarities, [['id', '이름'], ['color', '테두리 색', 'color']],
    () => ({ id: '새 등급', color: '#FFFFFF' }));


  /* ---------- data update: check the official data and the wiki for new heroes & skins ---------- */
  const OVERFAST = 'https://overfast-api.tekrop.fr';
  const WIKI = 'https://overwatch.fandom.com/api.php';
  const REPO = 'https://github.com/HY3ONGH0/overwatch-heroes';
  const RAR = { r: '희귀', e: '영웅', l: '전설', m: '신화' };
  const getJSON = async (url) => { const r = await fetch(url); if (!r.ok) throw new Error(url.split('?')[0] + ' — ' + r.status); return r.json(); };
  const wiki = (params) => getJSON(WIKI + '?' + new URLSearchParams({ format: 'json', formatversion: '2', origin: '*', ...params }));

  function parseSkins(text) {
    let cur = '일반'; const out = [];
    for (const line of (text || '').split('\n')) {
      if (line.startsWith('{{CTS')) { const m = line.match(/\{\{rl\|(\w)/); cur = (m && RAR[m[1]]) || '일반'; }
      else if (line.startsWith('{{CPB')) {
        const h = line.match(/\|h=([^|}]+)/), n = line.match(/\|n=([^|}]+)/), l = line.match(/\|l=([^|}]+)/);
        if (h && n) out.push({ name: n[1].trim(), rarity: cur, file: `File:${h[1].trim()} ${(l || n)[1].trim()}.png` });
      }
    }
    return out;
  }
  async function wikiSkins(enNames) {
    const res = {};
    for (let i = 0; i < enNames.length; i += 40) {
      const chunk = enNames.slice(i, i + 40);
      const d = await wiki({ action: 'query', prop: 'revisions', rvprop: 'content', rvslots: 'main', titles: chunk.map((n) => `Template:${n} Skins`).join('|') });
      for (const pg of d.query.pages) {
        const name = pg.title.replace(/^Template:/, '').replace(/ Skins$/, '');
        res[name] = pg.missing ? [] : parseSkins(pg.revisions && pg.revisions[0].slots.main.content);
      }
    }
    return res;
  }
  async function wikiImages(files, width) {
    const out = {};
    for (let i = 0; i < files.length; i += 45) {
      const d = await wiki({ action: 'query', prop: 'imageinfo', iiprop: 'url', iiurlwidth: String(width), titles: files.slice(i, i + 45).join('|') });
      for (const pg of d.query.pages) if (pg.imageinfo) out[pg.title] = pg.imageinfo[0].thumburl;
    }
    return out;
  }
  async function buildHero(key, enName) {
    const [d, en] = await Promise.all([getJSON(`${OVERFAST}/heroes/${key}?locale=ko-kr`), getJSON(`${OVERFAST}/heroes/${key}?locale=en-us`)]);
    const abilities = (d.abilities || []).map((a, i, arr) => {
      const id = slug((en.abilities[i] || a).name);
      return { id, name: a.name, type: i === 0 ? 'weapon' : (i === arr.length - 1 ? 'ultimate' : 'ability'), key: i === 0 ? '좌클릭' : (i === arr.length - 1 ? 'Q' : ''),
        description: a.description, icon: a.icon, stats: [], tip: '', changedAt: null,
        video: ((a.video || {}).link || {}).mp4 || '', videoWebm: ((a.video || {}).link || {}).webm || '', poster: (a.video || {}).thumbnail || '' };
    });
    ['minor', 'major'].forEach((t) => ((d.perks || {})[t] || []).forEach((p, j) => abilities.push({
      id: slug((((en.perks || {})[t] || [])[j] || p).name), name: p.name, type: t + '-perk', key: '특전', description: p.description, icon: p.icon, stats: [], tip: '', video: '', changedAt: null })));
    return { id: key, name: d.name, nameEn: enName, role: d.role, subrole: d.subrole || '', realName: '', affiliation: '', nationality: '',
      age: d.age, birthday: d.birthday || '', location: d.location || '', health: d.hitpoints || {}, description: d.description || '',
      story: (d.story || {}).summary || '', image: (d.backgrounds && d.backgrounds[0] && d.backgrounds[0].url) || d.portrait, portrait: d.portrait,
      recent: true, patchDate: new Date().toISOString().slice(0, 10), abilities, skins: [], matchups: { strong: [], weak: [], synergy: [] } };
  }

  let found = null;
  async function checkUpdates(out) {
    out.innerHTML = '<p class="hint">공식 정보와 위키를 확인하는 중… (10~20초)</p>';
    const [ko, en] = await Promise.all([getJSON(`${OVERFAST}/heroes?locale=ko-kr`), getJSON(`${OVERFAST}/heroes?locale=en-us`)]);
    const enName = Object.fromEntries(en.map((h) => [h.key, h.name]));
    const known = new Set(S.data.heroes.map((h) => h.id));
    const newHeroes = ko.filter((h) => !known.has(h.key));
    const all = [...S.data.heroes.map((h) => ({ id: h.id, en: h.nameEn || enName[h.id] })), ...newHeroes.map((h) => ({ id: h.key, en: enName[h.key] }))].filter((x) => x.en);
    const skinsByName = await wikiSkins(all.map((x) => x.en));
    const newSkins = [];
    for (const x of all) {
      const hero = S.data.heroes.find((h) => h.id === x.id);
      const have = new Set((hero ? hero.skins : []).flatMap((s) => [s.nameEn, s.name, (s.image || '').split('/').pop().replace(/\.webp$/, '')]).filter(Boolean));
      for (const s of skinsByName[x.en] || []) if (s.name.replace(/[?\s]/g, '') && !have.has(s.name) && !have.has(slug(s.name))) newSkins.push({ heroId: x.id, ...s });
    }
    found = { newHeroes: newHeroes.map((h) => ({ key: h.key, name: h.name, en: enName[h.key] })), newSkins };
    renderFound(out);
  }
  function renderFound(out) {
    const { newHeroes, newSkins } = found;
    const byHero = {};
    newSkins.forEach((s) => { (byHero[s.heroId] = byHero[s.heroId] || []).push(s); });
    const heroName = (id) => (S.data.heroes.find((h) => h.id === id) || newHeroes.find((h) => h.key === id) || { name: id }).name;
    out.innerHTML = !newHeroes.length && !newSkins.length ? '<p class="t" style="font-size:20px;margin:0">새로 나온 영웅이나 스킨이 없어요. 최신 상태예요!</p>' : `
      <p class="t" style="font-size:20px;margin:0">새 영웅 ${newHeroes.length}명 · 새 스킨 ${newSkins.length}개를 찾았어요</p>
      ${newHeroes.length ? `<div><b>새 영웅</b><p class="hint">${newHeroes.map((h) => esc(h.name)).join(', ')}</p></div>` : ''}
      ${Object.keys(byHero).length ? `<div><b>새 스킨</b><ul class="hint" style="padding-left:18px;max-height:260px;overflow:auto">${Object.entries(byHero).map(([id, list]) => `<li>${esc(heroName(id))}: ${list.map((s) => `${esc(s.name)} <span style="color:${HA.rarityColor(S.data, s.rarity)}">(${esc(s.rarity)})</span>`).join(', ')}</li>`).join('')}</ul></div>` : ''}
      <div style="display:flex;gap:8px;flex-wrap:wrap"><button class="btn primary" id="applyUpd">초안에 모두 추가</button></div>
      <p class="hint">위키에 아직 이미지가 없는 스킨은 ‘이미지 준비 중’으로 표시되고, 이미지가 올라오면 자동 업데이트 때 채워져요. 추가된 이미지는 원래 사이트 주소에서 바로 불러와요. 아래 ‘GitHub 자동 업데이트’를 실행하면 이미지가 저장소에 저장되고 수치도 채워져요.</p>`;
    const btn = document.getElementById('applyUpd');
    if (btn) btn.addEventListener('click', () => applyUpdates(out).catch((e) => { out.insertAdjacentHTML('beforeend', `<p class="err">${esc(e.message)}</p>`); }));
  }
  async function applyUpdates(out) {
    const btn = document.getElementById('applyUpd'); btn.disabled = true; btn.textContent = '추가하는 중…';
    for (const h of found.newHeroes) {
      if (S.data.heroes.some((x) => x.id === h.key)) continue;
      S.data.heroes.push(await buildHero(h.key, h.en));
    }
    const imgs = await wikiImages(found.newSkins.map((s) => s.file), 480);
    let added = 0;
    for (const s of found.newSkins) {
      const hero = S.data.heroes.find((h) => h.id === s.heroId); const url = imgs[s.file] || '';
      if (!hero) continue;
      hero.skins.push({ name: s.name, nameEn: s.name, rarity: s.rarity, image: url }); added++;
      if (url && hero.skins.length === 1 && /cloudfront|contentstack/.test(hero.image)) hero.image = url;
    }
    save(true);
    HA.toast(`새 영웅 ${found.newHeroes.length}명, 새 스킨 ${added}개를 초안에 추가했어요`);
  }

  function updateView(main) {
    const m = S.data.meta || {};
    main.innerHTML = `<h1 class="t" style="margin:0;font-size:36px">데이터 업데이트</h1>
      <div class="card" style="display:flex;flex-direction:column;gap:12px">
        <p class="t" style="margin:0;font-size:22px;color:var(--orange)">1. 지금 바로 확인 (이 화면에서)</p>
        <p class="hint">블리자드 공식 정보(OverFast API)와 Overwatch Wiki를 확인해서, 사이트에 없는 <b>새 영웅</b>과 <b>새 스킨</b>을 찾아 초안에 추가해요. 추가한 뒤 ‘JSON 내보내기’로 사이트에 반영하세요.</p>
        <div><button class="btn primary" id="checkUpd">새 영웅 · 스킨 확인</button></div>
        <div id="updOut" style="display:flex;flex-direction:column;gap:10px"></div>
      </div>
      <div class="card" style="display:flex;flex-direction:column;gap:10px">
        <p class="t" style="margin:0;font-size:22px;color:var(--orange)">2. GitHub 자동 업데이트 (전체)</p>
        <p class="hint">매주 월요일 아침 자동으로 실행돼요. 새 영웅·스킨·스킬 설명·수치·이미지를 모두 모아 저장소에 저장하고, 몇 분 뒤 사이트에 반영돼요. 관리자가 입력한 팁·관계·스킨 이름은 지워지지 않아요.</p>
        <p class="hint">지금 바로 하려면: 아래 버튼 → <b>Run workflow</b> → 초록색 <b>Run workflow</b>. (GitHub 로그인 필요, 10~40분 걸려요)</p>
        <div><a class="btn" style="display:inline-flex;align-items:center;text-decoration:none" href="${REPO}/actions/workflows/update-data.yml" target="_blank" rel="noopener">GitHub에서 실행하기 ↗</a></div>
        <p class="hint">마지막 데이터 갱신: ${esc(m.updatedAt || '알 수 없음')}</p>
      </div>
      <p class="hint">위키에 아직 정보가 없는 영웅(예: 신규 영웅의 스킨)은 위키가 업데이트된 뒤에 가져올 수 있어요.</p>`;
    const out = document.getElementById('updOut');
    document.getElementById('checkUpd').addEventListener('click', (e) => {
      e.target.disabled = true;
      checkUpdates(out).catch((err) => { out.innerHTML = `<p class="err">확인하지 못했어요: ${esc(err.message)}</p>`; }).finally(() => { e.target.disabled = false; });
    });
    if (found) renderFound(out);
  }

  function helpView(main) {
    main.innerHTML = `<h1 class="t" style="margin:0;font-size:36px">사이트에 반영하는 방법</h1>
      <div class="card" style="line-height:1.8">
        <ol style="margin:0;padding-left:20px">
          <li>여기서 영웅을 수정하면 <b>이 브라우저에 임시 저장</b>되고, 오른쪽 미리보기에 바로 보여요.</li>
          <li>위쪽 <b>JSON 내보내기</b>를 눌러 <code>heroes.json</code> 파일을 받아요.</li>
          <li>GitHub 저장소의 <code>data</code> 폴더에서 <b>Add file → Upload files</b>로 받은 파일을 올려 기존 <code>heroes.json</code>을 바꾸고 Commit 해요.</li>
          <li>1~2분 뒤 사이트에 반영돼요. 그다음 <b>임시 저장 지우기</b>를 누르면 이 브라우저도 공개된 데이터를 다시 보여줘요.</li>
        </ol>
        <p class="hint" style="margin-top:12px">새 이미지는 GitHub의 알맞은 <code>images/</code> 폴더에 올린 뒤, 영웅·스킨·스킬 입력 칸에 경로를 적어 주세요.</p>
        <p class="hint"><b>JSON 내보내기</b>는 백업으로도 쓸 수 있어요. <b>JSON 불러오기</b>로 백업을 다시 불러와요.</p>
      </div>`;
  }

  if (loggedIn()) start(); else showLogin();
})();
