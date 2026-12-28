from .db import one, all, exec
from datetime import datetime


DEMO_ROUTER_ID = 15


def get_demo_router(router_id=DEMO_ROUTER_ID):
    return one(
        """
        SELECT *
        FROM routers
        WHERE id = %s
        """,
        (router_id,)
    )


def normal(router_id=DEMO_ROUTER_ID):
    router = get_demo_router(router_id)

    if not router:
        return False, "Router tidak ditemukan."

    exec(
        """
        UPDATE routers
        SET status = 'online',
            last_seen = NOW(),
            last_error = NULL
        WHERE id = %s
        """,
        (router_id,)
    )

    exec(
        """
        UPDATE interfaces
        SET running = 1,
            disabled = 0
        WHERE router_id = %s
        """,
        (router_id,)
    )

    exec(
        """
        INSERT INTO metrics
        (router_id, cpu_load, total_memory, free_memory, uptime, version)
        VALUES (%s, %s, %s, %s, %s, %s)
        """,
        (
            router_id,
            25,
            2147483648,
            1610612736,
            "5d 12:30:00",
            "7.24.2"
        )
    )

    exec(
        """
        UPDATE incidents
        SET status = 'resolved',
            resolved_at = NOW()
        WHERE router_id = %s
          AND status = 'open'
        """,
        (router_id,)
    )

    return True, f"Router {router['name']} kembali ke kondisi normal."


def router_offline(router_id=DEMO_ROUTER_ID):
    router = get_demo_router(router_id)

    if not router:
        return False, "Router tidak ditemukan."

    exec(
        """
        UPDATE routers
        SET status = 'offline',
            last_error = 'Simulasi: router tidak dapat dihubungi'
        WHERE id = %s
        """,
        (router_id,)
    )

    exec(
        """
        UPDATE interfaces
        SET running = 0
        WHERE router_id = %s
        """,
        (router_id,)
    )

    incident = one(
        """
        SELECT id
        FROM incidents
        WHERE router_id = %s
          AND type = 'ROUTER_OFFLINE'
          AND status = 'open'
        LIMIT 1
        """,
        (router_id,)
    )

    if not incident:
        exec(
            """
            INSERT INTO incidents
            (router_id, type, severity, message, status)
            VALUES (%s, %s, %s, %s, 'open')
            """,
            (
                router_id,
                "ROUTER_OFFLINE",
                "critical",
                f"Router {router['name']} tidak dapat dihubungi."
            )
        )

    return True, f"Simulasi router {router['name']} offline berhasil."

def router_online(router_id=DEMO_ROUTER_ID):
    router = get_demo_router(router_id)

    if not router:
        return False, "Router tidak ditemukan."

    was_offline = router["status"] == "offline"

    exec("""
        UPDATE routers
        SET status = 'online',
            last_seen = NOW(),
            last_error = NULL
        WHERE id = %s
    """, (router_id,))

    exec("""
        UPDATE interfaces
        SET running = 1,
            disabled = 0
        WHERE router_id = %s
    """, (router_id,))

    exec("""
        UPDATE incidents
        SET status = 'resolved',
            resolved_at = NOW()
        WHERE router_id = %s
          AND type = 'ROUTER_OFFLINE'
          AND status = 'open'
    """, (router_id,))

    if was_offline:
        exec("""
            INSERT INTO incidents
            (router_id, type, severity, message, status)
            VALUES (%s, %s, %s, %s, 'resolved')
        """, (
            router_id,
            "ROUTER_ONLINE",
            "info",
            f"Router {router['name']} kembali online dan dapat dihubungi."
        ))

    return True, f"Router {router['name']} kembali online."


def interface_down(router_id=DEMO_ROUTER_ID):
    router = get_demo_router(router_id)

    if not router:
        return False, "Router tidak ditemukan."

    exec(
        """
        UPDATE routers
        SET status = 'online',
            last_seen = NOW()
        WHERE id = %s
        """,
        (router_id,)
    )

    exec(
        """
        UPDATE interfaces
        SET running = 0
        WHERE router_id = %s
          AND interface_name = 'ether1'
        """,
        (router_id,)
    )

    incident = one(
        """
        SELECT id
        FROM incidents
        WHERE router_id = %s
          AND type = 'INTERFACE_DOWN'
          AND status = 'open'
        LIMIT 1
        """,
        (router_id,)
    )

    if not incident:
        exec(
            """
            INSERT INTO incidents
            (router_id, type, severity, message, status)
            VALUES (%s, %s, %s, %s, 'warning')
            """,
            (
                router_id,
                "INTERFACE_DOWN",
                "warning",
                f"Interface ether1 pada router {router['name']} mengalami gangguan."
            )
        )

    return True, f"Simulasi interface ether1 pada {router['name']} down berhasil."


def cpu_high(router_id=DEMO_ROUTER_ID):
    router = get_demo_router(router_id)

    if not router:
        return False, "Router tidak ditemukan."

    exec(
        """
        UPDATE routers
        SET status = 'online',
            last_seen = NOW(),
            last_error = NULL
        WHERE id = %s
        """,
        (router_id,)
    )

    exec(
        """
        INSERT INTO metrics
        (router_id, cpu_load, total_memory, free_memory, uptime, version)
        VALUES (%s, %s, %s, %s, %s, %s)
        """,
        (
            router_id,
            95,
            2147483648,
            1610612736,
            "5d 12:35:00",
            "7.24.2"
        )
    )

    incident = one(
        """
        SELECT id
        FROM incidents
        WHERE router_id = %s
          AND type = 'CPU_HIGH'
          AND status = 'open'
        LIMIT 1
        """,
        (router_id,)
    )

    if not incident:
        exec(
            """
            INSERT INTO incidents
            (router_id, type, severity, message, status)
            VALUES (%s, %s, %s, %s, 'critical')
            """,
            (
                router_id,
                "CPU_HIGH",
                "critical",
                f"CPU router {router['name']} mencapai 95%."
            )
        )

    return True, f"Simulasi CPU tinggi pada {router['name']} berhasil."
