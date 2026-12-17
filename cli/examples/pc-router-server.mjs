#!/usr/bin/env node
// PC -> router -> servidor en pixel art. 1 pixel = 1 caracter (con --ancho 2, 2 columnas para que quede cuadrado).
// node pc-router-server.mjs [--ancho 1|2] (por defecto 1) [--texto]
import { lienzo, pegar, linea, alto, ancho, aAnsi } from '../src/sprites.js';
const i = process.argv.indexOf('--ancho'), A = i > 0 ? +process.argv[i + 1] || 1 : 1, M = 4;   // M = margen en píxeles

const pcX = M, srvX = M + 39, rtX = M + 20, base = M + 16;              // todos apoyados en la misma línea
const pcY = base - alto('pc') + 1, rtY = base - alto('router') + 1, srvY = base - alto('server') + 1;
const c = lienzo(M * 2 + 50, base + 1 + M);

// cables (detrás de los equipos): PC -> router y router -> servidor
const yPc = pcY + 5, yRt = rtY + 5, ySv = srvY + 5;
linea(c, pcX + ancho('pc'), yPc, pcX + 15, yPc); linea(c, pcX + 15, yPc, pcX + 15, yRt); linea(c, pcX + 15, yRt, rtX, yRt);
linea(c, rtX + ancho('router') - 1, yRt, rtX + 31 - 20 + 3, yRt); linea(c, rtX + 14, yRt, rtX + 14, ySv); linea(c, rtX + 14, ySv, srvX, ySv);
pegar(c, 'pc', pcX, pcY); pegar(c, 'router', rtX, rtY); pegar(c, 'server', srvX, srvY);
console.log(aAnsi(c, A, !process.argv.includes('--texto')));
