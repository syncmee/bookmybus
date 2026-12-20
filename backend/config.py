import os

from dotenv import load_dotenv

load_dotenv()


def database_url():
    return os.getenv("BMB_DATABASE_URL", "sqlite:///./bookmybus-dev.db")
