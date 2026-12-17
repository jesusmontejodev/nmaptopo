#!/usr/bin/env node
// Dispositivo -> router -> servidor con bloques planos. 1 pixel = 1 caracter (con --ancho 2, 2 columnas para que quede cuadrado).
// node bloques.mjs [--ancho 1|2] (por defecto 1) [--texto]
import { lienzo, punto } from '../src/sprites.js';
const PAL = { a: [74, 74, 74], b: [83, 83, 83], K: [0, 0, 0], G: [46, 155, 90], g: [30, 100, 60], U: [10, 110, 255], R: [255, 0, 0] };
const i = process.argv.indexOf('--ancho'), A = i > 0 ? +process.argv[i + 1] || 1 : 1;
const c = lienzo(23, 15);
for (let y = 0; y < c.h; y++) for (let x = 0; x < c.w; x++) c.p[y][x] = (x + y) % 2 ? 'a' : 'b';   // fondo a cuadros
const r = (x0, y0, x1, y1, v) => { for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) punto(c, x, y, v); };

r(1, 3, 6, 11, 'K'); r(2, 4, 5, 6, 'G'); r(3, 10, 4, 10, 'g');                 // dispositivo izquierdo (pantalla + botón)
r(7, 7, 8, 7, 'U'); r(15, 7, 16, 7, 'U');                                       // cables
r(9, 6, 14, 8, 'K'); r(10, 4, 10, 5, 'K'); r(13, 4, 13, 5, 'K');                 // router + antenas
punto(c, 10, 7, 'R'); r(12, 7, 13, 7, 'G');                                     // luces
r(17, 3, 22, 11, 'K'); r(18, 4, 21, 10, 'G'); r(19, 5, 20, 5, 'K'); r(19, 7, 20, 7, 'K'); r(19, 9, 20, 9, 'K');   // servidor con 3 ranuras

const texto = process.argv.includes('--texto'), SOMB = { a: ' ', b: ' ', K: '█', G: '▒', g: '▓', U: '≈', R: '●' };
console.log(c.p.map((f) => { let s = '', ult = '';
  for (const v of f) { if (texto) { s += SOMB[v].repeat(A); continue; }
    if (v !== ult) { s += `\x1b[48;2;${PAL[v].join(';')}m`; ult = v; } s += ' '.repeat(A); }
  return s + (texto ? '' : '\x1b[0m'); }).join('\n'));
