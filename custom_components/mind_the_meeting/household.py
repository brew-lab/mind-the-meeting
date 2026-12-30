"""Everyone who is connected."""

from collections.abc import Callable
from itertools import count, takewhile
from secrets import token_urlsafe
from time import monotonic
from types import MappingProxyType
from typing import Any, Literal

from cryptography.hazmat.primitives.ciphers.aead import AESGCM
from homeassistant.config_entries import ConfigEntry, ConfigSubentry
from homeassistant.core import HomeAssistant, callback

from .browser import Browser, async_forget_file
from .const import CONF_KEY, CONF_LET_IN, CONF_SECRET, SUBENTRY_BROWSER
from .invitation import new_invitation
from .sealed import open_half, shared_key

type MeetingConfigEntry = ConfigEntry[Household]

# Seconds between a challenge and the message that carries it. The extension waits 5 for each answer.
PATIENCE = 10


class Household:
    """The browsers of one Home Assistant."""

    def __init__(self, hass: HomeAssistant, entry: MeetingConfigEntry) -> None:
        """Start with nobody."""
        self._hass = hass
        self._entry = entry
        self._browsers: dict[str, Browser] = {}
        self._followers: list[Callable[[Browser], None]] = []
        self.key = open_half(entry.data[CONF_SECRET])
        # When each challenge was given out that nobody has used yet, oldest first.
        self._challenges: dict[str, float] = {}

    async def async_load(self) -> None:
        """Pick up where Home Assistant stopped."""
        for subentry in self._entry.subentries.values():
            browser = self._browsers[subentry.subentry_id] = Browser(self._hass, subentry)
            await browser.async_load()
        await self.async_drop_removed()

    @callback
    def stop(self) -> None:
        """Stop waiting for messages."""
        for browser in self._browsers.values():
            browser.stop()

    @callback
    def follow(self, follower: Callable[[Browser], None]) -> None:
        """Call `follower` with every browser there is, and with each that joins later."""
        self._followers.append(follower)
        for browser in self._browsers.values():
            follower(browser)

    def shared_key(self, theirs: Any) -> AESGCM | None:
        """Return what only this home and that browser can seal with, or None when it has no proper key."""
        return shared_key(self._entry.data[CONF_SECRET], theirs)

    @callback
    def new_challenge(self) -> str:
        """Return something new that the next message has to contain, so that nobody can repeat it later.

        Not the time, because clocks can be wrong, and not a number that goes up, because backups can be restored.
        """
        now = monotonic()
        for old in list(
            takewhile(lambda one: now - self._challenges[one] > PATIENCE, self._challenges)
        ):
            del self._challenges[old]
        challenge = token_urlsafe(16)
        self._challenges[challenge] = now
        return challenge

    @callback
    def use_challenge(self, challenge: Any) -> float | None:
        """Return when this was given out, or None when that is too long ago, or never, or it was used already."""
        given = self._challenges.pop(challenge, None) if isinstance(challenge, str) else None
        return given if given is not None and monotonic() - given <= PATIENCE else None

    def find(self, key: str) -> Browser | None:
        """Return the browser that has this key."""
        subentry = self._subentry_of(key)
        return self._browsers.get(subentry.subentry_id) if subentry else None

    @callback
    def join(
        self, key: str, name: str, choice: Literal["replace", "keep-both"] | None
    ) -> str | None:
        """Let a browser in and return the name it got, or None when the name is taken and nobody has chosen yet.

        Nothing here waits, so two browsers that join at the same moment cannot get the same name.
        """
        # Its last answer got lost, or it comes from another address.
        if known := self._subentry_of(key):
            return known.title

        taken = {entry.title.casefold(): entry for entry in self._entry.subentries.values()}
        if namesake := taken.get(name.casefold()):
            if choice is None:
                return None
            if choice == "replace":
                # Sensors and automations stay. The browser that had this name is told that it was removed.
                self._hass.config_entries.async_update_subentry(
                    self._entry, namesake, data={CONF_KEY: key}
                )
                return namesake.title
            numbered = (f"{name} {number}" for number in count(2))
            name = next(other for other in numbered if other.casefold() not in taken)

        subentry = ConfigSubentry(
            data=MappingProxyType({CONF_KEY: key}),
            subentry_type=SUBENTRY_BROWSER,
            title=name,
            unique_id=None,
        )
        self._hass.config_entries.async_add_subentry(self._entry, subentry)
        self._hass.config_entries.async_update_entry(
            self._entry, data={**self._entry.data, CONF_LET_IN: list(self._entry.subentries)}
        )
        # Added to what runs, and not by a reload, which would make everybody else's sensors blink.
        browser = self._browsers[subentry.subentry_id] = Browser(self._hass, subentry)
        for follower in self._followers:
            follower(browser)
        return name

    async def async_drop_removed(self) -> None:
        """Let go of browsers that were removed in Home Assistant, and keep them from returning with the old link."""
        left = self._entry.subentries.keys()
        gone = {*self._entry.data.get(CONF_LET_IN, ()), *self._browsers} - left
        if not gone:
            return
        # Not in here if it was removed while Mind the Meeting was switched off.
        browsers = {browser_id: self._browsers.pop(browser_id, None) for browser_id in gone}
        self._hass.config_entries.async_update_entry(
            self._entry,
            data={**self._entry.data, **new_invitation(), CONF_LET_IN: list(left)},
        )
        for browser_id, browser in browsers.items():
            if browser:
                await browser.async_forget()
            else:
                await async_forget_file(self._hass, browser_id)

    def _subentry_of(self, key: str) -> ConfigSubentry | None:
        entries = self._entry.subentries.values()
        return next((entry for entry in entries if entry.data[CONF_KEY] == key), None)
