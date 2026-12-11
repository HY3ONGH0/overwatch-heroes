/* Shared helpers for the public site and the admin page. */
const HA = (() => {
  const DRAFT_KEY = 'hero-archive-draft';

  // Official role icon shapes (from the role SVGs in images/roles), drawn with currentColor.
  const ROLE_ICONS = {
    tank: '<svg viewBox="0 0 40 40" fill="currentColor" aria-hidden="true"><path d="M36.8 5.88C36.89 2.32 34.06 1.78 31.65 1.18 27.96.33 24.19-.06 20.4.01 16.62-.06 12.84.33 9.15 1.18 6.74 1.78 3.91 2.32 4 5.88 4.13 10.8 4 15.72 4 20.64 3.98 21.45 4.17 22.25 4.55 22.97 8.14 29.54 13.21 35.19 19.35 39.47 19.64 39.7 19.99 39.83 20.35 39.86 20.72 39.83 21.07 39.7 21.35 39.47 27.5 35.19 32.56 29.54 36.15 22.97 36.54 22.25 36.73 21.45 36.7 20.64 36.77 15.72 36.67 10.8 36.8 5.88Z"/></svg>',
    damage: '<svg viewBox="0 0 40 40" fill="currentColor" aria-hidden="true"><path d="M2.14 35.1V38.85C2.14 39.5 2.6 40 3.29 40H9.84C10.5 40 10.98 39.5 10.98 38.85V35.1Z"/><path d="M6.9.05C6.7 0 6.5 0 6.32.05 2.24 1.84 2.15 7.75 2.15 7.75V31.68H10.99V7.75S10.93 1.86 6.9.05Z"/><path d="M15.16 35.1V38.85C15.16 39.5 15.6 40 16.3 40H22.86C23.5 40 24.01 39.5 24.01 38.85V35.1Z"/><path d="M19.87.05C19.69 0 19.48 0 19.3.05 15.22 1.84 15.13 7.75 15.13 7.75V31.68H23.98V7.75S23.95 1.86 19.87.05Z"/><path d="M28.17 35.1V38.85C28.17 39.5 28.6 40 29.32 40H35.88C36.5 40 37.03 39.5 37.03 38.85V35.1Z"/><path d="M32.89.05C32.7 0 32.5 0 32.31.05 28.24 1.84 28.14 7.75 28.14 7.75V31.68H37V7.75S36.96 1.86 32.89.05Z"/></svg>',
    support: '<svg viewBox="0 0 40 40" fill="currentColor" aria-hidden="true"><path d="M38.95 12.71H27.71C27.48 12.71 27.29 12.52 27.29 12.28V1.05C27.29.47 26.81 0 26.23 0H13.77C13.19 0 12.71.47 12.71 1.05V12.28C12.71 12.52 12.52 12.71 12.28 12.71H1.05C.47 12.71 0 13.19 0 13.77V26.23C0 26.81.47 27.29 1.05 27.29H12.28C12.52 27.29 12.71 27.48 12.71 27.72V38.95C12.71 39.53 13.19 40 13.77 40H26.23C26.81 40 27.29 39.53 27.29 38.95V27.74C27.29 27.5 27.48 27.31 27.71 27.31H38.95C39.53 27.31 40 26.83 40 26.25V13.79C40 13.2 39.53 12.71 38.95 12.71Z"/></svg>',
    all: '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><rect x="3" y="3" width="8" height="8"/><rect x="13" y="3" width="8" height="8"/><rect x="3" y="13" width="8" height="8"/><rect x="13" y="13" width="8" height="8"/></svg>',
  };

  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  function readDraft() {
    try { const s = localStorage.getItem(DRAFT_KEY); return s ? JSON.parse(s) : null; } catch (e) { return null; }
  }
  function writeDraft(data) {
    try { localStorage.setItem(DRAFT_KEY, JSON.stringify(data)); return true; } catch (e) { return false; }
  }
  function clearDraft() { try { localStorage.removeItem(DRAFT_KEY); } catch (e) { /* ignore */ } }

  // The public site shows the admin's unsaved draft only with ?preview=1.
  async function loadData({ preferDraft = false } = {}) {
    if (preferDraft) { const d = readDraft(); if (d) return d; }
    const res = await fetch('data/heroes.json', { cache: 'no-cache' });
    if (!res.ok) throw new Error('Could not load data/heroes.json (' + res.status + ')');
    return res.json();
  }

  const RECENT_DAYS = 30;
  function daysSince(date) { return date ? (Date.now() - new Date(date).getTime()) / 86400000 : Infinity; }
  function isRecent(hero) {
    if (hero.recent) return true;
    if (daysSince(hero.patchDate) <= RECENT_DAYS) return true;
    return (hero.abilities || []).some((a) => daysSince(a.changedAt) <= RECENT_DAYS);
  }

  const CHO = 'ㄱㄲㄴㄷㄸㄹㅁㅂㅃㅅㅆㅇㅈㅉㅊㅋㅌㅍㅎ';
  const chosung = (s) => [...String(s)].map((c) => { const k = c.charCodeAt(0) - 0xAC00; return k >= 0 && k < 11172 ? CHO[Math.floor(k / 588)] : ''; }).join('');
  // 이름(한/영), 세부 역할, 초성으로 검색
  function matches(hero, q) {
    if (!q) return true;
    const norm = (s) => String(s || '').toLowerCase().replace(/[^a-z0-9가-힣ㄱ-ㅎ]/g, '');
    const n = norm(q); if (!n) return true;
    const hay = norm(hero.name + hero.nameEn + hero.id + hero.subrole);
    if (hay.includes(n)) return true;
    // 초성 검색 (예: ㅌㄹㅇㅅ → 트레이서)
    return /^[ㄱ-ㅎ]+$/.test(n) && chosung(hero.name).includes(n);
  }

  function rarityColor(data, id) { return (data.rarities.find((r) => r.id === id) || {}).color || '#C9D3DE'; }
  function role(data, id) { return data.roles.find((r) => r.id === id) || { id, name: id, color: '#FFFFFF' }; }
  function typeName(data, id) { return (data.abilityTypes.find((t) => t.id === id) || {}).name || id; }
  const isPerk = (a) => /perk/.test(a.type);

  const shortKey = (a) => {
    const k = (a.key || '').toLowerCase();
    if (k === 'left click' || k === '좌클릭') return 'LMB';
    if (k === 'right click' || k === '우클릭') return 'RMB';
    if (isPerk(a)) return '특전';
    if (a.type === 'passive') return '패시브';
    return (a.key || '').slice(0, 6) || '—';
  };

  function toast(msg) {
    const t = document.createElement('div');
    t.className = 'toast'; t.setAttribute('role', 'status'); t.textContent = msg;
    document.body.appendChild(t); setTimeout(() => t.remove(), 2200);
  }

  return { ROLE_ICONS, esc, loadData, readDraft, writeDraft, clearDraft, isRecent, matches, rarityColor, role, typeName, isPerk, shortKey, toast, DRAFT_KEY };
})();
