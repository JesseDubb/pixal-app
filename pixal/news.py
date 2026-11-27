"""What's-new headlines lifted from CHANGELOG.md (brief 11.8).

Pure text work: no I/O, no server state. The changelog is the release notes'
single source (RELEASING.md), and every paragraph of a version section opens
with a bold sentence; that sentence is the headline the app shows after an
update.
"""
from __future__ import annotations

import re

from pixal.versioning import compare_versions

# The heading format as written in CHANGELOG.md: "## 2.1.0b — 2026-09-23",
# em dash with a space each side. Read from the file, not guessed.
_HEADING = "\n## {version} \u2014 "

# A headline is the paragraph's LEADING bold span, and only when that span
# ends with a period. [^*]+ cannot cross the span's own close, so an inline
# bold that happens to start a wrapped line ("**Extend** tool",
# "**Developer**:" in 2.1.0b) fails twice over: it is mid-paragraph, and its
# span ends without a period.
_LEAD_BOLD = re.compile(r"\*\*([^*]+)\*\*")
_LINK = re.compile(r"\[([^\]]+)]\([^)]*\)")
_BLANK = re.compile(r"\n\s*\n")


def release_news(changelog_text: str, version: str, limit: int = 3) -> dict:
    """The version section's headline sentences: {version, items, more}.

    items holds the first `limit` headlines with their markdown stripped;
    more counts the headlines left over. An unknown version has no news.
    """
    headlines = []
    for paragraph in _BLANK.split(_section(changelog_text, version)):
        match = _LEAD_BOLD.match(paragraph.strip())
        if match and match.group(1).endswith("."):
            headlines.append(_LINK.sub(r"\1", match.group(1)))
    return {"version": version, "items": headlines[:limit],
            "more": max(0, len(headlines) - limit)}


# The section a source checkout is building toward: "## 2.1.6b — unreleased".
# A release dates its heading before it ships, so an installed copy never has one.
_UNRELEASED = re.compile(r"^## (\S+) — unreleased\s*$", re.M)


def card_version(changelog_text: str, running: str) -> tuple[str, bool]:
    """Which section the what's-new card shows, and whether it is unreleased.

    The running version's, except in a checkout ahead of its last release:
    there the unreleased section above it is what the code already does, so
    the card shows that, so new features appear before they are released.
    """
    match = _UNRELEASED.search(changelog_text)
    if match and compare_versions(match.group(1), running) > 0:
        return match.group(1), True
    return running, False


def _section(text: str, version: str) -> str:
    """The version section's body without its heading; "" when absent."""
    start = text.find(_HEADING.format(version=version))
    if start < 0:
        return ""
    body = text.find("\n", start + 1)  # skip the heading line itself
    end = text.find("\n## ", body)
    return text[body:end if end >= 0 else None]
