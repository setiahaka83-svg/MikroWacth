from flask import Blueprint, render_template, request, redirect, url_for, flash, session
from werkzeug.security import check_password_hash
from .db import one

auth = Blueprint('auth', __name__)


@auth.route('/login', methods=['GET', 'POST'])
def login():
    if session.get('user_id'):
        return redirect(url_for('main.dashboard'))

    if request.method == 'POST':
        username = request.form.get('username', '').strip()
        password = request.form.get('password', '')

        if not username or not password:
            flash('Username dan password wajib diisi.', 'danger')
            return render_template('login.html')

        user = one(
            'SELECT * FROM users WHERE username=%s AND active=1',
            (username,)
        )

        if not user or not check_password_hash(
            user['password_hash'],
            password
        ):
            flash('Username atau password salah.', 'danger')
            return render_template('login.html')

        session.clear()
        session['user_id'] = user['id']
        session['username'] = user['username']
        session['full_name'] = user['full_name']
        session['role'] = user['role']

        flash('Login berhasil. Selamat datang!', 'success')
        return redirect(url_for('main.dashboard'))

    return render_template('login.html')


@auth.route('/logout')
def logout():
    session.clear()
    flash('Anda telah logout.', 'success')
    return redirect(url_for('auth.login'))