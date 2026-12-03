'use strict';
/* 생각펼치기 — 화면과 조작 */

const $ = s => document.querySelector(s);
const SEL = '#2f6fed';
const newId = () => 'n' + Math.random().toString(36).slice(2, 10);
const mk = (text, children = []) => ({ id: newId(), text, children });
const ICONS = ['⭐', '❗', '❓', '✅', '❌', '💡', '📌', '🔥', '👍', '🎯', '📅', '💰', '📚', '🏠', '❤️', '⚠️', '1️⃣', '2️⃣', '3️⃣', '4️⃣', '5️⃣', '🙂', '😢', '🚀'];
const EXTRA_COLORS = ['#e03131', '#f08c00', '#2f9e44', '#1971c2', '#7048e8', '#868e96'];

/* ================= 저장소 (기기 안 IndexedDB) ================= */
const Store = {
  db: null, mem: new Map(),
  open() {
    return new Promise(res => {
      try {
        const r = indexedDB.open('saenggak', 1);
        r.onupgradeneeded = () => r.result.createObjectStore('maps', { keyPath: 'id' });
        r.onsuccess = () => { this.db = r.result; res(); };
        r.onerror = () => res();
      } catch (e) { res(); }
    });
  },
  st(mode) { return this.db.transaction('maps', mode).objectStore('maps'); },
  all() { if (!this.db) return Promise.resolve([...this.mem.values()]); return new Promise(res => { const r = this.st('readonly').getAll(); r.onsuccess = () => res(r.result || []); r.onerror = () => res([]); }); },
  get(id) { if (!this.db) return Promise.resolve(this.mem.get(id)); return new Promise(res => { const r = this.st('readonly').get(id); r.onsuccess = () => res(r.result); r.onerror = () => res(null); }); },
  put(m) { if (!this.db) { this.mem.set(m.id, m); return Promise.resolve(); } return new Promise((res, rej) => { const r = this.st('readwrite').put(m); r.onsuccess = () => res(); r.onerror = () => rej(r.error); }); },
  del(id) { if (!this.db) { this.mem.delete(id); return Promise.resolve(); } return new Promise(res => { const r = this.st('readwrite').delete(id); r.onsuccess = () => res(); r.onerror = () => res(); }); },
};

/* ================= 상태 ================= */
let swUpdated = false;
let selLine = null;             // 고른 선 {id} — 칸끼리 그은 선 (자유 캔버스에서만)
let cur = null;                 // 지금 연 마인드맵
let selId = null, editing = null;
let view = { tx: 0, ty: 0, k: 1 };
let undoS = [], redoS = [];
let mode = 'map';               // map | outline
let focusId = null, present = null, panelOpen = false;
const theme = () => THEMES[cur.theme] || THEMES.bright;

const svg = $('#svg'), gView = $('#view'), gE = $('#gE'), gN = $('#gN'), gU = $('#gU');
const stage = $('#stage'), ed = $('#edit');

function toast(m) { const t = $('#toast'); t.textContent = m; t.style.opacity = 1; clearTimeout(t._t); t._t = setTimeout(() => (t.style.opacity = 0), 2000); }
function fixTree(root) { const seen = new Set(); walk(root, n => { if (!n.id || seen.has(n.id)) n.id = newId(); seen.add(n.id); n.children = n.children || []; n.text = n.text ?? ''; }); return root; }
const snap = () => JSON.stringify({ root: stripTemp(cur.root), layout: cur.layout, theme: cur.theme, edge: cur.edge, lines: cur.lines, draw: cur.draw, links: cur.links || [] });
function pushUndo(s) { undoS.push(s ?? snap()); if (undoS.length > 200) undoS.shift(); redoS = []; }
function restoreSnap(s) { const o = JSON.parse(s); cur.root = fixTree(o.root); cur.layout = o.layout; cur.theme = o.theme; cur.edge = o.edge; cur.lines = o.lines; cur.draw = o.draw; cur.links = o.links || []; selLine = null; if (selId && !findNode(cur.root, selId)) selId = null; syncSelects(); }

/* ================= 저장 ================= */
const record = () => ({ id: cur.id, title: cur.title, layout: cur.layout, theme: cur.theme, edge: cur.edge, lines: cur.lines, draw: cur.draw, links: liveLinks(), created: cur.created, updated: cur.updated, root: stripTemp(cur.root) });
/* 지워진 칸에 걸린 선은 빼고 저장 */
function liveLinks() {
  if (!cur.links || !cur.links.length) return [];
  const ids = new Set(); walk(cur.root, n => ids.add(n.id));
  // 갈래 선은 나온 선(가지 선 또는 다른 선)이 살아 있어야 남는다
  let keep = cur.links.filter(l => ids.has(l.b) && (l.src ? true : ids.has(l.a)));
  for (let changed = true; changed;) {
    const kid = new Set(keep.map(l => l.id)), next = keep.filter(l => !l.src || (l.src.k === 'tree' ? ids.has(l.src.id) : kid.has(l.src.id)));
    changed = next.length !== keep.length; keep = next;
  }
  return keep;
}
function showSaved() {
  if (!Store.db) { $('#status').textContent = '저장 안 됨 (백업 파일로 저장하세요)'; return; }
  $('#status').textContent = Sync.user ? (Sync.online ? '☁ 저장·공유됨' : '저장됨 · 인터넷이 되면 공유') : '저장됨';
}
let saveT = null;
function save() {
  if (!cur) return;
  clearTimeout(saveT);
  $('#status').textContent = '저장 중…';
  saveT = setTimeout(async () => {
    saveT = null;
    cur.updated = Date.now();
    try { const rec = record(); await Store.put(rec); Sync.push(rec); showSaved(); }
    catch (e) { $('#status').textContent = '저장 실패'; toast('저장하지 못했어요. 「내보내기 → 백업 파일」로 저장해 두세요.'); }
  }, 300);
}

/* ================= 그리기 ================= */
function render() {
  if (!cur) return;
  const th = theme();
  doLayout(cur, th);
  if (selId || cur.layout !== 'free') selLine = null;
  const r = renderSVG(cur, th, { selId, editing, dropId: drag && drag.target, visible: present ? present.visible : null, focusId, ui: !present, sel: SEL,
    selLine, linkDraft: drag && drag.link ? { ...drag.draft, elbow: drawElbow(), target: drag.target } : null });
  gE.innerHTML = r.edges; gN.innerHTML = r.nodes; gU.innerHTML = r.ui;
  stage.style.background = th.bg;
  applyView(); placeEditor(); updateButtons();
  if (panelOpen) fillPanel();
  fillLineBar();
  // 「선 직접 긋기」 지도에서 「선:」 칸은 예전에 그은(길이 저장 안 된) 선에만 쓰이므로, 그런 선이 없으면 숨긴다
  $('#selEdge').style.display = cur.lines === 'manual' && !(cur.links || []).some(l => !l.src && !hasStroke(l) && !l.edge && !hasBends(l)) ? 'none' : '';
  const ba = $('#bAuto'), manualNow = cur.lines === 'manual';
  ba.textContent = manualNow ? '자동 선: 끔' : '자동 선: 켬'; ba.classList.toggle('off', manualNow);
  // 자동 선을 끈 지도에서만: 직접 긋는 선을 「손 가는 대로」로 할지 「꺾은 선」으로 할지
  const bd = $('#bDraw'); bd.style.display = cur.layout === 'free' && manualNow ? '' : 'none';
  bd.textContent = '긋기: ' + (cur.draw === 'elbow' ? '꺾은 선' : '손 가는 대로');
  $('#title').placeholder = (cur.root.text || '제목').split('\n')[0];
}
function applyView() { gView.setAttribute('transform', `translate(${view.tx},${view.ty}) scale(${view.k})`); }
function fitTo(visible, animate) {
  const b = mapBounds(cur, visible), W = stage.clientWidth, H = stage.clientHeight;
  if (!W || !H) return;
  view.k = Math.min(1.4, Math.min(W / (b.x2 - b.x1), H / (b.y2 - b.y1)) * 0.94);
  view.tx = W / 2 - (b.x1 + b.x2) / 2 * view.k; view.ty = H / 2 - (b.y1 + b.y2) / 2 * view.k;
  if (animate) { gView.classList.add('anim'); setTimeout(() => gView.classList.remove('anim'), 600); }
  applyView(); placeEditor();
}
function zoomAt(f, cx, cy) {
  const k2 = Math.min(3, Math.max(0.12, view.k * f)), r = k2 / view.k;
  view.tx = cx - (cx - view.tx) * r; view.ty = cy - (cy - view.ty) * r; view.k = k2; applyView(); placeEditor();
}
function ensureVisible(n) {
  const W = stage.clientWidth, H = stage.clientHeight, m = 50;
  const sx = n._x * view.k + view.tx, sy = n._y * view.k + view.ty, sw = n._w * view.k, sh = n._h * view.k;
  if (sx < m) view.tx += m - sx; else if (sx + sw > W - m) view.tx -= sx + sw - (W - m);
  if (sy < m) view.ty += m - sy; else if (sy + sh > H - m) view.ty -= sy + sh - (H - m);
  applyView();
}

/* ================= 바로 적기 ================= */
let editOrig = '', editSnap = '', editNew = false;
function startEdit(id, isNew = false) {
  if (editing && editing !== id) commit();
  const f = findNode(cur.root, id); if (!f) return;
  selId = id; editing = id; editOrig = f.n.text; editNew = isNew; editSnap = isNew ? '' : snap();
  render(); ensureVisible(f.n); placeEditor();
  ed.value = f.n.text; ed.style.display = 'block';
  ed.focus({ preventScroll: true });
  ed.setSelectionRange(ed.value.length, ed.value.length);
}
function placeEditor() {
  if (!editing) { ed.style.display = 'none'; return; }
  const f = findNode(cur.root, editing); if (!f || f.n._x === undefined) return;
  const n = f.n, s = n._s, k = view.k, center = n._shape === 'circle' || cur.layout === 'org' || cur.layout === 'bubble' || cur.layout === 'free';
  const w = Math.max(n._w, 150), x = center ? n._x + n._w / 2 - w / 2 : n._x;
  ed.style.left = (x * k + view.tx - 2) + 'px';
  ed.style.top = (n._y * k + view.ty - 2) + 'px';
  ed.style.width = (w * k + 4) + 'px';
  ed.style.height = (Math.max(n._h, s.size * 1.35 + s.padY * 2) * k + 4) + 'px';
  ed.style.fontSize = (s.size * k) + 'px'; ed.style.fontWeight = s.weight;
  ed.style.padding = `${s.padY * k}px ${s.padX * k}px`;
  ed.style.textAlign = center ? 'center' : 'left';
}
function commit() {
  if (!editing) return;
  const id = editing; editing = null; ed.style.display = 'none'; ed.blur();
  const f = findNode(cur.root, id);
  if (f) {
    const t = ed.value.replace(/\s+$/, '');
    if (editNew && !t.trim()) { removeRaw(id); undoS.pop(); }
    else {
      f.n.text = t.trim() ? t : (editOrig || '새 가지');
      if (!editNew && f.n.text !== editOrig) pushUndo(editSnap);
    }
  }
  render(); save();
}
function cancelEdit() {
  if (!editing) return;
  const id = editing; editing = null; ed.style.display = 'none'; ed.blur();
  if (editNew) { removeRaw(id); undoS.pop(); }
  else { const f = findNode(cur.root, id); if (f) f.n.text = editOrig; }
  render(); save();
}
ed.addEventListener('input', () => { const f = findNode(cur.root, editing); if (!f) return; f.n.text = ed.value; render(); });
ed.addEventListener('keydown', e => {
  if (e.isComposing || e.keyCode === 229 || !editing) return;   // 한글 조합 중에는 건드리지 않음
  if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); e.stopPropagation(); commit(); }
  else if (e.key === 'Tab') { e.preventDefault(); e.stopPropagation(); const id = editing; commit(); if (findNode(cur.root, id)) (e.shiftKey ? addSibling(id) : addChild(id)); }
  else if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); cancelEdit(); }
});
ed.addEventListener('blur', () => setTimeout(() => { if (editing && document.activeElement !== ed) commit(); }, 0));

/* ================= 가지 다루기 ================= */
function addChild(id) {
  if (cur.layout === 'free') return addSpoke(id);
  const f = findNode(cur.root, id || selId || cur.root.id); if (!f) return;
  pushUndo(); const c = mk(''); f.n.children.push(c); f.n.collapsed = false;
  startEdit(c.id, true);
}
function addSibling(id) {
  const f = findNode(cur.root, id || selId); if (!f) return;
  if (!f.p) return addChild(f.n.id);
  if (cur.layout === 'free') return addSpoke(f.p.id);   // 자유 캔버스: 같은 부모(예: 「나」) 둘레에 하나 더
  pushUndo(); const c = mk('');
  if (f.d === 1 && f.n.side) c.side = f.n.side;
  f.p.children.splice(f.p.children.indexOf(f.n) + 1, 0, c);
  startEdit(c.id, true);
}
function removeRaw(id) {
  const f = findNode(cur.root, id); if (!f || !f.p) return;
  const i = f.p.children.indexOf(f.n); f.p.children.splice(i, 1);
  selId = (f.p.children[i] || f.p.children[i - 1] || f.p).id;
}
function delSel() {
  if (!selId && selLine) return delLine();
  if (editing) commit();
  const f = findNode(cur.root, selId); if (!f) return;
  if (!f.p) { toast('가운데 주제는 지울 수 없어요'); return; }
  pushUndo(); removeRaw(selId); render(); save();
  if (f.n.children.length) toast('지웠어요. 「되돌리기」로 살릴 수 있어요');
}
function toggleFold(id) { const f = findNode(cur.root, id); if (!f || !f.n.children.length) return; pushUndo(); f.n.collapsed = !f.n.collapsed; render(); save(); }
function moveNode(id, targetId) {
  const f = findNode(cur.root, id), t = findNode(cur.root, targetId);
  if (!f || !t || !f.p || f.n === t.n || isAncestor(f.n, t.n) || f.p === t.n) return false;
  pushUndo();
  f.p.children.splice(f.p.children.indexOf(f.n), 1);
  delete f.n.side; t.n.children.push(f.n); t.n.collapsed = false;
  selId = id; render(); save(); return true;
}
function undo() { if (editing) commit(); if (!undoS.length) return; redoS.push(snap()); restoreSnap(undoS.pop()); refresh(); save(); }
function redo() { if (editing) commit(); if (!redoS.length) return; undoS.push(snap()); restoreSnap(redoS.pop()); refresh(); save(); }
function refresh() { if (mode === 'outline') renderOutline(); render(); }
function updateButtons() {
  $('#tUndo').disabled = !undoS.length; $('#tRedo').disabled = !redoS.length;
  $('#tDel').disabled = !selLine && (!selId || selId === cur.root.id);
  $('#tSib').disabled = !selId || selId === cur.root.id;   // 가운데 주제는 옆 가지(형제)가 없다
  $('#bFocus').classList.toggle('on', !!focusId);
  $('#tPanel').classList.toggle('on', panelOpen);
}

/* 화살표로 가장 가까운 가지 고르기 */
function moveSel(key) {
  const f = findNode(cur.root, selId); if (!f) { selId = cur.root.id; render(); return; }
  const a = f.n, ax = a._x + a._w / 2, ay = a._y + a._h / 2;
  const dir = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[key];
  let best = null, bs = 1e12;
  walk(cur.root, n => {
    if (n === a || !n._vis) return;
    const dx = n._x + n._w / 2 - ax, dy = n._y + n._h / 2 - ay;
    const main = dx * dir[0] + dy * dir[1]; if (main <= 2) return;
    const side = Math.abs(dx * dir[1] + dy * dir[0]);
    const sc = main + side * 2.5; if (sc < bs) { bs = sc; best = n; }
  });
  if (best) { selId = best.id; render(); ensureVisible(best); }
}

/* ================= 마우스·손가락 ================= */
let down = null, drag = null, pinch = null;
const pts = new Map();
const toMap = (cx, cy) => { const r = svg.getBoundingClientRect(); return { x: (cx - r.left - view.tx) / view.k, y: (cy - r.top - view.ty) / view.k }; };
function nodeAt(x, y, skip) {
  let hit = null;
  walk(cur.root, n => { if (!n._vis || (skip && (n === skip || isAncestor(skip, n)))) return; if (x >= n._x - 6 && x <= n._x + n._w + 6 && y >= n._y - 6 && y <= n._y + n._h + 6) hit = n; });
  return hit;
}
svg.addEventListener('pointerdown', e => {
  pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
  if (pts.size === 2) {
    const [p1, p2] = [...pts.values()];
    pinch = { d: Math.hypot(p1.x - p2.x, p1.y - p2.y), k: view.k, tx: view.tx, ty: view.ty, mx: (p1.x + p2.x) / 2, my: (p1.y + p2.y) / 2 };
    down = null; drag = null; $('#ghost').hidden = true; return;
  }
  const t = e.target.closest('[data-act]');
  down = { x: e.clientX, y: e.clientY, tx: view.tx, ty: view.ty, act: t && t.dataset.act, id: t && t.dataset.id, dir: t && t.dataset.dir, kind: t && t.dataset.kind, el: t, moved: false };
  try { svg.setPointerCapture(e.pointerId); } catch (_) {}
});
svg.addEventListener('pointermove', e => {
  if (pts.has(e.pointerId)) pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
  if (pinch && pts.size === 2) {
    const [p1, p2] = [...pts.values()], r = svg.getBoundingClientRect();
    const k2 = Math.min(3, Math.max(0.12, pinch.k * Math.hypot(p1.x - p2.x, p1.y - p2.y) / pinch.d));
    const mx = pinch.mx - r.left, my = pinch.my - r.top, nmx = (p1.x + p2.x) / 2 - r.left, nmy = (p1.y + p2.y) / 2 - r.top;
    view.k = k2; view.tx = nmx - (mx - pinch.tx) * k2 / pinch.k; view.ty = nmy - (my - pinch.ty) * k2 / pinch.k;
    applyView(); placeEditor(); return;
  }
  if (!down) return;
  const dx = e.clientX - down.x, dy = e.clientY - down.y;
  if (!down.moved && Math.hypot(dx, dy) > 6) {
    down.moved = true;
    if (down.act === 'line' && !present && cur.layout === 'free' && down.el) {
      // 선 위에서 끌기: 누른 자리에서 갈래 선이 나와 놓은 칸까지 (아래·위로 갔다가 옆으로 꺾임)
      if (editing) commit();
      const p = toMap(down.x, down.y), pts = pathPts(down.el.getAttribute('d')), t = nearestT(pts, p.x, p.y), sp = pointAt(pts, t);
      drag = { link: true, from: null, src: { k: down.kind, id: down.id, t: Math.round(t * 1000) / 1000 }, target: null, draft: { from: null, sx: sp[0], sy: sp[1], x: p.x, y: p.y, pts: [sp] } };
    } else if (down.act === 'link' && !present) {
      // 새 선 긋기: 손잡이에서 다른 칸까지 끈다
      if (editing) commit();
      const p = toMap(down.x, down.y); drag = { link: true, from: down.id, target: null, draft: { from: down.id, x: p.x, y: p.y, pts: [[p.x, p.y]] } };
    } else if (down.act === 'resize' && !present) {
      // 칸 너비 손잡이: 끄는 만큼 글자 칸이 넓어지거나 좁아진다
      if (editing) commit();
      const f = findNode(cur.root, down.id);
      if (f) { pushUndo(); const n = f.n; drag = { resize: true, node: n, start: toMap(down.x, down.y), w0: n._w - n._s.padX * 2 - (n._shape === 'pill' ? n._h * 0.5 : 0), fx0: n.fx }; }
    } else if (down.act === 'node' && !present && down.id !== cur.root.id) {
      if (editing) commit();
      const f = findNode(cur.root, down.id);
      if (f && cur.layout === 'free') {
        // 자유 캔버스: 가지(와 그 아래 가지들)를 손가락·마우스를 따라 그대로 옮긴다
        pushUndo(); const orig = []; walk(f.n, m => { if (typeof m.fx === 'number') orig.push([m, m.fx, m.fy]); });
        // 예전에 꺾어 둔 선의 점도 옮기는 가지 안의 것은 함께 따라온다
        const inSub = new Set(); walk(f.n, m => inSub.add(m.id)); const obends = [];
        walk(f.n, m => { if (m !== f.n && Array.isArray(m.bends)) obends.push([m.bends, m.bends.map(q => q.slice())]); });
        for (const l of cur.links || []) if (Array.isArray(l.bends) && inSub.has(l.a) && inSub.has(l.b)) obends.push([l.bends, l.bends.map(q => q.slice())]);
        drag = { id: down.id, node: f.n, target: null, free: true, start: toMap(down.x, down.y), orig, obends };
      } else if (f) { drag = { id: down.id, node: f.n, target: null }; const g = $('#ghost'); g.textContent = f.n.text || '(빈 가지)'; g.hidden = false; }
    } else svg.classList.add('panning');
  }
  if (!down.moved) return;
  if (drag && drag.link) {
    const p = toMap(e.clientX, e.clientY); drag.draft.x = p.x; drag.draft.y = p.y;
    // 손 가는 대로: 지나간 길을 모은다
    const dp = drag.draft.pts, lp = dp[dp.length - 1];
    if (Math.hypot(p.x - lp[0], p.y - lp[1]) >= 2) dp.push([p.x, p.y]);
    const hit = nodeAt(p.x, p.y); drag.target = hit && hit.id !== drag.from ? hit.id : null; render();
  } else if (drag && drag.resize) {
    const p = toMap(e.clientX, e.clientY), n = drag.node, isRoot = n === cur.root;
    const mx = p.x - drag.start.x, tw = Math.max(24, Math.round(drag.w0 + (isRoot && cur.layout === 'free' ? 2 : 1) * mx));
    n.tw = tw;
    if (cur.layout === 'free' && !isRoot && typeof drag.fx0 === 'number') n.fx = Math.round(drag.fx0 + (tw - drag.w0) / 2);   // 왼쪽 끝은 그대로
    render();
  } else if (drag && drag.free) {
    const p = toMap(e.clientX, e.clientY), mx = p.x - drag.start.x, my = p.y - drag.start.y;
    for (const [m, x0, y0] of drag.orig) { m.fx = Math.round(x0 + mx); m.fy = Math.round(y0 + my); }
    for (const [bs, o] of drag.obends || []) o.forEach((q, i) => { bs[i] = [Math.round(q[0] + mx), Math.round(q[1] + my)]; });
    const hit = nodeAt(p.x, p.y, drag.node); drag.target = hit ? hit.id : null;
    render();
  } else if (drag) {
    const r = stage.getBoundingClientRect(), g = $('#ghost');
    g.style.left = (e.clientX - r.left + 12) + 'px'; g.style.top = (e.clientY - r.top + 12) + 'px';
    const p = toMap(e.clientX, e.clientY), hit = nodeAt(p.x, p.y, drag.node);
    const tid = hit ? hit.id : null;
    if (tid !== drag.target) { drag.target = tid; render(); }
  } else { view.tx = down.tx + dx; view.ty = down.ty + dy; applyView(); placeEditor(); }
});
function endPointer(e) {
  pts.delete(e.pointerId);
  if (pinch) { if (pts.size < 2) pinch = null; down = null; return; }
  svg.classList.remove('panning');
  const d = down; down = null; if (!d) return;
  if (drag) {
    const dr = drag; drag = null; $('#ghost').hidden = true;
    if (dr.resize) { selId = dr.node.id; render(); save(); return; }
    if (dr.link) {
      // 자동 선 끔 + 「긋기: 꺾은 선」이면 끈 길을 가로·세로로 반듯하게 꺾은 선 (돌아가게 그리면 돌아감)
      const st = strokeOf(dr, drawElbow());
      if (dr.target && dr.src) addBranch(dr.src, dr.target, st);
      else if (dr.target) addLink(dr.from, dr.target, st);
      else { render(); toast('선을 이을 칸 위에서 놓아 주세요'); }
      return;
    }
    if (dr.free) {
      // 다른 가지 위에 놓으면 그 가지 아래로 들어가고, 빈 곳에 놓으면 그 자리에 머문다
      const f = findNode(cur.root, dr.id), t = dr.target && findNode(cur.root, dr.target);
      if (f && t && f.p && f.n !== t.n && !isAncestor(f.n, t.n) && f.p !== t.n) {
        f.p.children.splice(f.p.children.indexOf(f.n), 1); t.n.children.push(f.n); t.n.collapsed = false;
        const ox = t.n.fx + 150 - f.n.fx, oy = t.n.fy - f.n.fy;   // 새 부모 오른쪽 옆으로
        walk(f.n, m => { if (typeof m.fx === 'number') { m.fx += ox; m.fy += oy; } });
      }
      selId = dr.id; render(); save(); return;
    }
    if (dr.target) { if (!moveNode(dr.id, dr.target)) render(); }
    else {
      // 마인드맵에서 큰 가지를 반대쪽으로 끌면 옆을 바꾼다
      const f = findNode(cur.root, dr.id), p = toMap(e.clientX, e.clientY);
      if (f && f.d === 1 && cur.layout === 'mind') { const side = p.x < cur.root._x + cur.root._w / 2 ? 'L' : 'R'; if (side !== f.n.side) { pushUndo(); f.n.side = side; save(); } }
      render();
    }
    return;
  }
  if (d.moved || e.type === 'pointercancel') return;
  if (present) { (d.act === 'node' || !d.act) && presentStep(1); return; }
  if (d.act === 'node') startEdit(d.id);
  else if (d.act === 'toggle') { if (editing) commit(); toggleFold(d.id); }
  else if (d.act === 'add') { if (editing) commit(); d.dir ? addDir(d.id, d.dir) : addChild(d.id); }
  else if (d.act === 'line' && d.kind === 'tree') toast('선 위를 누른 채 다른 칸까지 끌면 이 선에서 갈래 선이 나와요');
  else if (d.act === 'line') { if (editing) commit(); selId = null; selLine = { id: d.id }; render(); toast('아래에서 선 색을 고르거나 지울 수 있어요 · 선 위를 끌면 갈래 선'); }
  else if (d.act === 'link') toast('이 손잡이를 다른 칸까지 끌면 새 선이 생겨요');
  else if (d.act === 'resize') {
    // 손잡이를 두 번 누르면 자동 너비로
    const now = Date.now();
    if (lastResizeTap && now - lastResizeTap < 450) { lastResizeTap = 0; resetWidth(d.id); } else lastResizeTap = now;
  }
  else if (d.act === 'note') { if (editing) commit(); selId = d.id; openPanel(true); render(); setTimeout(() => $('#pNote').focus(), 50); }
  else {
    if (editing) commit();
    // 자유 캔버스: 빈 곳을 두 번 누르면 그 자리에 새 가지 (가장 가까운 가지에 이어짐)
    if (cur.layout === 'free' && !d.act) {
      const now = Date.now();
      if (lastTap && now - lastTap.t < 450 && Math.hypot(d.x - lastTap.x, d.y - lastTap.y) < 30) {
        lastTap = null; const p = toMap(d.x, d.y); addAt(p.x, p.y); return;
      }
      lastTap = { t: now, x: d.x, y: d.y };
    }
    selId = null; selLine = null; render();
  }
}
let lastTap = null, lastResizeTap = 0;
/* 고른 선의 색 막대: 자동(칸 색 따라감) + 테마 색 + 더 고를 색 */
function fillLineBar() {
  const l = selLine && (cur.links || []).find(x => x.id === selLine.id);
  $('#lineBar').hidden = !l || !!present;
  if (!l) return;
  const colors = [...new Set([...theme().palette, ...EXTRA_COLORS, '#2b2a28'])];
  $('#lineColors').innerHTML = `<button class="auto${l.color ? '' : ' on'}" data-lc="" title="자동 (칸 색)">자동</button>` +
    colors.map(c => `<button data-lc="${c}" style="background:${c}" class="${l.color === c ? 'on' : ''}" title="${c}"></button>`).join('');
}
$('#lineColors').addEventListener('click', e => {
  const b = e.target.closest('[data-lc]'), l = b && selLine && (cur.links || []).find(x => x.id === selLine.id); if (!l) return;
  const v = b.dataset.lc; if ((l.color || '') === v) return;
  pushUndo(); if (v) l.color = v; else delete l.color; render(); save();
});
$('#lineDel').onclick = () => delLine();
/* 그은 길을 저장할 꼴로: 점 줄이기 + 그릴 때 시작 기준점·끝 칸 가운데 */
function strokeOf(dr, ortho) {
  const raw = [...(dr.draft.pts || []), [dr.draft.x, dr.draft.y]];
  const bf = findNode(cur.root, dr.target), af = dr.from ? findNode(cur.root, dr.from) : null;
  if (!bf || raw.length < 2) return ortho ? { ortho: 1 } : null;
  const p0 = dr.src ? [dr.draft.sx, dr.draft.sy] : af ? ctr(af.n) : raw[0];
  const r2 = p => [Math.round(p[0]), Math.round(p[1])];
  // 꺾은 선은 손 떨림을 지우려고 굵게 줄여 꺾는 자리만 남긴다
  const out = { pts: simplifyStroke(raw, ortho ? 16 : 1.2), p0: r2(p0), p1: r2(ctr(bf.n)) };
  if (ortho) out.ortho = 1;
  return out;
}
function addBranch(src, b, stroke) {
  cur.links = liveLinks();
  const s = src.k === 'tree' ? null : cur.links.find(l => l.id === src.id);
  if (src.k === 'tree' ? src.id === b : (s && s.b === b)) { render(); toast('그 선이 이미 닿은 칸이에요'); return; }
  pushUndo(); const l = { id: 'k' + newId(), src, b, ...(stroke || {}) }; cur.links.push(l);
  selId = null; selLine = { id: l.id }; render(); save(); toast('갈래 선을 그었어요 · 아래에서 색을 바꿀 수 있어요');
}
function addLink(a, b, stroke) {
  cur.links = liveLinks();
  pushUndo(); const l = { id: 'k' + newId(), a, b, ...(stroke || {}) };
  // 두 칸 사이에 이미 선이 있으면 새로 그은 선으로 바꾼다 (색·거기서 나온 갈래 선은 이어받음)
  const old = cur.links.find(x => !x.src && ((x.a === a && x.b === b) || (x.a === b && x.b === a)));
  if (old) {
    if (old.color) l.color = old.color;
    for (const x of cur.links) if (x.src && x.src.k === 'link' && x.src.id === old.id) x.src = { k: 'link', id: l.id, t: x.src.t };
    cur.links = cur.links.filter(x => x !== old);
  }
  cur.links.push(l);
  selId = a; render(); save(); toast(old ? '선을 새로 그었어요 (예전 선은 바꿨어요)' : '선을 그었어요');   // 같은 칸에서 바로 또 그을 수 있게 그 칸을 골라 둔다
}
function delLine() {
  const sl = selLine; if (!sl) return;
  pushUndo(); cur.links = (cur.links || []).filter(l => l.id !== sl.id); selLine = null; render(); save(); toast('선을 지웠어요');
}
/* 칸 너비를 tw 로 정한다 (자유 캔버스에선 왼쪽 끝을 그대로 둔다) */
function setWidth(id, tw) {
  if (editing) commit();
  const f = findNode(cur.root, id); if (!f) return;
  const n = f.n, old = n._w - n._s.padX * 2 - (n._shape === 'pill' ? n._h * 0.5 : 0);
  tw = Math.max(24, Math.round(tw)); if (n.tw === tw) return;
  pushUndo(); n.tw = tw;
  if (cur.layout === 'free' && n !== cur.root && typeof n.fx === 'number') n.fx = Math.round(n.fx + (tw - old) / 2);
  selId = id; render(); save();
}
$('#pWidth').addEventListener('click', e => {
  const b = e.target.closest('[data-w]'), f = b && selId && findNode(cur.root, selId); if (!f) return;
  const n = f.n, cw = n._w - n._s.padX * 2 - (n._shape === 'pill' ? n._h * 0.5 : 0);
  if (b.dataset.w === 'auto') resetWidth(selId);
  else if (b.dataset.w === 'narrow') setWidth(selId, cw - 40);
  else if (b.dataset.w === 'wide') setWidth(selId, cw + 40);
  else { const label = (n.icon ? n.icon + ' ' : '') + n.text; setWidth(selId, Math.ceil(Math.max(...label.split('\n').map(l => meas(l, n._s)))) + 2); }
});
function resetWidth(id) {
  if (editing) commit();
  const f = findNode(cur.root, id); if (!f || typeof f.n.tw !== 'number') return;
  pushUndo(); delete f.n.tw; selId = id; render(); save(); toast('칸 너비를 자동으로 되돌렸어요');
}
/* 자유 캔버스: 고른 가지에서 왼쪽(L)·오른쪽(R)·위(U)·아래(D)로 새 가지를 뻗는다.
   그 자리에 이미 가지가 있으면 옆으로 비켜 빈 곳을 찾는다. */
function addDir(id, dir) {
  const f = findNode(cur.root, id || selId || cur.root.id); if (!f) return;
  const n = f.n, v = { L: [-1, 0], R: [1, 0], U: [0, -1], D: [0, 1] }[dir]; if (!v) return;
  const bx = n.fx + v[0] * (n._w / 2 + 120), by = n.fy + v[1] * (n._h / 2 + 75);
  const busy = (x, y) => { let b = false; walk(cur.root, m => { if (m._vis && typeof m.fx === 'number' && Math.abs(m.fx - x) < m._w / 2 + 60 && Math.abs(m.fy - y) < m._h / 2 + 26) b = true; }); return b; };
  let x = bx, y = by;
  for (let i = 1; i < 16 && busy(x, y); i++) {
    const s = (i % 2 ? 1 : -1) * Math.ceil(i / 2);
    if (v[0]) y = by + s * 62; else x = bx + s * 150;
  }
  pushUndo(); const c = mk(''); c.fx = Math.round(x); c.fy = Math.round(y);
  n.children.push(c); n.collapsed = false; startEdit(c.id, true);
}
/* 자유 캔버스: 몇 개든 계속 뻗는다. 지금 가지들 사이에서 가장 넓게 빈 방향을 골라 놓는다
   (1개 → 오른쪽, 2개 → 왼쪽, 3·4개 → 위·아래, 그 뒤로는 빈틈마다). 많아지면 원이 저절로 커진다. */
function addSpoke(id) {
  const f = findNode(cur.root, id || selId || cur.root.id); if (!f) return;
  const n = f.n, kids = n.children.filter(c => typeof c.fx === 'number');
  const away = f.p ? Math.atan2(n.fy - f.p.fy, n.fx - f.p.fx) : 0;   // 큰 가지는 「나」 반대쪽부터
  const angs = kids.map(c => Math.atan2(c.fy - n.fy, c.fx - n.fx));
  if (f.p) angs.push(away + Math.PI);                               // 부모 쪽은 비워 둔다
  let ang = away;
  if (angs.length) {
    const s = angs.map(a => (a % (2 * Math.PI) + 2 * Math.PI) % (2 * Math.PI)).sort((a, b) => a - b);
    let best = -1;
    for (let i = 0; i < s.length; i++) {
      const a = s[i], b = i + 1 < s.length ? s[i + 1] : s[0] + 2 * Math.PI;
      if (b - a > best + 1e-6) { best = b - a; ang = a + (b - a) / 2; }
    }
    if (s.length === 1) ang = s[0] + Math.PI;
  }
  const dist = kids.length ? kids.reduce((t, c) => t + Math.hypot(c.fx - n.fx, c.fy - n.fy), 0) / kids.length : n._w / 2 + 130;
  let r = Math.max(dist, n._w / 2 + 110, (kids.length + 1) * 150 / (2 * Math.PI));
  const busy = (x, y) => { let b = false; walk(cur.root, m => { if (m._vis && typeof m.fx === 'number' && Math.abs(m.fx - x) < m._w / 2 + 55 && Math.abs(m.fy - y) < m._h / 2 + 24) b = true; }); return b; };
  let x = n.fx + Math.cos(ang) * r, y = n.fy + Math.sin(ang) * r;
  for (let i = 0; i < 12 && busy(x, y); i++) { r += 45; x = n.fx + Math.cos(ang) * r; y = n.fy + Math.sin(ang) * r; }
  pushUndo(); const c = mk(''); c.fx = Math.round(x); c.fy = Math.round(y);
  n.children.push(c); n.collapsed = false; startEdit(c.id, true);
}
function addAt(x, y) {
  let best = cur.root, bd = Infinity;
  walk(cur.root, n => { if (!n._vis) return; const dd = Math.hypot(n._x + n._w / 2 - x, n._y + n._h / 2 - y); if (dd < bd) { bd = dd; best = n; } });
  pushUndo(); const c = mk(''); c.fx = Math.round(x); c.fy = Math.round(y);
  best.children.push(c); best.collapsed = false; startEdit(c.id, true);
}
svg.addEventListener('pointerup', endPointer);
svg.addEventListener('pointercancel', endPointer);
svg.addEventListener('wheel', e => { e.preventDefault(); const r = svg.getBoundingClientRect(); zoomAt(e.deltaY < 0 ? 1.12 : 1 / 1.12, e.clientX - r.left, e.clientY - r.top); }, { passive: false });

/* ================= 글쇠 ================= */
document.addEventListener('keydown', e => {
  if ($('#editor').hidden) return;
  const a = document.activeElement;
  const typing = a === ed || (a && (a.tagName === 'INPUT' || a.tagName === 'TEXTAREA' || a.tagName === 'SELECT'));
  const ctrl = e.ctrlKey || e.metaKey, k = e.key.toLowerCase();
  if (present) {
    if (['arrowright', ' ', 'enter', 'pagedown', 'arrowdown'].includes(k)) { e.preventDefault(); presentStep(1); }
    else if (['arrowleft', 'pageup', 'arrowup', 'backspace'].includes(k)) { e.preventDefault(); presentStep(-1); }
    else if (k === 'escape') stopPresent();
    return;
  }
  // Ctrl+] 글자 크게 · Ctrl+[ 글자 작게 (고른 칸, 적는 중에도)
  if (ctrl && (e.key === ']' || e.key === '[') && selId && mode === 'map') {
    e.preventDefault(); if (editing) commit(); stepFont(e.key === ']' ? 'up' : 'down'); return;
  }
  if (ctrl && k === 's') { e.preventDefault(); if (editing) commit(); exportJSON(cur); toast('백업 파일을 내려받았어요'); return; }
  if (typing && a !== ed && a.closest && a.closest('#outline')) {
    if (ctrl && k === 'z') { e.preventDefault(); a.blur(); undo(); }
    else if (ctrl && (k === 'y' || (k === 'z' && e.shiftKey))) { e.preventDefault(); a.blur(); redo(); }
    return;
  }
  if (typing) return;
  if (ctrl && k === 'z' && !e.shiftKey) { e.preventDefault(); undo(); return; }
  if (ctrl && (k === 'y' || (k === 'z' && e.shiftKey))) { e.preventDefault(); redo(); return; }
  if (mode !== 'map') return;
  if (k === 'escape') { if (focusId) { focusId = null; render(); } else { selId = null; selLine = null; render(); } return; }
  if (!selId && selLine && (k === 'delete' || k === 'backspace')) { e.preventDefault(); delLine(); return; }
  if (!selId) { if (k.startsWith('arrow') || k === 'tab' || k === 'enter') { e.preventDefault(); selId = cur.root.id; render(); } return; }
  if (k === 'tab') { e.preventDefault(); e.shiftKey ? addSibling(selId) : addChild(selId); }
  else if (k === 'enter') { e.preventDefault(); addSibling(selId); }
  else if (k === 'delete' || k === 'backspace') { e.preventDefault(); delSel(); }
  else if (k === 'f2' || k === ' ') { e.preventDefault(); startEdit(selId); }
  else if (k.startsWith('arrow') && e.altKey && cur.layout === 'free') { e.preventDefault(); addDir(selId, { arrowleft: 'L', arrowright: 'R', arrowup: 'U', arrowdown: 'D' }[k]); }
  else if (k.startsWith('arrow')) { e.preventDefault(); moveSel(e.key); }
  else if (e.key.length === 1 && !ctrl && !e.altKey) { startEdit(selId); ed.value = ''; }   // 고른 가지에서 바로 치면 새로 적기
});

/* ================= 목록 보기 ================= */
let olSnap = null, olOrig = null;
function renderOutline(focusIdAfter) {
  const box = $('#outline'), th = theme();
  doLayout(cur, th);
  let h = `<p class="ohelp">한 줄이 가지 하나예요. <kbd>Enter</kbd> 새 줄 · <kbd>Tab</kbd> 안쪽으로 · <kbd>Shift</kbd>+<kbd>Tab</kbd> 바깥쪽으로 · 빈 줄에서 <kbd>Backspace</kbd> 지우기</p>`;
  const rec = (n, d) => {
    const color = n._color || th.palette[0];
    h += `<div class="orow d${Math.min(d, 2)}" style="padding-left:${d * 26}px" data-id="${n.id}">`;
    h += n.children.length ? `<button class="ofold" data-fold="${n.id}" title="접기·펴기">${n.collapsed ? '▸' : '▾'}</button>` : `<span class="ofold" style="display:inline-flex;align-items:center;justify-content:center"><span class="dot" style="background:${color}"></span></span>`;
    h += `<input value="${escX(n.text.replace(/\n/g, ' '))}" data-id="${n.id}" aria-label="가지 글">`;
    if (n.icon) h += `<span>${n.icon}</span>`;
    if (n.note) h += `<span title="${escX(n.note)}">📝</span>`;
    h += `</div>`;
    if (!n.collapsed) n.children.forEach(c => rec(c, d + 1));
  };
  rec(cur.root, 0);
  box.innerHTML = h;
  if (focusIdAfter) { const i = box.querySelector(`input[data-id="${focusIdAfter}"]`); if (i) { i.focus(); i.setSelectionRange(i.value.length, i.value.length); } }
}
const olBox = $('#outline');
olBox.addEventListener('focusin', e => { if (e.target.tagName === 'INPUT') { olSnap = snap(); olOrig = e.target.value; } });
olBox.addEventListener('focusout', e => { if (e.target.tagName === 'INPUT' && olSnap && e.target.value !== olOrig) { pushUndo(olSnap); save(); } olSnap = null; });
olBox.addEventListener('input', e => { const f = findNode(cur.root, e.target.dataset.id); if (f) { f.n.text = e.target.value; save(); } });
olBox.addEventListener('click', e => { const b = e.target.closest('[data-fold]'); if (b) { toggleFold(b.dataset.fold); renderOutline(); } });
olBox.addEventListener('keydown', e => {
  if (e.target.tagName !== 'INPUT' || e.isComposing || e.keyCode === 229) return;
  const id = e.target.dataset.id, f = findNode(cur.root, id); if (!f) return;
  const flush = () => { if (olSnap && e.target.value !== olOrig) pushUndo(olSnap); olSnap = null; };
  if (e.key === 'Enter') {
    e.preventDefault(); flush(); pushUndo(); const c = mk('');
    if (!f.p) { f.n.children.unshift(c); f.n.collapsed = false; }
    else if (f.n.children.length && !f.n.collapsed) f.n.children.unshift(c);
    else { if (f.d === 1 && f.n.side) c.side = f.n.side; f.p.children.splice(f.p.children.indexOf(f.n) + 1, 0, c); }
    renderOutline(c.id); save();
  } else if (e.key === 'Tab' && !e.shiftKey) {
    e.preventDefault(); if (!f.p) return; const i = f.p.children.indexOf(f.n); if (i === 0) return;
    flush(); pushUndo(); const prev = f.p.children[i - 1]; f.p.children.splice(i, 1); delete f.n.side; prev.children.push(f.n); prev.collapsed = false;
    renderOutline(id); save();
  } else if (e.key === 'Tab' && e.shiftKey) {
    e.preventDefault(); if (!f.p) return; const gp = findNode(cur.root, f.p.id).p; if (!gp) return;
    flush(); pushUndo(); f.p.children.splice(f.p.children.indexOf(f.n), 1); gp.children.splice(gp.children.indexOf(f.p) + 1, 0, f.n);
    renderOutline(id); save();
  } else if (e.key === 'Backspace' && e.target.value === '' && f.p) {
    e.preventDefault(); const inputs = [...olBox.querySelectorAll('input')], idx = inputs.indexOf(e.target), prevId = inputs[idx - 1] && inputs[idx - 1].dataset.id;
    olSnap = null; pushUndo(); removeRaw(id); renderOutline(prevId); save();
  } else if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
    const inputs = [...olBox.querySelectorAll('input')], idx = inputs.indexOf(e.target), nx = inputs[idx + (e.key === 'ArrowUp' ? -1 : 1)];
    if (nx) { e.preventDefault(); nx.focus(); }
  }
});
function setMode(m) {
  if (editing) commit();
  mode = m; $('#vMap').classList.toggle('on', m === 'map'); $('#vList').classList.toggle('on', m === 'outline');
  $('#stage').hidden = m !== 'map'; $('#outline').hidden = m !== 'outline';
  if (m === 'outline') renderOutline(); else { render(); }
}

/* ================= 집중·발표 ================= */
function toggleFocus() {
  if (editing) commit();
  if (focusId) { focusId = null; render(); toast('집중 모드를 껐어요'); return; }
  focusId = selId || cur.root.id; render();
  toast('고른 가지만 밝게 보여요. 다시 누르거나 Esc로 꺼요');
}
function startPresent() {
  if (editing) commit(); if (mode !== 'map') setMode('map');
  doLayout(cur, theme());
  const order = []; walk(cur.root, n => { if (n._vis) order.push(n.id); });
  present = { order, i: 0, visible: new Set([order[0]]) };
  document.body.classList.add('presenting'); $('#presentBar').hidden = false;
  requestAnimationFrame(() => { render(); fitTo(present.visible, false); updatePresentBar(); });
}
function presentStep(dir) {
  if (!present) return;
  const i = Math.max(0, Math.min(present.order.length - 1, present.i + dir));
  if (i === present.i) { if (dir > 0) toast('마지막 가지예요. 「끝내기」를 누르세요'); return; }
  present.i = i; present.visible = new Set(present.order.slice(0, i + 1));
  render(); fitTo(present.visible, true); updatePresentBar();
}
function updatePresentBar() { $('#pCount').textContent = `${present.i + 1} / ${present.order.length}`; }
function stopPresent() { present = null; document.body.classList.remove('presenting'); $('#presentBar').hidden = true; requestAnimationFrame(() => { render(); fitTo(null, true); }); }

/* ================= 꾸미기 판 ================= */
function openPanel(on) { panelOpen = on; $('#panel').hidden = !on; updateButtons(); if (on) fillPanel();
  setTimeout(() => { const f = selId && findNode(cur.root, selId); if (f && f.n._vis) ensureVisible(f.n); placeEditor(); }, 0); }
function fillPanel() {
  const f = selId && findNode(cur.root, selId);
  $('#pNone').hidden = !!f; $('#pBody').hidden = !f;
  $('#pTarget').textContent = f ? '· ' + (f.n.text || '(빈 가지)').split('\n')[0] : '';
  if (!f) return;
  const n = f.n, th = theme();
  const colors = [...new Set([...th.palette, ...EXTRA_COLORS])];
  $('#pColors').innerHTML = `<button class="auto${n.color ? '' : ' on'}" data-color="" title="자동 색">자동</button>` +
    colors.map(c => `<button data-color="${c}" style="background:${c}" class="${n.color === c ? 'on' : ''}" title="${c}"></button>`).join('');
  $('#pWidthAuto').disabled = typeof n.tw !== 'number';
  $('#pFsNow').textContent = `지금 ${n._s ? n._s.size : styleFor(n._d || 0).size}`;
  $('#pFsReset').disabled = typeof n.fs !== 'number';
  $('#pEdgeBox').hidden = cur.layout !== 'free' || n === cur.root;
  $('#pEdges').innerHTML = `<button data-edge="" class="${n.edge ? '' : 'on'}">전체 따름</button>` + Object.entries(EDGES).map(([k, v]) => `<button data-edge="${k}" class="${n.edge === k ? 'on' : ''}">${v}</button>`).join('');
  $('#pShapes').innerHTML = Object.entries(SHAPES).map(([k, v]) => `<button data-shape="${k}" class="${(n.shape || 'auto') === k ? 'on' : ''}">${v}</button>`).join('');
  $('#pIcons').innerHTML = `<button data-icon="" class="${n.icon ? '' : 'on'}" title="없음" style="font-size:13px">없음</button>` +
    ICONS.map(i => `<button data-icon="${i}" class="${n.icon === i ? 'on' : ''}">${i}</button>`).join('');
  if (document.activeElement !== $('#pNote')) $('#pNote').value = n.note || '';
  $('#pImgDel').disabled = !n.image;
}
/* 글자 크기 한 단계 크게(up)·작게(down)·기본(reset). 칸 크기가 글자를 따라 바뀐다 */
function stepFont(dir, id = selId) {
  const f = findNode(cur.root, id); if (!f) return;
  const base = styleFor(f.n._d || 0).size, now = typeof f.n.fs === 'number' ? f.n.fs : base;
  let to = now;
  if (dir === 'up') to = FONT_SIZES.find(v => v > now) ?? now;
  else if (dir === 'down') to = [...FONT_SIZES].reverse().find(v => v < now) ?? now;
  else to = base;
  if (to === now) { toast(dir === 'up' ? '더 크게는 안 돼요' : dir === 'down' ? '더 작게는 안 돼요' : '이미 기본 크기예요'); return; }
  selId = id; setProp('fs', to === base ? '' : to);
  toast(`글자 크기 ${to}`);
}
function setProp(k, v) {
  if (editing) commit();
  const f = findNode(cur.root, selId); if (!f) return;
  if ((f.n[k] || '') === (v || '')) return;
  pushUndo(); if (v) f.n[k] = v; else delete f.n[k]; render(); save();
}
$('#panel').addEventListener('click', e => {
  const b = e.target.closest('button'); if (!b) return;
  if ('color' in b.dataset) setProp('color', b.dataset.color);
  else if ('shape' in b.dataset) setProp('shape', b.dataset.shape === 'auto' ? '' : b.dataset.shape);
  else if ('fs' in b.dataset) stepFont(b.dataset.fs);
  else if ('icon' in b.dataset) setProp('icon', b.dataset.icon);
  else if ('edge' in b.dataset) {
    // 예전에 꺾어 둔 선이 있는 가지에서 연결선 모양을 고르면, 꺾은 모양 대신 고른 모양으로 그린다
    const f = findNode(cur.root, selId);
    if (f && Array.isArray(f.n.bends) && f.n.bends.length) { if (editing) commit(); pushUndo(); delete f.n.bends; if (b.dataset.edge) f.n.edge = b.dataset.edge; else delete f.n.edge; render(); save(); }
    else setProp('edge', b.dataset.edge);
  }
});
let noteSnap = null;
$('#pNote').addEventListener('focus', () => { noteSnap = snap(); });
$('#pNote').addEventListener('input', () => { const f = findNode(cur.root, selId); if (!f) return; const v = $('#pNote').value; if (v) f.n.note = v; else delete f.n.note; render(); save(); });
$('#pNote').addEventListener('blur', () => { if (noteSnap && noteSnap !== snap()) pushUndo(noteSnap); noteSnap = null; updateButtons(); });
$('#pImg').addEventListener('change', async e => {
  const file = e.target.files[0]; e.target.value = ''; if (!file) return;
  try {
    const img = await new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = URL.createObjectURL(file); });
    const max = 480, k = Math.min(1, max / Math.max(img.naturalWidth, img.naturalHeight));
    const c = document.createElement('canvas'); c.width = Math.round(img.naturalWidth * k); c.height = Math.round(img.naturalHeight * k);
    const ctx = c.getContext('2d'); ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, c.width, c.height); ctx.drawImage(img, 0, 0, c.width, c.height);
    const url = c.toDataURL('image/jpeg', 0.85);
    const f = findNode(cur.root, selId); if (!f) return;
    pushUndo(); f.n.image = url; f.n.imgW = Math.min(160, c.width); f.n.imgH = Math.round(f.n.imgW * c.height / c.width);
    render(); save(); toast('그림을 넣었어요');
  } catch (_) { toast('그림을 읽지 못했어요'); }
});
$('#pImgDel').onclick = () => { const f = findNode(cur.root, selId); if (!f || !f.n.image) return; pushUndo(); delete f.n.image; delete f.n.imgW; delete f.n.imgH; render(); save(); };
$('#pClose').onclick = () => openPanel(false);

/* ================= 위쪽 단추 ================= */
function syncSelects() { $('#selLayout').value = cur.layout; $('#selTheme').value = cur.theme; $('#selEdge').value = mapEdge(cur); document.body.classList.toggle('is-free', cur.layout === 'free'); }
$('#selLayout').innerHTML = Object.entries(LAYOUTS).map(([k, v]) => `<option value="${k}">${v}</option>`).join('');
$('#selTheme').innerHTML = Object.entries(THEMES).map(([k, v]) => `<option value="${k}">${v.name}</option>`).join('');
$('#selLayout').onchange = e => { if (editing) commit(); pushUndo(); cur.layout = e.target.value; syncSelects(); render(); fitTo(null, true); save(); };
$('#selTheme').onchange = e => { if (editing) commit(); pushUndo(); cur.theme = e.target.value; render(); save(); };
$('#selEdge').innerHTML = Object.entries(EDGES).map(([k, v]) => `<option value="${k}">선: ${v}</option>`).join('');
$('#selEdge').onchange = e => { if (editing) commit(); pushUndo(); cur.edge = e.target.value; render(); save(); };
function drawElbow() { return !!cur && cur.layout === 'free' && cur.lines === 'manual' && cur.draw === 'elbow'; }
$('#bDraw').onclick = () => {
  if (!cur || cur.lines !== 'manual') return;
  if (editing) commit();
  pushUndo(); if (cur.draw === 'elbow') delete cur.draw; else cur.draw = 'elbow';
  render(); save();
  toast(cur.draw === 'elbow' ? '이제 긋는 선은 ㄱ자로 꺾인 선이에요 (이미 그은 선은 그대로)' : '이제 긋는 선은 손 가는 대로예요 (이미 그은 선은 그대로)');
};
/* 자동 선 켬/끔: 끄면 지금 보이는 가지 선은 「직접 그은 선」으로 바꿔 그대로 남기고, 이제부터 새 칸에는 선이 생기지 않는다.
   다시 켜면 그렇게 바꿨던 선을 가지 선으로 되돌린다. */
$('#bAuto').onclick = () => {
  if (!cur || cur.layout !== 'free') return;
  if (editing) commit();
  pushUndo(); cur.links = liveLinks();
  if (cur.lines !== 'manual') {
    const keepEdge = mapEdge(cur), byChild = {};
    walk(cur.root, n => (n.children || []).forEach(c => {
      const l = { id: 'k' + newId(), a: n.id, b: c.id, auto: 1, color: c.color || c._color };
      l.edge = c.edge || keepEdge;   // 지금 모양 그대로 남긴다
      if (hasBends(c)) { l.bends = c.bends; delete c.bends; }
      cur.links.push(l); byChild[c.id] = l.id;
    }));
    // 가지 선에서 나왔던 갈래 선은 바뀐 선에서 나오게
    for (const l of cur.links) if (l.src && l.src.k === 'tree' && byChild[l.src.id]) l.src = { k: 'link', id: byChild[l.src.id], t: l.src.t };
    cur.lines = 'manual'; toast('자동 선을 껐어요 · 이제 새 칸엔 선이 생기지 않아요 (지금 선은 그대로)');
  } else {
    const parentOf = {}; walk(cur.root, n => (n.children || []).forEach(c => { parentOf[c.id] = n.id; }));
    const back = {};
    for (const l of cur.links) if (l.auto && parentOf[l.b] === l.a && !hasStroke(l)) back[l.id] = l;
    for (const l of cur.links) if (l.src && l.src.k === 'link' && back[l.src.id]) l.src = { k: 'tree', id: back[l.src.id].b, t: l.src.t };
    for (const l of Object.values(back)) { const f = findNode(cur.root, l.b); if (f && l.bends) f.n.bends = l.bends; }
    cur.links = cur.links.filter(l => !back[l.id]);
    delete cur.lines; toast('자동 선을 켰어요 · 새 칸을 더하면 선이 저절로 생겨요');
  }
  selLine = null; render(); save();
};
$('#title').addEventListener('input', e => { cur.title = e.target.value; save(); });
$('#vMap').onclick = () => setMode('map');
$('#vList').onclick = () => setMode('outline');
$('#bFocus').onclick = toggleFocus;
$('#bPresent').onclick = startPresent;
$('#pNext').onclick = () => presentStep(1); $('#pPrev').onclick = () => presentStep(-1); $('#pEnd').onclick = stopPresent;
$('#bExport').onclick = e => { e.stopPropagation(); $('#exportMenu').hidden = !$('#exportMenu').hidden; };
document.addEventListener('click', e => { if (!e.target.closest('.menu')) $('#exportMenu').hidden = true; });
$('#exportMenu').addEventListener('click', async e => {
  const b = e.target.closest('[data-ex]'); if (!b) return; $('#exportMenu').hidden = true; if (editing) commit();
  try {
    const th = theme();
    if (b.dataset.ex === 'png') { toast('그림을 만들고 있어요…'); await exportPNG(cur, th); toast('그림을 내려받았어요'); }
    else if (b.dataset.ex === 'pdf') { toast('PDF를 만들고 있어요…'); await exportPDF(cur, th); toast('PDF를 내려받았어요'); }
    else if (b.dataset.ex === 'md') { exportMD(cur); toast('글 목록을 내려받았어요'); }
    else { exportJSON(cur); toast('백업 파일을 내려받았어요'); }
  } catch (err) { toast('내보내지 못했어요: ' + err.message); }
});
$('#tChild').onclick = () => { if (mode === 'outline') setMode('map'); const id = editing || selId || cur.root.id; if (editing) commit(); addChild(id); };
$('#tSib').onclick = () => {
  if (mode === 'outline') setMode('map'); const id = editing || selId;
  if (!id || id === cur.root.id) { toast('가운데 주제에는 옆 가지가 없어요. 큰 가지를 하나 고른 뒤 눌러 주세요'); return; }
  if (editing) commit(); addSibling(id);
};
$('#tSpoke').onclick = () => {
  if (mode === 'outline') setMode('map'); const id = editing || selId || cur.root.id;
  if (editing) commit(); addSpoke(id);
};
document.querySelectorAll('.tools .dir').forEach(b => b.onclick = () => {
  if (mode === 'outline') setMode('map'); const id = editing || selId || cur.root.id;
  if (editing) commit(); addDir(id, b.dataset.dir);
});
$('#tDel').onclick = delSel;
$('#tUndo').onclick = undo; $('#tRedo').onclick = redo;
$('#tIn').onclick = () => zoomAt(1.2, stage.clientWidth / 2, stage.clientHeight / 2);
$('#tOut').onclick = () => zoomAt(1 / 1.2, stage.clientWidth / 2, stage.clientHeight / 2);
$('#tFit').onclick = () => fitTo(null, true);
$('#tPanel').onclick = () => openPanel(!panelOpen);
$('#bBack').onclick = () => { history.state && history.state.map ? history.back() : goHome(); };
window.addEventListener('resize', () => placeEditor());
window.addEventListener('popstate', () => { if (!$('#editor').hidden) goHome(true); });

/* ================= 첫 화면 ================= */
function templateMap(t) {
  return { id: 'm' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6), title: t.name === '빈 마인드맵' ? '' : t.name,
           layout: t.layout, theme: t.theme, ...(t.lines ? { lines: t.lines, links: [] } : {}), created: Date.now(), updated: Date.now(), root: fixTree(mdToTree(t.md, mk)) };
}
function thumb(map) {
  try { return standaloneSVG(cloneMap(map), THEMES[map.theme] || THEMES.bright, '100%', '100%'); }
  catch (_) { return ''; }
}
function tplCards(small) {
  return TEMPLATES.map(t => { const m = templateMap(t);
    return `<button class="card" data-tpl="${t.id}"><div class="thumb">${thumb(m)}</div><div class="meta"><b>${t.name}</b>${small ? '' : `<span>${t.desc} · ${LAYOUTS[t.layout].split(' ')[0]}</span>`}</div></button>`; }).join('');
}
async function renderHome() {
  const maps = (await Store.all()).sort((a, b) => b.updated - a.updated);
  $('#mapCount').textContent = maps.length ? `(${maps.length})` : '';
  $('#emptyMsg').hidden = maps.length > 0;
  const d = t => new Date(t).toLocaleString('ko-KR', { month: 'long', day: 'numeric', hour: '2-digit', minute: '2-digit' });
  $('#mapList').innerHTML = maps.map(m => `<div class="card" data-open="${m.id}" role="button" tabindex="0"><div class="thumb">${thumb(m)}</div>
    <div class="meta"><b>${escX(m.title || m.root.text || '제목 없음')}</b><div class="row"><span>${d(m.updated)}</span>
    <span><button class="more" data-copy="${m.id}" title="복사본 만들기">복사</button> <button class="more" data-del="${m.id}" title="지우기">지우기</button></span></div></div></div>`).join('');
}
$('#mapList').addEventListener('click', async e => {
  const del = e.target.closest('[data-del]'), cp = e.target.closest('[data-copy]'), op = e.target.closest('[data-open]');
  if (del) { e.stopPropagation(); const m = await Store.get(del.dataset.del); if (m && confirm(`「${m.title || m.root.text}」을(를) 지울까요?\n지운 뒤에는 되살릴 수 없어요.`)) { await Store.del(m.id); Sync.remove(m.id); renderHome(); toast('지웠어요'); } return; }
  if (cp) { e.stopPropagation(); const m = await Store.get(cp.dataset.copy); if (m) { const c = JSON.parse(JSON.stringify(m)); c.id = 'm' + Date.now().toString(36); c.title = (m.title || m.root.text) + ' (복사본)'; c.created = c.updated = Date.now(); await Store.put(c); Sync.push(c, true); renderHome(); toast('복사본을 만들었어요'); } return; }
  if (op) openMap(await Store.get(op.dataset.open));
});
$('#mapList').addEventListener('keydown', async e => { if (e.key === 'Enter' && e.target.dataset.open) openMap(await Store.get(e.target.dataset.open)); });
async function newFromTemplate(id) {
  const t = TEMPLATES.find(x => x.id === id); if (!t) return;
  const m = templateMap(t); await Store.put(m); Sync.push(m, true); $('#tplDlg').open && $('#tplDlg').close(); openMap(m, true);
}
$('#tplRow').addEventListener('click', e => { const b = e.target.closest('[data-tpl]'); if (b) newFromTemplate(b.dataset.tpl); });
$('#tplGrid').addEventListener('click', e => { const b = e.target.closest('[data-tpl]'); if (b) newFromTemplate(b.dataset.tpl); });
$('#hNew').onclick = () => { if (!$('#tplGrid').innerHTML) $('#tplGrid').innerHTML = tplCards(false); $('#tplDlg').showModal(); };
$('#tplClose').onclick = () => $('#tplDlg').close();
$('#hOpen').addEventListener('change', async e => {
  const file = e.target.files[0]; e.target.value = ''; if (!file) return;
  const txt = await file.text(); let m;
  try { const j = JSON.parse(txt); const r = j.root || j; if (typeof r.text !== 'string') throw 0;
        m = { id: 'm' + Date.now().toString(36), title: j.title || '', layout: LAYOUTS[j.layout] ? j.layout : 'mind', theme: THEMES[j.theme] ? j.theme : 'bright', edge: EDGES[j.edge] ? j.edge : undefined, lines: j.lines === 'manual' ? 'manual' : undefined, draw: j.draw === 'elbow' ? 'elbow' : undefined, links: Array.isArray(j.links) ? j.links : [], root: fixTree(r) }; }
  catch (_) { m = { id: 'm' + Date.now().toString(36), title: file.name.replace(/\.[^.]+$/, ''), layout: 'mind', theme: 'bright', root: fixTree(mdToTree(txt, mk)) }; }
  m.created = m.updated = Date.now(); await Store.put(m); Sync.push(m, true); openMap(m); toast('파일을 열었어요');
});

function openMap(m, fresh) {
  if (!m) return;
  cur = { ...m, root: fixTree(m.root) }; selId = null; editing = null; undoS = []; redoS = []; focusId = null; present = null; mode = 'map';
  $('#home').hidden = true; $('#editor').hidden = false;
  $('#title').value = cur.title || ''; $('#title').placeholder = cur.root.text || '제목';
  syncSelects(); setMode('map'); openPanel(window.innerWidth > 760 && panelOpen);
  if (!history.state || !history.state.map) history.pushState({ map: cur.id }, '', '#map');
  requestAnimationFrame(() => { render(); fitTo(null, false); if (fresh) { selId = cur.root.id; render(); } });
  $('#status').textContent = '';
}
async function goHome(fromPop, skipSave) {
  if (editing && !skipSave) commit();
  if (cur && !skipSave && saveT) { clearTimeout(saveT); saveT = null; cur.updated = Date.now(); try { const rec = record(); await Store.put(rec); Sync.push(rec, true); } catch (_) {} }
  if (present) stopPresent();
  cur = null; $('#editor').hidden = true; $('#home').hidden = false;
  if (swUpdated) { location.reload(); return; }
  if (!fromPop && history.state && history.state.map) history.replaceState(null, '', location.pathname);
  renderHome();
}

/* ================= 기기 사이 공유 ================= */
let homeT = null;
const renderHomeSoon = () => { clearTimeout(homeT); homeT = setTimeout(() => { if (!$('#home').hidden) renderHome(); }, 250); };
const busyTyping = () => { const a = document.activeElement; return editing || drag || (a && (a.closest('#outline') || a.id === 'pNote' || a.id === 'title')); };
Sync.onRemote = (m, fromOther) => {
  if (cur && cur.id === m.id) {
    if (!fromOther || busyTyping() || present || m.updated <= (cur.updated || 0)) return;
    if (saveT) return;   // 이 기기에서 막 고친 것이 아직 저장 전이면 이 기기 것을 남긴다
    cur.title = m.title; cur.layout = m.layout; cur.theme = m.theme; cur.edge = m.edge; cur.lines = m.lines; cur.draw = m.draw; cur.links = m.links || []; selLine = null; cur.updated = m.updated; cur.root = fixTree(m.root);
    if (selId && !findNode(cur.root, selId)) selId = null;
    syncSelects(); $('#title').value = cur.title || ''; refresh();
    toast('다른 기기에서 고친 내용을 불러왔어요');
  } else renderHomeSoon();
};
Sync.onRemoteDelete = id => {
  if (cur && cur.id === id) { toast('다른 기기에서 이 마인드맵을 지웠어요'); goHome(false, true); }
  else renderHomeSoon();
};
Sync.onState = msg => {
  const b = $('#hSync');
  b.hidden = !Sync.ready;
  if (Sync.ready) b.textContent = Sync.user ? '☁ 공유 중' : '☁ 기기 사이 공유 켜기';
  b.title = Sync.user ? Sync.user.email + ' 로 로그인됨 · 누르면 로그아웃' : '구글 계정으로 로그인하면 컴퓨터와 휴대폰에 자동으로 같이 저장돼요';
  b.classList.toggle('on', !!Sync.user);
  $('#footNote').textContent = !Sync.ready
    ? '마인드맵은 이 기기 안에 저장돼요. 다른 기기로 옮기려면 「내보내기 → 백업 파일」로 저장한 뒤 다른 기기에서 「파일 열기」를 누르세요.'
    : Sync.user
      ? '☁ ' + Sync.user.email + ' 계정으로 컴퓨터와 휴대폰에 자동으로 함께 저장돼요. 같은 마인드맵을 두 곳에서 동시에 고치면 나중에 저장한 쪽이 남아요.' + (Sync.online ? '' : ' 지금은 인터넷이 끊겨 있어요. 연결되면 맞춰져요.')
      : '지금은 이 기기 안에만 저장돼요. 위의 「☁ 기기 사이 공유 켜기」를 누르고 구글 계정으로 로그인하면 컴퓨터와 휴대폰이 자동으로 같은 마인드맵을 보여 줘요.';
  if (cur) showSaved();
  if (typeof msg === 'string') toast(msg);
  if (Sync.user) renderHomeSoon();
};
$('#hSync').onclick = async () => {
  if (Sync.user) {
    if (confirm(Sync.user.email + ' 에서 로그아웃할까요?\n이 기기의 마인드맵은 그대로 남지만 더는 자동으로 공유되지 않아요.')) { await Sync.signOut(); toast('로그아웃했어요'); }
    return;
  }
  try { await Sync.signIn(); } catch (e) { toast('로그인하지 못했어요: ' + (e.code || e.message)); }
};

/* ================= 시작 ================= */
(async function init() {
  await Store.open();
  if (!Store.db) toast('이 브라우저에서는 저장이 안 돼요. 백업 파일로 저장해 주세요.');
  if (history.state && history.state.map) history.replaceState(null, '', location.pathname);
  $('#tplRow').innerHTML = tplCards(true);
  renderHome(); Sync.onState();
  if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost' || location.hostname === '127.0.0.1')) {
    const hadSW = !!navigator.serviceWorker.controller;
    navigator.serviceWorker.register('sw.js').then(r => r.update()).catch(() => {});
    // 새 판이 들어오면: 첫 화면이면 바로 새로 고치고, 고치는 중이면 알려만 준다
    navigator.serviceWorker.addEventListener('controllerchange', () => {
      if (!hadSW) return;
      if (!cur) location.reload(); else { swUpdated = true; toast('새 판이 나왔어요. 목록으로 나가면 바뀌어요'); }
    });
  }
})();
