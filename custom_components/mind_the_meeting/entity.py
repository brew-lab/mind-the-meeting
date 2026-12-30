"""What the entities have in common."""

from homeassistant.core import callback
from homeassistant.helpers.device_registry import DeviceEntryType, DeviceInfo
from homeassistant.helpers.entity import Entity, EntityDescription

from .browser import Browser
from .const import DOMAIN


class MeetingEntity(Entity):
    """Shows one part of what a browser says."""

    _attr_has_entity_name = True
    _attr_should_poll = False

    def __init__(self, browser: Browser, description: EntityDescription) -> None:
        """Belong to the device of this browser."""
        self.entity_description = description
        self._browser = browser
        self._attr_unique_id = f"{browser.id}_{description.key}"
        self._attr_device_info = DeviceInfo(
            identifiers={(DOMAIN, browser.id)},
            entry_type=DeviceEntryType.SERVICE,
            # Only "Desk" would give "Desk Camera", which sounds like a security camera. Not translated: the extension shows
            # this name too, and the README's way to keep calls out of the history goes by it.
            name=f"{browser.name} Google Meet",
        )

    async def async_added_to_hass(self) -> None:
        """Follow the browser."""
        self.async_on_remove(self._browser.listen(self._update))

    @callback
    def _update(self) -> None:
        self.async_write_ha_state()
