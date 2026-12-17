// Parser tolerante del XML de nmap (acepta XML incompleto: sirve para ver el escaneo en curso).
const attrs = (tag) => {
  const o = {};
  for (const m of tag.matchAll(/([\w:-]+)="([^"]*)"/g)) o[m[1]] = m[2].replace(/&quot;/g, '"').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');
  return o;
};
const first = (s, re) => { const m = s.match(re); return m ? attrs(m[0]) : null; };

export function parsear(xml, origen = 'scanner') {
  const hosts = {};
  const aristas = new Set();
  for (const [bloque] of xml.matchAll(/<host[\s>][\s\S]*?<\/host>/g)) {
    const st = first(bloque, /<status\s[^>]*>/);
    if (!st || st.state !== 'up') continue;
    const dirs = [...bloque.matchAll(/<address\s[^>]*>/g)].map((m) => attrs(m[0]));
    const ip = dirs.find((a) => a.addrtype === 'ipv4' || a.addrtype === 'ipv6')?.addr;
    if (!ip) continue;
    const mac = dirs.find((a) => a.addrtype === 'mac');
    const puertos = [];
    for (const [p] of bloque.matchAll(/<port\s[^>]*>[\s\S]*?<\/port>/g)) {
      const pa = attrs(p.match(/<port\s[^>]*>/)[0]);
      if (first(p, /<state\s[^>]*>/)?.state !== 'open') continue;
      const s = first(p, /<service\s[^>]*>/) || {};
      puertos.push({ puerto: +pa.portid, proto: pa.protocol, servicio: s.name || '', producto: [s.product, s.version].filter(Boolean).join(' ') });
    }
    const saltos = [...bloque.matchAll(/<hop\s[^>]*>/g)].map((m) => attrs(m[0])).sort((a, b) => a.ttl - b.ttl).map((h) => h.ipaddr);
    hosts[ip] = {
      ip, nombre: first(bloque, /<hostname\s[^>]*>/)?.name || null, mac: mac?.addr || '', fabricante: mac?.vendor || '',
      so: first(bloque, /<osmatch\s[^>]*>/)?.name || '', puertos, saltos,
    };
    const cadena = [origen, ...saltos.filter((x) => x !== ip), ip];
    for (let i = 0; i < cadena.length - 1; i++) {
      aristas.add(cadena[i] + '\t' + cadena[i + 1]);
      hosts[cadena[i + 1]] ??= null;
    }
  }
  for (const ip of Object.keys(hosts))
    if (!hosts[ip]) hosts[ip] = { ip, nombre: null, mac: '', fabricante: '', so: '', puertos: [], saltos: [], intermedio: true };
  let ar = [...aristas].map((e) => e.split('\t'));
  if (!ar.length) ar = Object.keys(hosts).map((ip) => [origen, ip]);
  const conectados = new Set(ar.map(([, b]) => b));
  for (const ip of Object.keys(hosts)) if (!conectados.has(ip)) ar.push([origen, ip]);
  hosts[origen] = { ip: origen, nombre: 'Tu equipo', mac: '', fabricante: '', so: '', puertos: [], saltos: [], origen: true };
  return { hosts, aristas: ar };
}
