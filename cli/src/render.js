// Dibuja el árbol de la topología con colores ANSI.
const color = process.stdout.isTTY && !process.env.NO_COLOR || process.env.FORCE_COLOR;
const c = (code, s) => (color ? `\x1b[${code}m${s}\x1b[0m` : s);
const rgb = (p) => (p >= 0.5 ? '31' : p >= 0.25 ? '38;5;208' : p > 0 ? '33' : '32');
const barra = (p) => { const n = Math.round(p * 10); return c(rgb(p), '█'.repeat(n) + '░'.repeat(10 - n)); };
const pct = (p) => c(rgb(p), String(Math.round(p * 100)).padStart(3) + '%');

export function render({ hosts, aristas }, { riesgo, global }, { estado = '', detalle = false } = {}) {
  const hijos = new Map(); const visto = new Set(['scanner']); const cola = ['scanner'];
  for (const [a, b] of aristas) (hijos.get(a) || hijos.set(a, []).get(a)).push(b);
  const arbol = new Map();
  while (cola.length) { const u = cola.shift(); const hs = (hijos.get(u) || []).filter((v) => !visto.has(v)); hs.forEach((v) => visto.add(v)); arbol.set(u, hs); cola.push(...hs); }

  const out = [c('1', 'Topología nmap') + (estado ? '  ' + c('2', estado) : ''), ''];
  const nodo = (ip) => {
    const h = hosts[ip], r = riesgo[ip];
    if (h.origen) return c('36;1', '◉ Tu equipo');
    const nombre = h.nombre ? `${c('1', h.nombre)} ${c('2', ip)}` : c('1', ip);
    const tags = [h.intermedio ? c('2', '(router intermedio)') : '', h.puertos.length ? c('2', h.puertos.map((p) => p.puerto).slice(0, 6).join(',')) : ''].filter(Boolean).join(' ');
    return `${nombre}  ${barra(r.prob)} ${pct(r.prob)}  ${tags}`;
  };
  const pinta = (ip, pre, ultimo, raiz) => {
    out.push(raiz ? nodo(ip) : pre + (ultimo ? '└─ ' : '├─ ') + nodo(ip));
    const hp = pre + (raiz ? '' : ultimo ? '   ' : '│  ');
    if (detalle && !raiz) for (const f of riesgo[ip].factores) out.push(hp + c('2', `   +${Math.round(f.p * 100)}% ${f.motivo}`));
    const hs = arbol.get(ip) || [];
    hs.forEach((v, i) => pinta(v, hp, i === hs.length - 1, false));
  };
  pinta('scanner', '', true, true);
  out.push('', `${c('1', 'Prob. de fallo de la infraestructura:')} ${barra(global.total)} ${pct(global.total)}   ${c('2', `promedio por host ${Math.round(global.promedio * 100)}%`)}`);
  if (global.criticos.length) {
    out.push(c('1', 'Más críticos:'));
    for (const ip of global.criticos) {
      const h = hosts[ip], r = riesgo[ip];
      out.push(`  ${pct(r.prob)} ${h.nombre || ip}${h.nombre ? c('2', ' ' + ip) : ''} ${c('2', '— ' + (r.factores[0]?.motivo || ''))}`);
    }
  }
  return out.join('\n');
}
