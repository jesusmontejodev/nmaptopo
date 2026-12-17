import { rasterizar, rasterizarPx, ASPECTO, NIVELES } from './icons.js';
import { MINIMAL, recortar } from './sprites.js';
// Topología como arte ASCII: cada host es una "mancha" rellena con los dígitos de su IP,
// más grande y más roja cuanto más riesgo. Los enlaces se dibujan con 1 y 0 grises.
const RAMPAS = { // índices de color 256, de oscuro (borde) a brillante (centro)
  verde: [22, 28, 34, 40, 46], amarillo: [58, 100, 142, 184, 226],
  naranja: [94, 130, 166, 208, 214], rojo: [52, 88, 124, 160, 196], cian: [23, 30, 37, 44, 51],
};
const rampa = (h, p) => (h.origen ? RAMPAS.cian : p >= 0.5 ? RAMPAS.rojo : p >= 0.25 ? RAMPAS.naranja : p > 0 ? RAMPAS.amarillo : RAMPAS.verde);
const hash = (x, y) => { let n = (x * 374761393 + y * 668265263) | 0; n = (n ^ (n >> 13)) * 1274126177; return ((n ^ (n >> 16)) >>> 0) % 100; };

export const opciones = { estilo: 'minimal', max: 60, ancho: 1, escala: 1, sim: null }; // minimal | pixel | ascii | esferas | digitos
const GRISES = [236, 240, 245, 249, 252, 255]; // 6 tonos de la escala de grises de xterm
const conIconos = () => opciones.estilo === 'pixel' || opciones.estilo === 'ascii';
const DENSIDAD = ' .:;lcodxkO0KXNMW'; // como jp2a: del hueco al caracter más denso

const SERV_DB = new Set(['mysql', 'postgresql', 'ms-sql-s', 'mongodb', 'redis', 'oracle', 'mariadb']);
export function tipoHost(h, nHijos) {
  if (h.origen) return 'pc';
  const nom = `${h.nombre || ''} ${h.fabricante || ''}`.toLowerCase(), sv = h.puertos.map((p) => p.servicio);
  if (/cam|ipcam|hikvision|dahua|axis/.test(nom) || sv.some((x) => /rtsp/.test(x))) return 'camara';
  if (/switch|\bsw\d*\b/.test(nom)) return 'switch';
  if (nHijos > 0 || /router|gateway|\bgw\b|tp-link|mikrotik|ubiquiti|cisco/.test(nom)) return 'router';
  if (sv.some((x) => SERV_DB.has(x))) return 'db';
  if (h.puertos.length) return 'server';
  return 'pc';
}
function pintarIcono(g, cx, cy, mat, rp) {
  const rows = mat.length, cols = mat[0].length, x0 = cx - Math.floor(cols / 2), y0 = cy - Math.floor(rows / 2);
  mat.forEach((fila, j) => fila.forEach((l, i) => {
    if (l === null) return;
    const c = l < 0.1 ? ' ' : DENSIDAD[Math.max(1, Math.round(l * (DENSIDAD.length - 1)))];
    poner(g, x0 + i, y0 + j, c, rp[Math.min(4, Math.floor(l * 5))]);
  }));
}

// Icono en pixel art, en escala de grises; el riesgo va en una barra de color debajo.
function pintarPixel(g, cx, cy, px, prob, origen, rp) {
  const filas = px.length / 2, cols = px[0].length, x0 = cx - Math.floor(cols / 2), y0 = cy - Math.floor(filas / 2);
  for (let j = 0; j < filas; j++) for (let i = 0; i < cols; i++) {
    const t = px[2 * j][i], b = px[2 * j + 1][i];
    if (t === null && b === null) continue;
    if (t !== null && b !== null) poner(g, x0 + i, y0 + j, '▀', GRISES[t], GRISES[b]);
    else if (t !== null) poner(g, x0 + i, y0 + j, '▀', GRISES[t]);
    else poner(g, x0 + i, y0 + j, '▄', GRISES[b]);
  }
  if (origen) return;
  const lleno = prob > 0 ? Math.max(1, Math.round(prob * cols)) : 0;
  for (let i = 0; i < cols; i++) poner(g, x0 + i, y0 + filas, '▄', i < lleno ? rp[4] : 236);
}

export function crearGrid(w, h) {
  return { w, h, ch: Array.from({ length: h }, () => Array(w).fill(' ')), co: Array.from({ length: h }, () => Array(w).fill(-1)), bg: Array.from({ length: h }, () => Array(w).fill(-1)) };
}
function poner(g, x, y, ch, co, bg = -1) { if (x >= 0 && y >= 0 && x < g.w && y < g.h) { g.ch[y][x] = ch; g.co[y][x] = co; g.bg[y][x] = bg; } }
function texto(g, x, y, s, co) { [...s].forEach((c, i) => poner(g, x + i, y, c, co)); }

function arbol(aristas) {
  const hijos = new Map(), visto = new Set(['scanner']), cola = ['scanner'], arb = new Map();
  for (const [a, b] of aristas) (hijos.get(a) || hijos.set(a, []).get(a)).push(b);
  while (cola.length) { const u = cola.shift(); const hs = (hijos.get(u) || []).filter((v) => !visto.has(v)); hs.forEach((v) => visto.add(v)); arb.set(u, hs); cola.push(...hs); }
  return arb;
}

const colsIcono = (ancho, banda) => { const c = Math.min(opciones.max, Math.floor(ancho) - 2, Math.floor(((banda - 6) * 2) / ASPECTO)); return c >= 16 ? c : 0; };
// Filas de arte que conviene para un ancho dado (modo estático).
export function alturaSugerida(aristas, w) {
  const a = arbol(aristas); let d = 0, hojas = 0;
  if (opciones.estilo === 'minimal') { const rec0 = (n) => { const hs = a.get(n) || []; if (!hs.length) hojas++; hs.forEach(rec0); }; rec0('scanner'); return hojas * bandaMin(altoSprites()); }
  const rec = (n, l) => { d = Math.max(d, l); const hs = a.get(n) || []; if (!hs.length) hojas++; hs.forEach((v) => rec(v, l + 1)); }; rec('scanner', 0);
  const cols = conIconos() ? Math.min(opciones.max, Math.floor(w / hojas) - 2) : 0;
  return (d + 1) * (cols >= 16 ? Math.max(4, Math.round((cols * ASPECTO) / 2)) + 6 : 14);
}

function pie(g, y0, hosts, riesgo, global, estado, w) {
  let y = y0;
  texto(g, 0, y, estado.slice(0, w), 245); y++;
  const gp = global.total, n = Math.round(gp * 10), cg = rampa({}, gp)[4];
  texto(g, 0, y, 'Prob. de fallo de la infraestructura: ', 255);
  texto(g, 38, y, '█'.repeat(n) + '░'.repeat(10 - n) + ` ${Math.round(gp * 100)}%`, cg);
  texto(g, 38 + 15, y, `  promedio por host ${Math.round(global.promedio * 100)}%`, 245); y++;
  texto(g, 0, y++, 'Más críticos:', 255);
  for (const ip of global.criticos.slice(0, 2)) {
    const h = hosts[ip], r = riesgo[ip], t = `  ${String(Math.round(r.prob * 100)).padStart(3)}% ${h.nombre || ip}`;
    texto(g, 0, y, t, rampa(h, r.prob)[4]); texto(g, t.length, y, ' — ' + (r.factores[0]?.motivo || ''), 245); y++;
  }
}


// ---------- estilo minimalista: sprites de MINIMAL, un pixel = una celda de terminal ----------
const MIN = { bg: 236, K: 16, g: 238, U: 27 };            // índices xterm-256: fondo, negro, gris, azul (cable)
const colRiesgo = (p) => (p >= 0.5 ? 196 : p >= 0.25 ? 208 : p > 0 ? 220 : 40);
const tipoMin = (h, n) => ({ pc: 'pc', camara: 'pc', router: 'router', switch: 'switch', db: 'servidor', server: 'servidor' })[tipoHost(h, n)];
const TAG = { pc: 'pc', camara: 'cm', router: 'rt', switch: 'sw', db: 'db', server: 'sr' };   // texto escrito en la fila de abajo del sprite
const escala = () => Math.max(1, opciones.escala | 0), anchoPx = () => Math.max(1, opciones.ancho | 0) * escala();
const ALTO_MIN = 5;                                          // alto mínimo de banda, en píxeles de sprite
const bandaMin = (alto = ALTO_MIN) => Math.max(alto, ALTO_MIN) * escala() + 4;   // sprite + 2 filas de etiqueta + 2 de aire
const altoSprites = () => Math.max(ALTO_MIN, ...Object.values(MINIMAL.sprites).map((f) => recortar(f).length));
const spriteMin = (h, n) => recortar(MINIMAL.sprites[tipoMin(h, n)]);
export const pix = (g, x, y, col) => poner(g, x, y, ' ', 7, col);
function textoBg(g, x, y, t, co, bg) { [...t].forEach((c, i) => poner(g, x + i, y, c, co, bg)); }

function dibujarMinimal({ hosts, aristas }, { riesgo, global }, w, hArte, estado) {
  const arb = arbol(aristas), xs = anchoPx(), ys = escala();
  const info = new Map();
  for (const ip of Object.keys(hosts)) info.set(ip, { filas: spriteMin(hosts[ip], (arb.get(ip) || []).length) });
  const altoMax = Math.max(ALTO_MIN, ...[...info.values()].map((I) => I.filas.length)), banda = bandaMin(altoMax);
  let hoja = 0, prof = 0;
  const colocar = (n, nivel) => {
    prof = Math.max(prof, nivel);
    const cs = (arb.get(n) || []).map((v) => colocar(v, nivel + 1));
    const cy = cs.length ? Math.round((cs[0] + cs[cs.length - 1]) / 2) : hoja++ * banda + Math.floor((altoMax * ys) / 2);
    Object.assign(info.get(n), { cy, nivel }); return cy;
  };
  colocar('scanner', 0);
  const nombre = (ip) => (hosts[ip].origen ? 'Tu equipo' : hosts[ip].nombre || ip);
  const lw = Math.max(6, Math.min(14, Math.max(...[...info.keys()].map((ip) => nombre(ip).length))));
  const anchoMax = Math.max(...[...info.values()].map((I) => I.filas[0].length)) * xs, bloque = Math.max(anchoMax, lw + 4), colW = bloque + 6 * xs;
  for (const [ip, I] of info) {
    const spW = I.filas[0].length * xs;
    Object.assign(I, { spW, tag: TAG[tipoHost(hosts[ip], (arb.get(ip) || []).length)] || '??', sx: 1 + I.nivel * colW + Math.floor((bloque - spW) / 2), top: I.cy - Math.floor((I.filas.length * ys) / 2) });
  }
  const contenido = hoja * banda, filas = Math.min(contenido, hArte), g = crearGrid(w, filas + 5);
  for (let y = 0; y < filas; y++) for (let x = 0; x < w; x++) pix(g, x, y, MIN.bg);

  const caminos = new Map();
  for (const [a, hs] of arb) for (const b of hs) {                      // cables azules
    const A = info.get(a), B = info.get(b), rA = A.sx + A.spW, lB = B.sx, mid = rA + Math.floor((lB - rA) / 2);
    const h = (x0, x1, y) => { for (let x = Math.min(x0, x1); x <= Math.max(x0, x1); x++) for (let k = 0; k < ys; k++) pix(g, x, y + k, MIN.U); };
    const pts = []; for (let x = rA; x <= mid; x++) pts.push([x, A.cy]);                      // trayecto de los paquetes (de padre a hijo)
    const dir = Math.sign(B.cy - A.cy); for (let y = A.cy + dir; dir && y !== B.cy + dir; y += dir) pts.push([mid, y]);
    for (let x = mid + 1; x < lB; x++) pts.push([x, B.cy]); caminos.set(a + '>' + b, pts);
    h(rA, mid, A.cy); h(mid, lB - 1, B.cy);
    for (let y = Math.min(A.cy, B.cy); y <= Math.max(A.cy, B.cy) + ys - 1; y++) for (let k = 0; k < xs; k++) pix(g, mid + k, y, MIN.U);
  }
  for (const [ip, I] of info) {                                         // sprites: las zonas grises toman el color del riesgo
    const luzR = hosts[ip].origen ? MIN.g : colRiesgo(riesgo[ip].prob), spW = I.spW, ov = opciones.sim && opciones.sim.nodo(ip), luz = ov && ov.luz != null ? ov.luz : luzR;
    I.filas.forEach((f, j) => [...f].forEach((ch, i) => {
      if (ch === '.') return;
      const col = ch === 'K' ? MIN.K : luz;
      for (let dy = 0; dy < ys; dy++) for (let dx = 0; dx < xs; dx++) pix(g, I.sx + i * xs + dx, I.top + j * ys + dy, col);
    }));
    const fy = I.filas.map((f) => /^K+$/.test(f)).lastIndexOf(true);        // última fila totalmente negra: ahí se escribe el tipo
    if (fy >= 0) textoBg(g, I.sx + Math.floor((spW - I.tag.length) / 2), I.top + fy * ys + Math.floor(ys / 2), I.tag, 255, MIN.K);
    const y = I.top + I.filas.length * ys + 1, cx = I.sx + Math.floor(spW / 2), nom = nombre(ip).slice(0, lw);
    textoBg(g, cx - Math.floor(nom.length / 2), y, nom, 255, MIN.bg);
    if (!hosts[ip].origen) { const p = `${Math.round(riesgo[ip].prob * 100)}%`; textoBg(g, cx - Math.floor(p.length / 2), y + 1, p, luzR, MIN.bg); }
    if (ov && ov.etiqueta) textoBg(g, cx - Math.floor(ov.etiqueta.length / 2), y + 2, ov.etiqueta, 196, MIN.bg);
  }
  pie(g, filas, hosts, riesgo, global, estado, w);
  g.caminos = caminos; g.xs = xs; g.ys = ys;
  return g;
}

export function dibujar({ hosts, aristas }, { riesgo, global }, w, hArte, estado = '') {
  if (opciones.estilo === 'minimal') return dibujarMinimal({ hosts, aristas }, { riesgo, global }, w, hArte, estado);
  const arb = arbol(aristas);
  const pos = new Map(); let hojas = 0, prof = 0;
  const colocar = (n, nivel) => {
    prof = Math.max(prof, nivel);
    const hs = arb.get(n) || [];
    const xs = hs.map((v) => colocar(v, nivel + 1));
    const x = xs.length ? (xs[0] + xs[xs.length - 1]) / 2 : hojas++;
    pos.set(n, { x, nivel }); return x;
  };
  colocar('scanner', 0);
  const filas = hArte, niveles = prof + 1, banda = Math.max(5, Math.floor(filas / niveles));
  const ancho = w / Math.max(1, hojas);
  const rmaxX = Math.max(2, Math.min(14, Math.floor(ancho / 2) - 1));
  const rmaxY = Math.max(1, Math.min(7, Math.floor((banda - 3) / 2)));
  const cols = conIconos() ? colsIcono(ancho, banda) : 0;
  const g = crearGrid(w, filas + 5);

  const geo = new Map();
  for (const [ip, p] of pos) {
    const prob = riesgo[ip].prob, s = hosts[ip].origen ? 0.7 : 0.45 + 0.55 * Math.min(1, prob * 1.6);
    const rx = Math.max(2, Math.round(Math.min(rmaxX, 2 * rmaxY) * s));
    const ry = Math.max(1, Math.min(rmaxY, Math.round(rx / 2)));
    if (cols) { const tipo = tipoHost(hosts[ip], (arb.get(ip) || []).length), cx = Math.round((p.x + 0.5) * ancho);
      if (opciones.estilo === 'pixel') { const px = rasterizarPx(tipo, cols), ry2 = Math.ceil(px.length / 4);
        geo.set(ip, { cx, cy: p.nivel * banda + ry2 + 1, rx: cols / 2, ry: ry2 + 1, px }); continue; }   // +1: barra de riesgo
      const mat = rasterizar(tipo, cols), ry2 = Math.ceil(mat.length / 2);
      geo.set(ip, { cx, cy: p.nivel * banda + ry2 + 1, rx: cols / 2, ry: ry2, mat }); continue; }
    geo.set(ip, { cx: Math.round((p.x + 0.5) * ancho), cy: p.nivel * banda + rmaxY + 1, rx, ry });
  }
  // 1) enlaces: bajan, cruzan en horizontal y bajan otra vez
  let k = 0;
  for (const [a, hs] of arb) for (const b of hs) {
    const A = geo.get(a), B = geo.get(b), y1 = A.cy + A.ry + 2, y2 = B.cy - B.ry - 1, ym = Math.floor((y1 + y2) / 2);
    const bit = () => (opciones.estilo === 'digitos' ? (k++ % 2 ? '1' : '0') : (k++ % 3 ? ':' : '.'));
    for (let y = y1; y <= ym; y++) poner(g, A.cx, y, bit(), 240);
    for (let x = Math.min(A.cx, B.cx); x <= Math.max(A.cx, B.cx); x++) poner(g, x, ym, bit(), 240);
    for (let y = ym; y <= y2; y++) poner(g, B.cx, y, bit(), 240);
  }
  // 2) manchas rellenas con la IP
  for (const [ip, G] of geo) {
    const h = hosts[ip], r = riesgo[ip], rp = rampa(h, r.prob);
    if (G.px) { pintarPixel(g, G.cx, G.cy, G.px, r.prob, h.origen, rp); continue; }
    if (G.mat) { pintarIcono(g, G.cx, G.cy, G.mat, rp); continue; }
    const dig = (h.origen ? 'scanner' : ip.replace(/[^0-9a-f]/gi, '')) || ip;
    for (let dy = -G.ry; dy <= G.ry; dy++) for (let dx = -G.rx; dx <= G.rx; dx++) {
      const nx = dx / G.rx, ny = dy / G.ry, d = Math.sqrt(nx * nx + ny * ny); if (d > 1) continue;
      const x = G.cx + dx, y = G.cy + dy;
      if (opciones.estilo === 'digitos') {
        let nivel = d < 0.45 ? 4 : d < 0.65 ? 3 : d < 0.82 ? 2 : 1;
        const rnd = hash(x, y); if (rnd < 14) nivel = Math.max(0, nivel - 1); else if (rnd > 92) nivel = Math.min(4, nivel + 1);
        poner(g, x, y, dig[(x + dy * 3 + 1000) % dig.length], rp[nivel]); continue;
      }
      // esfera iluminada desde arriba-izquierda: la intensidad elige el caracter y el tono
      const nz = Math.sqrt(Math.max(0, 1 - d * d));
      let luz = 0.25 + 0.75 * Math.max(0, nx * -0.45 + ny * -0.55 + nz * 0.7);
      luz = Math.min(1, Math.max(0, luz + (hash(x, y) - 50) / 700));
      const c = DENSIDAD[Math.max(1, Math.round(luz * (DENSIDAD.length - 1)))];
      poner(g, x, y, c, rp[Math.min(4, Math.floor(luz * 5))]);
    }
  }
  // 3) etiquetas
  for (const [ip, G] of geo) {
    const h = hosts[ip], r = riesgo[ip];
    const nom = h.origen ? 'Tu equipo' : h.nombre || ip, pct = h.origen ? '' : ` ${Math.round(r.prob * 100)}%`;
    const x0 = Math.max(0, Math.min(w - nom.length - pct.length, G.cx - Math.floor((nom.length + pct.length) / 2)));
    texto(g, x0, G.cy + G.ry + 1, nom, 255); texto(g, x0 + nom.length, G.cy + G.ry + 1, pct, rampa(h, r.prob)[4]);
  }
  pie(g, filas, hosts, riesgo, global, estado, w);
  return g;
}

const BLOQUE = { 16: '█', 27: '≈', 236: ' ' };   // sin color: negro, cable, fondo
export function aString(g, color = true) {
  const lineas = g.ch.map((fila, y) => {
    let fin = g.w - 1; while (fin >= 0 && fila[fin] === ' ' && (color ? g.bg[y][fin] < 0 : g.bg[y][fin] < 0 || BLOQUE[g.bg[y][fin]] === ' ')) fin--;
    let s = '', ult = '';
    for (let x = 0; x <= fin; x++) {
      const co = g.co[y][x], bg = g.bg[y][x], k = co + ',' + bg;
      if (!color) { s += fila[x] === ' ' && bg >= 0 ? BLOQUE[bg] ?? '▒' : fila[x]; continue; }
      if (k !== ult) { s += '\x1b[0m' + (co >= 0 ? `\x1b[38;5;${co}m` : '') + (bg >= 0 ? `\x1b[48;5;${bg}m` : ''); ult = k; }
      s += fila[x];
    }
    return { s: s + (color && fin >= 0 ? '\x1b[0m' : ''), vacia: fin < 0 };
  });
  while (lineas.length && lineas[lineas.length - 1].vacia) lineas.pop();
  return lineas.map((l) => l.s).join('\n');
}

// Pinta el grid en una ScreenBuffer de terminal-kit (actualización diferencial, sin parpadeo).
export function aBuffer(g, sb) {
  sb.fill({ char: ' ', attr: { color: 7 } });
  for (let y = 0; y < g.h && y < sb.height; y++) {
    let x = 0;
    while (x < g.w) {
      const co = g.co[y][x], bg = g.bg[y][x]; let x2 = x, s = '';
      while (x2 < g.w && g.co[y][x2] === co && g.bg[y][x2] === bg) s += g.ch[y][x2++];
      if (co >= 0 || bg >= 0) sb.put({ x, y, attr: bg >= 0 ? { color: co >= 0 ? co : 7, bgColor: bg } : { color: co }, wrap: false, newLine: false }, '%s', s);
      x = x2;
    }
  }
  sb.draw({ delta: true });
}
