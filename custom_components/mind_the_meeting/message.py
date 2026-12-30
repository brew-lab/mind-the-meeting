"""What the browser extension sends. See docs/design.md."""

import re
from dataclasses import dataclass
from typing import Any, Literal, Self

from aiohttp.web import Request, RequestPayloadError
from homeassistant.util.json import json_loads

VERSION = 1
KNOWN_PHASES = ("none", "lobby", "in_call")
PHASES = (*KNOWN_PHASES, "unknown")

# Home Assistant itself would read megabytes from anyone.
LONGEST_BODY = 4096
LONGEST_NAME = 40

# Not printable, but part of how names are spelled in Persian and Sinhala, and of emoji that are made of several.
JOINERS = "\u200c\u200d"

KEY = re.compile(r"[0-9a-f]{64}")


@dataclass(frozen=True, slots=True)
class Join:
    """A browser that wants to be let in."""

    code: str
    key: str
    name: str
    # What to do when the name is taken. None is to ask the person.
    choice: Literal["replace", "keep-both"] | None

    @classmethod
    def parse(cls, data: dict[str, Any]) -> Self | None:
        """Return None for anything that this version does not know."""
        code, key, name, choice = (data.get(part) for part in ("code", "key", "name", "choice"))
        if data.get("version") != VERSION or not isinstance(code, str):
            return None
        if not is_key(key) or not isinstance(name, str) or not (name := clean(name)):
            return None
        if choice not in (None, "replace", "keep-both"):
            return None
        return cls(code, key, name, choice)


@dataclass(frozen=True, slots=True)
class Message:
    """What the browser shows. None means that the extension cannot tell."""

    phase: str
    camera: bool | None
    microphone: bool | None
    healthy: bool

    @classmethod
    def parse(cls, data: dict[str, Any]) -> Self | None:
        """Return None for anything that this version does not know, so that a missing value is never read as off."""
        if data.get("version") != VERSION or "camera" not in data or "mic" not in data:
            return None
        phase, camera, microphone, healthy = (
            data.get(key) for key in ("phase", "camera", "mic", "healthy")
        )
        devices_known = all(
            value is None or isinstance(value, bool) for value in (camera, microphone)
        )
        if phase not in PHASES or not devices_known or not isinstance(healthy, bool):
            return None
        return cls(phase, camera, microphone, healthy)


def is_key(value: Any) -> bool:
    """Tell whether this can be the key of a browser."""
    return isinstance(value, str) and KEY.fullmatch(value) is not None


def clean(name: str) -> str:
    """Return a name as one short line."""
    kept = "".join(one if one.isprintable() or one in JOINERS else " " for one in name)
    words = " ".join(word.strip(JOINERS) for word in kept.split())
    return " ".join(words.split())[:LONGEST_NAME].strip(f" {JOINERS}")


async def read_body(request: Request) -> dict[str, Any]:
    """Read a request from anyone at all. Empty when it is too long, broken or not a JSON object."""
    body = bytearray()
    try:
        async for chunk in request.content.iter_any():
            body += chunk
            if len(body) > LONGEST_BODY:
                return {}
        data = json_loads(bytes(body))
    except (RequestPayloadError, ValueError):
        return {}
    return data if isinstance(data, dict) else {}
