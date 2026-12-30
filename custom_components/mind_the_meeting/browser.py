"""Keeps what one browser last said, and lets go of it when the browser falls silent."""

from collections.abc import Callable
from dataclasses import asdict, dataclass, fields, replace
from datetime import datetime, timedelta
from logging import getLogger
from typing import Any, Self

from homeassistant.config_entries import ConfigSubentry
from homeassistant.core import CALLBACK_TYPE, HomeAssistant, callback
from homeassistant.exceptions import HomeAssistantError
from homeassistant.helpers.event import async_call_later
from homeassistant.helpers.storage import Store

from .const import DOMAIN
from .message import KNOWN_PHASES, Message

_LOGGER = getLogger(__name__)

# Four missed heartbeats.
SILENCE = timedelta(minutes=2)

SAVE_DELAY = 1
STORAGE_VERSION = 1


@dataclass(frozen=True, slots=True)
class State:
    """What the entities show. None is unknown."""

    phase: str | None = None
    in_call: bool | None = None
    camera: bool | None = None
    microphone: bool | None = None
    # On while Meet is open and messages arrive. Off when they stopped without a goodbye. Unknown between calls, because
    # the extension is silent then.
    connected: bool | None = None
    reading_problem: bool | None = None

    @classmethod
    def restore(cls, stored: dict[str, Any]) -> Self:
        """Take what this version understands. The rest is unknown: a newer version may have stored it."""
        phase = stored.get("phase")
        known = {
            field.name: stored[field.name]
            for field in fields(cls)
            if isinstance(stored.get(field.name), bool) and field.name != "phase"
        }
        return cls(phase=phase if phase in KNOWN_PHASES else None, **known)


class Browser:
    """One browser."""

    def __init__(self, hass: HomeAssistant, subentry: ConfigSubentry) -> None:
        """Start with nothing known."""
        self.id = subentry.subentry_id
        self.name = subentry.title
        self._hass = hass
        self._store = _store_of(hass, self.id)
        self._listeners: list[Callable[[], None]] = []
        self._cancel_silence: CALLBACK_TYPE | None = None
        self._heard = 0.0
        self.state = State()

    async def async_load(self) -> None:
        """Pick up where Home Assistant stopped: between calls the extension has no reason to say anything."""
        try:
            stored = await self._store.async_load()
        except HomeAssistantError as error:
            # One file must not keep everybody else's browsers from starting.
            _LOGGER.warning("Starting with nothing known about browser %s: %s", self.id, error)
            return
        if not isinstance(stored, dict):
            return
        self.state = State.restore(stored)
        # All but a known end: another version may have stored less, and a call or lobby has to end by itself all the same.
        if self.state.phase != "none":
            self._expect_more()

    async def async_forget(self) -> None:
        """Remove what is kept on disk."""
        self.stop()
        await self._store.async_remove()

    @callback
    def receive(self, message: Message, asked: float) -> bool:
        """Show what the browser says, unless something newer overtook it. `asked` is when it got its challenge."""
        if asked < self._heard:
            return False
        self._heard = asked
        known = message.phase != "unknown"
        active = message.phase != "none"
        self.stop()
        if active:
            self._expect_more()
        self._show(
            State(
                phase=message.phase if known else None,
                in_call=message.phase == "in_call" if known else None,
                camera=message.camera,
                microphone=message.microphone,
                connected=True if active else None,
                reading_problem=not message.healthy,
            )
        )
        return True

    @callback
    def listen(self, listener: Callable[[], None]) -> CALLBACK_TYPE:
        """Call `listener` whenever the state changes. Returns how to stop that."""
        self._listeners.append(listener)
        return lambda: self._listeners.remove(listener)

    @callback
    def stop(self) -> None:
        """Stop waiting for the next message."""
        if self._cancel_silence:
            self._cancel_silence()
            self._cancel_silence = None

    def _expect_more(self) -> None:
        self._cancel_silence = async_call_later(self._hass, SILENCE, self._fall_silent)

    @callback
    def _fall_silent(self, _: datetime) -> None:
        """The browser closed, the computer sleeps or the network failed.

        Off and not unknown, so that automations that wait for "off" run. `connected` tells the difference.
        """
        self._cancel_silence = None
        # First and by itself, so that an automation that sees "off" can already see why.
        self._show(replace(self.state, connected=False))
        self._show(
            State(
                in_call=False,
                camera=False,
                microphone=False,
                connected=False,
                reading_problem=self.state.reading_problem,
            )
        )

    def _show(self, state: State) -> None:
        if state == self.state:
            return
        self.state = state
        self._store.async_delay_save(lambda: asdict(self.state), SAVE_DELAY)
        for listener in list(self._listeners):
            listener()


async def async_forget_file(hass: HomeAssistant, browser_id: str) -> None:
    """Remove what is kept on disk of a browser that is not running."""
    await _store_of(hass, browser_id).async_remove()


def _store_of(hass: HomeAssistant, browser_id: str) -> Store[dict[str, Any]]:
    return Store(hass, STORAGE_VERSION, f"{DOMAIN}.{browser_id}")
