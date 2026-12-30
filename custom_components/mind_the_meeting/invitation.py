"""The link that lets browsers in. There is one for the whole household, so one message to everybody is enough."""

from collections.abc import Mapping
from hmac import compare_digest
from html import escape
from secrets import choice
from time import time
from typing import Any

from homeassistant.config_entries import ConfigEntry
from homeassistant.core import HomeAssistant, callback
from homeassistant.helpers.http import current_request
from homeassistant.helpers.network import get_url

from .const import CONF_CODE, CONF_UNTIL

JOIN_PATH = "/api/mind_the_meeting/join"

# Without I, O, 0 and 1. Ten of these 32 are too many to try in a week, so wrong codes need no limit. A limit would let
# any stranger switch the invitation off for the family.
LETTERS = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"
LENGTH = 10

LIFETIME = 7 * 24 * 60 * 60


def new_invitation() -> dict[str, Any]:
    """Return the data of an entry with a new code, which ends the old one."""
    return {CONF_CODE: "".join(choice(LETTERS) for _ in range(LENGTH)), CONF_UNTIL: _end()}


@callback
def extend_invitation(hass: HomeAssistant, entry: ConfigEntry) -> None:
    """Give the code a new week, so that links that were sent before work again too."""
    hass.config_entries.async_update_entry(entry, data={**entry.data, CONF_UNTIL: _end()})


def lets_in(data: Mapping[str, Any], code: str) -> bool:
    """Tell whether this code is the one of the household, and still valid."""
    return compare_digest(code.encode(), data[CONF_CODE].encode()) and time() < data[CONF_UNTIL]


def link_placeholders(hass: HomeAssistant, code: str) -> dict[str, str]:
    """Return what goes around the words of the link, which are in the translations.

    As HTML, because it must open a new tab: Home Assistant opens an ordinary link in place of the window, and the person
    ends up on the dashboard with nothing connected.
    """
    link = escape(f"{_address(hass)}{JOIN_PATH}#{code}")
    return {
        "link_start": f'<a href="{link}" target="_blank" rel="noreferrer">',
        "link_end": "</a>",
    }


def _address(hass: HomeAssistant) -> str:
    """Return the address that this browser uses for Home Assistant. It works here, so it most likely works for others."""
    request = current_request.get()
    return (request and request.headers.get("HA-Frontend-Base")) or get_url(hass)


def _end() -> float:
    return time() + LIFETIME
