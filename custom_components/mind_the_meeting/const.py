"""Names shared by the parts of Mind the Meeting."""

from homeassistant.const import Platform

DOMAIN = "mind_the_meeting"
NAME = "Mind the Meeting"

PLATFORMS = [Platform.BINARY_SENSOR, Platform.SENSOR]

# The household is the config entry. Every browser in it is a subentry of this type.
SUBENTRY_BROWSER = "browser"

# In the entry: the secret half of this home's own key.
CONF_SECRET = "secret"
# And the invitation, and until when it lets browsers in (seconds since 1970).
CONF_CODE = "code"
CONF_UNTIL = "until"
# And who was let in, to notice who was removed while Mind the Meeting was switched off.
CONF_LET_IN = "let_in"

# In a subentry: the open half of the key that the browser made for itself.
CONF_KEY = "key"
