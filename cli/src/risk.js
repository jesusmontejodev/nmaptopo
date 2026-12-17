// Misma heurística que riesgo.py: P = 1 - prod(1 - p_i). Orientativa, no estadística real.
const SERV = {
  telnet: [0.30, 'Telnet abierto (sin cifrado)'], ftp: [0.18, 'FTP abierto (credenciales en claro)'],
  'microsoft-ds': [0.22, 'SMB expuesto'], 'netbios-ssn': [0.12, 'NetBIOS expuesto'], 'ms-wbt-server': [0.20, 'RDP expuesto'],
  vnc: [0.20, 'VNC expuesto'], mysql: [0.12, 'MySQL accesible en red'], postgresql: [0.12, 'PostgreSQL accesible en red'],
  'ms-sql-s': [0.14, 'SQL Server accesible en red'], mongodb: [0.18, 'MongoDB accesible en red'], redis: [0.20, 'Redis accesible en red'],
  snmp: [0.10, 'SNMP expuesto'], rpcbind: [0.08, 'rpcbind expuesto'], http: [0.04, 'HTTP sin TLS'],
};
const SO_OBS = ['windows xp', 'windows 7', 'windows server 2003', 'windows server 2008', 'windows vista', 'linux 2.', 'linux 3.', 'freebsd 8', 'freebsd 9'];
const combinar = (ps) => 1 - ps.reduce((q, p) => q * (1 - p), 1);
const r3 = (x) => Math.round(x * 1000) / 1000;

function alcanzables(adj, ini, quitado) {
  const vistos = new Set([ini]); const cola = [ini];
  while (cola.length) for (const v of adj.get(cola.shift()) || []) if (v !== quitado && !vistos.has(v)) { vistos.add(v); cola.push(v); }
  return vistos;
}

export function analizar({ hosts, aristas }, origen = 'scanner') {
  const adj = new Map();
  for (const [a, b] of aristas) { (adj.get(a) || adj.set(a, new Set()).get(a)).add(b); (adj.get(b) || adj.set(b, new Set()).get(b)).add(a); }
  const base = alcanzables(adj, origen);
  const riesgo = {};
  for (const [ip, h] of Object.entries(hosts)) {
    if (h.origen) { riesgo[ip] = { prob: 0, factores: [], impacto: 0, dependientes: [] }; continue; }
    const f = [];
    for (const p of h.puertos) if (SERV[p.servicio]) f.push([SERV[p.servicio][0], `${SERV[p.servicio][1]} (:${p.puerto})`]);
    if (h.puertos.length > 5) f.push([Math.min(0.05 + 0.01 * (h.puertos.length - 5), 0.25), `Superficie grande (${h.puertos.length} puertos)`]);
    if (SO_OBS.some((k) => h.so.toLowerCase().includes(k))) f.push([0.30, `SO obsoleto (${h.so})`]);
    const sin = alcanzables(adj, origen, ip);
    const perdidos = [...base].filter((x) => !sin.has(x) && x !== ip).sort();
    if (perdidos.length) f.push([Math.min(0.04 * perdidos.length, 0.2), `Punto único de fallo: ${perdidos.length} equipo(s) dependen de él`]);
    if (h.intermedio && !h.puertos.length) f.push([0.05, 'Router intermedio sin visibilidad']);
    f.sort((a, b) => b[0] - a[0]);
    riesgo[ip] = { prob: r3(combinar(f.map((x) => x[0]))), factores: f.map(([p, motivo]) => ({ p, motivo })), impacto: perdidos.length, dependientes: perdidos };
  }
  const reales = Object.entries(riesgo).filter(([ip]) => !hosts[ip].origen);
  const probs = reales.map(([, r]) => r.prob);
  const criticos = reales.filter(([, r]) => r.prob > 0).sort((a, b) => b[1].prob * (1 + b[1].impacto) - a[1].prob * (1 + a[1].impacto)).slice(0, 5).map(([ip]) => ip);
  return { riesgo, global: { total: probs.length ? r3(combinar(probs)) : 0, promedio: probs.length ? r3(probs.reduce((a, b) => a + b, 0) / probs.length) : 0, criticos } };
}
