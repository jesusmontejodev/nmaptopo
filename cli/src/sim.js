// Simulación VISUAL de sondeos y ataques sobre la topología. No envía ningún paquete real:
// todo son píxeles que se mueven por los cables dibujados y un modelo sencillo basado en el % de riesgo.
import { pix } from './art.js';

const COL = { sonda: [51, 31], ataque: [231, 196], lateral: [229, 208] };   // [cabeza, estela]
const VEL = 3.2;                                                            // saltos por segundo

export function crearSim(modo = 'ataque', objetivoArg = null) {
  let seed = 7; const rnd = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296);
  const S = { modo, objetivo: null, t: 0, paquetes: [], est: new Map(), log: [], enviados: 0, acc: { sonda: 0, ataque: 0, lateral: 0 }, g: null, r: null, padre: new Map(), hijos: new Map(), global: null };
  const est = (ip) => S.est.get(ip) || S.est.set(ip, { hits: 0, comp: false, golpe: -9, visto: -9 }).get(ip);
  const nombre = (ip) => S.g.hosts[ip]?.nombre || ip;

  S.actualizar = (g, a) => {
    S.g = g; S.r = a.riesgo; S.global = a.global;
    const ady = new Map(), vis = new Set(['scanner']), cola = ['scanner'];
    for (const [x, y] of g.aristas) (ady.get(x) || ady.set(x, []).get(x)).push(y);
    S.padre = new Map(); S.hijos = new Map();
    while (cola.length) { const u = cola.shift(), hs = (ady.get(u) || []).filter((v) => !vis.has(v)); hs.forEach((v) => { vis.add(v); S.padre.set(v, u); }); S.hijos.set(u, hs); cola.push(...hs); }
    if (!S.objetivo && modo === 'ataque') {
      const q = (objetivoArg || '').toLowerCase();
      S.objetivo = Object.keys(g.hosts).find((ip) => !g.hosts[ip].origen && (ip === objetivoArg || (g.hosts[ip].nombre || '').toLowerCase() === q)) || a.global.criticos[0] || null;
    }
  };
  const ruta = (ip) => { const r = [ip]; while (S.padre.has(r[0])) r.unshift(S.padre.get(r[0])); return r; };
  const lanzar = (kind, r) => { if (r.length > 1 && S.paquetes.length < 80) { S.paquetes.push({ kind, ruta: r, u: 0 }); S.enviados++; } };
  const umbral = (ip) => 3 + Math.round((1 - S.r[ip].prob) * 8);          // golpes necesarios: a más riesgo, antes cae
  const evento = (txt) => { S.log.push(`${S.t.toFixed(1)}s ${txt}`); if (S.log.length > 12) S.log.shift(); };
  const llega = (p) => {
    const ip = p.ruta[p.ruta.length - 1], e = est(ip);
    if (p.kind === 'sonda') { e.visto = S.t; return; }
    e.golpe = S.t; e.hits++;
    if (!e.comp && S.r[ip].prob > 0 && e.hits >= umbral(ip)) { e.comp = true; evento(`${nombre(ip)} COMPROMETIDO — ${S.r[ip].factores[0]?.motivo || 'sin motivo'}`); }
    else if (!e.comp && S.r[ip].prob === 0 && e.hits === 6) evento(`${nombre(ip)} resiste (sin factores de riesgo)`);
  };
  const compr = () => [...S.est].filter(([, e]) => e.comp).map(([ip]) => ip);
  const pendiente = () => (S.objetivo && !est(S.objetivo).comp && S.r[S.objetivo].prob > 0) || compr().some((c) => (S.hijos.get(c) || []).some((h) => !est(h).comp && S.r[h].prob > 0));
  S.fin = () => (modo === 'ataque' ? S.t > 2 && S.paquetes.length === 0 && !pendiente() : S.t > 12) || S.t > 60;

  S.paso = (dt) => {
    S.t += dt; if (!S.g) return;
    const reales = Object.keys(S.g.hosts).filter((ip) => !S.g.hosts[ip].origen);
    if (modo === 'sondeo') { S.acc.sonda += dt; while (S.acc.sonda >= 0.18) { S.acc.sonda -= 0.18; if (reales.length) lanzar('sonda', ruta(reales[Math.floor(rnd() * reales.length)])); } }
    else if (S.objetivo) {
      S.acc.ataque += dt; while (S.acc.ataque >= 0.12) { S.acc.ataque -= 0.12; if (!est(S.objetivo).comp && S.r[S.objetivo].prob > 0) lanzar('ataque', ruta(S.objetivo)); }
      S.acc.lateral += dt; while (S.acc.lateral >= 0.35) { S.acc.lateral -= 0.35;
        for (const c of compr()) for (const h of S.hijos.get(c) || []) if (!est(h).comp && S.g.hosts[h]) lanzar('lateral', [c, h]); }
    }
    for (const p of S.paquetes) p.u += dt * VEL;
    S.paquetes = S.paquetes.filter((p) => { if (p.u >= p.ruta.length - 1) { llega(p); return false; } return true; });
  };
  S.nodo = (ip) => {
    const e = S.est.get(ip); if (!e) return null;
    if (e.comp) return { luz: Math.floor(S.t * 4) % 2 ? 196 : 52, etiqueta: 'COMPROMETIDO' };
    if (S.t - e.golpe < 0.15) return { luz: 231 };
    if (S.t - e.visto < 0.4) return { luz: 51 };
    return null;
  };
  S.estado = () => `SIMULACIÓN VISUAL (sin tráfico real) · ${modo}${S.objetivo ? ' → ' + nombre(S.objetivo) : ''} · paquetes ${S.enviados} · comprometidos ${compr().length}` + (S.log.length ? ` · ${S.log[S.log.length - 1]}` : '');
  return S;
}

// Dibuja los paquetes sobre los cables del grid que devuelve dibujar() (estilo minimal).
export function superponer(g, S) {
  if (!g.caminos) return;
  for (const p of S.paquetes) {
    const k = Math.min(p.ruta.length - 2, Math.floor(p.u)), cells = g.caminos.get(p.ruta[k] + '>' + p.ruta[k + 1]); if (!cells || !cells.length) continue;
    const i = Math.min(cells.length - 1, Math.floor((p.u - k) * cells.length)), [cab, estela] = COL[p.kind];
    for (let d = 0; d < 3; d++) { const c = cells[i - d]; if (!c) break;
      for (let dy = 0; dy < g.ys; dy++) for (let dx = 0; dx < g.xs; dx++) pix(g, c[0] + dx, c[1] + dy, d === 0 ? cab : estela); }
  }
}
