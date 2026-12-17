#!/usr/bin/env node
// npm test      -> comprobación rápida (imprime OK)
// npm test 2    -> escena PC -> router -> servidor en pixel art
// npm test 3    -> escena Game Boy "TOPOLOGY"
// npm test 5    -> dispositivo -> router -> servidor con bloques planos
// npm test 6    -> versión minimalista (bloques negros sobre gris)
// npm test 7    -> minimal con el router de dos franjas
// npm test 4    -> topología de ejemplo en vivo (pixel art gris)
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
const aqui = (f) => fileURLToPath(new URL('../' + f, import.meta.url));
const [n = '1', ...resto] = process.argv.slice(2);
const pruebas = {
  1: () => { const a = spawnSync('node', [aqui('examples/gameboy.mjs'), '--texto'], { stdio: 'ignore' }), b = spawnSync('node', [aqui('bin/nmaptopo.js'), aqui('../ejemplo.xml'), '-a'], { stdio: 'ignore' });
    if (a.status || b.status) { console.error('FALLO'); return 1; } console.log('OK'); return 0; },
  2: () => spawnSync('node', [aqui('examples/pc-router-server.mjs'), ...resto], { stdio: 'inherit' }).status,
  3: () => spawnSync('node', [aqui('examples/gameboy.mjs'), ...resto], { stdio: 'inherit' }).status,
  5: () => spawnSync('node', [aqui('examples/bloques.mjs'), ...resto], { stdio: 'inherit' }).status,
  6: () => spawnSync('node', [aqui('examples/minimal.mjs'), ...resto], { stdio: 'inherit' }).status,
  7: () => spawnSync('node', [aqui('examples/minimal.mjs'), '--router2', ...resto], { stdio: 'inherit' }).status,
  4: () => spawnSync('node', [aqui('bin/nmaptopo.js'), 'demo', '-a'], { stdio: 'inherit' }).status,
};
if (!pruebas[n]) { console.error('Uso: npm test [1|2|3|4|5|6|7]\n  1 comprobación  2 pixel art PC-router-server  3 Game Boy  4 demo en vivo  5 bloques  6 minimal  7 router2'); process.exit(1); }
process.exit(pruebas[n]() || 0);
