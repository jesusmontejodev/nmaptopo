"""Parsea el XML de nmap y arma el grafo (nodos y aristas)."""
import xml.etree.ElementTree as ET


def parsear(xml_texto):
    raiz = ET.fromstring(xml_texto)
    hosts = {}
    aristas = set()
    origen = "scanner"

    for h in raiz.findall("host"):
        st = h.find("status")
        if st is None or st.get("state") != "up":
            continue
        ip = next((a.get("addr") for a in h.findall("address") if a.get("addrtype") in ("ipv4", "ipv6")), None)
        if not ip:
            continue
        mac = next((a for a in h.findall("address") if a.get("addrtype") == "mac"), None)
        nombre = None
        hn = h.find("hostnames/hostname")
        if hn is not None:
            nombre = hn.get("name")

        puertos = []
        for p in h.findall("ports/port"):
            est = p.find("state")
            if est is None or est.get("state") != "open":
                continue
            s = p.find("service")
            puertos.append({
                "puerto": int(p.get("portid")),
                "proto": p.get("protocol"),
                "servicio": s.get("name") if s is not None else "",
                "producto": " ".join(filter(None, [s.get("product"), s.get("version")])) if s is not None else "",
            })

        os_m = h.find("os/osmatch")
        so = os_m.get("name") if os_m is not None else ""
        saltos = [(int(x.get("ttl")), x.get("ipaddr")) for x in h.findall("trace/hop")]
        saltos.sort()

        hosts[ip] = {
            "ip": ip, "nombre": nombre, "mac": mac.get("addr") if mac is not None else "",
            "fabricante": mac.get("vendor", "") if mac is not None else "",
            "so": so, "puertos": puertos, "saltos": [ip_ for _, ip_ in saltos],
        }
        cadena = [origen] + [x for _, x in saltos if x != ip] + [ip]
        for a, b in zip(cadena, cadena[1:]):
            aristas.add((a, b))
            hosts.setdefault(b, None)

    # routers intermedios que no respondieron como host
    for ip in list(hosts):
        if hosts[ip] is None:
            hosts[ip] = {"ip": ip, "nombre": None, "mac": "", "fabricante": "", "so": "",
                         "puertos": [], "saltos": [], "intermedio": True}

    # sin traceroute: todo cuelga del scanner
    if not aristas:
        aristas = {(origen, ip) for ip in hosts}
    conectados = {b for _, b in aristas}
    for ip in hosts:
        if ip not in conectados:
            aristas.add((origen, ip))

    hosts[origen] = {"ip": origen, "nombre": "Tu equipo", "mac": "", "fabricante": "", "so": "",
                     "puertos": [], "saltos": [], "origen": True}
    return hosts, sorted(aristas)
