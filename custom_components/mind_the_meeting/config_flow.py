"""Setting up. There is nothing to fill in: it opens the invitation, and waits for a browser to connect with it."""

import re
from typing import Any

from homeassistant.config_entries import (
    SOURCE_USER,
    ConfigEntry,
    ConfigFlow,
    ConfigFlowResult,
    ConfigSubentryFlow,
    FlowType,
    SubentryFlowResult,
)
from homeassistant.core import HomeAssistant, callback

from .const import CONF_CODE, CONF_SECRET, DOMAIN, NAME, SUBENTRY_BROWSER
from .invitation import extend_invitation, invitation_link, new_invitation
from .sealed import new_secret


class MeetingConfigFlow(ConfigFlow, domain=DOMAIN):
    """Adds the household. The manifest allows only one."""

    # Version 1 had an entry for each browser, and 2 no key of its own. Neither was ever released.
    VERSION = 3

    async def async_step_user(self, user_input: dict[str, Any] | None = None) -> ConfigFlowResult:
        """Add it at once, so that an invitation works even if this window is closed before anybody has used it."""
        # A window that was left open in another tab must not get in the way.
        await self.async_set_unique_id(DOMAIN, raise_on_progress=False)
        self._abort_if_unique_id_configured()
        return self.async_create_entry(
            title=NAME, data={CONF_SECRET: new_secret(), **new_invitation()}
        )

    async def async_on_create_entry(self, result: ConfigFlowResult) -> ConfigFlowResult:
        """Go straight on to the first computer. Without one there is nothing to see.

        Home Assistant 2026.3 never calls this. There, the last window says which button is next.
        """
        flow = await self.hass.config_entries.subentries.async_init(
            (result["result"].entry_id, SUBENTRY_BROWSER), context={"source": SOURCE_USER}
        )
        result["next_flow"] = (FlowType.CONFIG_SUBENTRIES_FLOW, flow["flow_id"])
        return result

    @classmethod
    @callback
    def async_get_supported_subentry_types(
        cls, config_entry: ConfigEntry
    ) -> dict[str, type[ConfigSubentryFlow]]:
        """Put a button for the next computer on the page of the integration."""
        return {SUBENTRY_BROWSER: ConnectFlow}


class ConnectFlow(ConfigSubentryFlow):
    """Opens the invitation and waits. The browser that uses it adds itself."""

    _connected = ""

    async def async_step_user(self, user_input: dict[str, Any] | None = None) -> SubentryFlowResult:
        """Open the invitation in a new tab. Home Assistant does that by itself for a step of this kind."""
        if user_input is not None:
            self._connected = user_input["name"]
            return self.async_external_step_done(next_step_id="connected")
        entry = self._get_entry()
        extend_invitation(self.hass, entry)
        link = invitation_link(self.hass, entry.data[CONF_CODE])
        return self.async_external_step(step_id="user", url=link)

    async def async_step_connected(
        self, user_input: dict[str, Any] | None = None
    ) -> SubentryFlowResult:
        """Say who it was."""
        # The name is somebody else's, and this text can have links and pictures.
        name = re.sub(r"([!-/:-@\[-`{-~])", r"\\\1", self._connected)
        return self.async_abort(reason="connected", description_placeholders={"name": name})


@callback
def async_tell_windows(hass: HomeAssistant, entry: ConfigEntry, name: str) -> None:
    """Let the windows that wait for a browser know that one has connected."""
    flows = hass.config_entries.subentries
    for flow in flows.async_progress_by_handler((entry.entry_id, SUBENTRY_BROWSER)):
        if flow["step_id"] == "user":
            hass.async_create_task(flows.async_configure(flow["flow_id"], {"name": name}))
