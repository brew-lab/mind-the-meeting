"""The addresses that the extension and the invitation use. Anyone can reach them, without signing in."""

import json
import re
from base64 import b64encode
from hashlib import sha256
from http import HTTPStatus
from pathlib import Path
from typing import Any

from aiohttp.web import FileResponse, HTTPNotFound, Request, Response, StreamResponse
from homeassistant.config_entries import ConfigEntryState
from homeassistant.core import HomeAssistant, callback
from homeassistant.exceptions import HomeAssistantError
from homeassistant.helpers.http import HomeAssistantView
from homeassistant.helpers.network import NoURLAvailableError, get_url
from homeassistant.util.json import load_json_object

from .config_flow import async_tell_windows
from .const import DOMAIN
from .household import Household, MeetingConfigEntry
from .invitation import JOIN_PATH, lets_in
from .message import Join, Message, read_body
from .sealed import seal, unseal

# Of what goes over the line. The extension has the same one.
VERSION = 1

# For every result but the good ones. See docs/design.md.
STATUS = {
    "not-understood": HTTPStatus.BAD_REQUEST,
    "no-invitation": HTTPStatus.FORBIDDEN,
    "taken": HTTPStatus.CONFLICT,
    "too-late": HTTPStatus.CONFLICT,
    "removed": HTTPStatus.GONE,
    "starting": HTTPStatus.SERVICE_UNAVAILABLE,
}

PAGE = Path(__file__).parent / "join.html"
ICON = Path(__file__).parent / "brand" / "icon.png"
# The words of the page, with a file for each language, named as in translations: de.json, pt-BR.json, zh-Hans.json. A new
# language needs nothing else.
TEXTS = Path(__file__).parent / "invitation_texts"
PLACE_FOR_TEXTS = re.compile(
    r'(?<=<script id="texts" type="application/json">)\s*{}\s*(?=</script>)'
)


async def async_register_views(hass: HomeAssistant) -> None:
    """Start listening."""
    page = await hass.async_add_executor_job(read_page)
    hass.http.register_view(JoinView(hass, page))
    hass.http.register_view(ReportView(hass))
    hass.http.register_view(IconView(hass))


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


class Refusal(Exception):
    """Something is not done. The text is a result that the extension knows."""


class IconView(HomeAssistantView):
    """Tells the extension's starting page that Mind the Meeting is here, by being a picture that loads."""

    url = "/api/mind_the_meeting/icon.png"
    name = "api:mind_the_meeting:icon"
    requires_auth = False

    def __init__(self, hass: HomeAssistant) -> None:
        """Belong to this Home Assistant."""
        self._hass = hass

    async def get(self, request: Request) -> StreamResponse:
        """Show our icon, but not after Mind the Meeting was removed."""
        if not household_entry(self._hass):
            raise HTTPNotFound
        return FileResponse(ICON, headers={"Cache-Control": "no-store"})


class MeetingView(HomeAssistantView):
    """Answers the extension.

    `cors_allowed` lets the extension read the answer without access to this address, so nobody has to grant it.

    `app` tells the extension that Mind the Meeting answered, and not something else at the same address. Refusals are plain answers:
    raising HTTPUnauthorized would count as a failed login and can ban the household's own address.

    Everything else is sealed, because many homes have only plain http. That something was accepted is said about the box that it
    was in, which proves to the extension who has read it.
    """

    requires_auth = False
    cors_allowed = True

    # The result when nobody here knows the browser.
    stranger: str

    def __init__(self, hass: HomeAssistant) -> None:
        """Belong to this Home Assistant."""
        self._hass = hass

    async def post(self, request: Request) -> Response:
        """Say who this is, or take what was sealed for it."""
        data = await read_body(request)
        try:
            return self._answer_to(data)
        except Refusal as refusal:
            return self.answer(str(refusal))

    def _answer_to(self, data: dict[str, Any]) -> Response:
        entry = household_entry(self._hass)
        if entry and entry.state is not ConfigEntryState.LOADED:
            raise Refusal("starting")
        if data.get("version") != VERSION:
            raise Refusal("not-understood")
        if not entry:
            raise Refusal(self.stranger)
        household = entry.runtime_data
        if "box" not in data:
            return self.answer("go-on", key=household.key, challenge=household.new_challenge())
        key, box = data.get("key"), data["box"]
        shared = household.shared_key(key)
        said = unseal(shared, box) if shared else None
        if said is None:
            raise Refusal("not-understood")
        return self.answer("accepted", box=seal(shared, self.take(entry, key, said), about=box))

    def take(self, entry: MeetingConfigEntry, key: str, said: dict[str, Any]) -> dict[str, Any]:
        """Do what the browser with this key says, if it is `asked_at` a good time, and return what only it may know."""
        raise NotImplementedError

    def asked_at(self, household: Household, said: dict[str, Any]) -> float:
        """Return when the question was asked that this belongs to. It cannot be used again.

        Only once it is clear that the sender may say this. A stranger who listens could use up everybody's challenges otherwise.
        """
        if (asked := household.use_challenge(said.get("challenge"))) is None:
            raise Refusal("too-late")
        return asked

    def answer(self, result: str, **more: str) -> Response:
        """Return a result that the extension knows."""
        status = STATUS.get(result, HTTPStatus.OK)
        return self.json({"app": DOMAIN, "result": result, **more}, status)


class JoinView(MeetingView):
    """The page behind the invitation, and the request to be let in."""

    url = JOIN_PATH
    name = "api:mind_the_meeting:join"
    stranger = "no-invitation"

    def __init__(self, hass: HomeAssistant, page: str) -> None:
        """Keep the page. It is the same for everyone, and nothing from a request is written into it."""
        super().__init__(hass)
        self._page = page
        self._headers = {"Content-Security-Policy": policy_for(page), "Cache-Control": "no-cache"}

    async def get(self, request: Request) -> Response:
        """Show the page."""
        return Response(text=self._page, content_type="text/html", headers=self._headers)

    def take(self, entry: MeetingConfigEntry, key: str, said: dict[str, Any]) -> dict[str, Any]:
        """Let a browser in."""
        household = entry.runtime_data
        if not (join := Join.parse(said)):
            raise Refusal("not-understood")
        # A browser that is in already has its key, which proves more than the code does.
        if not household.find(key) and not lets_in(entry.data, join.code):
            raise Refusal(self.stranger)
        self.asked_at(household, said)
        name = household.join(key, join.name, join.choice)
        if name is None:
            raise Refusal("taken")
        async_tell_windows(self._hass, entry, name)
        return {"name": name, "outside": outside_address(self._hass)}


class ReportView(MeetingView):
    """What a browser says."""

    url = "/api/mind_the_meeting/report"
    name = "api:mind_the_meeting:report"
    stranger = "removed"

    def take(self, entry: MeetingConfigEntry, key: str, said: dict[str, Any]) -> dict[str, Any]:
        """Show it."""
        household = entry.runtime_data
        if not (browser := household.find(key)):
            raise Refusal(self.stranger)
        if not (message := Message.parse(said)):
            raise Refusal("not-understood")
        if not browser.receive(message, self.asked_at(household, said)):
            raise Refusal("too-late")
        return {}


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
    """Allow the script, the style and the pictures that are written into the page, and nothing else.

    The page shares its address with Home Assistant, where the administrator may be signed in.
    """
    script, style = (
        b64encode(sha256(re.search(f"<{tag}>(.*?)</{tag}>", page, re.DOTALL)[1].encode()).digest())
        for tag in ("script", "style")
    )
    return (
        "default-src 'none'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'; img-src data:; "
        f"script-src 'sha256-{script.decode()}'; style-src 'sha256-{style.decode()}'"
    )
