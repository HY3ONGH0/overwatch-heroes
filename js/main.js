// 역할별 엠블럼 (직접 그린 간단한 SVG)
const EMBLEMS = {
  tank: `<svg viewBox="0 0 100 100" fill="none" stroke="currentColor" stroke-width="4">
    <path d="M50 8 L86 22 V50 C86 72 70 86 50 94 C30 86 14 72 14 50 V22 Z"/>
    <path d="M50 22 L74 31 V50 C74 65 64 75 50 81 C36 75 26 65 26 50 V31 Z" fill="currentColor" opacity=".25"/>
    <path d="M50 30 V78 M34 48 H66" stroke-width="5"/></svg>`,
  damage: `<svg viewBox="0 0 100 100" fill="none" stroke="currentColor" stroke-width="4">
    <circle cx="50" cy="50" r="30"/><circle cx="50" cy="50" r="6" fill="currentColor"/>
    <path d="M50 4 V30 M50 70 V96 M4 50 H30 M70 50 H96" stroke-width="5"/>
    <path d="M22 22 L32 32 M78 22 L68 32 M22 78 L32 68 M78 78 L68 68"/></svg>`,
  support: `<svg viewBox="0 0 100 100" fill="none" stroke="currentColor" stroke-width="4">
    <circle cx="50" cy="50" r="42"/>
    <path d="M40 20 H60 V40 H80 V60 H60 V80 H40 V60 H20 V40 H40 Z" fill="currentColor" opacity=".9"/>
    ${Array.from({ length: 12 }, (_, i) => {
      const a = (i * 30 * Math.PI) / 180;
      return `<path d="M${50 + 44 * Math.cos(a)} ${50 + 44 * Math.sin(a)} L${50 + 50 * Math.cos(a)} ${50 + 50 * Math.sin(a)}"/>`;
    }).join("")}</svg>`,
};

const stage = document.getElementById("stage");
const detail = document.getElementById("detail");

function render(role) {
  const list = role === "all" ? HEROES : HEROES.filter((h) => h.role === role);
  stage.innerHTML = list
    .map(
      (h) => `
    <button class="panel" data-id="${h.id}" style="--accent:${ROLES[h.role].color};--img:url('../images/${h.id}.jpg')">
      <span class="panel-art" aria-hidden="true"></span>
      <span class="panel-word" aria-hidden="true">${h.en}</span>
      <span class="panel-emblem">${EMBLEMS[h.role]}</span>
      <span class="panel-label">${h.name} <small>${ROLES[h.role].label}</small></span>
    </button>`
    )
    .join("");
  stage.scrollLeft = 0;
}

document.getElementById("roleMenu").addEventListener("click", (e) => {
  const btn = e.target.closest("button");
  if (!btn) return;
  document.querySelectorAll("#roleMenu button").forEach((b) => b.classList.toggle("active", b === btn));
  render(btn.dataset.role);
});

// 마우스 휠로 가로 스크롤
stage.addEventListener("wheel", (e) => {
  if (Math.abs(e.deltaY) > Math.abs(e.deltaX)) {
    stage.scrollLeft += e.deltaY;
    e.preventDefault();
  }
}, { passive: false });

stage.addEventListener("click", (e) => {
  const panel = e.target.closest(".panel");
  if (!panel) return;
  const h = HEROES.find((x) => x.id === panel.dataset.id);
  const r = ROLES[h.role];
  detail.style.setProperty("--accent", r.color);
  document.getElementById("dEmblem").innerHTML = EMBLEMS[h.role];
  document.getElementById("dRole").textContent = r.label;
  document.getElementById("dName").textContent = h.name;
  document.getElementById("dEn").textContent = h.en;
  document.getElementById("dDesc").textContent = h.desc;
  detail.hidden = false;
});

function closeDetail() { detail.hidden = true; }
document.getElementById("closeDetail").addEventListener("click", closeDetail);
detail.addEventListener("click", (e) => { if (e.target === detail) closeDetail(); });
document.addEventListener("keydown", (e) => { if (e.key === "Escape") closeDetail(); });

render("all");
