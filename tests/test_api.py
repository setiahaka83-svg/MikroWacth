import unittest
import os
from unittest.mock import patch

from werkzeug.security import generate_password_hash

from app import create_app


class ApiTests(unittest.TestCase):
    def setUp(self):
        self.app = create_app()
        self.app.config.update(
            TESTING=True,
            SECRET_KEY="test-secret-key",
            API_ALLOWED_ORIGINS={"https://setiahaka83-svg.github.io"},
        )
        self.client = self.app.test_client()

    def test_project_github_pages_origin_is_allowed_by_default(self):
        with patch.dict(os.environ, {}, clear=True):
            app = create_app()
        self.assertIn(
            "https://setiahaka83-svg.github.io",
            app.config["API_ALLOWED_ORIGINS"],
        )

    def test_protected_route_requires_bearer_token(self):
        response = self.client.get("/api/v1/routers")
        self.assertEqual(response.status_code, 401)
        self.assertEqual(response.get_json()["error"], "Login diperlukan.")

    def test_login_token_can_be_used_to_read_current_user(self):
        user = {
            "id": 7,
            "username": "admin",
            "full_name": "Admin",
            "role": "admin",
            "password_hash": generate_password_hash("correct horse battery"),
        }
        with patch("app.api.one", return_value=user):
            response = self.client.post(
                "/api/v1/auth/login",
                json={"username": "admin", "password": "correct horse battery"},
            )
        self.assertEqual(response.status_code, 200)
        token = response.get_json()["access_token"]

        with patch("app.api.one", return_value=user):
            current_user = self.client.get(
                "/api/v1/auth/me",
                headers={"Authorization": f"Bearer {token}"},
            )
        self.assertEqual(current_user.status_code, 200)
        self.assertEqual(current_user.get_json()["user"]["role"], "admin")

    def test_viewer_cannot_create_router(self):
        viewer = {
            "id": 8,
            "username": "viewer",
            "full_name": "Viewer",
            "role": "viewer",
            "password_hash": generate_password_hash("correct horse battery"),
        }
        with patch("app.api.one", return_value=viewer):
            login = self.client.post(
                "/api/v1/auth/login",
                json={"username": "viewer", "password": "correct horse battery"},
            )
        token = login.get_json()["access_token"]

        with patch("app.api.one", return_value=viewer):
            response = self.client.post(
                "/api/v1/routers",
                json={
                    "name": "Router",
                    "host": "192.0.2.1",
                    "port": 443,
                    "username": "monitor",
                    "password": "router-secret",
                },
                headers={"Authorization": f"Bearer {token}"},
            )
        self.assertEqual(response.status_code, 403)

    def test_cors_allows_configured_origin_only(self):
        allowed = self.client.options(
            "/api/v1/routers",
            headers={"Origin": "https://setiahaka83-svg.github.io"},
        )
        denied = self.client.options(
            "/api/v1/routers",
            headers={"Origin": "https://attacker.example"},
        )
        self.assertEqual(
            allowed.headers.get("Access-Control-Allow-Origin"),
            "https://setiahaka83-svg.github.io",
        )
        self.assertIsNone(denied.headers.get("Access-Control-Allow-Origin"))


if __name__ == "__main__":
    unittest.main()
