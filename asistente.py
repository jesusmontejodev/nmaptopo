"""Mini asistente: manda el resumen del escaneo a OpenAI y responde preguntas."""
import os
import requests

SISTEMA = ("Eres un asistente de seguridad de redes dentro de una herramienta que muestra la topología "
           "de un escaneo nmap. Responde en español, breve y concreto, usando SOLO los datos del escaneo "
           "que se te dan. Si algo no se puede saber con esos datos, dilo. Sugiere mitigaciones prácticas. "
           "Las probabilidades de fallo son heurísticas, no estadísticas: acláralo si te preguntan.")


def token():
    return os.getenv("OPENAI_API_KEY") or os.getenv("OPEN_AI_TOKEN") or ""


def resumen(hosts, riesgo, global_):
    lineas = [f"Probabilidad de fallo de la infraestructura: {global_['prob_infraestructura']*100:.0f}%"]
    for ip, h in hosts.items():
        if h.get("origen"):
            continue
        r = riesgo[ip]
        pts = ", ".join(f"{p['puerto']}/{p['servicio']} {p['producto']}".strip() for p in h["puertos"]) or "ninguno"
        lineas.append(f"- {ip} {h['nombre'] or ''} SO:{h['so'] or '?'} puertos:[{pts}] "
                      f"prob_fallo:{r['prob']*100:.0f}% dependientes:{r['impacto']} "
                      f"factores:{'; '.join(f['motivo'] for f in r['factores']) or 'ninguno'}")
    return "\n".join(lineas)[:12000]


def modo():
    """openai (hay clave) > ollama (OLLAMA_MODEL definido) > local (reglas propias, sin internet ni cuenta)."""
    if token():
        return "openai"
    if os.getenv("OLLAMA_MODEL"):
        return "ollama"
    return "local"


def preguntar(pregunta, contexto, historial=None, datos=None):
    """datos = (hosts, riesgo, global) para el modo sin IA. Devuelve (respuesta, error)."""
    m = modo()
    msgs = [{"role": "system", "content": SISTEMA + "\n\nESCANEO:\n" + contexto}]
    msgs += (historial or [])[-10:]
    msgs.append({"role": "user", "content": pregunta})
    if m == "openai":
        try:
            r = requests.post(
                "https://api.openai.com/v1/chat/completions",
                headers={"Authorization": f"Bearer {token()}"},
                json={"model": os.getenv("OPENAI_MODEL", "gpt-4o-mini"), "messages": msgs, "temperature": 0.3},
                timeout=60,
            )
            if r.status_code != 200:
                return None, f"OpenAI respondió {r.status_code}: {r.json().get('error', {}).get('message', r.text[:200])}"
            return r.json()["choices"][0]["message"]["content"], None
        except requests.RequestException as e:
            return None, f"Error de red: {e}"
    if m == "ollama":
        try:
            r = requests.post(
                os.getenv("OLLAMA_HOST", "http://127.0.0.1:11434").rstrip("/") + "/api/chat",
                json={"model": os.getenv("OLLAMA_MODEL"), "messages": msgs, "stream": False, "options": {"temperature": 0.3}},
                timeout=180,
            )
            if r.status_code == 200:
                return r.json()["message"]["content"], None
        except (requests.RequestException, KeyError, ValueError):
            pass   # Ollama no responde: se contesta con las reglas locales
    if not datos:
        return None, "Primero haz un escaneo"
    return responder_local(pregunta, *datos), None


# ---------------------------------------------------------------- modo sin IA
MITIGACION = [  # (texto del factor, qué hacer)
    ("Telnet", "Desactiva Telnet y administra por SSH con claves."),
    ("FTP", "Sustituye FTP por SFTP/FTPS (las credenciales viajan en claro)."),
    ("SMB", "No expongas el puerto 445 fuera de la red interna; desactiva SMBv1 y exige firma SMB."),
    ("NetBIOS", "Desactiva NetBIOS sobre TCP/IP si no hace falta y filtra 137-139."),
    ("RDP", "No publiques RDP: ponlo detrás de VPN, con NLA y MFA."),
    ("VNC", "Accede a VNC solo por túnel SSH/VPN y con contraseña fuerte."),
    ("MySQL", "Haz que la base escuche solo en localhost o en una VLAN de datos y limita por firewall."),
    ("PostgreSQL", "Restringe listen_addresses y pg_hba.conf a las IP que lo necesitan."),
    ("SQL Server", "Limita el puerto 1433 por firewall y exige cifrado y cuentas mínimas."),
    ("MongoDB", "Activa autenticación y haz que escuche solo en localhost o en red interna."),
    ("Redis", "Redis sin auth es crítico: bind a localhost, requirepass y firewall."),
    ("SNMP", "Usa SNMPv3, cambia la community por defecto y limita por IP."),
    ("rpcbind", "Cierra rpcbind si no usas NFS/NIS."),
    ("HTTP", "Sirve por HTTPS (certificado gratuito con Let's Encrypt) y redirige el 80."),
    ("obsoleto", "Actualiza el sistema o, si no se puede, aíslalo en su propia VLAN."),
    ("Superficie", "Cierra los puertos y servicios que no uses."),
    ("Punto único", "Añade redundancia: segundo enlace/equipo o alta disponibilidad."),
    ("sin visibilidad", "Audita ese router con credenciales o escaneo interno: ahora no se ve qué expone."),
]


def _mitiga(motivo):
    return next((t for k, t in MITIGACION if k.lower() in motivo.lower()), None)


def _sin(s):
    return "".join(c for c in __import__("unicodedata").normalize("NFD", s.lower()) if __import__("unicodedata").category(c) != "Mn")


def _nom(ip, h):
    return f"{h['nombre']} ({ip})" if h.get("nombre") else ip


def _detalle(ip, hosts, riesgo):
    h, r = hosts[ip], riesgo[ip]
    out = [f"{_nom(ip, h)}: {r['prob']*100:.0f}% de probabilidad de fallo" + (f", {h['so']}" if h.get("so") else "") + "."]
    pts = ", ".join(f"{p['puerto']}/{p['servicio']}" for p in h["puertos"])
    out.append("Puertos abiertos: " + (pts or "ninguno") + ".")
    for f in r["factores"]:
        m = _mitiga(f["motivo"])
        out.append(f"  • +{f['p']*100:.0f}% {f['motivo']}" + (f" → {m}" if m else ""))
    if not r["factores"]:
        out.append("  Sin factores de riesgo detectados.")
    if r.get("dependientes"):
        out.append("Si cae, se pierde acceso a: " + ", ".join(r["dependientes"]) + ".")
    return "\n".join(out)


def responder_local(pregunta, hosts, riesgo, g):
    """Respuestas a partir de los datos del escaneo con reglas simples. No es un modelo de lenguaje."""
    q = _sin(pregunta)
    reales = {ip: h for ip, h in hosts.items() if not h.get("origen")}
    if not reales:
        return "No hay hosts en el escaneo todavía."
    orden = sorted(reales, key=lambda ip: riesgo[ip]["prob"] * (1 + riesgo[ip]["impacto"]), reverse=True)
    # 1) pregunta por un host concreto
    for ip, h in reales.items():
        if ip in pregunta or (h.get("nombre") and _sin(h["nombre"]) in q):
            return _detalle(ip, hosts, riesgo)
    if any(k in q for k in ("primero", "priori", "arregl", "urgent", "critic", "peor", "mas riesg", "empez")):
        out = ["Prioridades (riesgo × a cuántos equipos afecta):"]
        for i, ip in enumerate([x for x in orden if riesgo[x]["prob"] > 0][:3], 1):
            r = riesgo[ip]; f = r["factores"][0] if r["factores"] else None
            m = _mitiga(f["motivo"]) if f else None
            out.append(f"{i}. {_nom(ip, hosts[ip])} — {r['prob']*100:.0f}%" + (f": {f['motivo']}" if f else "") + (f". {m}" if m else ""))
        return "\n".join(out) if len(out) > 1 else "Ningún host tiene factores de riesgo detectados."
    if any(k in q for k in ("unico", "spof", "depend", "cae", "caer", "caida", "impacto", "redundan")):
        pu = [ip for ip in orden if riesgo[ip]["impacto"] > 0]
        if not pu:
            return "No hay puntos únicos de fallo: ningún equipo deja a otros sin acceso si cae."
        return "Puntos únicos de fallo:\n" + "\n".join(f"• {_nom(ip, hosts[ip])}: {riesgo[ip]['impacto']} equipo(s) dependen de él → añade redundancia." for ip in pu)
    if any(k in q for k in ("so ", "sistema operativo", "obsolet", "desactualiz", "antigu", "version")):
        ob = [ip for ip in reales if any("obsoleto" in f["motivo"] for f in riesgo[ip]["factores"])]
        return ("Sistemas obsoletos:\n" + "\n".join(f"• {_nom(ip, hosts[ip])}: {hosts[ip]['so']} → actualiza o aísla en una VLAN." for ip in ob)) if ob else "No se detectaron sistemas operativos obsoletos (ojo: sin -O nmap no detecta el SO)."
    if any(k in q for k in ("puerto", "abierto", "servicio", "expone", "expuest")):
        return "Servicios expuestos:\n" + "\n".join(f"• {_nom(ip, h)}: " + (", ".join(f"{p['puerto']}/{p['servicio']}" for p in h["puertos"]) or "ninguno") for ip, h in reales.items())
    if any(k in q for k in ("mitig", "solucion", "como arreglo", "proteg", "recomend", "mejor")):
        vistos, out = set(), ["Recomendaciones:"]
        for ip in orden:
            for f in riesgo[ip]["factores"]:
                m = _mitiga(f["motivo"])
                if m and m not in vistos:
                    vistos.add(m); out.append(f"• {m}  ({_nom(ip, hosts[ip])})")
        return "\n".join(out) if len(out) > 1 else "No hay nada que mitigar con los datos actuales."
    if any(k in q for k in ("resumen", "estado", "general", "infraestructura", "probabilidad", "como esta", "total")):
        cr = ", ".join(_nom(ip, hosts[ip]) for ip in g["criticos"][:3]) or "ninguno"
        return f"{len(reales)} host(s). Probabilidad de fallo de la infraestructura: {g['prob_infraestructura']*100:.0f}% (promedio por host {g['prob_promedio']*100:.0f}%). Más críticos: {cr}. Es una heurística, no una estadística real."
    return ("Estoy en modo sin IA (reglas locales): puedo responder sobre prioridades (\"¿qué arreglo primero?\"), resumen, "
            "puntos únicos de fallo, puertos expuestos, SO obsoletos, recomendaciones o un equipo concreto (escribe su nombre o IP).")
