import os
from flask import Flask
from dotenv import load_dotenv

load_dotenv()

def create_app():
    app = Flask(__name__)

    app.config['SECRET_KEY'] = os.getenv('FLASK_SECRET_KEY', 'change-me')
    app.config['CPU_THRESHOLD'] = float(os.getenv('CPU_THRESHOLD', '80'))
    app.config['POLL_INTERVAL'] = int(os.getenv('POLL_INTERVAL', '30'))
    app.config['REQUEST_TIMEOUT'] = float(os.getenv('REQUEST_TIMEOUT', '5'))
    app.config['API_TOKEN_TTL_SECONDS'] = int(
        os.getenv('API_TOKEN_TTL_SECONDS', '28800')
    )
    allowed_origins = os.getenv('ALLOWED_ORIGINS')
    if allowed_origins is None:
        allowed_origins = 'https://setiahaka83-svg.github.io'
    app.config['API_ALLOWED_ORIGINS'] = {
        origin.strip()
        for origin in allowed_origins.split(',')
        if origin.strip()
    }

    from .routes import bp
    from .login import auth
    from .api import bp as api

    app.register_blueprint(bp)
    app.register_blueprint(auth)
    app.register_blueprint(api)

    @app.cli.command('create-admin')
    def create_admin():
        """Create an administrator account interactively."""
        import click
        from werkzeug.security import generate_password_hash
        from .db import exec, one

        username = click.prompt('Username').strip()
        if not username:
            raise click.ClickException('Username tidak boleh kosong.')
        if one('SELECT id FROM users WHERE username=%s', (username,)):
            raise click.ClickException('Username sudah digunakan.')

        full_name = click.prompt('Nama lengkap')
        password = click.prompt(
            'Password',
            hide_input=True,
            confirmation_prompt=True,
        )
        if len(password) < 12:
            raise click.ClickException('Password harus minimal 12 karakter.')

        exec(
            'INSERT INTO users(username,password_hash,full_name,role,active) '
            'VALUES(%s,%s,%s,%s,1)',
            (username, generate_password_hash(password), full_name, 'admin'),
        )
        click.echo('Akun admin berhasil dibuat.')

    return app
