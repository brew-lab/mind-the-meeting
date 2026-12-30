"""Names shared by the parts of OnAir."""

from homeassistant.const import Platform

DOMAIN = "onair"
NAME = "OnAir for Google Meet"

PLATFORMS = [Platform.BINARY_SENSOR, Platform.SENSOR]

# The household is the config entry. Every browser in it is a subentry of this type.
SUBENTRY_BROWSER = "browser"

# In the entry: the invitation, and until when it lets browsers in (seconds since 1970).
CONF_CODE = "code"
CONF_UNTIL = "until"
# And who was let in, to notice who was removed while OnAir was switched off.
CONF_LET_IN = "let_in"

# In a subentry: the SHA-256 of the key that the browser made for itself.
CONF_FINGERPRINT = "fingerprint"
