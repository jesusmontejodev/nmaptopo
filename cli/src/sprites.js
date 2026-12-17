// Sprites en pixel art compactos (un pixel = una celda de terminal). Paleta verde estilo Game Boy.
// K=oscuro  D=verde oscuro  M=verde medio  L=claro  .=transparente (fondo)
export const PALETA = { B: [166, 194, 100], L: [140, 176, 74], M: [104, 144, 52], D: [66, 106, 40], K: [14, 38, 20] };

export const SPRITES = {
  pc: [
    '..KKKKKKKK..',
    '.K........K.',
    '.K.KKKKKK.K.',
    '.K.KLKKKK.K.',
    '.K.KKKKKK.K.',
    '.K.KKKKKK.K.',
    '.K.KKKKKK.K.',
    '.K........K.',
    '.KKKKKKKKKK.',
    '.KMMMMMMMMK.',
    '.KMLMKKKMMK.',
    '.KMMMMMMMMK.',
    'KKKKKKKKKKKK',
    'KMLMLMLMLMLK',
    'KKKKKKKKKKKK',
  ],
  router: [
    '..K.....K..',
    '..K.....K..',
    '..K.....K..',
    '.KKKKKKKKK.',
    'KMMMMMMMMMK',
    'KMKMMMMKKMK',
    'KMMMMMMMMMK',
    '.KKKKKKKKK.',
  ],
  server: [
    '.KKKKKKKKK.',
    'KMMMMMMMDDK',
    'KMKKKKKKMDK',
    'KMKKKKLKMDK',
    'KMKKKKKKMDK',
    'KMMMMMMMMDK',
    'KMKKKKKKMDK',
    'KMKLLLLKMDK',
    'KMKKKKKKMDK',
    'KMMMMMMMMDK',
    'KMMMMMLMLDK',
    'KMMMMMMMMDK',
    'KMMMMMMMMDK',
    'KMKKKKKKMDK',
    'KMMMMMMMMDK',
    'KMKKKKKKMDK',
    'KKKKKKKKKKK',
  ],
};

export const alto = (s) => SPRITES[s].length;
export const ancho = (s) => SPRITES[s][0].length;

export function lienzo(w, h) { return { w, h, p: Array.from({ length: h }, () => Array(w).fill('B')) }; }
export const punto = (c, x, y, v) => { if (x >= 0 && y >= 0 && x < c.w && y < c.h) c.p[y][x] = v; };
export const linea = (c, x0, y0, x1, y1, v = 'K') => { // solo horizontales/verticales
  for (let y = Math.min(y0, y1); y <= Math.max(y0, y1); y++) for (let x = Math.min(x0, x1); x <= Math.max(x0, x1); x++) punto(c, x, y, v);
};
export function pegar(c, nombre, x, y) {
  SPRITES[nombre].forEach((f, j) => [...f].forEach((ch, i) => { if (ch !== '.') punto(c, x + i, y + j, ch); }));
}
// Cada pixel = `ancho` columnas x 1 fila, con color de fondo (sin medios bloques ni caracteres raros).
export function aAnsi(c, anchoPx = 2, color = true) {
  const SOMBRA = { B: ' ', L: '░', M: '▒', D: '▓', K: '█' };
  return c.p.map((fila) => {
    let s = '', ult = '';
    for (const v of fila) {
      if (!color) { s += SOMBRA[v].repeat(anchoPx); continue; }
      if (v !== ult) { const [r, g, b] = PALETA[v]; s += `\x1b[48;2;${r};${g};${b}m`; ult = v; }
      s += ' '.repeat(anchoPx);
    }
    return s + (color ? '\x1b[0m' : '');
  }).join('\n');
}

// ---- Estilo minimalista: bloques negros con detalles grises (K=negro g=gris .=transparente)
export const MINIMAL = {
  paleta: { B: [51, 51, 51], K: [0, 0, 0], g: [74, 74, 74], U: [10, 110, 255] },
  sprites: {
    pc: [                                                 // computadora (dibujada en static/editor.html, 12x12): a = pantalla
      '............', '............', '............', '...KKKKK....', '...KaaKK....', '..KKKKKK....',
      '............', '............', '............', '............', '............', '............',
    ],
    router: [                                            // router (dibujado en static/editor.html, 12x12)
      '............', '............', '............', '...K..K.....', '...KKKK.....', '............',
      '............', '............', '............', '............', '............', '............',
    ],
    router_dos: ['KKKK', 'KggK', 'KKKK', 'KggK', 'KKKK'],  // variante: dos franjas grises apiladas
    router_u: ['K..K', 'KKKK', 'KggK', 'KKKK'],          // variante en "U" con ranura
    switch: [                                             // switch (dibujado en static/editor.html, 12x12): las dos 'a' son luces
      '............', '............', '............', '............', '............', '...KKKKK....',
      '...KaKaK....', '............', '............', '............', '............', '............',
    ],
    servidor: [                                          // servidor (dibujado en static/editor.html, 12x12)
      '............', '............', '............', '...KKKK.....', '...K.KK.....', '...K.KK.....',
      '...KKKK.....', '............', '............', '............', '............', '............',
    ],
    servidor_barra: ['KKKK', 'KgKK', 'KgKK', 'KgKK', 'KKKK'],  // variante: barra gris vertical
  },
};
// Quita las filas y columnas totalmente transparentes de los bordes (un sprite 12x12 con poco dibujo).
export function recortar(filas) {
  const ocupada = (ch) => ch !== '.', ys = filas.map((f, j) => [...f].some(ocupada) ? j : -1).filter((j) => j >= 0);
  if (!ys.length) return filas;
  const xs = [...filas[0]].map((_, i) => (filas.some((f) => ocupada(f[i])) ? i : -1)).filter((i) => i >= 0);
  return filas.slice(ys[0], ys[ys.length - 1] + 1).map((f) => f.slice(xs[0], xs[xs.length - 1] + 1));
}
export function pegarFilas(c, filas, x, y) {
  filas.forEach((f, j) => [...f].forEach((ch, i) => { if (ch !== '.') punto(c, x + i, y + j, ch); }));
}
