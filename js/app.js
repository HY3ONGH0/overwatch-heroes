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
    document.title = 'Hero Archive · 오버워치 영웅 도감';
    const list = data.heroes.filter((h) => (state.role === 'all' || h.role === state.role) && HA.matches(h, state.query));
    const tabs = [{ id: 'all', name: '전체' }, ...data.roles].map((r) => {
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
        ${HA.isRecent(h) ? '<span class="badge">최근 변경</span>' : ''}
        <span class="plate"><b>${esc(h.name)}</b><small>${esc(r.name)}${h.subrole ? ' · ' + esc(h.subrole) : ''}</small></span>
      </a>`;
    }).join('');
    app.innerHTML = `<section class="select">
      <div class="select-head">
        <div><p class="eyebrow t">Hero Gallery · 영웅 ${list.length}명</p><h1 class="select-title t">영웅을 선택하세요</h1></div>
        <div class="role-tabs" role="group" aria-label="역할군 필터">${tabs}</div>
      </div>
      <div class="panels" id="panels">${panels || `<p class="empty">“${esc(state.query)}”에 맞는 영웅이 없어요.</p>`}</div>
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
    const skins = h.skins && h.skins.length ? h.skins : [{ name: '기본', rarity: '일반', image: h.image }];
    if (state.skin[h.id] == null) state.skin[h.id] = Math.max(0, skins.findIndex((s) => s.rarity === '전설' || s.rarity === 'Legendary'));
    if (state.ability[h.id] == null) state.ability[h.id] = 0;
    const si = Math.min(state.skin[h.id], skins.length - 1);
    const ai = Math.min(state.ability[h.id], Math.max(h.abilities.length - 1, 0));
    const cur = skins[si];
    const facts = [['본명', h.realName], ['나이', h.age ? h.age + '세' : ''], ['생일', h.birthday], ['거주지', h.location],
      ['소속', h.affiliation], ['출신 국가', h.nationality], ['생명력', h.health && h.health.total]]
      .filter(([, v]) => v !== undefined && v !== null && v !== '');
    const rarities = data.rarities.filter((x) => skins.some((s) => s.rarity === x.id));
    const rels = [['strong', '강한 상대', '#6EE08C'], ['weak', '약한 상대', '#FF5F6D'], ['synergy', '잘 맞는 조합', '#5BC8FF']];

    app.innerHTML = `<article class="detail">
      <p class="watermark t" aria-hidden="true">${esc(h.name)}</p>
      <section class="overview" aria-label="영웅 개요">
        <div class="stage" id="stage">
          <div class="floor" aria-hidden="true"></div>
          <button class="skin-frame" id="zoomSkin" aria-label="${esc(cur.name)} 스킨 크게 보기"${cur.image ? '' : ' disabled'}>
            <img class="skin-img${cur.image ? '' : ' noimg'}" id="skinImg" src="${esc(cur.image || h.image)}" alt="${esc(h.name)} — ${esc(cur.name)} 스킨">
            ${cur.image ? '<span class="zoom-hint t">크게 보기</span>' : ''}
          </button>
          ${cur.image ? '' : '<p class="soon t">스킨 이미지 준비 중</p>'}
          <div class="skin-label t" style="border-color:${HA.rarityColor(data, cur.rarity)}"><span>${esc(cur.name)} <small>· ${esc(cur.rarity)}</small></span></div>
          ${skins.length > 1 ? `
          <button class="arrow prev" data-step="-1" aria-label="이전 스킨"><svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" aria-hidden="true"><path d="M15 5l-7 7 7 7"/></svg></button>
          <button class="arrow next" data-step="1" aria-label="다음 스킨"><svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" aria-hidden="true"><path d="M9 5l7 7-7 7"/></svg></button>` : ''}
        </div>
        <div class="info">
          <div>
            <p class="role-line t">${ROLE_ICONS[h.role] || ''} ${esc(r.name)}${h.subrole ? ' · ' + esc(h.subrole) : ''}
              ${HA.isRecent(h) ? `<span class="recent-chip">최근 변경됨${h.patchDate ? ' · ' + esc(h.patchDate) : ''}</span>` : ''}</p>
            <h1 class="hero-name t">${esc(h.name)}</h1>${h.nameEn ? `<p class="name-en t">${esc(h.nameEn)}</p>` : ''}
          </div>
          <p class="story">${esc(h.story || h.description)}</p>
          ${facts.length ? `<dl class="facts">${facts.map(([k, v]) => `<div class="fact glass"><div><dt class="t">${esc(k)}</dt><dd>${esc(v)}</dd></div></div>`).join('')}</dl>` : ''}
          <div>
            <h2 class="section-h t">스킬 · 특전</h2>
            <div class="abilities" role="tablist" aria-label="스킬">
              ${h.abilities.map((a, i) => `<button class="ab${HA.isPerk(a) ? ' perk' : ''}" role="tab" data-i="${i}" aria-selected="${i === ai}" aria-label="${esc(HA.typeName(data, a.type))}: ${esc(a.name)}">
                <span><img src="${esc(a.icon)}" alt=""><small>${esc(HA.shortKey(a))}</small></span></button>`).join('')}
            </div>
          </div>
          <div class="ab-panel glass" role="tabpanel" id="abPanel">${abilityPanel(h.abilities[ai])}</div>
        </div>
      </section>

      <section class="skins glass" aria-labelledby="skinsH">
        <div class="skins-head">
          <h2 id="skinsH" class="t" style="margin:0;font-size:26px;font-weight:800">스킨</h2>
          <span class="t" style="font-size:16px;font-weight:700;color:var(--sky-soft)">${si + 1} / ${skins.length}</span>
          <span class="legend">${rarities.map((x) => `<span><i style="background:${x.color}"></i>${esc(x.id)}</span>`).join('')}</span>
        </div>
        <div class="skin-row" id="skinRow">
          ${skins.map((s, i) => { const c = HA.rarityColor(data, s.rarity); return `<button class="skin" data-i="${i}" aria-pressed="${i === si}" aria-label="${esc(s.name)}, ${esc(s.rarity)}">
            <img src="${esc(s.image || h.portrait || h.image)}" alt="" loading="lazy"${s.image ? '' : ' class="noimg"'}><span class="shade" aria-hidden="true"></span>
            ${s.image ? '' : '<span class="soon-tag">준비 중</span>'}
            <span class="cap t"><b>${esc(s.name)}</b><small style="color:${c}">${esc(s.rarity)}</small></span>
            <span class="bar" style="background:${c}" aria-hidden="true"></span></button>`; }).join('')}
        </div>
      </section>

      ${(h.animations || []).length ? `<section class="anims glass" aria-labelledby="animH">
        <div class="skins-head">
          <h2 id="animH" class="t" style="margin:0;font-size:26px;font-weight:800">고유 애니메이션</h2>
          ${h.cosmeticsUrl ? `<a class="more t" href="${esc(h.cosmeticsUrl)}" target="_blank" rel="noopener">모든 감정 표현 · 하이라이트 인트로 보기 (Overwatch Wiki) ↗</a>` : ''}
        </div>
        <div class="anim-grid">
          ${h.animations.map((a) => `<figure class="anim">
            <video class="anim-video" src="${esc(a.video)}" poster="${esc(a.poster)}" muted loop playsinline preload="none" aria-label="${esc(h.name)} ${a.type === 'intro' ? '하이라이트 인트로' : '감정 표현'}: ${esc(a.name)}"></video>
            <figcaption><span class="tag t">${a.type === 'intro' ? '하이라이트 인트로' : '기본 감정 표현'}</span><b class="t">${esc(a.name)}</b></figcaption>
          </figure>`).join('')}
        </div>
      </section>` : ''}

      <section class="lower" aria-label="영웅 관계와 커뮤니티">
        ${rels.map(([k, title, color]) => {
          const ids = (h.matchups && h.matchups[k]) || [];
          const chips = ids.map((id) => data.heroes.find((x) => x.id === id)).filter(Boolean)
            .map((x) => `<a class="chip t" href="#/hero/${esc(x.id)}"><img src="${esc(x.portrait || x.image)}" alt=""><span>${esc(x.name)}</span></a>`).join('');
          return `<div class="glass" style="border-top-color:${color}"><h3 class="t">${title}</h3>${chips ? `<div class="chips">${chips}</div>` : '<p class="none">아직 등록되지 않았어요.</p>'}</div>`;
        }).join('')}
        <div class="glass" style="border-top-color:var(--muted);border-top-style:dashed">
          <h3 class="t">공략 · 평가</h3>
          <p class="none">준비 중이에요. 곧 이 자리에서 댓글을 남길 수 있어요.</p>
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
    // full-size skin viewer
    const zoom = document.getElementById('zoomSkin');
    if (zoom && cur.image) zoom.addEventListener('click', () => openViewer(h, skins, si));
    // signature animations play while on screen (muted, looping); paused when scrolled away
    const vids = app.querySelectorAll('.anim-video');
    const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches || (navigator.connection || {}).saveData === true;
    if (still) vids.forEach((v) => { v.controls = true; });
    else if ('IntersectionObserver' in window) {
      const io = new IntersectionObserver((es) => es.forEach((e) => { if (e.isIntersecting) e.target.play().catch(() => {}); else e.target.pause(); }), { threshold: .4 });
      vids.forEach((v) => io.observe(v));
    }
    const sel = app.querySelector('.skin[aria-pressed="true"]');
    if (sel) sel.scrollIntoView({ block: 'nearest', inline: 'center' });
  }

  function abilityPanel(a) {
    if (!a) return '<p class="none">등록된 스킬이 없어요.</p>';
    const { data } = state;
    return `<div class="ab-head">
        <img src="${esc(a.icon)}" alt="">
        <div class="grow"><p class="ab-type t">${esc(HA.typeName(data, a.type))}</p><h3 class="ab-name t">${esc(a.name)}</h3></div>
        ${a.key ? `<span class="key t"><span>${esc(a.key)}</span></span>` : ''}
      </div>
      <p class="ab-desc">${esc(a.description)}</p>
      ${a.stats && a.stats.length ? `<div class="stats">${a.stats.map(statHtml).join('')}</div>` : ''}
      <div class="ab-foot"><span>설명: 블리자드 공식 · 수치: Overwatch Wiki</span>
        <button class="link-btn t" id="detailsBtn">자세히 · 팁 · 영상 ›</button></div>`;
  }

  function statHtml(s) {
    const changed = s.prev != null && s.prev !== '' && s.prev !== s.value;
    return `<div class="stat${changed ? ' changed' : ''}"><div class="lbl t">${esc(s.label)}</div><div class="val">${esc(s.value)}${s.unit ? ' ' + esc(s.unit) : ''}</div>
      ${changed ? `<div class="prev">이전 ${esc(s.prev)}</div>` : ''}</div>`;
  }

  /* ---------------- full-size skin viewer ---------------- */
  function openViewer(h, skins, i) {
    const withImg = skins.map((s, n) => ({ ...s, n })).filter((s) => s.image);
    let k = Math.max(0, withImg.findIndex((s) => s.n === i));
    lastFocus = document.getElementById('zoomSkin');
    const draw = () => {
      const s = withImg[k]; const c = HA.rarityColor(state.data, s.rarity);
      tip.innerHTML = `<div class="viewer" role="dialog" aria-modal="true" aria-label="${esc(h.name)} 스킨 보기">
        <img src="${esc(s.image)}" alt="${esc(h.name)} — ${esc(s.name)} 스킨">
        <div class="viewer-bar"><span class="t" style="font-weight:800;font-size:22px">${esc(s.name)}</span><span style="color:${c};font-weight:700">${esc(s.rarity)}</span><span class="hint" style="margin-left:auto">${k + 1} / ${withImg.length}</span></div>
        <button class="arrow prev" data-v="-1" aria-label="이전 스킨"><svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" aria-hidden="true"><path d="M15 5l-7 7 7 7"/></svg></button>
        <button class="arrow next" data-v="1" aria-label="다음 스킨"><svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" aria-hidden="true"><path d="M9 5l7 7-7 7"/></svg></button>
        <button class="close" id="tipClose" aria-label="닫기"><svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" aria-hidden="true"><path d="M5 5l14 14M19 5L5 19"/></svg></button>
      </div>`;
      tip.querySelectorAll('[data-v]').forEach((b) => b.addEventListener('click', () => { k = (k + +b.dataset.v + withImg.length) % withImg.length; draw(); }));
      document.getElementById('tipClose').addEventListener('click', closeTip);
      const v = tip.querySelector('.viewer'); let x0 = null;
      v.addEventListener('touchstart', (e) => { x0 = e.touches[0].clientX; }, { passive: true });
      v.addEventListener('touchend', (e) => { if (x0 == null) return; const dx = e.changedTouches[0].clientX - x0; x0 = null; if (Math.abs(dx) > 40) { k = (k + (dx < 0 ? 1 : -1) + withImg.length) % withImg.length; draw(); } });
      document.getElementById('tipClose').focus();
    };
    tip.hidden = false; draw();
  }
  document.addEventListener('keydown', (e) => {
    if (tip.hidden || !tip.querySelector('.viewer')) return;
    if (e.key === 'ArrowRight') tip.querySelector('[data-v="1"]').click();
    if (e.key === 'ArrowLeft') tip.querySelector('[data-v="-1"]').click();
  });

  /* ---------------- tooltip modal ---------------- */
  function bindDetailsBtn(h) {
    const b = document.getElementById('detailsBtn');
    if (b) b.addEventListener('click', () => openTip(h, h.abilities[state.ability[h.id]], b));
  }
  let lastFocus = null;
  function openTip(h, a, from) {
    const { data } = state;
    lastFocus = from;
    // Clips play like a GIF: muted, looping, inline, streamed from Blizzard's CDN (nothing stored here).
    // webm (smaller) first, mp4 as fallback. Data-saver or reduced-motion: no autoplay, tap to play.
    const conn = navigator.connection || {};
    const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches || conn.saveData === true || /(^|-)2g$/.test(conn.effectiveType || '');
    const isClip = (u) => /\.(mp4|webm)(\?|$)/i.test(u || '');
    const media = (a.video || a.videoWebm)
      ? (isClip(a.video) || a.videoWebm
        ? `<video${a.poster ? ` poster="${esc(a.poster)}"` : ''} ${still ? 'controls preload="none"' : 'autoplay preload="auto"'} muted loop playsinline aria-label="${esc(a.name)} 시연 영상">
            ${a.videoWebm ? `<source src="${esc(a.videoWebm)}" type="video/webm">` : ''}
            ${isClip(a.video) ? `<source src="${esc(a.video)}" type="video/${/\.webm/i.test(a.video) ? 'webm' : 'mp4'}">` : ''}
          </video>`
        : `<img src="${esc(a.video)}" alt="${esc(a.name)} 시연">`)
      : '<span style="padding:30px">스킬 시연 영상 / GIF — 아직 없어요</span>';
    tip.innerHTML = `<div class="tip-card" role="dialog" aria-modal="true" aria-labelledby="tipTitle">
      <div class="tip-head">
        <span class="ico"><img src="${esc(a.icon)}" alt=""></span>
        <div style="flex:1;min-width:0"><p class="ab-type t" style="color:var(--orange)">${esc(HA.typeName(data, a.type))} · ${esc(h.name)}</p><h2 id="tipTitle" class="t">${esc(a.name)}</h2></div>
        ${a.key ? `<span class="key t"><span>${esc(a.key)}</span></span>` : ''}
        <button class="close" id="tipClose" aria-label="닫기"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" aria-hidden="true"><path d="M5 5l14 14M19 5L5 19"/></svg></button>
      </div>
      <div class="tip-body">
        <div class="media">${media}</div>
        <p class="ab-desc" style="font-size:16px">${esc(a.description)}</p>
        ${a.stats && a.stats.length ? `<table class="tip-table"><caption class="t">수치 정보</caption><tbody>${a.stats.map((s) => `<tr><th scope="row">${esc(s.label)}</th><td>${esc(s.value)}${s.unit ? ' ' + esc(s.unit) : ''}${s.prev && s.prev !== s.value ? ` <span style="color:#FFC27A;font-weight:500">(이전 ${esc(s.prev)})</span>` : ''}</td></tr>`).join('')}</tbody></table>` : ''}
        <div class="tip-box"><span class="tag t">활용 팁</span><p>${a.tip ? esc(a.tip) : '아직 등록된 팁이 없어요.'}</p></div>
        ${a.changedAt ? `<p class="hint">최근 변경: ${esc(a.changedAt)}</p>` : ''}
        <p class="hint">바깥을 탭하거나 Esc를 누르면 닫혀요.</p>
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
