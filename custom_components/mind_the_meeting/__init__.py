"""Mind the Meeting: shows what the browser extension of the same name reads from Meet."""

from homeassistant.core import HomeAssistant
from homeassistant.helpers import config_validation as cv
from homeassistant.helpers.typing import ConfigType

from .browser import async_forget_file
from .const import CONF_LET_IN, DOMAIN, PLATFORMS
from .household import Household, MeetingConfigEntry
from .views import async_register_views

CONFIG_SCHEMA = cv.config_entry_only_config_schema(DOMAIN)


async def async_setup(hass: HomeAssistant, config: ConfigType) -> bool:
    """Listen for as long as Home Assistant runs, so that a browser also hears that it was removed."""
    await async_register_views(hass)
    return True


async def async_setup_entry(hass: HomeAssistant, entry: MeetingConfigEntry) -> bool:
    """Start with the browsers that are known."""
    household = entry.runtime_data = Household(hass, entry)
    await household.async_load()
    entry.async_on_unload(household.stop)
    entry.async_on_unload(entry.add_update_listener(_async_changed))
    await hass.config_entries.async_forward_entry_setups(entry, PLATFORMS)
    return True


async def async_unload_entry(hass: HomeAssistant, entry: MeetingConfigEntry) -> bool:
    """Stop showing them."""
    return await hass.config_entries.async_unload_platforms(entry, PLATFORMS)


async def async_remove_entry(hass: HomeAssistant, entry: MeetingConfigEntry) -> None:
    """Leave nothing behind."""
    for browser_id in {*entry.subentries, *entry.data.get(CONF_LET_IN, ())}:
        await async_forget_file(hass, browser_id)


async def _async_changed(hass: HomeAssistant, entry: MeetingConfigEntry) -> None:
    await entry.runtime_data.async_drop_removed()
