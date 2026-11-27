"""A private, externally editable prompt. No watcher or import-time file access."""
from pathlib import Path
import os
import subprocess
import sys
import tempfile


MAX_CHARACTERS = 12000


def read_prompt(path):
    """None means absent; an empty file deliberately disables base instructions."""
    try:
        with Path(path).open("rb") as stream:
            data = stream.read(MAX_CHARACTERS * 4 + 4)
    except FileNotFoundError:
        return None
    if len(data) > MAX_CHARACTERS * 4 + 3:
        raise ValueError("The system prompt is too long. Keep it under 12,000 characters.")
    try:
        encoding = "utf-16" if data.startswith((b"\xff\xfe", b"\xfe\xff")) else "utf-8-sig"
        text = data.decode(encoding)
    except UnicodeError as error:
        raise ValueError("Save the system prompt as UTF-8 text in your editor.") from error
    if len(text) > MAX_CHARACTERS:
        raise ValueError("The system prompt is too long. Keep it under 12,000 characters.")
    return text.replace("\r\n", "\n")


def ensure_prompt(path, initial):
    """Create the editable copy once; reopening must never overwrite user edits."""
    path = Path(path)
    path.parent.mkdir(parents=True, exist_ok=True)
    try:
        stream = path.open("x", encoding="utf-8", newline="\n")
    except FileExistsError:
        return path
    try:
        with stream:
            stream.write(initial)
    except OSError:
        path.unlink(missing_ok=True)
        raise
    return path


def write_prompt(path, text):
    """Save an explicit reset/API edit atomically, preserving the old file on failure."""
    path = Path(path)
    path.parent.mkdir(parents=True, exist_ok=True)
    pending = None
    try:
        with tempfile.NamedTemporaryFile(mode="w", encoding="utf-8", newline="\n",
                prefix="." + path.name + ".", suffix=".tmp", dir=path.parent,
                delete=False) as stream:
            pending = Path(stream.name)
            stream.write(text)
            stream.flush()
            os.fsync(stream.fileno())
        os.replace(pending, path)
    finally:
        if pending is not None:
            pending.unlink(missing_ok=True)


def open_in_editor(path):
    """Open only the caller's fixed .txt file with the desktop's associated app."""
    path = str(Path(path).absolute())
    if sys.platform == "win32":
        os.startfile(path)
    else:
        subprocess.Popen(["open" if sys.platform == "darwin" else "xdg-open", path],
                         stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
