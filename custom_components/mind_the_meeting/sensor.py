"""Where you are in Meet, as one word."""

from homeassistant.components.sensor import (
    SensorDeviceClass,
    SensorEntity,
    SensorEntityDescription,
)
from homeassistant.core import HomeAssistant, callback
from homeassistant.helpers.entity_platform import AddConfigEntryEntitiesCallback

from .browser import Browser
from .entity import MeetingEntity
from .household import MeetingConfigEntry
from .message import KNOWN_PHASES

# Nothing is polled and nothing is written to a device.
PARALLEL_UPDATES = 0

STATUS = SensorEntityDescription(
    key="status",
    device_class=SensorDeviceClass.ENUM,
    options=list(KNOWN_PHASES),
    translation_key="status",
)


async def async_setup_entry(
    hass: HomeAssistant,
    entry: MeetingConfigEntry,
    async_add_entities: AddConfigEntryEntitiesCallback,
) -> None:
    """Add the sensor of every browser."""

    @callback
    def add(browser: Browser) -> None:
        async_add_entities([MeetingStatus(browser, STATUS)], config_subentry_id=browser.id)

    entry.runtime_data.follow(add)


class MeetingStatus(MeetingEntity, SensorEntity):
    """Not in a call, in the lobby, or in a call."""

    @property
    def native_value(self) -> str | None:
        """Return None for unknown, also after the connection was lost."""
        return self._browser.state.phase
