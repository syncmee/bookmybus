"""Provision a dedicated PostgreSQL login for notification aggregates."""

from psycopg import sql
from sqlalchemy.engine import make_url
from sqlalchemy.exc import ArgumentError


def reader_url(value):
    try:
        url = make_url(value)
    except (ArgumentError, ValueError):
        raise ValueError("Invalid metrics database URL") from None
    if (
        url.drivername != "postgresql+psycopg"
        or url.username != "bmb_metrics"
        or not url.password
        or not url.host
        or not url.database
        or url.query  # libpq options can override the user and destination
    ):
        raise ValueError("Invalid metrics database URL")
    return url


def provision_reader(engine, value):
    reader = reader_url(value)
    owner = engine.url
    if (
        owner.drivername != reader.drivername
        or owner.query
        or owner.username == reader.username
        or owner.host != reader.host
        or (owner.port or 5432) != (reader.port or 5432)
        or owner.database != reader.database
        or owner.password == reader.password
    ):
        raise ValueError("Metrics requires separate credentials on the same database")

    with engine.begin() as conn:
        conn.exec_driver_sql("SELECT pg_advisory_xact_lock(485702115)")
        # Never take over an unrelated or privileged cluster-wide role.
        role = conn.exec_driver_sql("""
            SELECT shobj_description(oid, 'pg_authid') = 'BookMyBus notification metrics'
                AND NOT (rolsuper OR rolcreatedb OR rolcreaterole OR rolreplication
                         OR rolbypassrls OR rolinherit)
                AND NOT EXISTS (SELECT FROM pg_auth_members WHERE member = r.oid)
            FROM pg_roles r WHERE rolname = 'bmb_metrics'
        """).first()
        if role is None:
            conn.exec_driver_sql("CREATE ROLE bmb_metrics LOGIN NOINHERIT")
            conn.exec_driver_sql(
                "COMMENT ON ROLE bmb_metrics IS 'BookMyBus notification metrics'"
            )
        elif not role[0]:
            raise ValueError("Unexpected metrics role")

        # PostgreSQL role DDL cannot bind password parameters. Generate the
        # verifier client-side so the cleartext never enters SQL or server logs.
        db = conn.connection.driver_connection
        verifier = db.pgconn.encrypt_password(
            reader.password.encode(), b"bmb_metrics", b"scram-sha-256"
        )
        db.execute(
            sql.SQL("ALTER ROLE bmb_metrics LOGIN PASSWORD {}").format(
                sql.Literal(verifier.decode("ascii"))
            )
        )
        conn.exec_driver_sql(
            "ALTER ROLE bmb_metrics SET default_transaction_read_only = on"
        )
        conn.exec_driver_sql("REVOKE ALL ON SCHEMA public FROM bmb_metrics")
        conn.exec_driver_sql("GRANT USAGE ON SCHEMA public TO bmb_metrics")
        conn.exec_driver_sql(
            "REVOKE ALL ON ALL TABLES IN SCHEMA public FROM bmb_metrics"
        )
        conn.exec_driver_sql(
            "GRANT SELECT (status, attempts) ON public.delivery_jobs TO bmb_metrics"
        )
