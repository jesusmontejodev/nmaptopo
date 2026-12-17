#!/usr/bin/env node
import { spawn } from 'node:child_process';
import { readFileSync, existsSync, watchFile, unwatchFile } from 'node:fs';
import { parsear } from '../src/parse.js';
import { analizar } from '../src/risk.js';
import { render } from '../src/render.js';
import { opciones, dibujar, aString, aBuffer, alturaSugerida, crearGrid } from '../src/art.js';
import { DEMO_XML } from '../src/demo.js';
import { crearSim, superponer } from '../src/sim.js';
import tk from 'terminal-kit';

const AYUDA = `nmaptopo — topología de red en la terminal, a partir de nmap

Uso:
  nmaptopo scan <objetivo> [-o salida.xml] [-p rapido|servicios|completo] [-a] [-d]   escanea y dibuja EN VIVO
  nmaptopo <archivo.xml> [-d]                                                      dibuja un XML existente
  nmaptopo sim [archivo.xml] [--objetivo host] [--modo ataque|sondeo]               SIMULA un ataque/sondeo visual (sin tráfico real)
  nmaptopo scan <objetivo> --sim                                                   con sondeos animados (decorativos) durante el escaneo
  nmaptopo demo [-a]                                                               reproduce un escaneo de ejemplo (sin nmap)
  nmaptopo watch <archivo.xml> [-d]                                                redibuja mientras el archivo cambia
  nmap -oX - <objetivo> | nmaptopo [-d]                                            lee el XML por stdin

Opciones:  -a  dibujo ASCII (hosts como manchas rellenas con su IP, color y tamaño según riesgo)
           con -a (por defecto: sprites minimalistas, 1 pixel = 1 carácter, árbol de izquierda a derecha):
           --escala N  agranda los sprites N veces     --ancho N  columnas por pixel (2 = cuadrado)
           --pixel / --ascii / --spheres / --digits  otros estilos     --size N  ancho máximo de icono en esos estilos
           -d  muestra los factores de riesgo de cada host    -h  ayuda
Solo escanea redes tuyas o con autorización.`;

const PERFILES = { rapido: ['-T4', '-F', '--traceroute'], servicios: ['-T4', '-sV', '--top-ports', '200', '--traceroute'], completo: ['-T4', '-sV', '-O', '--traceroute'] };
const argv = process.argv.slice(2);
const flag = (n) => { const i = argv.indexOf(n); if (i < 0) return null; return argv.splice(i, 2)[1]; };
const bool = (n) => { const i = argv.indexOf(n); if (i < 0) return false; argv.splice(i, 1); return true; };
const detalle = bool('-d');
const ARTE = bool('-a') || bool('--art');
const SIM = bool('--sim');
{ const n = flag('--size'); if (n) opciones.max = Math.max(12, +n || 60); }
{ const n = flag('--ancho'), e = flag('--escala'); if (n) opciones.ancho = +n || 1; if (e) opciones.escala = +e || 1; }
if (bool('--pixel')) opciones.estilo = 'pixel'; else if (bool('--ascii')) opciones.estilo = 'ascii'; else if (bool('--digits')) opciones.estilo = 'digitos'; else if (bool('--spheres')) opciones.estilo = 'esferas';
if (bool('-h') || bool('--help')) { console.log(AYUDA); process.exit(0); }

let sb = null;
const salirVivo = () => { if (sb) { tk.terminal.fullscreen(false); tk.terminal.hideCursor(false); sb = null; } };
process.on('exit', salirVivo);
process.stdout.on('error', (e) => process.exit(e.code === 'EPIPE' ? 0 : 1));
const medidas = () => ({ w: tk.terminal.width, h: Math.max(8, tk.terminal.height - 5) });
const mostrarGrid = (gr) => {   // pantalla completa con actualización diferencial
  const term = tk.terminal, w = term.width, h = term.height;
  if (!sb) { term.fullscreen(true); term.hideCursor(); }
  if (!sb || sb.width !== w || sb.height !== h) sb = tk.ScreenBuffer.create({ dst: term, width: w, height: h, noFill: true });
  aBuffer(gr, sb);
};
const pintar = (xml, estado, vivo) => {
  const g = parsear(xml), a = analizar(g);
  if (ARTE) {
    const tty = process.stdout.isTTY;
    if (vivo && tty) {   // pantalla completa, actualización diferencial con terminal-kit
      const term = tk.terminal, w = term.width, h = term.height;
      if (!sb) { term.fullscreen(true); term.hideCursor(); }
      if (!sb || sb.width !== w || sb.height !== h) sb = tk.ScreenBuffer.create({ dst: term, width: w, height: h, noFill: true });
      aBuffer(dibujar(g, a, w, Math.max(8, h - 5), estado), sb);
    } else {
      salirVivo();
      const w = Math.max(60, process.stdout.columns || +process.env.COLUMNS || 100);
      process.stdout.write(aString(dibujar(g, a, w, alturaSugerida(g.aristas, w), estado), !!tty || !!process.env.FORCE_COLOR) + '\n');
    }
    return Object.keys(g.hosts).length - 1;
  }
  const salida = render(g, a, { estado, detalle });
  process.stdout.write((vivo && process.stdout.isTTY ? '\x1b[H\x1b[J' : '') + salida + '\n');
  return Object.keys(g.hosts).length - 1;
};
const leer = (f) => { try { return readFileSync(f, 'utf8'); } catch { return ''; } };

async function main() {
  const cmd = argv[0];
  if (cmd === 'scan') {
    const salida = flag('-o') || `scan-${new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19)}.xml`;
    const perfil = flag('-p') || 'rapido';
    const objetivo = argv[1];
    if (!PERFILES[perfil]) { console.error('Perfil inválido'); process.exit(1); }
    if (!objetivo || !/^[A-Za-z0-9.:/_-]{1,64}$/.test(objetivo) || objetivo.startsWith('-')) { console.error('Objetivo inválido (IP, CIDR o dominio)'); process.exit(1); }
    let args = PERFILES[perfil];
    let aviso = '';
    if (process.getuid && process.getuid() !== 0) { args = args.filter((a) => a !== '--traceroute' && a !== '-O'); aviso = ' · sin root: topología plana'; }
    const nmap = spawn('nmap', [...args, '-oX', salida, objetivo], { stdio: ['ignore', 'ignore', 'pipe'] });
    let err = ''; nmap.stderr.on('data', (d) => (err += d));
    nmap.on('error', () => { console.error('nmap no está instalado'); process.exit(1); });
    process.on('SIGINT', () => { nmap.kill('SIGINT'); });
    const t0 = Date.now();
    const sim = SIM && ARTE ? crearSim('sondeo') : null; let largo = -1, cache = null;
    if (sim) opciones.sim = sim;
    const tick = setInterval(() => {
      if (!process.stdout.isTTY || !existsSync(salida)) return;
      const estado = `escaneando ${objetivo}… ${Math.round((Date.now() - t0) / 1000)}s${aviso}`;
      if (!sim) { pintar(leer(salida) + '</nmaprun>', estado, true); return; }
      const xml = leer(salida) + '</nmaprun>';
      if (xml.length !== largo) { largo = xml.length; const g = parsear(xml); cache = [g, analizar(g)]; sim.actualizar(...cache); }
      sim.paso(0.1);
      const { w, h } = medidas(), gr = dibujar(cache[0], cache[1], w, h, 'ANIMACIÓN DECORATIVA (los sondeos reales los hace nmap) · ' + estado);
      superponer(gr, sim); mostrarGrid(gr);
    }, sim ? 100 : 500);
    await new Promise((r) => nmap.on('close', r));
    clearInterval(tick);
    if (!existsSync(salida)) { console.error(err.trim() || 'nmap no generó salida'); process.exit(1); }
    opciones.sim = null; salirVivo(); pintar(leer(salida), `listo · guardado en ${salida}${aviso}`, false);
  } else if (cmd === 'demo') {
    const bloques = DEMO_XML.match(/<host[\s>][\s\S]*?<\/host>/g);
    for (let i = 1; i <= bloques.length; i++) {
      pintar('<nmaprun>' + bloques.slice(0, i).join(''), `demo · escaneando… ${i}/${bloques.length} hosts`, true);
      await new Promise((r) => setTimeout(r, process.stdout.isTTY ? 900 : 0));
    }
    salirVivo(); pintar(DEMO_XML, 'demo · listo', false);
  } else if (cmd === 'sim') {
    const modo = flag('--modo') || 'ataque', obj = flag('--objetivo'), archivo = argv[1];
    if (!['ataque', 'sondeo'].includes(modo)) { console.error('Modo inválido: ataque | sondeo'); process.exit(1); }
    if (archivo && !existsSync(archivo)) { console.error(`No existe: ${archivo}`); process.exit(1); }
    opciones.estilo = 'minimal';
    const g = parsear(archivo ? leer(archivo) : DEMO_XML), a = analizar(g), sim = crearSim(modo, obj), tty = process.stdout.isTTY, dt = 0.08;
    opciones.sim = sim; sim.actualizar(g, a);
    if (modo === 'ataque' && !sim.objetivo) { console.error('No hay un objetivo que simular (ningún host con riesgo).'); process.exit(1); }
    process.on('SIGINT', () => { salirVivo(); process.exit(0); });
    while (!sim.fin()) {
      sim.paso(dt);
      if (tty) { const { w, h } = medidas(), gr = dibujar(g, a, w, h, sim.estado()); superponer(gr, sim); mostrarGrid(gr); await new Promise((r) => setTimeout(r, dt * 1000)); }
    }
    salirVivo();
    const w = Math.max(60, process.stdout.columns || +process.env.COLUMNS || 100);
    process.stdout.write(aString(dibujar(g, a, w, alturaSugerida(g.aristas, w), sim.estado()), !!tty || !!process.env.FORCE_COLOR) + '\n\n' + sim.log.join('\n') + '\n');
  } else if (cmd === 'watch') {
    const f = argv[1]; if (!f) { console.log(AYUDA); process.exit(1); }
    const dibuja = () => pintar(leer(f) + (leer(f).includes('</nmaprun>') ? '' : '</nmaprun>'), `viendo ${f} (Ctrl+C para salir)`, true);
    dibuja(); watchFile(f, { interval: 400 }, dibuja);
    process.on('SIGINT', () => { unwatchFile(f); process.exit(0); });
  } else if (cmd) {
    if (!existsSync(cmd)) { console.error(`No existe: ${cmd}`); process.exit(1); }
    pintar(leer(cmd), cmd, false);
  } else if (!process.stdin.isTTY) {
    let xml = ''; for await (const d of process.stdin) { xml += d; if (xml.includes('<host')) pintar(xml + (xml.includes('</nmaprun>') ? '' : '</nmaprun>'), 'stdin', true); }
  } else { console.log(AYUDA); }
}
main();
