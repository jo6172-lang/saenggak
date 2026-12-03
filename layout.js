'use strict';
/* 생각펼치기 — 크기 재기, 자리 잡기, 그리기 */

const FONT = '"Malgun Gothic","Apple SD Gothic Neo","Noto Sans KR",sans-serif';

const THEMES = {
  bright: { name: '산뜻한', bg: '#fbfaf7', fg: '#24221f', root: '#2b2a28', rootText: '#ffffff',
            palette: ['#e8590c', '#2f9e44', '#1971c2', '#9c36b5', '#c2255c', '#0c8599', '#f08c00', '#5f3dc4'] },
  pastel: { name: '파스텔', bg: '#fffaf5', fg: '#3a3530', root: '#e76f8a', rootText: '#ffffff',
            palette: ['#f4a261', '#6fbf8a', '#6fa8dc', '#b48ad6', '#ee7fa0', '#4fb8b8', '#e0b343', '#8f86dd'] },
  deep:   { name: '진한', bg: '#f4f6fa', fg: '#1d2433', root: '#1d3557', rootText: '#ffffff',
            palette: ['#1d3557', '#457b9d', '#2a9d8f', '#e76f51', '#6d597a', '#264653', '#b5651d', '#3d405b'] },
  mono:   { name: '단정한', bg: '#ffffff', fg: '#222222', root: '#222222', rootText: '#ffffff',
            palette: ['#2f6fed', '#444444', '#2f6fed', '#666666', '#2f6fed', '#555555', '#2f6fed', '#777777'] },
  night:  { name: '밤하늘', bg: '#16181d', fg: '#e8e6e3', root: '#f0c75e', rootText: '#16181d',
            palette: ['#ff8a5b', '#5fd38d', '#5fa8ff', '#c78bff', '#ff6f91', '#3ad1d1', '#ffc145', '#9b8cff'] },
};

/* 자유 캔버스 연결선 모양 */
const EDGES = { curve: '곡선', elbow: '꺾은 선', straight: '곧은 선' };

const LAYOUTS = {
  mind: '마인드맵 (양쪽으로)',
  right: '논리도 (오른쪽으로)',
  org: '조직도 (위에서 아래로)',
  tree: '나무 목록 (아래로)',
  timeline: '타임라인 (옆으로)',
  bubble: '버블 (둥글게)',
  free: '자유 캔버스 (마음대로)',
};

const SHAPES = { auto: '자동', round: '둥근 상자', box: '네모', pill: '알약', circle: '동그라미', line: '밑줄', plain: '글자만' };

/* ---------- 나무 도우미 ---------- */
function walk(n, f, p = null, d = 0) { f(n, p, d); for (const c of n.children) walk(c, f, n, d + 1); }
function findNode(root, id) { let r = null; walk(root, (n, p, d) => { if (n.id === id) r = { n, p, d }; }); return r; }
function isAncestor(a, b) { for (const c of a.children) if (c === b || isAncestor(c, b)) return true; return false; }
const shown = n => (n.collapsed ? [] : n.children);

/* ---------- 글자 재기 ---------- */
const _cv = document.createElement('canvas').getContext('2d');
function meas(t, s) { _cv.font = `${s.weight} ${s.size}px ${FONT}`; return _cv.measureText(t).width; }
function wrapText(text, s, maxW) {
  const out = [];
  for (const para of (text === '' ? ' ' : text).split('\n')) {
    let line = '';
    for (const ch of para) {
      if (line && meas(line + ch, s) > maxW) {
        const sp = line.lastIndexOf(' ');
        if (sp > 0) { out.push(line.slice(0, sp)); line = line.slice(sp + 1) + ch; }
        else { out.push(line); line = ch; }
      } else line += ch;
    }
    out.push(line === '' ? ' ' : line);
  }
  return out;
}
function styleFor(d) {
  return d === 0 ? { size: 22, weight: 700, padX: 22, padY: 13, maxW: 300 }
       : d === 1 ? { size: 17, weight: 600, padX: 14, padY: 8, maxW: 240 }
                 : { size: 15, weight: 400, padX: 9, padY: 6, maxW: 260 };
}
function defaultShape(layout, d) {
  if (layout === 'bubble') return 'circle';
  if (layout === 'free') return 'round';
  if (d <= 1) return 'round';
  if (layout === 'mind' || layout === 'right') return 'line';
  if (layout === 'tree') return 'plain';
  return 'box';
}

/* 가지 하나의 크기를 잰다 */
/* 꾸미기에서 고르는 글자 크기 (px). 칸 크기는 글자 크기를 따라 커지고 작아진다 */
const FONT_SIZES = [10, 12, 13, 15, 17, 20, 24, 28, 34, 40, 48, 60];
function measureNode(n, d, layout, color, theme) {
  let s = styleFor(d);
  // n.fs = 사용자가 고른 글자 크기. 안쪽 여백·줄 바꿈 너비도 같은 비율로
  const k = typeof n.fs === 'number' && n.fs > 0 ? n.fs / s.size : 1;
  if (k !== 1) s = { ...s, size: n.fs, padX: Math.round(s.padX * k), padY: Math.round(s.padY * k), maxW: Math.round(s.maxW * k) };
  const shape = (n.shape && n.shape !== 'auto') ? n.shape : defaultShape(layout, d);
  // n.tw = 사용자가 손잡이로 정한 글자 칸 너비(있으면 그 너비에서 줄을 바꾼다)
  const tw = typeof n.tw === 'number' && n.tw > 0 ? n.tw : 0;
  const maxW = tw || (shape === 'circle' ? Math.min(s.maxW, 150) : s.maxW);
  const label = (n.icon ? n.icon + ' ' : '') + n.text;
  const lines = wrapText(label, s, maxW);
  const lh = s.size * 1.35;
  const textW = Math.max(...lines.map(l => meas(l, s)));
  const noteW = n.note ? 20 : 0;
  let iw = 0, ih = 0;
  if (n.image) { iw = Math.min(n.imgW || 160, 180); ih = iw * (n.imgH || 120) / (n.imgW || 160); }
  const cw = Math.max(textW + noteW, iw, tw), ch = lines.length * lh + (iw ? ih + 6 : 0);
  let w = cw + s.padX * 2, h = ch + s.padY * 2;
  w = Math.max(w, (d === 0 ? 110 : d === 1 ? 56 : 36) * k);
  if (shape === 'pill') w += h * 0.5;
  if (shape === 'circle') { const dia = Math.max((d === 0 ? 120 : 64) * k, Math.hypot(cw, ch) + 22 * k); w = h = dia; }
  Object.assign(n, { _d: d, _s: s, _shape: shape, _lines: lines, _lh: lh, _textW: textW, _iw: iw, _ih: ih, _w: w, _h: h, _color: color });
}

/* 그려질 가지 모두 재기 (색은 큰 가지에서 아래로 물려줌) */
function prepare(root, layout, theme) {
  walk(root, n => { n._vis = false; });
  const rec = (n, d, color, idx) => {
    n._vis = true;
    let c = n.color || (d === 0 ? theme.root : d === 1 ? theme.palette[idx % theme.palette.length] : color);
    measureNode(n, d, layout, c, theme);
    shown(n).forEach((k, i) => rec(k, d + 1, c, i));
  };
  rec(root, 0, theme.root, 0);
}

/* ---------- 자리 잡기 ---------- */
const anchorY = n => (n._shape === 'line' ? n._y + n._h : n._y + n._h / 2);

function layoutMind(root, oneSide) {
  const vgap = d => (d === 0 ? 20 : d === 1 ? 10 : 5);
  const hgap = d => (d === 0 ? 56 : 38);
  const sh = n => { const k = shown(n); n._sh = k.length ? Math.max(n._h, k.reduce((a, c) => a + sh(c), 0) + vgap(n._d) * (k.length - 1)) : n._h; return n._sh; };
  sh(root);
  const place = (n, x, yc, side) => {
    n._side = side; n._x = side > 0 ? x : x - n._w; n._y = yc - n._h / 2;
    const k = shown(n); if (k.length) stack(k, side > 0 ? n._x + n._w + hgap(n._d) : n._x - hgap(n._d), yc, side, vgap(n._d));
  };
  const stack = (kids, x, yc, side, gap) => {
    const tot = kids.reduce((a, c) => a + c._sh, 0) + gap * (kids.length - 1);
    let y = yc - tot / 2; for (const c of kids) { place(c, x, y + c._sh / 2, side); y += c._sh + gap; }
  };
  root._x = -root._w / 2; root._y = -root._h / 2; root._side = 0;
  const kids = shown(root);
  if (oneSide) { stack(kids, root._x + root._w + hgap(0), 0, 1, vgap(0)); return; }
  let hR = 0, hL = 0;
  for (const c of kids) { if (c.side !== 'L' && c.side !== 'R') c.side = hR <= hL ? 'R' : 'L'; if (c.side === 'R') hR += c._sh + 20; else hL += c._sh + 20; }
  const R = kids.filter(c => c.side === 'R'), L = kids.filter(c => c.side === 'L');
  if (R.length) stack(R, root._x + root._w + hgap(0), 0, 1, vgap(0));
  if (L.length) stack(L, root._x - hgap(0), 0, -1, vgap(0));
}

function layoutOrg(root) {
  const hg = 18, vg = 46;
  const sw = n => { const k = shown(n); n._sw = k.length ? Math.max(n._w, k.reduce((a, c) => a + sw(c), 0) + hg * (k.length - 1)) : n._w; return n._sw; };
  sw(root);
  const place = (n, xc, y) => {
    n._x = xc - n._w / 2; n._y = y; n._side = 1;
    const k = shown(n); if (!k.length) return;
    const rowH = Math.max(...k.map(c => c._h));
    const tot = k.reduce((a, c) => a + c._sw, 0) + hg * (k.length - 1);
    let x = xc - tot / 2;
    for (const c of k) { place(c, x + c._sw / 2, y + n._h + vg + (rowH - c._h) / 2 * 0); x += c._sw + hg; }
  };
  place(root, 0, 0);
}

function layoutTree(root, x0 = 0, y0 = 0, indent = 30, gap = 8) {
  const place = (n, x, y) => {
    n._x = x; n._y = y; n._side = 1;
    let yy = y + n._h + gap, bottom = y + n._h;
    for (const c of shown(n)) { bottom = place(c, x + indent, yy); yy = bottom + gap; }
    n._bottom = bottom; return bottom;
  };
  return place(root, x0, y0);
}

function layoutTimeline(root) {
  root._x = 0; root._y = -root._h / 2; root._side = 1;
  let cursor = root._w + 60;
  shown(root).forEach((c, i) => {
    c._side = 1; c._x = cursor; c._y = -c._h / 2; c._tl = i % 2 === 0 ? 1 : -1; // 1=아래, -1=위
    let maxRight = c._x + c._w;
    const kids = shown(c);
    if (kids.length) {
      // 아래로 먼저 놓고, 위쪽이면 뒤집는다
      let yy = c._y + c._h + 22;
      const all = [];
      for (const k of kids) { const b = layoutTree(k, c._x + 18, yy); yy = b + 8; walk(k, m => { if (m._vis) all.push(m); }); }
      if (c._tl < 0) {
        const top = c._y - 22;               // 위쪽 기준선
        const base = c._y + c._h + 22;
        for (const m of all) { const rel = m._y - base; m._y = top - rel - m._h; m._up = true; }
      }
      for (const m of all) maxRight = Math.max(maxRight, m._x + m._w);
    }
    cursor = maxRight + 46;
  });
}


function layoutBubble(root) {
  const leaves = n => { const k = shown(n); n._lv = k.length ? k.reduce((a, c) => a + leaves(c), 0) : 1; return n._lv; };
  leaves(root);
  const byDepth = [];
  walk(root, (n, p, d) => { if (n._vis) (byDepth[d] = byDepth[d] || []).push(n); });
  const radius = [0];
  for (let d = 1; d < byDepth.length; d++) {
    const ring = byDepth[d], prevMax = Math.max(...byDepth[d - 1].map(n => n._w)) / 2, myMax = Math.max(...ring.map(n => n._w)) / 2;
    const need = ring.reduce((a, n) => a + n._w + 14, 0) / (2 * Math.PI);
    radius[d] = Math.max(radius[d - 1] + prevMax + myMax + (d === 1 ? 40 : 26), need);
  }
  const place = (n, a0, a1, d) => {
    const a = (a0 + a1) / 2, r = radius[d] || 0;
    const cx = d === 0 ? 0 : Math.cos(a) * r, cy = d === 0 ? 0 : Math.sin(a) * r;
    n._x = cx - n._w / 2; n._y = cy - n._h / 2; n._side = Math.cos(a) >= 0 ? 1 : -1; n._ang = a;
    const k = shown(n); let s = a0;
    for (const c of k) { const span = (a1 - a0) * c._lv / n._lv; place(c, s, s + span, d + 1); s += span; }
  };
  place(root, -Math.PI / 2, Math.PI * 1.5, 0);
}

/* 자유 캔버스: 가지마다 자기 자리(fx, fy = 가운데 점)를 기억한다.
   자리가 없는 가지만 버블 모양을 본떠 부모 옆 빈 곳에 놓고, 그 자리를 저장한다. */
function layoutFree(root) {
  const cx = n => n._x + n._w / 2, cy = n => n._y + n._h / 2;
  layoutBubble(root);
  const auto = new Map();
  walk(root, n => { if (n._vis) auto.set(n.id, { x: cx(n), y: cy(n) }); });
  const placed = [];
  const hits = (n, x, y) => placed.some(m => Math.abs(m.x - x) < (m.w + n._w) / 2 + 10 && Math.abs(m.y - y) < (m.h + n._h) / 2 + 8);
  const put = (n, p) => {
    if (!p) { n.fx = 0; n.fy = 0; }
    else if (typeof n.fx !== 'number' || typeof n.fy !== 'number') {
      const a0 = auto.get(n.id), ap = auto.get(p.id);
      const dx = a0.x - ap.x, dy = a0.y - ap.y;
      let ang = Math.atan2(dy, dx), r = Math.max(Math.hypot(dx, dy), (p._w + n._w) / 2 + 40);
      let x = p.fx + Math.cos(ang) * r, y = p.fy + Math.sin(ang) * r;
      for (let i = 1; i < 24 && hits(n, x, y); i++) {
        ang += (i % 2 ? 1 : -1) * i * 0.32; if (i % 8 === 0) r += 50;
        x = p.fx + Math.cos(ang) * r; y = p.fy + Math.sin(ang) * r;
      }
      n.fx = Math.round(x); n.fy = Math.round(y);
    }
    n._x = n.fx - n._w / 2; n._y = n.fy - n._h / 2;
    placed.push({ x: n.fx, y: n.fy, w: n._w, h: n._h });
    if (p) { const a = Math.atan2(n.fy - p.fy, n.fx - p.fx); n._ang = a; n._side = Math.cos(a) >= 0 ? 1 : -1; }
    else { n._ang = 0; n._side = 1; }
    shown(n).forEach(c => put(c, n));
  };
  put(root, null);
}

function doLayout(map, theme) {
  const root = map.root;
  prepare(root, map.layout, theme);
  switch (map.layout) {
    case 'right': layoutMind(root, true); break;
    case 'org': layoutOrg(root); break;
    case 'tree': layoutTree(root); break;
    case 'timeline': layoutTimeline(root); break;
    case 'bubble': layoutBubble(root); break;
    case 'free': layoutFree(root); break;
    default: layoutMind(root, false);
  }
}

/* ---------- 예전(판 9)에 손으로 꺾어 둔 선: 저장된 점을 그대로 곧은 토막으로 잇는다 ---------- */
function clipRect(n, px, py) {
  const cx = n._x + n._w / 2, cy = n._y + n._h / 2, dx = px - cx, dy = py - cy;
  if (!dx && !dy) return [cx, cy];
  const t = Math.min(dx ? (n._w / 2) / Math.abs(dx) : 1e9, dy ? (n._h / 2) / Math.abs(dy) : 1e9);
  return t >= 1 ? [px, py] : [cx + dx * t, cy + dy * t];
}
function linePts(a, bends, b) {
  const bs = bends || [], c = n => [n._x + n._w / 2, n._y + n._h / 2];
  const s = clipRect(a, ...(bs.length ? bs[0] : c(b))), e = clipRect(b, ...(bs.length ? bs[bs.length - 1] : c(a)));
  return [s, ...bs, e];
}
const ptsPath = pts => 'M' + pts.map(p => `${Math.round(p[0] * 10) / 10},${Math.round(p[1] * 10) / 10}`).join(' L');
const hasBends = x => Array.isArray(x.bends) && x.bends.length > 0;
/* 지도 전체 선 모양: 고른 것이 없으면 「선 직접 긋기」 지도는 곧은 선(그을 때 보이는 모양 그대로), 다른 지도는 곡선 */
const mapEdge = m => EDGES[m.edge] ? m.edge : (m.lines === 'manual' ? 'straight' : 'curve');

/* ---------- 잇는 선 ---------- */
function edgePath(layout, p, c, prevSib, edge) {
  const cxm = n => n._x + n._w / 2, cym = n => n._y + n._h / 2;
  switch (layout) {
    case 'org': {
      const px = cxm(p), py = p._y + p._h, x = cxm(c), y = c._y, my = py + (y - py) / 2;
      return `M${px},${py} V${my} H${x} V${y}`;
    }
    case 'tree': {
      const px = p._x + 14, py = p._y + p._h, y = c._shape === 'line' ? c._y + c._h : cym(c);
      return `M${px},${py} V${y} H${c._x}`;
    }
    case 'timeline': {
      if (p._d === 0) { const from = prevSib || p; return `M${from._x + from._w},0 H${c._x}`; }
      const up = c._up, y = c._shape === 'line' ? (up ? c._y : c._y + c._h) : cym(c);
      if (p._d === 1) { const px = p._x + 18, py = up ? p._y : p._y + p._h; return `M${px},${py} V${y} H${c._x}`; }
      const px = p._x + 14, py = up ? p._y : p._y + p._h; return `M${px},${py} V${y} H${c._x}`;
    }
    case 'bubble': return `M${cxm(p)},${cym(p)} L${cxm(c)},${cym(c)}`;
    case 'free': {
      /* 부모 옆(또는 위·아래) 가장자리 한 점에서 아이 가장자리로 부드러운 곡선 */
      const dx = cxm(c) - cxm(p), dy = cym(c) - cym(p);
      const gx = Math.abs(dx) - (p._w + c._w) / 2, gy = Math.abs(dy) - (p._h + c._h) / 2;
      if (edge === 'straight' || (gx <= 0 && gy <= 0)) return `M${cxm(p)},${cym(p)} L${cxm(c)},${cym(c)}`;
      if (gx >= gy) {
        const sx = dx > 0 ? p._x + p._w : p._x, ex = dx > 0 ? c._x : c._x + c._w, sy = cym(p), ey = cym(c), h = (ex - sx) / 2;
        if (edge === 'elbow') { const mx = sx + Math.sign(h) * Math.min(24, Math.abs(h)); return `M${sx},${sy} H${mx} V${ey} H${ex}`; }
        return `M${sx},${sy} C${sx + h},${sy} ${ex - h},${ey} ${ex},${ey}`;
      }
      const sy = dy > 0 ? p._y + p._h : p._y, ey = dy > 0 ? c._y : c._y + c._h, sx = cxm(p), ex = cxm(c), v = (ey - sy) / 2;
      if (edge === 'elbow') { const my = sy + Math.sign(v) * Math.min(24, Math.abs(v)); return `M${sx},${sy} V${my} H${ex} V${ey}`; }
      return `M${sx},${sy} C${sx},${sy + v} ${ex},${ey - v} ${ex},${ey}`;
    }
    case 'right': {
      const px = p._x + p._w, py = p._d === 0 ? cym(p) : anchorY(p), x = c._x, y = anchorY(c), mx = px + Math.min(22, (x - px) / 2);
      return `M${px},${py} H${mx} V${y} H${x}`;
    }
    default: {
      const side = c._side;
      const px = side > 0 ? p._x + p._w : p._x, py = p._d === 0 ? cym(p) : anchorY(p);
      const x = side > 0 ? c._x : c._x + c._w, y = anchorY(c), dx = (x - px) / 2;
      return `M${px},${py} C${px + dx},${py} ${x - dx},${y} ${x},${y}`;
    }
  }
}

/* 접기 단추 자리 (선이 나가는 쪽) */
function foldPoint(layout, n) {
  if (layout === 'bubble' || layout === 'free') { const a = n._ang || 0, r = n._w / 2 + 2; return { x: n._x + n._w / 2 + Math.cos(a) * r, y: n._y + n._h / 2 + Math.sin(a) * r, dx: Math.cos(a), dy: Math.sin(a) }; }
  if (layout === 'org') return { x: n._x + n._w / 2, y: n._y + n._h + 9, dx: 0, dy: 1 };
  if (layout === 'tree' || (layout === 'timeline' && n._d >= 1)) {
    const up = layout === 'timeline' && (n._up || n._tl < 0) && !(n._d === 1 && n._tl > 0);
    return { x: n._x + (n._d === 1 && layout === 'timeline' ? 18 : 14), y: up ? n._y - 9 : n._y + n._h + 9, dx: 0, dy: up ? -1 : 1 };
  }
  const side = n._side || 1;
  return { x: side > 0 ? n._x + n._w + 9 : n._x - 9, y: anchorY(n), dx: side, dy: 0 };
}

/* ---------- 선 위의 점 (갈래 선용) ---------- */
/* 이 앱이 만드는 선 글(M·L·H·V·C)을 점 목록으로 바꾼다. 곡선은 잘게 나눈다 */
function pathPts(d) {
  const pts = []; let x = 0, y = 0;
  for (const m of String(d).matchAll(/([MLHVC])([^MLHVC]*)/g)) {
    const v = (m[2].match(/-?\d*\.?\d+(?:e-?\d+)?/g) || []).map(Number);
    if (m[1] === 'M' || m[1] === 'L') { x = v[0]; y = v[1]; }
    else if (m[1] === 'H') x = v[0];
    else if (m[1] === 'V') y = v[0];
    else if (m[1] === 'C') {
      const [x1, y1, x2, y2, x3, y3] = v;
      for (let i = 1; i <= 16; i++) { const t = i / 16, u = 1 - t;
        pts.push([u * u * u * x + 3 * u * u * t * x1 + 3 * u * t * t * x2 + t * t * t * x3, u * u * u * y + 3 * u * u * t * y1 + 3 * u * t * t * y2 + t * t * t * y3]); }
      x = x3; y = y3; continue;
    }
    pts.push([x, y]);
  }
  return pts;
}
function ptsLen(pts) { let L = 0; for (let i = 1; i < pts.length; i++) L += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]); return L; }
/* 선 길이의 t(0~1) 자리의 점 */
function pointAt(pts, t) {
  const L = ptsLen(pts) * Math.max(0, Math.min(1, t)); let acc = 0;
  for (let i = 1; i < pts.length; i++) {
    const s = Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]);
    if (acc + s >= L && s > 0) { const k = (L - acc) / s; return [pts[i - 1][0] + (pts[i][0] - pts[i - 1][0]) * k, pts[i - 1][1] + (pts[i][1] - pts[i - 1][1]) * k]; }
    acc += s;
  }
  return pts[pts.length - 1] || [0, 0];
}
/* (x,y)에서 가장 가까운 선 위 자리 t(0~1) */
function nearestT(pts, x, y) {
  const L = ptsLen(pts) || 1; let best = 1e18, bt = 0.5, acc = 0;
  for (let i = 1; i < pts.length; i++) {
    const [ax, ay] = pts[i - 1], [bx, by] = pts[i], dx = bx - ax, dy = by - ay, s2 = dx * dx + dy * dy, s = Math.sqrt(s2);
    const k = s2 ? Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / s2)) : 0;
    const d = Math.hypot(ax + dx * k - x, ay + dy * k - y);
    if (d < best) { best = d; bt = (acc + s * k) / L; }
    acc += s;
  }
  return bt;
}
/* 갈래 선: 선 위 점 P에서 세로로 내려(올라)가 칸 높이에서 옆으로 꺾어 칸에 닿는다 */
function branchPath(P, b) {
  const [px, py] = P, cy = b._y + b._h / 2;
  if (px >= b._x && px <= b._x + b._w) return `M${px},${py} V${py < b._y ? b._y : b._y + b._h}`;
  return `M${px},${py} V${cy} H${px < b._x ? b._x : b._x + b._w}`;
}

/* ---------- 손 가는 대로 그은 선 ---------- */
/* 저장 꼴: l.pts = 그린 길의 점들(그릴 때 지도 자리), l.p0 = 그릴 때 시작 기준점, l.p1 = 그릴 때 끝 칸 가운데.
   칸이 옮겨지면 시작 쪽은 시작 기준이, 끝 쪽은 끝 칸이 움직인 만큼, 그 사이는 길이 비율대로 섞어 옮긴다. */
function simplifyStroke(pts, tol) {
  if (pts.length < 3) return pts.map(p => [Math.round(p[0]), Math.round(p[1])]);
  const keep = new Array(pts.length).fill(false); keep[0] = keep[pts.length - 1] = true;
  const st = [[0, pts.length - 1]];
  while (st.length) {
    const [i, j] = st.pop(), [ax, ay] = pts[i], [bx, by] = pts[j], dx = bx - ax, dy = by - ay, L = Math.hypot(dx, dy) || 1;
    let md = -1, mk = -1;
    for (let k = i + 1; k < j; k++) { const d = Math.abs(dy * (pts[k][0] - ax) - dx * (pts[k][1] - ay)) / L; if (d > md) { md = d; mk = k; } }
    if (md > tol) { keep[mk] = true; st.push([i, mk], [mk, j]); }
  }
  const out = pts.filter((_, i) => keep[i]).map(p => [Math.round(p[0]), Math.round(p[1])]);
  return out.length > 300 ? simplifyStroke(pts, tol * 2) : out;
}
const inBox = (n, p, pad = 0) => p[0] >= n._x - pad && p[0] <= n._x + n._w + pad && p[1] >= n._y - pad && p[1] <= n._y + n._h + pad;
const ctr = n => [n._x + n._w / 2, n._y + n._h / 2];
/* start: 지금 시작 기준점, a: 시작 칸(갈래 선이면 null), b: 끝 칸 */
function freePts(l, start, a, b) {
  const src = l.pts, n = src.length, B = ctr(b);
  const p0 = l.p0 || src[0], p1 = l.p1 || src[n - 1];
  const da = [start[0] - p0[0], start[1] - p0[1]], db = [B[0] - p1[0], B[1] - p1[1]];
  const cum = [0]; for (let i = 1; i < n; i++) cum.push(cum[i - 1] + Math.hypot(src[i][0] - src[i - 1][0], src[i][1] - src[i - 1][1]));
  const T = cum[n - 1] || 1;
  // 양 끝 가까운 곳은 제 칸을 더 꼭 따라가게 (부드러운 S자 비율)
  let pts = src.map((p, i) => { const u = cum[i] / T, s = u * u * (3 - 2 * u); return [p[0] + da[0] * (1 - s) + db[0] * s, p[1] + da[1] * (1 - s) + db[1] * s]; });
  let i0 = 0, i1 = pts.length - 1;
  // 칸 안과 칸 바로 곁(손잡이 자리)의 점은 빼고, 칸 테두리에서 바로 이어 그린다
  if (a) while (i0 < i1 && inBox(a, pts[i0], 18)) i0++;
  while (i1 > i0 && inBox(b, pts[i1], 4)) i1--;
  pts = pts.slice(i0, i1 + 1);
  if (a && inBox(a, pts[0], 18)) return linePts(a, [], b);
  if (inBox(b, pts[pts.length - 1], 4)) return a ? linePts(a, [], b) : [start, clipRect(b, ...start)];
  const head = a ? clipRect(a, ...pts[0]) : start, tail = clipRect(b, ...pts[pts.length - 1]);
  return [head, ...pts, tail];
}
/* ---------- 꺾은 선으로 그은 선: 끈 길을 가로·세로 토막으로 반듯하게 ---------- */
/* 점들을 가로·세로로만 잇는다 (각 토막은 더 많이 움직인 쪽으로) */
function axisSnap(K) {
  const R = [K[0]];
  for (let i = 1; i < K.length; i++) {
    const p = R[R.length - 1], k = K[i], q = Math.abs(k[0] - p[0]) >= Math.abs(k[1] - p[1]) ? [k[0], p[1]] : [p[0], k[1]];
    if (Math.hypot(q[0] - p[0], q[1] - p[1]) > 2) R.push(q);
  }
  return R;
}
/* 점 f 에서 칸 n 테두리까지 가로·세로로 닿는 점들 (가까운 끝이 먼저 오도록 순서는 f → 테두리) */
/* dir: f 반대쪽에 붙은 토막의 방향('h' 가로·'v' 세로). 되짚어 겹치지 않게 그와 다른 방향으로 먼저 나간다 */
function orthoTo(n, f, dir) {
  const cx = n._x + n._w / 2, cy = n._y + n._h / 2;
  if (f[0] >= n._x && f[0] <= n._x + n._w) return [[f[0], f[1] < cy ? n._y : n._y + n._h]];
  if (f[1] >= n._y && f[1] <= n._y + n._h) return [[f[0] < cx ? n._x : n._x + n._w, f[1]]];
  if (dir === 'v') return [[cx, f[1]], [cx, f[1] < cy ? n._y : n._y + n._h]];
  return [[f[0], cy], [f[0] < cx ? n._x : n._x + n._w, cy]];
}
const segDir = (p, q) => Math.abs(p[0] - q[0]) < 0.6 ? 'v' : 'h';
function orthoPts(l, start, a, b) {
  const all = freePts(l, start, a, b);   // 칸에 붙인 끈 길 (양 끝은 테두리)
  const K = all.slice(1, -1);
  if (!K.length) return null;
  let R = axisSnap(K);
  if (a) { const head = orthoTo(a, R[0], R.length > 1 ? segDir(R[0], R[1]) : null).reverse(); R = [...head, ...R]; }
  else { const s = start, f = R[0]; R = [s, ...(Math.abs(f[0] - s[0]) > 1 && Math.abs(f[1] - s[1]) > 1 ? [[s[0], f[1]]] : []), ...R]; }
  const tail = orthoTo(b, R[R.length - 1], R.length > 1 ? segDir(R[R.length - 2], R[R.length - 1]) : null);
  return orthoClean([...R, ...tail]);
}
/* 한 줄 위에서 갔다가 되돌아오는 토막(겹쳐 끊겨 보임)과 같은 방향으로 이어지는 점을 하나로 합친다 */
function orthoClean(P) {
  P = P.filter((p, i) => i === 0 || Math.hypot(p[0] - P[i - 1][0], p[1] - P[i - 1][1]) > 0.5);
  for (let changed = true; changed;) {
    changed = false;
    for (let i = 1; i < P.length - 1; i++) {
      const a = P[i - 1], b = P[i], c = P[i + 1];
      if ((Math.abs(a[0] - b[0]) < 0.6 && Math.abs(b[0] - c[0]) < 0.6) || (Math.abs(a[1] - b[1]) < 0.6 && Math.abs(b[1] - c[1]) < 0.6)) { P.splice(i, 1); changed = true; break; }
    }
  }
  return P;
}

/* 점들을 부드럽게 잇는 선 글 (Catmull-Rom → 3차 곡선 C) */
function smoothPath(pts) {
  const r = v => Math.round(v * 10) / 10;
  // 거의 같은 자리의 점이 이어지면 곡선이 고리처럼 튀므로 뺀다
  pts = pts.filter((p, i) => i === 0 || i === pts.length - 1 || Math.hypot(p[0] - pts[i - 1][0], p[1] - pts[i - 1][1]) > 1.5);
  if (pts.length >= 3 && Math.hypot(pts[pts.length - 1][0] - pts[pts.length - 2][0], pts[pts.length - 1][1] - pts[pts.length - 2][1]) <= 1.5) pts.splice(pts.length - 2, 1);
  if (pts.length < 3) return ptsPath(pts);
  let d = `M${r(pts[0][0])},${r(pts[0][1])}`;
  for (let i = 0; i < pts.length - 1; i++) {
    const p0 = pts[i - 1] || pts[i], p1 = pts[i], p2 = pts[i + 1], p3 = pts[i + 2] || p2;
    d += ` C${r(p1[0] + (p2[0] - p0[0]) / 6)},${r(p1[1] + (p2[1] - p0[1]) / 6)} ${r(p2[0] - (p3[0] - p1[0]) / 6)},${r(p2[1] - (p3[1] - p1[1]) / 6)} ${r(p2[0])},${r(p2[1])}`;
  }
  return d;
}
const hasStroke = l => Array.isArray(l.pts) && l.pts.length >= 2;

/* ---------- SVG 그리기 ---------- */
const escX = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

/* opt: {selId, editing, dropId, visible:Set|null, focusId, ui:true/false, sel:'#색'} */
function renderSVG(map, theme, opt = {}) {
  const root = map.root, layout = map.layout;
  const vis = n => !opt.visible || opt.visible.has(n.id);
  let focusSet = null;
  if (opt.focusId) { const f = findNode(root, opt.focusId); if (f) { focusSet = new Set(); walk(f.n, m => focusSet.add(m.id)); let cur = findNode(root, opt.focusId); while (cur && cur.p) { focusSet.add(cur.p.id); cur = findNode(root, cur.p.id); } } }
  const dim = n => (focusSet && !focusSet.has(n.id) ? ' opacity="0.18"' : '');
  let E = '', N = '', U = '';
  const manual = layout === 'free' && map.lines === 'manual';
  const TD = {};   // 자유 캔버스 가지 선 글 (갈래 선이 이 선에서 나갈 수 있다)
  const visit = (n) => {
    const k = shown(n);
    k.forEach((c, i) => {
      if (vis(c)) {
        const w = c._d === 1 ? (layout === 'timeline' ? 3.5 : 3) : 2;
        // 「선 직접 긋기」로 시작한 지도는 가지 사이 선을 그리지 않는다 (칸만)
        if (!manual) {
          const dd = layout === 'free' && hasBends(c) ? ptsPath(linePts(n, c.bends, c)) : edgePath(layout, n, c, i > 0 ? k[i - 1] : null, c.edge || mapEdge(map));
          E += `<path d="${dd}" fill="none" stroke="${c._color}" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round"${dim(c)}/>`;
          if (layout === 'free') { TD[c.id] = dd; if (opt.ui) E += `<path d="${dd}" data-act="line" data-kind="tree" data-id="${c.id}" fill="none" stroke="#000" stroke-opacity="0" stroke-width="18" pointer-events="stroke" style="cursor:crosshair"/>`; }
        }
      }
      visit(c);
    });
  };
  visit(root);
  walk(root, (n, p) => {
    if (!n._vis || !vis(n)) return;
    const { _x: x, _y: y, _w: w, _h: h, _d: d, _s: s, _shape: shape, _color: color } = n;
    const solid = d === 0 || (layout === 'bubble' && d === 1);
    const txt = solid ? (d === 0 ? theme.rootText : '#ffffff') : theme.fg;
    const fill = solid ? color : color + '1f';
    let g = `<g data-act="node" data-id="${n.id}"${dim(n)}>`;
    if (opt.dropId === n.id) g += `<rect x="${x - 7}" y="${y - 7}" width="${w + 14}" height="${h + 14}" rx="12" fill="${opt.sel}33" stroke="${opt.sel}" stroke-width="2"/>`;
    switch (shape) {
      case 'circle': g += `<circle cx="${x + w / 2}" cy="${y + h / 2}" r="${w / 2}" fill="${theme.bg}"/><circle cx="${x + w / 2}" cy="${y + h / 2}" r="${w / 2}" fill="${fill}" stroke="${color}" stroke-width="${solid ? 0 : 2}"/>`; break;
      case 'line': g += `<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="${theme.bg}" fill-opacity="0.01"/><line x1="${x}" y1="${y + h}" x2="${x + w}" y2="${y + h}" stroke="${color}" stroke-width="2.2" stroke-linecap="round"/>`; break;
      case 'plain': g += `<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="${theme.bg}" fill-opacity="0.01"/>`; break;
      default: {
        const rx = shape === 'pill' ? h / 2 : shape === 'box' ? 3 : Math.min(12, h / 2);
        if (!solid) g += `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${rx}" fill="${theme.bg}"/>`;
        g += `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${rx}" fill="${solid ? color : (shape === 'box' ? theme.bg : fill)}" stroke="${color}" stroke-width="${solid ? 0 : 2}"/>`;
        if (shape === 'box' && !solid) g += `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${rx}" fill="${color}" fill-opacity="0.08"/>`;
      }
    }
    const center = shape === 'circle' || layout === 'org' || layout === 'bubble' || layout === 'free';
    const cw = Math.max(n._textW + (n.note ? 20 : 0), n._iw);
    let cy = y + (h - (n._lines.length * n._lh + (n._iw ? n._ih + 6 : 0))) / 2;
    if (n._iw) {
      const ix = center ? x + (w - n._iw) / 2 : x + s.padX;
      g += `<image href="${n.image}" x="${ix}" y="${cy}" width="${n._iw}" height="${n._ih}" preserveAspectRatio="xMidYMid meet"/>`;
      cy += n._ih + 6;
    }
    if (opt.editing !== n.id) {
      const tx = center ? x + w / 2 - (n.note ? 10 : 0) : x + s.padX;
      g += `<text font-family='${FONT}' font-size="${s.size}" font-weight="${s.weight}" fill="${txt}"${center ? ' text-anchor="middle"' : ''}>`;
      n._lines.forEach((l, i) => { g += `<tspan x="${tx}" y="${cy + n._lh * i + s.size * 1.02}">${escX(l)}</tspan>`; });
      g += `</text>`;
      if (n.note) {
        const nx = center ? x + w / 2 + n._textW / 2 + 1 : x + s.padX + n._textW + 4;
        g += `<text data-act="note" data-id="${n.id}" x="${nx}" y="${cy + s.size}" font-size="${s.size - 2}">📝<title>${escX(n.note.slice(0, 200))}</title></text>`;
      }
    }
    void cw;
    g += `</g>`;
    N += g;
    if (opt.ui) {
      if (opt.selId === n.id) {
        const r = shape === 'circle' ? `<circle cx="${x + w / 2}" cy="${y + h / 2}" r="${w / 2 + 6}"` : `<rect x="${x - 5}" y="${y - 5}" width="${w + 10}" height="${h + 10}" rx="10"`;
        U += `${r} fill="none" stroke="${opt.sel}" stroke-width="2.5" stroke-dasharray="${opt.editing === n.id ? '0' : '6 4'}"/>`;
        if (shape !== 'circle') {
          // 칸 너비 손잡이(오른쪽 위 모서리): 끌어서 넓히면 한 줄, 좁히면 여러 줄. 두 번 누르면 자동 너비
          const hx = x + w + 5, hy = y - 5;
          U += `<g data-act="resize" data-id="${n.id}" style="cursor:ew-resize"><title>끌어서 칸 너비 바꾸기 (두 번 누르면 자동)</title><circle cx="${hx}" cy="${hy}" r="17" fill="#000" fill-opacity="0"/><circle cx="${hx}" cy="${hy}" r="12" fill="${opt.sel}" stroke="#fff" stroke-width="2"/><path d="M${hx - 6.5},${hy} H${hx + 6.5} M${hx - 3.5},${hy - 3.5} L${hx - 6.5},${hy} L${hx - 3.5},${hy + 3.5} M${hx + 3.5},${hy - 3.5} L${hx + 6.5},${hy} L${hx + 3.5},${hy + 3.5}" fill="none" stroke="#fff" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/></g>`;
        }
      }
      if (d > 0 && n.children.length && layout !== 'bubble' && layout !== 'free') {
        const f = foldPoint(layout, n);
        U += `<g data-act="toggle" data-id="${n.id}"><circle cx="${f.x}" cy="${f.y}" r="8.5" fill="${n.collapsed ? color : theme.bg}" stroke="${color}" stroke-width="2"/>`;
        U += n.collapsed ? `<text x="${f.x}" y="${f.y + 4}" text-anchor="middle" font-size="10.5" font-weight="700" fill="#fff" font-family='${FONT}'>${n.children.length}</text>`
                         : `<path d="M${f.x - 4},${f.y} H${f.x + 4}" stroke="${color}" stroke-width="2"/>`;
        U += `</g>`;
      }
      if (layout === 'free' && (opt.selId === n.id || opt.editing === n.id)) {
        // 자유 캔버스: 고른 가지 둘레 네 방향(← → ↑ ↓) 단추로 원하는 쪽에 가지를 뻗는다
        const g = 20, mx = x + w / 2, my = y + h / 2, names = { L: '왼쪽', R: '오른쪽', U: '위', D: '아래' };
        const spots = { L: [x - g, my], R: [x + w + g, my], U: [mx, y - g], D: [mx, y + h + g] };
        for (const k in spots) {
          const [ax, ay] = spots[k];
          U += `<g data-act="add" data-dir="${k}" data-id="${n.id}"><title>${names[k]}으로 가지 뻗기</title><circle cx="${ax}" cy="${ay}" r="13" fill="${opt.sel}"/><path d="M${ax - 5.5},${ay} H${ax + 5.5} M${ax},${ay - 5.5} V${ay + 5.5}" stroke="#fff" stroke-width="2.4" stroke-linecap="round"/></g>`;
        }
        // 새 선 긋기 손잡이(오른쪽 아래 모서리): 다른 칸까지 끌면 두 칸 사이에 선이 생긴다
        const lx = x + w + 5, ly = y + h + 5;
        U += `<g data-act="link" data-id="${n.id}" style="cursor:crosshair"><title>다른 칸까지 끌면 새 선이 생겨요</title><circle cx="${lx}" cy="${ly}" r="17" fill="#000" fill-opacity="0"/><circle cx="${lx}" cy="${ly}" r="12" fill="#fff" stroke="${opt.sel}" stroke-width="2.4"/><path d="M${lx - 5},${ly + 5} L${lx + 5},${ly - 5}" stroke="${opt.sel}" stroke-width="2.2" stroke-dasharray="3 2.2" stroke-linecap="round"/><circle cx="${lx - 5}" cy="${ly + 5}" r="2.2" fill="${opt.sel}"/><circle cx="${lx + 5}" cy="${ly - 5}" r="2.2" fill="${opt.sel}"/></g>`;
      } else if (opt.selId === n.id && opt.editing !== n.id) {
        const f = d === 0 && layout !== 'org' && layout !== 'tree' && layout !== 'timeline' ? { x: x + w + 6, y: y + h / 2, dx: 1, dy: 0 } : foldPoint(layout, n);
        const off = (d > 0 && n.children.length && layout !== 'bubble' && layout !== 'free') ? 22 : 10;
        const ax = f.x + f.dx * off, ay = f.y + f.dy * off;
        U += `<g data-act="add" data-id="${n.id}"><title>아래 가지 더하기 (Tab)</title><circle cx="${ax}" cy="${ay}" r="12" fill="${opt.sel}"/><path d="M${ax - 5.5},${ay} H${ax + 5.5} M${ax},${ay - 5.5} V${ay + 5.5}" stroke="#fff" stroke-width="2.4" stroke-linecap="round"/></g>`;
      }
    }
  });
  if (layout === 'free') {
    // 사용자가 칸끼리 그은 선 (「선 직접 긋기」 지도에선 실선, 보통 지도에선 점선)
    const byId = {}; walk(root, n => { byId[n.id] = n; });
    // 선마다 글과 색을 구한다. 갈래 선(src)은 나온 선 위 자리에서 시작하므로 그 선을 먼저 구한다
    const links = map.links || [], LD = {};
    const solve = (l, seen) => {
      if (l.id in LD) return LD[l.id];
      if (seen.has(l.id)) return null; seen.add(l.id);
      const b = byId[l.b]; let r = null;
      if (b && b._vis && vis(b)) {
        if (l.src) {
          let sd = null, sc = null;
          if (l.src.k === 'tree') { const s = byId[l.src.id]; if (s && TD[s.id]) { sd = TD[s.id]; sc = s._color; } }
          else { const s = links.find(x => x.id === l.src.id), sr = s && solve(s, seen); if (sr) { sd = sr.d; sc = sr.c; } }
          if (sd) { const P = pointAt(pathPts(sd), l.src.t), op = l.ortho && hasStroke(l) && orthoPts(l, P, null, b); r = { d: op ? ptsPath(op) : hasStroke(l) && !l.ortho ? smoothPath(freePts(l, P, null, b)) : branchPath(P, b), c: l.color || sc, dimN: b }; }
        } else { const a = byId[l.a], op = a && l.ortho && hasStroke(l) && orthoPts(l, ctr(a), a, b); if (a && a._vis && vis(a)) r = { d: op ? ptsPath(op) : l.ortho ? edgePath('free', a, b, null, 'elbow') : hasStroke(l) ? smoothPath(freePts(l, ctr(a), a, b)) : hasBends(l) ? ptsPath(linePts(a, l.bends, b)) : edgePath('free', a, b, null, EDGES[l.edge] ? l.edge : mapEdge(map)), c: l.color || a._color, dimN: a }; }
      }
      return (LD[l.id] = r);
    };
    for (const l of links) {
      const r = solve(l, new Set()); if (!r) continue;
      E += `<path d="${r.d}" fill="none" stroke="${r.c}" stroke-width="${manual || l.src ? 2.5 : 2.2}"${manual || l.src ? '' : ' stroke-dasharray="7 5"'} stroke-linecap="round" stroke-linejoin="round"${dim(r.dimN)}/>`;
      if (opt.ui) E += `<path d="${r.d}" data-act="line" data-kind="link" data-id="${l.id}" fill="none" stroke="#000" stroke-opacity="0" stroke-width="18" pointer-events="stroke" style="cursor:pointer"/>`;
    }
    if (opt.ui && opt.selLine && LD[opt.selLine.id]) {
      // 고른 선: 파랗게 표시 (지우기 = 선 지우기)
      U += `<path d="${LD[opt.selLine.id].d}" fill="none" stroke="${opt.sel}" stroke-opacity="0.22" stroke-width="10" stroke-linecap="round" stroke-linejoin="round" pointer-events="none"/>`;
    }
    if (opt.ui && opt.linkDraft) {
      const dr = opt.linkDraft, a = byId[dr.from];
      if (dr.elbow) {
        // 「긋기: 꺾은 선」: 놓으면 생길 ㄱ자 선을 미리 보여 준다
        const tb = dr.target && byId[dr.target], spot = { _x: dr.x, _y: dr.y, _w: 0, _h: 0 };
        let d = null;
        // 지금까지 끈 길을 가로·세로로 반듯하게 (놓을 칸 위면 그 칸 테두리까지)
        const raw = simplifyStroke([...(dr.pts || []), [dr.x, dr.y]], 16), st = dr.sx != null ? [dr.sx, dr.sy] : a ? ctr(a) : null;
        if (st && raw.length >= 2) {
          const op = tb ? orthoPts({ pts: raw, p0: st, p1: ctr(tb) }, st, dr.sx != null ? null : a, tb) : null;
          if (op) d = ptsPath(op);
          else { const K = raw.filter(p => !(a && dr.sx == null && inBox(a, p, 18))); if (K.length) { let R = axisSnap([...K]); if (a && dr.sx == null) R = [...orthoTo(a, R[0]).reverse(), ...R]; else R = [st, ...R]; d = ptsPath(R); } }
        }
        if (dr.sx != null) { U += `<circle cx="${dr.sx}" cy="${dr.sy}" r="5" fill="${opt.sel}" pointer-events="none"/>`; if (!d) d = tb ? branchPath([dr.sx, dr.sy], tb) : `M${dr.sx},${dr.sy} V${dr.y} H${dr.x}`; }
        else if (a && !d) d = edgePath('free', a, tb || spot, null, 'elbow');
        if (d) U += `<path d="${d}" stroke="${opt.sel}" stroke-width="2.5" stroke-dasharray="7 5" fill="none" pointer-events="none"/>`;
      } else if (dr.pts && dr.pts.length) {
        // 손 가는 대로: 지금까지 그린 길을 그대로 보여 준다
        if (dr.sx != null) U += `<circle cx="${dr.sx}" cy="${dr.sy}" r="5" fill="${opt.sel}" pointer-events="none"/>`;
        U += `<path d="${ptsPath([...dr.pts, [dr.x, dr.y]])}" stroke="${opt.sel}" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" fill="none" pointer-events="none"/>`;
      } else if (dr.sx != null) U += `<circle cx="${dr.sx}" cy="${dr.sy}" r="5" fill="${opt.sel}" pointer-events="none"/><path d="M${dr.sx},${dr.sy} V${dr.y} H${dr.x}" stroke="${opt.sel}" stroke-width="2.5" stroke-dasharray="7 5" fill="none" pointer-events="none"/>`;
      else if (a) U += `<path d="M${a._x + a._w / 2},${a._y + a._h / 2} L${dr.x},${dr.y}" stroke="${opt.sel}" stroke-width="2.5" stroke-dasharray="7 5" fill="none" pointer-events="none"/>`;
    }
  }
  if (layout === 'timeline' && shown(root).length) {
    const last = shown(root).slice(-1)[0];
    E = `<path d="M${last._x + last._w},0 h28" stroke="${theme.fg}" stroke-opacity="0.35" stroke-width="3" stroke-linecap="round"/><path d="M${last._x + last._w + 28},-6 l10,6 l-10,6" fill="none" stroke="${theme.fg}" stroke-opacity="0.35" stroke-width="3" stroke-linejoin="round"/>` + E;
  }
  return { edges: E, nodes: N, ui: U };
}

/* 보이는 가지들이 차지하는 넓이 */
function mapBounds(map, visible) {
  let x1 = 1e9, y1 = 1e9, x2 = -1e9, y2 = -1e9;
  walk(map.root, n => {
    if (!n._vis || (visible && !visible.has(n.id))) return;
    x1 = Math.min(x1, n._x); y1 = Math.min(y1, n._y); x2 = Math.max(x2, n._x + n._w); y2 = Math.max(y2, n._y + n._h);
    if (map.layout === 'free' && Array.isArray(n.bends)) for (const [x, y] of n.bends) { x1 = Math.min(x1, x); y1 = Math.min(y1, y); x2 = Math.max(x2, x); y2 = Math.max(y2, y); }
  });
  if (map.layout === 'free') for (const l of map.links || []) for (const [x, y] of [...(Array.isArray(l.bends) ? l.bends : []), ...(Array.isArray(l.pts) ? l.pts : [])]) { x1 = Math.min(x1, x); y1 = Math.min(y1, y); x2 = Math.max(x2, x); y2 = Math.max(y2, y); }
  if (x1 > x2) return { x1: -100, y1: -50, x2: 100, y2: 50 };
  return { x1: x1 - 34, y1: y1 - 30, x2: x2 + 50, y2: y2 + 30 };
}

/* 화면 없이 쓰는 그림(미리보기·내보내기) */
function standaloneSVG(map, theme, width, height, opt = {}) {
  doLayout(map, theme);
  const b = mapBounds(map, opt.visible);
  const r = renderSVG(map, theme, { visible: opt.visible });
  const W = b.x2 - b.x1, H = b.y2 - b.y1;
  const w = width || W, h = height || H;
  return `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="${w}" height="${h}" viewBox="${b.x1} ${b.y1} ${W} ${H}" preserveAspectRatio="xMidYMid meet"><rect x="${b.x1}" y="${b.y1}" width="${W}" height="${H}" fill="${theme.bg}"/>${r.edges}${r.nodes}</svg>`;
}
