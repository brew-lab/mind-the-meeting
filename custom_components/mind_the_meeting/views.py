"""The addresses that the extension and the invitation use. Anyone can reach them, without signing in."""

import json
import re
from base64 import b64encode
from hashlib import sha256
from http import HTTPStatus
from pathlib import Path

from aiohttp.web import Request, Response
from homeassistant.config_entries import ConfigEntryState
from homeassistant.core import HomeAssistant, callback
from homeassistant.exceptions import HomeAssistantError
from homeassistant.helpers.http import KEY_HASS, HomeAssistantView
from homeassistant.helpers.network import NoURLAvailableError, get_url
from homeassistant.util.json import load_json_object

from .const import DOMAIN
from .household import MeetingConfigEntry
from .invitation import JOIN_PATH, lets_in
from .message import Join, Message, is_key, read_body

PAGE = Path(__file__).parent / "join.html"
# The words of the page, with a file for each language, named as in translations: de.json, pt-BR.json, zh-Hans.json. A new
# language needs nothing else.
TEXTS = Path(__file__).parent / "invitation_texts"
PLACE_FOR_TEXTS = re.compile(
    r'(?<=<script id="texts" type="application/json">)\s*{}\s*(?=</script>)'
)


async def async_register_views(hass: HomeAssistant) -> None:
    """Start listening."""
    page = await hass.async_add_executor_job(read_page)
    hass.http.register_view(JoinView(page))
    hass.http.register_view(ReportView())


def read_page() -> str:
    """Return the page with its words in every language there is. It is written in English, and works without them too."""
    languages = {}
    for file in sorted(TEXTS.glob("*.json")):
        try:
            texts = load_json_object(file)
        except HomeAssistantError:
            # It is in the log now, and one bad translation must not keep everybody out.
            continue
        # What is not translated yet is empty in some tools, and has to stay English.
        if texts := {key: text for key, text in texts.items() if text and isinstance(text, str)}:
            languages[file.stem] = texts
    # With "<" as a code, no text can end the script element that it is in.
    block = json.dumps(languages, ensure_ascii=False).replace("<", r"\u003c")
    return PLACE_FOR_TEXTS.sub(lambda _: block, PAGE.read_text("utf-8"))


class MeetingView(HomeAssistantView):
    """Answers the extension.

    `cors_allowed` lets the extension read the answer without access to this address, so nobody has to grant it.

    `app` tells the extension that Mind the Meeting answered, and not something else at the same address. Refusals are plain answers:
    raising HTTPUnauthorized would count as a failed login and can ban the household's own address.
    """

    requires_auth = False
    cors_allowed = True

    def answer(
        self, result: str, status: HTTPStatus = HTTPStatus.OK, **more: str | None
    ) -> Response:
        """Return a result that the extension knows. See docs/design.md."""
        return self.json({"app": DOMAIN, "result": result, **more}, status)


class JoinView(MeetingView):
    """The page behind the invitation, and the request to be let in."""

    url = JOIN_PATH
    name = "api:mind_the_meeting:join"

    def __init__(self, page: str) -> None:
        """Keep the page. It is the same for everyone, and nothing from a request is written into it."""
        self._page = page
        self._headers = {"Content-Security-Policy": policy_for(page), "Cache-Control": "no-cache"}

    async def get(self, request: Request) -> Response:
        """Show the page."""
        return Response(text=self._page, content_type="text/html", headers=self._headers)

    async def post(self, request: Request) -> Response:
        """Let a browser in."""
        join = Join.parse(await read_body(request))
        hass = request.app[KEY_HASS]
        entry = household_entry(hass)
        if entry and entry.state is not ConfigEntryState.LOADED:
            return self.answer("starting", HTTPStatus.SERVICE_UNAVAILABLE)
        if not join:
            return self.answer("not-understood", HTTPStatus.BAD_REQUEST)
        # A browser that is in already has its key, which proves more than the code does.
        if not entry or not (entry.runtime_data.find(join.key) or lets_in(entry.data, join.code)):
            return self.answer("no-invitation", HTTPStatus.FORBIDDEN)
        name = entry.runtime_data.join(join.key, join.name, join.choice)
        if name is None:
            return self.answer("taken", HTTPStatus.CONFLICT)
        return self.answer("accepted", name=name, outside=outside_address(hass))


class ReportView(MeetingView):
    """What a browser says."""

    url = "/api/mind_the_meeting/report"
    name = "api:mind_the_meeting:report"

    async def post(self, request: Request) -> Response:
        """Show it."""
        data = await read_body(request)
        entry = household_entry(request.app[KEY_HASS])
        if entry and entry.state is not ConfigEntryState.LOADED:
            return self.answer("starting", HTTPStatus.SERVICE_UNAVAILABLE)
        key = data.get("key")
        if not is_key(key):
            return self.answer("not-understood", HTTPStatus.BAD_REQUEST)
        if not entry or not (browser := entry.runtime_data.find(key)):
            return self.answer("removed", HTTPStatus.GONE)
        if not (message := Message.parse(data)):
            return self.answer("not-understood", HTTPStatus.BAD_REQUEST)
        browser.receive(message)
        return self.answer("accepted")


@callback
def household_entry(hass: HomeAssistant) -> MeetingConfigEntry | None:
    """Return the one entry there is."""
    return hass.config_entries.async_entry_for_domain_unique_id(DOMAIN, DOMAIN)


def outside_address(hass: HomeAssistant) -> str | None:
    """Return where Home Assistant can be reached away from home, if that is encrypted and has a proper name."""
    try:
        return get_url(hass, allow_internal=False, allow_ip=False, require_ssl=True)
    except NoURLAvailableError:
        return None


def policy_for(page: str) -> str:
    """Allow the script and the style in the page, and nothing else.

    The page shares its address with Home Assistant, where the administrator may be signed in.
    """
    script, style = (
        b64encode(sha256(re.search(f"<{tag}>(.*?)</{tag}>", page, re.DOTALL)[1].encode()).digest())
        for tag in ("script", "style")
    )
    return (
        "default-src 'none'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'; "
        f"script-src 'sha256-{script.decode()}'; style-src 'sha256-{style.decode()}'"
    )
