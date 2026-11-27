"""Add-ons: packs under DATA_DIR/extensions/<id>/ that run productions.

The contract lives in the add-ons plan under docs/ (2026-10-18). This package
owns discovery, the run manager, licences and the HTTP handlers; server.py
only constructs the service and registers the handlers.
"""
from __future__ import annotations

import os
from collections.abc import Mapping

# The one switch for the whole add-on system. Off until the paid packs are
# ready and there is a store to buy them from. Off, the server
# lists no add-on, runs nothing and makes no licence call, and the app hides
# the Productions button and the Licence tab. PIXAL_ADDONS=1 turns it on for
# development; flip this constant when the add-ons ship.
ENABLED_BY_DEFAULT = False


def enabled(environ: Mapping[str, str] = os.environ) -> bool:
    flag = str(environ.get("PIXAL_ADDONS", "")).strip().lower()
    if flag in ("0", "false", "off"):
        return False
    return ENABLED_BY_DEFAULT or flag in ("1", "true", "on")
