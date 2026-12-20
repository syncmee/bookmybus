"""Compatibility import for the independent Phase 6 notification consumer."""

import runpy
import sys

if __name__ == "__main__":
    runpy.run_module("backend.notifications.consumer", run_name="__main__")
else:
    from .notifications import consumer

    sys.modules[__name__] = consumer
