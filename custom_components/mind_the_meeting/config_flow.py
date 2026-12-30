"""Setting up. There is nothing to fill in: it ends with an invitation, and browsers connect by themselves with that."""

from typing import Any

from homeassistant.config_entries import (
    ConfigEntry,
    ConfigFlow,
    ConfigFlowResult,
    ConfigSubentryFlow,
    SubentryFlowResult,
)
from homeassistant.core import callback

from .const import CONF_CODE, CONF_SECRET, DOMAIN, NAME, SUBENTRY_BROWSER
from .invitation import extend_invitation, link_placeholders, new_invitation
from .sealed import new_secret


class MeetingConfigFlow(ConfigFlow, domain=DOMAIN):
    """Adds the household."""

    # Version 1 had an entry for each browser, and 2 no key of its own. Neither was ever released.
    VERSION = 3

    async def async_step_user(self, user_input: dict[str, Any] | None = None) -> ConfigFlowResult:
        """Add the household, or invite to the one there is.

        So the same button works every time. With `single_config_entry` in the manifest, Home Assistant would tell someone
        with a second computer that nothing more is needed.
        """
        # A window that was left open in another tab must not get in the way.
        if await self.async_set_unique_id(DOMAIN, raise_on_progress=False):
            return await self.async_step_invite()
        data = {CONF_SECRET: new_secret(), **new_invitation()}
        return self.async_create_entry(
            title=NAME,
            data=data,
            description="invite",
            description_placeholders=link_placeholders(self.hass, data[CONF_CODE]),
        )

    async def async_step_invite(self, user_input: dict[str, Any] | None = None) -> ConfigFlowResult:
        """Show the invitation again."""
        if user_input is not None:
            return self.async_abort(reason="invited")
        entry = self.hass.config_entries.async_entry_for_domain_unique_id(DOMAIN, DOMAIN)
        if not entry:
            return self.async_abort(reason="removed")
        extend_invitation(self.hass, entry)
        return self.async_show_form(
            step_id="invite",
            description_placeholders=link_placeholders(self.hass, entry.data[CONF_CODE]),
        )

    @classmethod
    @callback
    def async_get_supported_subentry_types(
        cls, config_entry: ConfigEntry
    ) -> dict[str, type[ConfigSubentryFlow]]:
        """Put a button for the invitation on the page of the integration."""
        return {SUBENTRY_BROWSER: InviteFlow}


class InviteFlow(ConfigSubentryFlow):
    """Shows the invitation. The browser that uses it adds itself."""

    async def async_step_user(self, user_input: dict[str, Any] | None = None) -> SubentryFlowResult:
        """Show the invitation."""
        if user_input is not None:
            return self.async_abort(reason="invited")
        entry = self._get_entry()
        extend_invitation(self.hass, entry)
        return self.async_show_form(
            step_id="user",
            description_placeholders=link_placeholders(self.hass, entry.data[CONF_CODE]),
        )
