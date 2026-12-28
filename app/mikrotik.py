import os
import requests
import urllib3
from .security import dec

urllib3.disable_warnings()

class Client:
    def __init__(self, r, timeout=5):
        self.r = r
        self.timeout = timeout

        host = r["host"]
        port = int(r["port"])

        self.base = f"http://{host}:{port}"

        self.auth = (
            r["username"],
            dec(r["password_enc"])
        )

        self.verify = os.getenv(
            "MIKROTIK_VERIFY_SSL",
            "0"
        ).lower() in ("1", "true", "yes")

    def get(self, path):
        url = self.base + "/" + path.lstrip("/")

        response = requests.get(
            url,
            auth=self.auth,
            timeout=self.timeout,
            verify=self.verify
        )

        response.raise_for_status()
        return response.json()

    def resource(self):
        return self.get("rest/system/resource")

    def interfaces(self):
        return self.get("rest/interface")
