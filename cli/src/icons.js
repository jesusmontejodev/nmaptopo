// Iconos vectoriales que se rasterizan a cualquier tamaño (como jp2a hace con una imagen):
// se evalúa la luminosidad por celda y luego se elige el caracter por densidad.
const W = 100, H = 70; // lienzo lógico
export const ASPECTO = H / W;
const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));

// Primitivas: sdf(px,py) < 0 dentro; lum(px,py,profundidad,u,v) -> 0..1
const L = (v) => (typeof v === 'function' ? v : () => v);
const box = (x, y, w, h, r, lum, rim = 0.18) => { const f = L(lum), cx = x + w / 2, cy = y + h / 2;
  return { sdf: (px, py) => { const dx = Math.abs(px - cx) - (w / 2 - r), dy = Math.abs(py - cy) - (h / 2 - r);
      return Math.hypot(Math.max(dx, 0), Math.max(dy, 0)) + Math.min(Math.max(dx, dy), 0) - r; },
    lum: (px, py, d) => clamp(f((px - x) / w, (py - y) / h, px, py) + (d < 2.2 ? rim : 0)) }; };
const ell = (cx, cy, rx, ry, lum, rim = 0.15) => { const f = L(lum);
  return { sdf: (px, py) => (Math.hypot((px - cx) / rx, (py - cy) / ry) - 1) * Math.min(rx, ry),
    lum: (px, py, d) => clamp(f((px - cx) / rx, (py - cy) / ry, px, py) + (d < 2 ? rim : 0)) }; };
const line = (x1, y1, x2, y2, w, lum) => { const f = L(lum), vx = x2 - x1, vy = y2 - y1, l2 = vx * vx + vy * vy;
  return { sdf: (px, py) => { const t = clamp(((px - x1) * vx + (py - y1) * vy) / l2); return Math.hypot(px - x1 - t * vx, py - y1 - t * vy) - w / 2; },
    lum: (px, py) => f(0, 0, px, py) }; };
const arco = (cx, cy, rx, ry, w, lum, abajo = true) => ({ // medio anillo elíptico
  sdf: (px, py) => ((abajo ? py < cy : py > cy) ? 9 : Math.abs(Math.hypot((px - cx) / rx, (py - cy) / ry) - 1) * Math.min(rx, ry) - w / 2),
  lum: () => lum });

const gradV = (a, b) => (u, v) => a + (b - a) * v;
const metal = gradV(0.88, 0.5);
const esfera = (nx, ny) => { const d2 = nx * nx + ny * ny, nz = Math.sqrt(Math.max(0, 1 - d2)); return 0.28 + 0.72 * Math.max(0, -nx * 0.45 - ny * 0.5 + nz * 0.75); };
const cilindro = (u) => clamp(0.3 + 0.7 * (1 - Math.abs(u - 0.34) * 1.5));

const ICONOS = {
  pc: () => [
    box(10, 3, 80, 46, 5, metal),
    box(15, 8, 70, 36, 2, (u, v) => 0.14 + 0.3 * Math.max(0, 1 - Math.abs(u + v * 0.9 - 0.9) * 3.5), 0),
    line(21, 17, 58, 17, 2.4, 0.62), line(21, 24, 70, 24, 2.4, 0.5), line(21, 31, 46, 31, 2.4, 0.62), line(50, 31, 64, 31, 2.4, 0.4),
    box(42, 49, 16, 10, 0, gradV(0.7, 0.4), 0), box(26, 59, 48, 7, 3.5, gradV(0.9, 0.5)),
  ],
  server: () => [0, 22, 44].flatMap((y) => [
    box(6, y + 2, 88, 19, 3, metal),
    box(11, y + 6, 54, 11, 1, 0.16, 0), ...[0, 1, 2, 3, 4, 5].map((k) => box(14 + k * 8.6, y + 8, 5, 7, 0, 0.5, 0)),
    ell(76, y + 11.5, 3.4, 3.4, 1), ell(85, y + 11.5, 3.4, 3.4, 0.62),
  ]),
  router: () => [
    line(24, 34, 12, 5, 4, 0.8), line(76, 34, 88, 5, 4, 0.8), ell(12, 5, 4.2, 4.2, 1), ell(88, 5, 4.2, 4.2, 1),
    arco(50, 22, 22, 14, 2, 0.55, false), arco(50, 22, 12, 7, 2, 0.8, false),
    box(4, 32, 92, 32, 8, metal),
    ...[0, 1, 2, 3, 4].map((k) => ell(16 + k * 9, 48, 2.8, 2.8, k % 2 ? 0.62 : 1)),
    ...[0, 1, 2].map((j) => box(60 + j * 11, 41, 9, 14, 1, 0.16, 0.1)),
  ],
  switch: () => [
    box(3, 14, 94, 42, 5, metal),
    ...[0, 1].flatMap((r) => [0, 1, 2, 3, 4, 5, 6, 7].flatMap((i) => [
      box(9 + i * 11, 20 + r * 19, 9, 13, 1, 0.16, 0.1), box(11 + i * 11, 26 + r * 19, 5, 5, 0, 0.7, 0), ell(13.5 + i * 11, 18.2 + r * 19, 1.2, 1.2, i % 3 ? 1 : 0.5)])),
  ],
  db: () => [
    ell(50, 58, 32, 9, (u, v, px) => cilindro((px - 18) / 64) * 0.9),
    box(18, 14, 64, 44, 0, (u) => cilindro(u), 0),
    arco(50, 28, 32, 9, 2.4, 0.12), arco(50, 43, 32, 9, 2.4, 0.12),
    ell(50, 14, 32, 9, (u, v, px) => clamp(cilindro((px - 18) / 64) + 0.18), 0.1), ell(50, 14, 25, 6, (u, v) => 0.3 + 0.15 * (1 - v), 0),
    ell(88, 62, 0.01, 0.01, 0),
  ],
  camara: () => [
    box(36, 1, 28, 10, 3, metal), box(45, 9, 10, 10, 0, 0.55, 0),
    ell(50, 41, 31, 27, (nx, ny) => esfera(nx, ny)),
    ell(50, 41, 18, 16, 0.92, 0), ell(50, 41, 15.5, 13.5, 0.12, 0), ell(50, 41, 11, 9.5, (nx, ny) => 0.3 + 0.35 * (1 - Math.hypot(nx, ny)), 0),
    ell(50, 41, 5.5, 4.8, 0.08, 0), ell(44, 36, 2.8, 2.2, 1, 0),
  ],
};

// Devuelve filas x cols con luminosidad (0..1) o null (transparente).
export function rasterizar(tipo, cols) {
  const prims = (ICONOS[tipo] || ICONOS.pc)();
  const rows = Math.max(4, Math.round((cols * ASPECTO) / 2)), N = 3, out = [];
  const muestra = (px, py) => { for (let i = prims.length - 1; i >= 0; i--) { const d = prims[i].sdf(px, py); if (d < 0) return prims[i].lum(px, py, -d); } return -1; };
  for (let j = 0; j < rows; j++) { const fila = [];
    for (let i = 0; i < cols; i++) { let n = 0, s = 0;
      for (let a = 0; a < N; a++) for (let b = 0; b < N; b++) { const l = muestra((i + (a + 0.5) / N) * W / cols, (j + (b + 0.5) / N) * H / rows); if (l >= 0) { n++; s += l; } }
      fila.push(n >= N * N * 0.4 ? s / n : null); }
    out.push(fila); }
  return out;
}

// Pixel art: un píxel cuadrado por columna y dos por fila de texto (medios bloques ▀▄).
// Devuelve filas de píxeles con nivel de gris 0..NIVELES-1 o null (transparente).
export const NIVELES = 6;
export function rasterizarPx(tipo, cols) {
  const prims = (ICONOS[tipo] || ICONOS.pc)();
  const filasTxt = Math.max(4, Math.round((cols * ASPECTO) / 2)), pxH = filasTxt * 2, N = 2, out = [];
  const muestra = (px, py) => { for (let i = prims.length - 1; i >= 0; i--) { const d = prims[i].sdf(px, py); if (d < 0) return prims[i].lum(px, py, -d); } return -1; };
  for (let j = 0; j < pxH; j++) { const fila = [];
    for (let i = 0; i < cols; i++) { let n = 0, s = 0;
      for (let a = 0; a < N; a++) for (let b = 0; b < N; b++) { const l = muestra((i + (a + 0.5) / N) * W / cols, (j + (b + 0.5) / N) * H / pxH); if (l >= 0) { n++; s += l; } }
      fila.push(n >= N * N * 0.5 ? Math.min(NIVELES - 1, Math.floor((s / n) * NIVELES)) : null); }
    out.push(fila); }
  return out;
}
