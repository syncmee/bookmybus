from alembic import context

from backend.db import database, metadata


def migrate(connection):
    context.configure(connection=connection, target_metadata=metadata)
    with context.begin_transaction():
        context.run_migrations()


connection = context.config.attributes.get("connection")
if connection is not None:
    migrate(connection)
else:
    from backend.config import database_url

    engine = database(database_url())
    try:
        with engine.connect() as conn:
            migrate(conn)
    finally:
        engine.dispose()
