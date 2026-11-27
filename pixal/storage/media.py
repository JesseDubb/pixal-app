"""Request-scoped file presence checks for a gallery's output directories."""
import os


class FilePresence:
    """List each visited directory once; never retain results across requests."""

    def __init__(self):
        self._directories = {}

    def is_file(self, path):
        directory = path.parent
        if directory not in self._directories:
            try:
                with os.scandir(directory) as entries:
                    names = set()
                    for entry in entries:
                        try:
                            if entry.is_file():
                                names.add(os.path.normcase(entry.name))
                        except OSError:
                            continue
                self._directories[directory] = names
            except OSError:
                # Preserve Path.is_file's behavior if enumeration is denied
                # but an individual known path remains accessible.
                self._directories[directory] = None
        names = self._directories[directory]
        return path.is_file() if names is None else os.path.normcase(path.name) in names
