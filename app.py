import os
import re
import shutil
import subprocess
import threading
import uuid

from pathlib import Path

from dotenv import load_dotenv
from flask import Flask, jsonify, request, send_from_directory

load_dotenv()                                                    # .env junto al proyecto (modo desarrollo)
load_dotenv(Path.home() / ".config" / "nmaptopo" / ".env")     # configuración de la versión instalada
import asistente
import riesgo
import topologia

app = Flask(__name__, static_folder="static", static_url_path="/static")
app.config["MAX_CONTENT_LENGTH"] = 20 * 1024 * 1024
ESCANEOS = {}

PERFILES = {
    "rapido": ["-T4", "-F", "--traceroute"],
    "servicios": ["-T4", "-sV", "--top-ports", "200", "--traceroute"],
    "completo": ["-T4", "-sV", "-O", "--traceroute"],   # -O pide root
}
OBJETIVO_OK = re.compile(r"^[A-Za-z0-9.:/_-]{1,64}$")


def construir(xml_texto):
    hosts, aristas = topologia.parsear(xml_texto)
    r, g = riesgo.analizar(hosts, aristas)
    return {"hosts": hosts, "aristas": aristas, "riesgo": r, "global": g}


def correr(id_, objetivo, perfil):
    e = ESCANEOS[id_]
    try:
        args = PERFILES[perfil]
        if os.geteuid() != 0:   # --traceroute y -O exigen root; sin root se omiten
            args = [a for a in args if a not in ("--traceroute", "-O")]
            e["aviso"] = "Sin root: se omitió traceroute y detección de SO (la topología queda plana)."
        p = subprocess.run(["nmap", *args, "-oX", "-", objetivo],
                           capture_output=True, text=True, timeout=1800)
        if not p.stdout.strip():
            raise RuntimeError(p.stderr.strip() or "nmap no devolvió datos")
        e["datos"] = construir(p.stdout)
        if len(e["datos"]["hosts"]) <= 1:
            raise RuntimeError("Ningún host respondió. Prueba otro objetivo (o -Pn).")
        e["estado"] = "listo"
    except Exception as ex:
        e["estado"], e["error"] = "error", str(ex)


@app.get("/")
def index():
    return send_from_directory("static", "index.html")


@app.get("/editor")
def editor():
    return send_from_directory("static", "editor.html")


@app.post("/api/scan")
def scan():
    d = request.get_json(force=True)
    objetivo, perfil = (d.get("objetivo") or "").strip(), d.get("perfil", "rapido")
    if not OBJETIVO_OK.match(objetivo) or objetivo.startswith("-"):
        return jsonify(error="Objetivo inválido (usa IP, rango CIDR o dominio)"), 400
    if perfil not in PERFILES:
        return jsonify(error="Perfil inválido"), 400
    if not shutil.which("nmap"):
        return jsonify(error="nmap no está instalado"), 500
    id_ = uuid.uuid4().hex[:8]
    ESCANEOS[id_] = {"estado": "corriendo", "objetivo": objetivo}
    threading.Thread(target=correr, args=(id_, objetivo, perfil), daemon=True).start()
    return jsonify(id=id_)


@app.post("/api/upload")
def upload():
    f = request.files.get("xml")
    if not f:
        return jsonify(error="Falta el archivo XML"), 400
    try:
        datos = construir(f.read().decode("utf-8", "replace"))
    except Exception as ex:
        return jsonify(error=f"XML no válido: {ex}"), 400
    id_ = uuid.uuid4().hex[:8]
    ESCANEOS[id_] = {"estado": "listo", "objetivo": f.filename, "datos": datos}
    return jsonify(id=id_)


@app.get("/api/scan/<id_>")
def estado(id_):
    e = ESCANEOS.get(id_)
    if not e:
        return jsonify(error="No existe"), 404
    return jsonify(estado=e["estado"], error=e.get("error"), objetivo=e["objetivo"], aviso=e.get("aviso"), datos=e.get("datos"))


@app.post("/api/asistente")
def asistente_ep():
    d = request.get_json(force=True)
    e = ESCANEOS.get(d.get("id"))
    if not e or "datos" not in e:
        return jsonify(error="Primero haz un escaneo"), 400
    x = e["datos"]
    ctx = asistente.resumen(x["hosts"], x["riesgo"], x["global"])
    resp, err = asistente.preguntar(d.get("pregunta", ""), ctx, d.get("historial"), (x["hosts"], x["riesgo"], x["global"]))
    return (jsonify(error=err), 502) if err else jsonify(respuesta=resp)


@app.get("/api/asistente/estado")
def asistente_estado():
    return jsonify(configurado=True, modo=asistente.modo())


if __name__ == "__main__":
    app.run(host="127.0.0.1", port=int(os.getenv("NMAPTOPO_PORT", "5050")), debug=False)
