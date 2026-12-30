"""Everyone who is connected."""

from collections.abc import Callable
from hashlib import sha256
from itertools import count
from types import MappingProxyType
from typing import Literal

from homeassistant.config_entries import ConfigEntry, ConfigSubentry
from homeassistant.core import HomeAssistant, callback

from .browser import Browser
from .const import CONF_FINGERPRINT, SUBENTRY_BROWSER
from .invitation import new_invitation

type OnAirConfigEntry = ConfigEntry[Household]


class Household:
    """The browsers of one Home Assistant."""

    def __init__(self, hass: HomeAssistant, entry: OnAirConfigEntry) -> None:
        """Start with nobody."""
        self._hass = hass
        self._entry = entry
        self._browsers: dict[str, Browser] = {}
        self._followers: list[Callable[[Browser], None]] = []

    async def async_load(self) -> None:
        """Pick up where Home Assistant stopped."""
        for subentry in self._entry.subentries.values():
            browser = self._browsers[subentry.subentry_id] = Browser(self._hass, subentry)
            await browser.async_load()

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

    def find(self, key: str) -> Browser | None:
        """Return the browser that has this key."""
        subentry = self._subentry_of(fingerprint(key))
        return self._browsers.get(subentry.subentry_id) if subentry else None

    @callback
    def join(
        self, key: str, name: str, choice: Literal["replace", "keep-both"] | None
    ) -> str | None:
        """Let a browser in and return the name it got, or None when the name is taken and nobody has chosen yet.

        Nothing here waits, so two browsers that join at the same moment cannot get the same name.
        """
        mark = fingerprint(key)
        # Its last answer got lost, or it comes from another address.
        if known := self._subentry_of(mark):
            return known.title

        taken = {entry.title.casefold(): entry for entry in self._entry.subentries.values()}
        if namesake := taken.get(name.casefold()):
            if choice is None:
                return None
            if choice == "replace":
                # Sensors and automations stay. The browser that had this name is told that it was removed.
                self._hass.config_entries.async_update_subentry(
                    self._entry, namesake, data={CONF_FINGERPRINT: mark}
                )
                return namesake.title
            numbered = (f"{name} {number}" for number in count(2))
            name = next(other for other in numbered if other.casefold() not in taken)

        subentry = ConfigSubentry(
            data=MappingProxyType({CONF_FINGERPRINT: mark}),
            subentry_type=SUBENTRY_BROWSER,
            title=name,
            unique_id=None,
        )
        self._hass.config_entries.async_add_subentry(self._entry, subentry)
        # Added to what runs, and not by a reload, which would make everybody else's sensors blink.
        browser = self._browsers[subentry.subentry_id] = Browser(self._hass, subentry)
        for follower in self._followers:
            follower(browser)
        return name

    async def async_drop_removed(self) -> None:
        """Let go of browsers that were removed in Home Assistant, and keep them from returning with the old link."""
        gone = self._browsers.keys() - self._entry.subentries.keys()
        if not gone:
            return
        browsers = [self._browsers.pop(subentry_id) for subentry_id in gone]
        self._hass.config_entries.async_update_entry(self._entry, data=new_invitation())
        for browser in browsers:
            await browser.async_forget()

    def _subentry_of(self, mark: str) -> ConfigSubentry | None:
        entries = self._entry.subentries.values()
        return next((entry for entry in entries if entry.data[CONF_FINGERPRINT] == mark), None)


def fingerprint(key: str) -> str:
    """Return what is kept of a key: enough to recognise it, and useless to whoever reads a backup."""
    return sha256(key.encode()).hexdigest()
