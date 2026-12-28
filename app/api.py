from datetime import datetime
from functools import wraps

import requests
from flask import Blueprint, current_app, g, jsonify, request
from itsdangerous import BadSignature, SignatureExpired, URLSafeTimedSerializer
from mysql.connector import Error as MySQLError
from werkzeug.security import check_password_hash

from .db import all, exec, ok, one
from .mikrotik import Client
from .security import enc
from .simulator import cpu_high, interface_down, normal, router_offline, router_online
from .whatsapp import send_whatsapp

bp = Blueprint("api", __name__, url_prefix="/api/v1")
SIMULATIONS = {
    "normal": normal,
    "router-offline": router_offline,
    "router-online": router_online,
    "interface-down": interface_down,
    "cpu-high": cpu_high,
}


def _serializer():
    return URLSafeTimedSerializer(
        current_app.config["SECRET_KEY"],
        salt="mikrowatch-api-token-v1",
    )


def _error(message, status):
    return jsonify(error=message), status


def _user_payload(user):
    return {
        "id": user["id"],
        "username": user["username"],
        "full_name": user["full_name"],
        "role": user["role"],
    }


def _require_user(view):
    @wraps(view)
    def wrapped(*args, **kwargs):
        authorization = request.headers.get("Authorization", "")
        scheme, _, token = authorization.partition(" ")
        if scheme.lower() != "bearer" or not token:
            return _error("Login diperlukan.", 401)

        try:
            claims = _serializer().loads(
                token,
                max_age=current_app.config["API_TOKEN_TTL_SECONDS"],
            )
        except SignatureExpired:
            return _error("Sesi login telah berakhir. Silakan login kembali.", 401)
        except BadSignature:
            return _error("Token login tidak valid.", 401)

        user_id = claims.get("sub") if isinstance(claims, dict) else None
        if not user_id:
            return _error("Token login tidak valid.", 401)

        user = one(
            "SELECT id, username, full_name, role FROM users "
            "WHERE id=%s AND active=1",
            (user_id,),
        )
        if not user:
            return _error("Akun tidak aktif atau tidak ditemukan.", 401)

        g.api_user = user
        return view(*args, **kwargs)

    return wrapped


def _require_admin(view):
    @wraps(view)
    @_require_user
    def wrapped(*args, **kwargs):
        if g.api_user["role"] != "admin":
            return _error("Akses hanya untuk admin.", 403)
        return view(*args, **kwargs)

    return wrapped


@bp.after_request
def add_cors_headers(response):
    origin = request.headers.get("Origin")
    allowed = current_app.config["API_ALLOWED_ORIGINS"]
    if origin and origin in allowed:
        response.headers["Access-Control-Allow-Origin"] = origin
        response.headers["Access-Control-Allow-Methods"] = "GET, POST, DELETE, OPTIONS"
        response.headers["Access-Control-Allow-Headers"] = "Authorization, Content-Type"
        response.headers["Access-Control-Max-Age"] = "600"
        response.headers.add("Vary", "Origin")
    return response


@bp.get("/health")
def health():
    return jsonify(ok=ok())


@bp.post("/auth/login")
def login():
    body = request.get_json(silent=True)
    if not isinstance(body, dict):
        return _error("Kirim username dan password sebagai JSON.", 400)

    username = str(body.get("username", "")).strip()
    password = body.get("password", "")
    if not username or not isinstance(password, str) or not password:
        return _error("Username dan password wajib diisi.", 400)

    user = one(
        "SELECT id, username, full_name, role, password_hash "
        "FROM users WHERE username=%s AND active=1",
        (username,),
    )
    if not user or not check_password_hash(user["password_hash"], password):
        return _error("Username atau password salah.", 401)

    token = _serializer().dumps({"sub": user["id"]})
    return jsonify(
        access_token=token,
        token_type="Bearer",
        expires_in=current_app.config["API_TOKEN_TTL_SECONDS"],
        user=_user_payload(user),
    )


@bp.get("/auth/me")
@_require_user
def me():
    return jsonify(user=_user_payload(g.api_user))


@bp.get("/dashboard")
@_require_user
def dashboard():
    if not ok():
        return _error("Database tidak dapat dihubungi.", 503)

    routers = all(
        "SELECT id, name, status FROM routers ORDER BY name"
    )
    selected = request.args.get("router_id", type=int)
    if not selected and routers:
        selected = routers[0]["id"]

    metrics = []
    if selected:
        metrics = all(
            "SELECT cpu_load, collected_at FROM metrics "
            "WHERE router_id=%s ORDER BY collected_at DESC LIMIT 30",
            (selected,),
        )
        metrics.reverse()

    counts = {
        "total": len(routers),
        "online": sum(row["status"] == "online" for row in routers),
        "offline": sum(row["status"] == "offline" for row in routers),
        "incidents": (one(
            "SELECT COUNT(*) AS count FROM incidents WHERE status='open'"
        ) or {"count": 0})["count"],
    }
    return jsonify(
        stats=counts,
        routers=routers,
        selected_router_id=selected,
        metrics=metrics,
    )


@bp.get("/routers")
@_require_user
def list_routers():
    routers = all(
        "SELECT id, name, host, port, status, last_seen, last_error "
        "FROM routers ORDER BY name"
    )
    return jsonify(routers=routers)


@bp.post("/routers")
@_require_admin
def create_router():
    body = request.get_json(silent=True)
    if not isinstance(body, dict):
        return _error("Data router harus dikirim sebagai JSON.", 400)

    name = str(body.get("name", "")).strip()
    host = str(body.get("host", "")).strip()
    username = str(body.get("username", "")).strip()
    password = body.get("password", "")
    try:
        port = int(body.get("port", 443))
    except (TypeError, ValueError):
        return _error("Port harus berupa angka.", 400)

    if not name or not host or not username or not isinstance(password, str) or not password:
        return _error("Nama, host, username, dan password wajib diisi.", 400)
    if not 1 <= port <= 65535:
        return _error("Port harus berada dalam rentang 1 sampai 65535.", 400)

    router_id = exec(
        "INSERT INTO routers(name,host,port,username,password_enc) "
        "VALUES(%s,%s,%s,%s,%s)",
        (name, host, port, username, enc(password)),
    )
    router = one(
        "SELECT id, name, host, port, status, last_seen, last_error "
        "FROM routers WHERE id=%s",
        (router_id,),
    )
    return jsonify(router=router), 201


@bp.post("/routers/<int:router_id>/test")
@_require_admin
def test_router(router_id):
    router = one("SELECT * FROM routers WHERE id=%s", (router_id,))
    if not router:
        return _error("Router tidak ditemukan.", 404)

    try:
        Client(router).resource()
    except (requests.RequestException, ValueError) as error:
        exec(
            "UPDATE routers SET status='offline',last_error=%s WHERE id=%s",
            (str(error)[:500], router_id),
        )
        return _error("Koneksi ke router gagal: " + str(error), 502)

    exec(
        "UPDATE routers SET status='online',last_seen=%s,last_error=NULL "
        "WHERE id=%s",
        (datetime.now(), router_id),
    )
    return jsonify(message="Koneksi MikroTik berhasil.", status="online")


@bp.delete("/routers/<int:router_id>")
@_require_admin
def delete_router(router_id):
    router = one("SELECT id FROM routers WHERE id=%s", (router_id,))
    if not router:
        return _error("Router tidak ditemukan.", 404)
    exec("DELETE FROM routers WHERE id=%s", (router_id,))
    return jsonify(message="Router berhasil dihapus.")


@bp.get("/interfaces")
@_require_user
def list_interfaces():
    routers = all("SELECT id, name FROM routers ORDER BY name")
    router_id = request.args.get("router_id", type=int)
    if not router_id and routers:
        router_id = routers[0]["id"]
    if not router_id:
        return jsonify(routers=routers, interfaces=[])

    router = one("SELECT * FROM routers WHERE id=%s", (router_id,))
    if not router:
        return _error("Router tidak ditemukan.", 404)

    try:
        remote_interfaces = Client(router).interfaces()
        if not isinstance(remote_interfaces, list):
            raise ValueError("Respons interface MikroTik bukan daftar.")

        for interface in remote_interfaces:
            if not isinstance(interface, dict) or not interface.get("name"):
                raise ValueError("Data interface tidak memiliki nama yang valid.")
            running = str(interface.get("running", "false")).lower() in (
                "true", "1", "yes"
            )
            disabled = str(interface.get("disabled", "false")).lower() in (
                "true", "1", "yes"
            )
            rx_bytes = int(interface.get("rx-byte") or 0)
            tx_bytes = int(interface.get("tx-byte") or 0)
            exec(
                """INSERT INTO interfaces
                   (router_id,interface_name,running,disabled,rx_bytes,tx_bytes,mac_address)
                   VALUES(%s,%s,%s,%s,%s,%s,%s)
                   ON DUPLICATE KEY UPDATE
                   running=VALUES(running),disabled=VALUES(disabled),
                   rx_bytes=VALUES(rx_bytes),tx_bytes=VALUES(tx_bytes),
                   mac_address=VALUES(mac_address)""",
                (
                    router_id,
                    interface["name"],
                    running,
                    disabled,
                    rx_bytes,
                    tx_bytes,
                    interface.get("mac-address"),
                ),
            )
    except (requests.RequestException, ValueError, TypeError, MySQLError) as error:
        return _error("Gagal memuat interface: " + str(error), 502)

    rows = all(
        "SELECT interface_name, running, disabled, rx_bytes, tx_bytes, "
        "mac_address, updated_at FROM interfaces "
        "WHERE router_id=%s ORDER BY interface_name",
        (router_id,),
    )
    return jsonify(routers=routers, selected_router_id=router_id, interfaces=rows)


@bp.get("/incidents")
@_require_user
def list_incidents():
    rows = all(
        """SELECT i.id, i.type, i.severity, i.message, i.status,
                  i.started_at, i.resolved_at, r.name AS router_name
           FROM incidents i JOIN routers r ON r.id=i.router_id
           ORDER BY i.started_at DESC"""
    )
    return jsonify(incidents=rows)


@bp.post("/incidents/<int:incident_id>/resolve")
@_require_admin
def resolve_incident(incident_id):
    incident = one(
        "SELECT id, status FROM incidents WHERE id=%s",
        (incident_id,),
    )
    if not incident:
        return _error("Gangguan tidak ditemukan.", 404)
    if incident["status"] == "open":
        exec(
            "UPDATE incidents SET status='resolved',resolved_at=%s WHERE id=%s",
            (datetime.now(), incident_id),
        )
    return jsonify(message="Gangguan ditandai selesai.")


@bp.post("/whatsapp/test")
@_require_user
def test_whatsapp():
    incidents = all(
        """SELECT i.type, i.severity, i.message, i.started_at,
                  r.name AS router_name, r.host
           FROM incidents i JOIN routers r ON r.id=i.router_id
           WHERE i.status='open'
           ORDER BY i.started_at DESC LIMIT 10"""
    )
    lines = ["MIKROWATCH - GANGGUAN JARINGAN", ""]
    if incidents:
        lines.append("Gangguan aktif:")
        for item in incidents:
            lines.append(
                f"{item['router_name']} ({item['host']}) - {item['type']} "
                f"[{item['severity']}]: {item['message']}"
            )
    else:
        lines.append("Tidak ada gangguan jaringan yang sedang aktif.")

    sent, result = send_whatsapp("\n".join(lines))
    if not sent:
        return _error("Gagal mengirim WhatsApp: " + str(result), 502)
    return jsonify(message="Informasi gangguan berhasil dikirim ke WhatsApp.")


def _notify_simulated_state(router_id, status):
    router = one(
        "SELECT name, host FROM routers WHERE id=%s",
        (router_id,),
    )
    if not router:
        return False, "Router tidak ditemukan."
    message = (
        f"MIKROWATCH - ROUTER {status.upper()}\n\n"
        f"Router: {router['name']}\nIP: {router['host']}\n"
        f"Status: {status.upper()}\n\n"
        "MikroWatch - Network Monitoring"
    )
    return send_whatsapp(message)


@bp.post("/simulation/<action>")
@_require_user
def run_simulation(action):
    simulate = SIMULATIONS.get(action)
    if not simulate:
        return _error("Jenis simulasi tidak dikenal.", 404)

    body = request.get_json(silent=True)
    if not isinstance(body, dict):
        return _error("Data simulasi harus dikirim sebagai JSON.", 400)
    try:
        router_id = int(body.get("router_id", 15))
    except (TypeError, ValueError):
        return _error("router_id harus berupa angka.", 400)
    if router_id < 1:
        return _error("router_id tidak valid.", 400)

    success, message = simulate(router_id)
    if not success:
        return _error(message, 404)

    notification = None
    if action in ("router-offline", "router-online"):
        sent, result = _notify_simulated_state(
            router_id,
            action[len("router-"):],
        )
        notification = {
            "sent": sent,
            "message": "Terkirim" if sent else str(result),
        }
    return jsonify(message=message, notification=notification)
