import requests
from mysql.connector import Error as MySQLError
from .auth import login_required, role_required
from .simulator import normal, router_offline, router_online, interface_down, cpu_high
from flask import Blueprint, render_template, request, redirect, url_for, flash, jsonify, session
from datetime import datetime
from werkzeug.security import check_password_hash, generate_password_hash

from .db import ok, all, one, exec
from .security import enc
from .mikrotik import Client
from .auth import login_required, role_required
from flask import Blueprint,render_template,request,redirect,url_for,flash,jsonify
from datetime import datetime
from .db import ok,all,one,exec
from .security import enc
from .mikrotik import Client
from .whatsapp import send_whatsapp
bp=Blueprint('main',__name__)
from flask import Blueprint
from flask import session
@bp.app_context_processor
def inject():return {'db_ok':ok()}
@bp.get('/')
@login_required
def dashboard():
 if not ok(): return render_template('dashboard.html',routers=[],stats={'total':0,'online':0,'offline':0,'incidents':0},metrics=[],db_error=True)
 rs=all('SELECT * FROM routers ORDER BY name'); s={'total':len(rs),'online':sum(r['status']=='online' for r in rs),'offline':sum(r['status']=='offline' for r in rs),'incidents':(one("SELECT COUNT(*) c FROM incidents WHERE status='open'") or {'c':0})['c']}; rid=request.args.get('router_id',type=int) or (rs[0]['id'] if rs else None); ms=all('SELECT cpu_load,collected_at FROM metrics WHERE router_id=%s ORDER BY collected_at DESC LIMIT 30',(rid,)) if rid else []; return render_template('dashboard.html',routers=rs,stats=s,metrics=list(reversed(ms)),selected=rid,db_error=False)
@bp.route('/routers',methods=['GET','POST'])
@login_required
def routers():
 if request.method=='POST':
  try:
   exec('INSERT INTO routers(name,host,port,username,password_enc) VALUES(%s,%s,%s,%s,%s)',(request.form['name'],request.form['host'],int(request.form.get('port',443)),request.form['username'],enc(request.form['password']))); flash('Router berhasil ditambahkan.','success')
  except Exception as e:flash('Gagal menambah router: '+str(e),'danger')
  return redirect(url_for('main.routers'))
 return render_template('routers.html',routers=all('SELECT * FROM routers ORDER BY name') if ok() else [])
@bp.post('/routers/<int:i>/test')
@role_required('admin')
def test(i):
 r=one('SELECT * FROM routers WHERE id=%s',(i,))
 try: Client(r).resource(); exec("UPDATE routers SET status='online',last_seen=%s,last_error=NULL WHERE id=%s",(datetime.now(),i)); flash('Koneksi MikroTik berhasil.','success')
 except Exception as e: exec("UPDATE routers SET status='offline',last_error=%s WHERE id=%s",(str(e)[:500],i)); flash('Koneksi gagal: '+str(e),'danger')
 return redirect(url_for('main.routers'))
@bp.post('/routers/<int:i>/delete')
@role_required('admin')
def delete(i):
 exec('DELETE FROM routers WHERE id=%s',(i,)); flash('Router dihapus.','success'); return redirect(url_for('main.routers'))
@bp.get('/interfaces')
@login_required
def interfaces():
 rs=all('SELECT id,name FROM routers ORDER BY name') if ok() else []
 rid=request.args.get('router_id',type=int) or (rs[0]['id'] if rs else None)

 if rid and ok():
  router=one('SELECT * FROM routers WHERE id=%s',(rid,))
  if router:
   try:
    remote_interfaces=Client(router).interfaces()
    if not isinstance(remote_interfaces,list):
     raise ValueError('Respons interface dari MikroTik bukan berupa daftar.')

    for interface in remote_interfaces:
     if not isinstance(interface,dict) or not interface.get('name'):
      raise ValueError('Data interface dari MikroTik tidak memiliki nama yang valid.')

     running=str(interface.get('running','false')).lower() in ('true','1','yes')
     disabled=str(interface.get('disabled','false')).lower() in ('true','1','yes')
     rx_bytes=int(interface.get('rx-byte') or 0)
     tx_bytes=int(interface.get('tx-byte') or 0)

     exec(
      """INSERT INTO interfaces
         (router_id,interface_name,running,disabled,rx_bytes,tx_bytes,mac_address)
         VALUES(%s,%s,%s,%s,%s,%s,%s)
         ON DUPLICATE KEY UPDATE
         running=VALUES(running),disabled=VALUES(disabled),
         rx_bytes=VALUES(rx_bytes),tx_bytes=VALUES(tx_bytes),
         mac_address=VALUES(mac_address)""",
      (rid,interface['name'],running,disabled,rx_bytes,tx_bytes,interface.get('mac-address'))
     )

    flash(f'{len(remote_interfaces)} interface berhasil dimuat dari MikroTik.','success')
   except (requests.RequestException, ValueError, TypeError, MySQLError) as e:
    flash('Gagal memuat data interface: '+str(e),'danger')

 rows=all('SELECT * FROM interfaces WHERE router_id=%s ORDER BY interface_name',(rid,)) if rid and ok() else []
 return render_template('interfaces.html',routers=rs,rows=rows,selected=rid)
@bp.get('/incidents')
@login_required
def incidents():
 rows=all('SELECT i.*,r.name router_name FROM incidents i JOIN routers r ON r.id=i.router_id ORDER BY i.started_at DESC') if ok() else []; return render_template('incidents.html',incidents=rows)
@bp.post('/incidents/<int:i>/resolve')
@role_required('admin')
def resolve(i):
    exec(
        "UPDATE incidents SET status='resolved',resolved_at=%s WHERE id=%s",
        (datetime.now(), i)
    )
    return redirect(url_for('main.incidents'))


@bp.get('/api/health')
def health():
    return jsonify(ok=ok())


@bp.post('/whatsapp/test')
@login_required
def whatsapp_test():
    incidents = all("""
        SELECT
            i.type,
            i.severity,
            i.message,
            i.started_at,
            r.name AS router_name,
            r.host
        FROM incidents i
        JOIN routers r ON r.id = i.router_id
        WHERE i.status = 'open'
        ORDER BY i.started_at DESC
        LIMIT 10
    """)

    if not incidents:
        message = """ℹ️ MIKROWATCH - INFORMASI JARINGAN

Tidak ada gangguan jaringan MikroTik yang sedang aktif.

Status monitoring:
✅ Tidak ditemukan gangguan aktif."""

    else:
        lines = [
            "🚨 MIKROWATCH - GANGGUAN JARINGAN",
            "",
            f"Terdapat {len(incidents)} gangguan aktif.",
            ""
        ]

        for no, incident in enumerate(incidents, 1):
            started = incident["started_at"]

            if started:
                started = started.strftime("%d-%m-%Y %H:%M")
            else:
                started = "-"

            lines.extend([
                f"━━ GANGGUAN {no} ━━",
                f"Router: {incident['router_name']}",
                f"IP: {incident['host']}",
                f"Jenis: {incident['type']}",
                f"Severity: {incident['severity'].upper()}",
                f"Pesan: {incident['message']}",
                f"Waktu: {started}",
                ""
            ])

        lines.extend([
            "Silakan lakukan pemeriksaan pada perangkat MikroTik.",
            "",
            "📡 MikroWatch - Network Monitoring"
        ])

        message = "\n".join(lines)

    ok_send, result = send_whatsapp(message)

    if ok_send:
        flash('Informasi gangguan berhasil dikirim ke WhatsApp.', 'success')
    else:
        flash(f'Gagal mengirim WhatsApp: {result}', 'danger')

    return redirect(url_for('main.dashboard'))

@bp.get('/simulation')
@login_required
def simulation():
    return render_template('simulation.html')


@bp.post('/simulation/normal')
@login_required
def simulation_normal():
    success, message = normal()
    flash(message, 'success' if success else 'danger')
    return redirect(url_for('main.simulation'))


@bp.post('/simulation/router-offline')
@login_required
def simulation_router_offline():
    success, message = router_offline()

    if success:
        sent, result = notify_router_offline(15)

        if sent:
            flash(
                'Router offline berhasil disimulasikan dan notifikasi WhatsApp terkirim.',
                'success'
            )
        else:
            flash(
                f'Router offline berhasil disimulasikan, tetapi WhatsApp gagal: {result}',
                'warning'
            )
    else:
        flash(message, 'danger')

    return redirect(url_for('main.simulation'))

def notify_router_offline(router_id):
    router = one("""
        SELECT name, host
        FROM routers
        WHERE id = %s
    """, (router_id,))

    if not router:
        return False, "Router tidak ditemukan."

    message = f"""MIKROWATCH - ROUTER OFFLINE

Router: {router['name']}
IP: {router['host']}
Status: OFFLINE
Jenis: ROUTER_OFFLINE
Severity: CRITICAL

Router tidak dapat dihubungi.
Silakan lakukan pemeriksaan pada perangkat MikroTik.

MikroWatch - Network Monitoring"""

    return send_whatsapp(message)

@bp.post('/simulation/router-online')
@login_required
def simulation_router_online():
    success, message = router_online()

    if success:
        sent, result = notify_router_online(15)

        if sent:
            flash(
                'Router kembali online dan notifikasi WhatsApp pemulihan terkirim.',
                'success'
            )
        else:
            flash(
                f'Router online berhasil, tetapi WhatsApp gagal: {result}',
                'warning'
            )
    else:
        flash(message, 'danger')

    return redirect(url_for('main.simulation'))

def notify_router_online(router_id):
    router = one("""
        SELECT name, host
        FROM routers
        WHERE id = %s
    """, (router_id,))

    if not router:
        return False, "Router tidak ditemukan."

    message = f"""MIKROWATCH - ROUTER ONLINE

Router: {router['name']}
IP: {router['host']}
Status: ONLINE
Jenis: ROUTER_ONLINE
Severity: INFO

Router kembali dapat dihubungi dan kondisi monitoring telah pulih.

MikroWatch - Network Monitoring"""

    return send_whatsapp(message)

@bp.post('/simulation/interface-down')
@login_required
def simulation_interface_down():
    success, message = interface_down()
    flash(message, 'success' if success else 'danger')
    return redirect(url_for('main.simulation'))


@bp.post('/simulation/cpu-high')
@login_required
def simulation_cpu_high():
    success, message = cpu_high()
    flash(message, 'success' if success else 'danger')
    return redirect(url_for('main.simulation'))
