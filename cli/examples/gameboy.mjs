#!/usr/bin/env node
// Escena "TOPOLOGY" en pixel art estilo Game Boy, dibujada con medios bloques (▀▄) y color 24 bits.
// Uso: node gameboy.mjs            (a color)      node gameboy.mjs --texto   (solo formas, sin color)
const W = 100, H = 76;
const PAL = [[15, 40, 22], [48, 98, 48], [107, 143, 62], [154, 186, 92]]; // 0 más oscuro … 3 fondo
const px = Array.from({ length: H }, () => Array(W).fill(3));
const set = (x, y, c) => { if (x >= 0 && y >= 0 && x < W && y < H) px[y][x] = c; };
const rect = (x0, y0, x1, y1, c) => { for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) set(x, y, c); };
const caja = (x0, y0, x1, y1, borde, relleno) => { if (relleno !== null) rect(x0, y0, x1, y1, relleno); rect(x0, y0, x1, y0, borde); rect(x0, y1, x1, y1, borde); rect(x0, y0, x0, y1, borde); rect(x1, y0, x1, y1, borde); };
// sprite en texto: K=0 D=1 M=2 L=3 .=transparente
const MAPA = { K: 0, D: 1, M: 2, L: 3 };
const sprite = (x, y, filas) => filas.forEach((f, j) => [...f].forEach((ch, i) => { if (ch in MAPA) set(x + i, y + j, MAPA[ch]); }));

// ---- fondo: hierba con matas y puntitos
const hash = (x, y) => { let n = (x * 374761393 + y * 668265263) | 0; n = (n ^ (n >> 13)) * 1274126177; return ((n ^ (n >> 16)) >>> 0) % 1000; };
for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
  const h = hash(x, y);
  if (h < 12) set(x, y, 2);
  else if (h < 20 && x < W - 3) { set(x, y, 2); set(x + 1, y + 1, 2); set(x + 2, y, 2); }   // mata en "v"
  else if (h < 24 && y < H - 3) { set(x, y, 2); set(x, y + 1, 2); set(x + 1, y + 1, 2); }
}

// ---- fuentes 3x5 y 5x7 (solo las letras que se usan)
const F5 = {
  T: ['###', '.#.', '.#.', '.#.', '.#.'], O: ['###', '#.#', '#.#', '#.#', '###'], P: ['###', '#.#', '###', '#..', '#..'],
  L: ['#..', '#..', '#..', '#..', '###'], G: ['###', '#..', '#.#', '#.#', '###'], Y: ['#.#', '#.#', '.#.', '.#.', '.#.'],
  C: ['###', '#..', '#..', '#..', '###'], R: ['##.', '#.#', '##.', '#.#', '#.#'], U: ['#.#', '#.#', '#.#', '#.#', '###'],
  E: ['###', '#..', '##.', '#..', '###'], S: ['###', '#..', '###', '..#', '###'], V: ['#.#', '#.#', '#.#', '#.#', '.#.'],
  '>': ['..#..', '...#.', '#####', '...#.', '..#..'], ' ': ['.', '.', '.', '.', '.'],
};
const anchoTxt = (s) => [...s].reduce((a, ch) => a + F5[ch][0].length + 1, -1);
function texto(cx, y, s, c = 0) {
  let x = cx - Math.floor(anchoTxt(s) / 2);
  for (const ch of s) { F5[ch].forEach((f, j) => [...f].forEach((p, i) => p === '#' && set(x + i, y + j, c))); x += F5[ch][0].length + 1; }
}

// ---- título y rótulo inferior
caja(32, 5, 68, 15, 0, 3); caja(33, 6, 67, 14, 0, 3); texto(50, 8, 'TOPOLOGY');
caja(8, 63, 92, 73, 0, 3); caja(9, 64, 91, 72, 0, 3); texto(50, 66, 'PC > ROUTER > SERVER');

// ---- árboles y vallas
const ARBOL = ['...KK....', '..KDDK...', '..KDDDK..', '.KDDMDDK.', '.KDDDDDK.', 'KDDMDDDDK', 'KDDDDMDDK', 'KDMDDDDDK', '.KDDDMDK.', 'KDDDDDDDK', 'KDDMDDDDK', '.KDDDDDK.', '..KKDDK..', '....KK...', '...MMMM..'];
sprite(12, 3, ARBOL); sprite(79, 3, ARBOL); sprite(2, 45, ARBOL);
const VALLA = ['.K..K..K.', 'KDKKDKKDK', 'KDDDDDDDK', 'KDKKDKKDK', 'KMMMMMMMK', 'KDKKDKKDK', 'MKMMKMMKM'];
sprite(2, 19, VALLA); sprite(89, 19, VALLA);

// ---- cables (se dibujan antes que los equipos para que queden detrás)
rect(29, 36, 36, 36, 0); rect(36, 36, 36, 42, 0); rect(36, 42, 43, 42, 0);       // PC -> router
rect(57, 42, 63, 42, 0); rect(63, 36, 63, 42, 0); rect(63, 36, 71, 36, 0);       // router -> server

// ---- PC (monitor + torre baja)
rect(17, 26, 26, 26, 0);
caja(14, 27, 28, 40, 0, 3); rect(16, 29, 26, 37, 0); set(17, 30, 3); set(18, 30, 3); set(17, 31, 3); rect(27, 28, 27, 39, 2);
rect(16, 41, 27, 41, 0);
caja(12, 42, 29, 47, 0, 3); rect(13, 46, 28, 46, 2); rect(15, 43, 20, 43, 0); rect(22, 43, 26, 43, 2); rect(12, 48, 29, 49, 0); rect(14, 48, 27, 48, 2);

// ---- router (antenas + caja con luces)
rect(45, 32, 45, 39, 0); rect(55, 32, 55, 39, 0);
caja(42, 38, 58, 46, 0, 2); rect(43, 39, 57, 41, 3); rect(43, 45, 57, 45, 1);
rect(45, 43, 47, 43, 0); rect(52, 43, 54, 43, 0); set(56, 43, 0);

// ---- servidor (torre)
rect(72, 26, 83, 26, 0);
caja(71, 27, 84, 47, 0, 3); rect(81, 28, 83, 46, 2); rect(82, 28, 82, 46, 1);
caja(73, 31, 79, 34, 0, 0); set(78, 32, 3); set(77, 32, 3);
caja(73, 37, 79, 40, 0, 3); rect(74, 38, 78, 39, 3); set(78, 38, 0);
set(76, 43, 1); set(78, 43, 1); rect(73, 45, 79, 45, 0); rect(73, 47, 79, 47, 0);

// ---- etiquetas
texto(21, 52, 'PC'); texto(50, 52, 'ROUTER'); texto(78, 52, 'SERVER');

// ---- salida
const soloTexto = process.argv.includes('--texto'), SOMBRA = ['█', '▓', '▒', ' '];
const filas = [];
for (let j = 0; j < H; j += 2) {
  let s = '';
  for (let i = 0; i < W; i++) {
    const t = px[j][i], b = px[j + 1][i];
    if (soloTexto) { s += SOMBRA[Math.min(t, b)]; continue; }
    const f = PAL[t], g = PAL[b];
    s += `\x1b[38;2;${f[0]};${f[1]};${f[2]}m\x1b[48;2;${g[0]};${g[1]};${g[2]}m▀`;
  }
  filas.push(s + (soloTexto ? '' : '\x1b[0m'));
}
console.log(filas.join('\n'));
