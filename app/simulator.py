from .db import one, all, exec
from datetime import datetime


DEMO_ROUTER_ID = 15


def get_demo_router():
    return one(
        """
        SELECT *
        FROM routers
        WHERE id = %s
        """,
        (DEMO_ROUTER_ID,)
    )


def normal():
    router = get_demo_router()

    if not router:
        return False, "MikroTik CCR1016 tidak ditemukan."

    exec(
        """
        UPDATE routers
        SET status = 'online',
            last_seen = NOW(),
            last_error = NULL
        WHERE id = %s
        """,
        (DEMO_ROUTER_ID,)
    )

    exec(
        """
        UPDATE interfaces
        SET running = 1,
            disabled = 0
        WHERE router_id = %s
        """,
        (DEMO_ROUTER_ID,)
    )

    exec(
        """
        INSERT INTO metrics
        (router_id, cpu_load, total_memory, free_memory, uptime, version)
        VALUES (%s, %s, %s, %s, %s, %s)
        """,
        (
            DEMO_ROUTER_ID,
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
        (DEMO_ROUTER_ID,)
    )

    return True, "MikroTik CCR1016 kembali ke kondisi normal."


def router_offline():
    router = get_demo_router()

    if not router:
        return False, "MikroTik CCR1016 tidak ditemukan."

    exec(
        """
        UPDATE routers
        SET status = 'offline',
            last_error = 'Simulasi: router tidak dapat dihubungi'
        WHERE id = %s
        """,
        (DEMO_ROUTER_ID,)
    )

    exec(
        """
        UPDATE interfaces
        SET running = 0
        WHERE router_id = %s
        """,
        (DEMO_ROUTER_ID,)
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
        (DEMO_ROUTER_ID,)
    )

    if not incident:
        exec(
            """
            INSERT INTO incidents
            (router_id, type, severity, message, status)
            VALUES (%s, %s, %s, %s, 'open')
            """,
            (
                DEMO_ROUTER_ID,
                "ROUTER_OFFLINE",
                "critical",
                "MikroTik CCR1016 tidak dapat dihubungi."
            )
        )

    return True, "Simulasi router offline berhasil."

def router_online():
    router = get_demo_router()

    if not router:
        return False, "Router MikroTik CCR1016 tidak ditemukan."

    was_offline = router["status"] == "offline"

    exec("""
        UPDATE routers
        SET status = 'online',
            last_seen = NOW(),
            last_error = NULL
        WHERE id = %s
    """, (DEMO_ROUTER_ID,))

    exec("""
        UPDATE interfaces
        SET running = 1,
            disabled = 0
        WHERE router_id = %s
    """, (DEMO_ROUTER_ID,))

    exec("""
        UPDATE incidents
        SET status = 'resolved',
            resolved_at = NOW()
        WHERE router_id = %s
          AND type = 'ROUTER_OFFLINE'
          AND status = 'open'
    """, (DEMO_ROUTER_ID,))

    if was_offline:
        exec("""
            INSERT INTO incidents
            (router_id, type, severity, message, status)
            VALUES (%s, %s, %s, %s, 'resolved')
        """, (
            DEMO_ROUTER_ID,
            "ROUTER_ONLINE",
            "info",
            "MikroTik CCR1016 kembali online dan dapat dihubungi."
        ))

    return True, "Router MikroTik CCR1016 kembali online."


def interface_down():
    router = get_demo_router()

    if not router:
        return False, "MikroTik CCR1016 tidak ditemukan."

    exec(
        """
        UPDATE routers
        SET status = 'online',
            last_seen = NOW()
        WHERE id = %s
        """,
        (DEMO_ROUTER_ID,)
    )

    exec(
        """
        UPDATE interfaces
        SET running = 0
        WHERE router_id = %s
          AND interface_name = 'ether1'
        """,
        (DEMO_ROUTER_ID,)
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
        (DEMO_ROUTER_ID,)
    )

    if not incident:
        exec(
            """
            INSERT INTO incidents
            (router_id, type, severity, message, status)
            VALUES (%s, %s, %s, %s, 'warning')
            """,
            (
                DEMO_ROUTER_ID,
                "INTERFACE_DOWN",
                "warning",
                "Interface ether1 pada MikroTik CCR1016 mengalami gangguan."
            )
        )

    return True, "Simulasi interface ether1 down berhasil."


def cpu_high():
    router = get_demo_router()

    if not router:
        return False, "MikroTik CCR1016 tidak ditemukan."

    exec(
        """
        UPDATE routers
        SET status = 'online',
            last_seen = NOW(),
            last_error = NULL
        WHERE id = %s
        """,
        (DEMO_ROUTER_ID,)
    )

    exec(
        """
        INSERT INTO metrics
        (router_id, cpu_load, total_memory, free_memory, uptime, version)
        VALUES (%s, %s, %s, %s, %s, %s)
        """,
        (
            DEMO_ROUTER_ID,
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
        (DEMO_ROUTER_ID,)
    )

    if not incident:
        exec(
            """
            INSERT INTO incidents
            (router_id, type, severity, message, status)
            VALUES (%s, %s, %s, %s, 'critical')
            """,
            (
                DEMO_ROUTER_ID,
                "CPU_HIGH",
                "critical",
                "CPU MikroTik CCR1016 mencapai 95%."
            )
        )

    return True, "Simulasi CPU tinggi berhasil."
