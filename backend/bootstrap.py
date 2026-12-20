"""Initialize a fresh PostgreSQL public schema without reading application settings."""

import argparse
import os
from pathlib import Path

from alembic import command
from alembic.config import Config
from dotenv import dotenv_values
from sqlalchemy import inspect
from sqlalchemy.engine import make_url
from sqlalchemy.exc import SQLAlchemyError

from .db import database, metadata, seed_catalogue


class BootstrapError(RuntimeError):
    pass


def fresh_engine(url):
    if not url:
        raise BootstrapError("Set BMB_FRESH_DATABASE_URL explicitly.")
    target = make_url(url)
    if (
        target.drivername not in ("postgres", "postgresql", "postgresql+psycopg")
        or not target.host
        or not target.database
        or not target.username
        or not target.password
        or target.port == 6543
        or set(target.query) - {"sslmode", "sslrootcert"}
    ):
        raise BootstrapError("Provide a direct PostgreSQL or session pooler URL.")
    if target.host not in ("localhost", "127.0.0.1", "::1"):
        if target.query.get("sslmode", "require") not in (
            "require",
            "verify-ca",
            "verify-full",
        ):
            raise BootstrapError("Remote PostgreSQL requires TLS.")
        if "sslmode" not in target.query:
            target = target.update_query_dict({"sslmode": "require"})
    return database(target.render_as_string(hide_password=False))


def bootstrap(url, *, demo=False):
    engine = fresh_engine(url)
    try:
        with engine.begin() as conn:
            conn.exec_driver_sql("SET LOCAL search_path TO public")
            if conn.exec_driver_sql("SELECT current_schema()").scalar_one() != "public":
                raise BootstrapError("Public schema unavailable.")
            # Serialize concurrent initializations until this transaction finishes.
            conn.exec_driver_sql("SELECT pg_advisory_xact_lock(485702114)")
            occupied = conn.exec_driver_sql("""
                SELECT EXISTS (
                    SELECT 1 FROM pg_catalog.pg_class WHERE relnamespace='public'::regnamespace
                    UNION ALL
                    SELECT 1 FROM pg_catalog.pg_proc WHERE pronamespace='public'::regnamespace
                    UNION ALL
                    SELECT 1 FROM pg_catalog.pg_type WHERE typnamespace='public'::regnamespace
                )
            """).scalar_one()
            if occupied:
                raise BootstrapError("Refusing to initialize a nonempty public schema.")

            config = Config(str(Path(__file__).with_name("alembic.ini")))
            config.attributes["connection"] = conn
            command.upgrade(config, "head")
            if set(inspect(conn).get_table_names(schema="public")) != set(
                metadata.tables
            ) | {"alembic_version"}:
                raise BootstrapError("Unexpected schema after initialization.")

            # Only the owning backend role should access these tables directly.
            # Supabase may grant API roles default privileges on new public tables.
            roles = (
                conn.exec_driver_sql(
                    "SELECT rolname FROM pg_catalog.pg_roles WHERE rolname IN ('anon','authenticated','service_role')"
                )
                .scalars()
                .all()
            )
            grantees = ", ".join(["PUBLIC", *roles])
            for kind in ("TABLES", "SEQUENCES"):
                conn.exec_driver_sql(
                    f"REVOKE ALL ON ALL {kind} IN SCHEMA public FROM {grantees}"
                )
            for name in (*metadata.tables, "alembic_version"):
                conn.exec_driver_sql(
                    f'ALTER TABLE public."{name}" ENABLE ROW LEVEL SECURITY'
                )
            if demo:
                seed_catalogue(conn)
    finally:
        engine.dispose()


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument(
        "--seed-demo", action="store_true", help="Add synthetic trips and seats only"
    )
    args = parser.parse_args()
    try:
        url = os.getenv("BMB_FRESH_DATABASE_URL")
        if url is None:
            url = dotenv_values(
                Path(__file__).resolve().parents[1] / ".env", interpolate=False
            ).get("BMB_FRESH_DATABASE_URL")
        bootstrap(url, demo=args.seed_demo)
    except BootstrapError as error:
        parser.exit(1, f"{error}\n")
    except (SQLAlchemyError, ValueError, OSError):
        parser.exit(
            1,
            "PostgreSQL initialization failed. Check connection, TLS and database permissions.\n",
        )
    print(
        "Fresh schema initialized."
        if not args.seed_demo
        else "Fresh schema and demo trips initialized."
    )
