import json
from pathlib import Path

from backend.main import app

if __name__ == "__main__":
    Path("docs/openapi.json").write_text(
        json.dumps(app.openapi(), indent=2, sort_keys=True) + "\n", encoding="utf-8"
    )
