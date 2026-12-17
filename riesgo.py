"""Probabilidad de fallo (heurística explicable).

Por host: cada factor aporta una probabilidad independiente p_i y se combinan
con "OR ruidoso":  P = 1 - prod(1 - p_i).
Infraestructura: P(al menos un fallo) = 1 - prod(1 - P_host)
y además un impacto por host = cuántos equipos dependen de él en la topología.
OJO: es un modelo orientativo, no un cálculo estadístico real (no hay datos históricos).
"""
from collections import defaultdict, deque

# servicio/puerto -> (probabilidad, motivo)
SERVICIOS_RIESGOSOS = {
    "telnet": (0.30, "Telnet abierto (sin cifrado)"),
    "ftp": (0.18, "FTP abierto (credenciales en claro)"),
    "microsoft-ds": (0.22, "SMB expuesto"),
    "netbios-ssn": (0.12, "NetBIOS expuesto"),
    "ms-wbt-server": (0.20, "RDP expuesto"),
    "vnc": (0.20, "VNC expuesto"),
    "mysql": (0.12, "Base de datos MySQL accesible en red"),
    "postgresql": (0.12, "PostgreSQL accesible en red"),
    "ms-sql-s": (0.14, "SQL Server accesible en red"),
    "mongodb": (0.18, "MongoDB accesible en red"),
    "redis": (0.20, "Redis accesible en red"),
    "snmp": (0.10, "SNMP expuesto"),
    "rpcbind": (0.08, "rpcbind expuesto"),
    "http": (0.04, "Servicio HTTP sin TLS"),
}
SO_OBSOLETOS = ("windows xp", "windows 7", "windows server 2003", "windows server 2008",
                "windows vista", "linux 2.", "linux 3.", "freebsd 8", "freebsd 9")


def _factores(h):
    f = []
    for p in h["puertos"]:
        r = SERVICIOS_RIESGOSOS.get(p["servicio"])
        if r:
            f.append((r[0], f"{r[1]} (:{p['puerto']})"))
    n = len(h["puertos"])
    if n > 5:
        f.append((min(0.05 + 0.01 * (n - 5), 0.25), f"Superficie de ataque grande ({n} puertos abiertos)"))
    so = (h["so"] or "").lower()
    if any(k in so for k in SO_OBSOLETOS):
        f.append((0.30, f"Sistema operativo obsoleto ({h['so']})"))
    return f


def _combinar(ps):
    q = 1.0
    for p in ps:
        q *= 1 - p
    return 1 - q


def _alcanzables(adj, inicio, quitado=None):
    vistos, cola = {inicio}, deque([inicio])
    while cola:
        u = cola.popleft()
        for v in adj[u]:
            if v != quitado and v not in vistos:
                vistos.add(v)
                cola.append(v)
    return vistos


def analizar(hosts, aristas, origen="scanner"):
    adj = defaultdict(set)
    for a, b in aristas:
        adj[a].add(b)
        adj[b].add(a)
    base = _alcanzables(adj, origen)

    resultado = {}
    for ip, h in hosts.items():
        if h.get("origen"):
            resultado[ip] = {"prob": 0.0, "factores": [], "impacto": 0, "dependientes": []}
            continue
        fs = _factores(h)
        # impacto: equipos que quedan incomunicados si este nodo cae (punto único de fallo)
        sin = _alcanzables(adj, origen, quitado=ip)
        perdidos = sorted((base - sin) - {ip})
        if perdidos:
            fs.append((min(0.04 * len(perdidos), 0.2),
                       f"Punto único de fallo: {len(perdidos)} equipo(s) dependen de él"))
        if h.get("intermedio") and not h["puertos"]:
            fs.append((0.05, "Router intermedio sin visibilidad (no se pudo auditar)"))
        resultado[ip] = {
            "prob": round(_combinar([p for p, _ in fs]), 3),
            "factores": [{"p": round(p, 2), "motivo": m} for p, m in sorted(fs, reverse=True)],
            "impacto": len(perdidos),
            "dependientes": perdidos,
        }

    probs = [r["prob"] for ip, r in resultado.items() if not hosts[ip].get("origen")]
    total = round(_combinar(probs), 3) if probs else 0.0
    peores = sorted(((ip, r) for ip, r in resultado.items() if r["prob"] > 0),
                    key=lambda x: x[1]["prob"] * (1 + x[1]["impacto"]), reverse=True)[:5]
    return resultado, {
        "prob_infraestructura": total,
        "prob_promedio": round(sum(probs) / len(probs), 3) if probs else 0.0,
        "criticos": [ip for ip, _ in peores],
    }
