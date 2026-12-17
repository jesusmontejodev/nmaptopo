#!/usr/bin/env node
// Versión minimalista: dispositivo -> router -> servidor. 1 pixel = 1 caracter (con --ancho 2, 2 columnas para que quede cuadrado).
// node minimal.mjs [--ancho 1|2] (por defecto 1) [--texto]
import { lienzo, punto, MINIMAL, pegarFilas } from '../src/sprites.js';
const PAL = MINIMAL.paleta;
// Sprites fijos de esta escena (reproduce la imagen de referencia); no cambian aunque se redibujen los de sprites.js
const S = { pc: ['KKKK', 'KggK', 'KggK', 'KKKK', 'KKKK'], router_u: ['K..K', 'KKKK', 'KggK', 'KKKK'],
  router: ['KKKK', 'KggK', 'KKKK', 'KggK', 'KKKK'], servidor: ['KKKK', 'KgKK', 'KgKK', 'KgKK', 'KKKK'] };
const R2 = process.argv.includes('--router2');   // router de dos franjas (cables a la altura de la 2ª)
const i = process.argv.indexOf('--ancho'), A = i > 0 ? +process.argv[i + 1] || 1 : 1;
const c = lienzo(23, 14);
const r = (x0, y0, x1, y1, v) => { for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) punto(c, x, y, v); };

const yc = R2 ? 6 : 5; r(6, yc, 8, yc, 'U'); r(13, yc, 15, yc, 'U');                                 // cables
pegarFilas(c, S.pc, 2, 3); pegarFilas(c, R2 ? S.router : S.router_u, 9, 3); pegarFilas(c, S.servidor, 16, 3);

const texto = process.argv.includes('--texto'), SOMB = { B: ' ', K: '█', g: '▒', U: '≈' };
console.log(c.p.map((f) => { let s = '', ult = '';
  for (const v of f) { if (texto) { s += SOMB[v].repeat(A); continue; }
    if (v !== ult) { s += `\x1b[48;2;${PAL[v].join(';')}m`; ult = v; } s += ' '.repeat(A); }
  return s + (texto ? '' : '\x1b[0m'); }).join('\n'));
