import os
import requests

def send_whatsapp(message):
    token = os.getenv("FONNTE_TOKEN", "").strip()
    target = os.getenv("WHATSAPP_NUMBER", "").strip()

    if not token:
        return False, "FONNTE_TOKEN belum diisi"

    if not target:
        return False, "WHATSAPP_NUMBER belum diisi"

    try:
        response = requests.post(
            "https://api.fonnte.com/send",
            headers={
                "Authorization": token
            },
            data={
                "target": target,
                "message": message
            },
            timeout=15
        )

        response.raise_for_status()
        result = response.json()

        if result.get("status") is True:
            return True, result

        return False, result

    except Exception as e:
        return False, str(e)