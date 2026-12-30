"""On or off: in a call, camera, microphone, and whether it all still works."""

from typing import Any

from homeassistant.components.binary_sensor import (
    BinarySensorDeviceClass,
    BinarySensorEntity,
    BinarySensorEntityDescription,
)
from homeassistant.const import EntityCategory
from homeassistant.core import HomeAssistant, callback
from homeassistant.helpers.entity_platform import AddConfigEntryEntitiesCallback

from .browser import Browser
from .entity import MeetingEntity
from .household import MeetingConfigEntry

# Nothing is polled and nothing is written to a device.
PARALLEL_UPDATES = 0

# The key is both the translation and the field of `State`.
SENSORS = [
    BinarySensorEntityDescription(
        key="connected",
        device_class=BinarySensorDeviceClass.CONNECTIVITY,
        entity_category=EntityCategory.DIAGNOSTIC,
        translation_key="connected",
    ),
    BinarySensorEntityDescription(key="in_call", translation_key="in_call"),
    BinarySensorEntityDescription(key="camera", translation_key="camera"),
    BinarySensorEntityDescription(key="microphone", translation_key="microphone"),
    BinarySensorEntityDescription(
        key="reading_problem",
        device_class=BinarySensorDeviceClass.PROBLEM,
        entity_category=EntityCategory.DIAGNOSTIC,
        translation_key="reading_problem",
    ),
]


async def async_setup_entry(
    hass: HomeAssistant,
    entry: MeetingConfigEntry,
    async_add_entities: AddConfigEntryEntitiesCallback,
) -> None:
    """Add the sensors of every browser."""

    @callback
    def add(browser: Browser) -> None:
        async_add_entities(
            [MeetingBinarySensor(browser, sensor) for sensor in SENSORS],
            config_subentry_id=browser.id,
        )

    entry.runtime_data.follow(add)


class MeetingBinarySensor(MeetingEntity, BinarySensorEntity):
    """One yes or no."""

    @property
    def is_on(self) -> bool | None:
        """Return None for unknown."""
        return getattr(self._browser.state, self.entity_description.key)

    @property
    def extra_state_attributes(self) -> dict[str, Any] | None:
        """Say with a device where in Meet it is on. In the lobby it is only what you would join with.

        In one entity, so that an automation needs no other and sees both change at once.
        """
        if self.entity_description.key not in ("camera", "microphone"):
            return None
        return {"status": self._browser.state.phase}
