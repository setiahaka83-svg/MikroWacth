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

    from .routes import bp
    from .login import auth

    app.register_blueprint(bp)
    app.register_blueprint(auth)

    return app
