from functools import wraps
from flask import session, redirect, url_for, flash

def login_required(view):
    @wraps(view)
    def wrapped_view(*args, **kwargs):
        if 'user_id' not in session:
            flash('Silakan login terlebih dahulu.', 'danger')
            return redirect(url_for('auth.login'))
        return view(*args, **kwargs)
    return wrapped_view

def role_required(*roles):
    def decorator(view):
        @wraps(view)
        def wrapped_view(*args, **kwargs):
            if 'user_id' not in session:
                flash('Silakan login terlebih dahulu.', 'danger')
                return redirect(url_for('auth.login'))

            if session.get('role') not in roles:
                flash('Anda tidak memiliki akses ke halaman tersebut.', 'danger')
                return redirect(url_for('main.dashboard'))

            return view(*args, **kwargs)
        return wrapped_view
    return decorator