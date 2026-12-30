"""The integration in a Home Assistant that exists only in memory. Run with `bun run test:ha`."""

import asyncio
import json
import re
from base64 import b64encode
from hashlib import sha256
from html.parser import HTMLParser
from http import HTTPStatus
from importlib import import_module
from pathlib import Path
from shutil import copy, copytree

import pytest
from homeassistant.config_entries import SOURCE_USER, ConfigEntryDisabler, ConfigEntryState
from homeassistant.const import STATE_UNAVAILABLE
from homeassistant.core import callback
from homeassistant.data_entry_flow import FlowResultType
from homeassistant.helpers import device_registry as dr
from homeassistant.helpers import entity_registry as er
from homeassistant.helpers.entityfilter import (
    INCLUDE_EXCLUDE_BASE_FILTER_SCHEMA,
    convert_include_exclude_filter,
)
from homeassistant.setup import async_setup_component
from homeassistant.util.yaml import parse_yaml

# Before Home Assistant looks for it, or versions before 2026.11 find only the examples of their test package.
import custom_components  # noqa: F401

try:
    from pytest_homeassistant.common import async_fire_time_changed, async_mock_service
except ImportError:  # Home Assistant before 2026.11, whose test package was made by its community.
    from pytest_homeassistant_custom_component.common import (
        async_fire_time_changed,
        async_mock_service,
    )

PROJECT = Path(__file__).parents[2]
INTEGRATION = PROJECT / "custom_components" / "mind_the_meeting"
PAGE = (INTEGRATION / "join.html").read_text("utf-8")
TEXTS = INTEGRATION / "invitation_texts"
ENGLISH = json.loads((INTEGRATION / "translations" / "en.json").read_text("utf-8"))
DOMAIN = "mind_the_meeting"
HOME = "http://homeassistant.local:8123"
EXTENSION = {"Origin": "chrome-extension://mkmmjpfkkhkefjddniepaihhmjmddidc"}
ACCEPTED = (HTTPStatus.OK, "accepted")
REMOVED = (HTTPStatus.GONE, "removed")
STARTING = (HTTPStatus.SERVICE_UNAVAILABLE, "starting")
TAKEN = (HTTPStatus.CONFLICT, "taken")
NO_INVITATION = (HTTPStatus.FORBIDDEN, "no-invitation")
NOT_UNDERSTOOD = (HTTPStatus.BAD_REQUEST, "not-understood")
WEEK = 7 * 24 * 60 * 60

ANNA, BEN, CARA = (letter * 64 for letter in "abc")


def said(phase="none", camera=False, mic=False, healthy=True, **more):
    """What the extension sends, see `HaPayload` in src/shared/contract.ts."""
    return {
        "version": 1,
        "reason": "change",
        "phase": phase,
        "in_call": None if phase == "unknown" else phase == "in_call",
        "lobby": None if phase == "unknown" else phase == "lobby",
        "camera": camera,
        "mic": mic,
        "healthy": healthy,
        "sent_at": "2026-12-30T09:00:00.000Z",
        **more,
    }


@pytest.fixture
def hass_config_dir(tmp_path):
    """A configuration folder with nothing in it but the integration."""
    (tmp_path / "custom_components").symlink_to(PROJECT / "custom_components")
    return str(tmp_path)


@pytest.fixture
def more_languages(request, tmp_path, monkeypatch):
    """Files beside those of the invitation's page, for a test that names them."""
    views = import_module("custom_components.mind_the_meeting.views")
    folder = copytree(views.TEXTS, tmp_path / "invitation_texts")
    for name, text in getattr(request, "param", {}).items():
        (folder / name).write_bytes(text)
    monkeypatch.setattr(views, "TEXTS", folder)


@pytest.fixture(autouse=True)
async def home(hass, enable_custom_integrations, more_languages):
    """A Home Assistant that knows its own address and can load custom integrations."""
    hass.config.internal_url = HOME
    # Mind the Meeting too, because the test client allows no new addresses once it has started. Home Assistant itself does.
    for part in ("http", "config", DOMAIN):
        assert await async_setup_component(hass, part, {})


class Extension:
    """Talks to Home Assistant as the extension does: without being logged in."""

    def __init__(self, hass, client):
        self._hass = hass
        self._client = client
        self.answer = {}

    async def post(self, path, headers=None, **body):
        response = await self._client.post(
            f"/api/mind_the_meeting/{path}", headers={**EXTENSION, **(headers or {})}, **body
        )
        await self._hass.async_block_till_done()
        # Without this the browser keeps the answer from the extension.
        assert response.headers["Access-Control-Allow-Origin"] == EXTENSION["Origin"]
        self.answer = await response.json()
        assert self.answer["app"] == "mind_the_meeting"
        return response.status, self.answer["result"]

    async def join(self, code, key, name, choice=None, **more):
        body = {"version": 1, "code": code, "key": key, "name": name, "choice": choice, **more}
        return await self.post("join", json=body)

    async def report(self, key, message=None):
        return await self.post("report", json={**(message or said()), "key": key})


@pytest.fixture
async def extension(hass, hass_client_no_auth):
    return Extension(hass, await hass_client_no_auth())


async def add(hass):
    """Choose Mind the Meeting under "Add integration" and return what the window shows, and the code in it."""
    window = await hass.config_entries.flow.async_init(DOMAIN, context={"source": SOURCE_USER})
    await hass.async_block_till_done()
    return window, code_in(window)


def code_in(window):
    return re.search(
        r'^<a href="http[^"]+/api/mind_the_meeting/join#([A-Z2-9]{10})" target="_blank"',
        window["description_placeholders"]["link_start"],
    )[1]


def household(hass):
    [entry] = hass.config_entries.async_entries(DOMAIN)
    return entry


def names(hass):
    return [subentry.title for subentry in household(hass).subentries.values()]


async def remove(hass, name):
    entry = household(hass)
    [subentry] = [one for one in entry.subentries.values() if one.title == name]
    hass.config_entries.async_remove_subentry(entry, subentry.subentry_id)
    await hass.async_block_till_done()


@pytest.fixture
async def code(hass, extension):
    """A household with one browser, Anna's."""
    _, code = await add(hass)
    assert await extension.join(code, ANNA, "Anna") == ACCEPTED
    return code


def shown(hass, name="anna"):
    """What the entities show."""
    start = f"{name}_google_meet_"
    states = {
        state.entity_id.split(".")[1].removeprefix(start): state.state
        for state in hass.states.async_all()
        if state.entity_id.split(".")[1].startswith(start)
    }
    parts = ("status", "in_call", "camera", "microphone", "connection", "reading_problem")
    return " ".join(states[part] for part in parts)


@pytest.fixture
def pass_time(hass, freezer):
    """Let the clock run, and every timer with it."""

    async def wait(seconds):
        freezer.tick(seconds)
        async_fire_time_changed(hass)
        await hass.async_block_till_done()

    return wait


# ---- Setting up and inviting ---------------------------------------------------------------------------------------------


async def test_adding_asks_nothing_and_shows_an_invitation(hass, extension):
    window, code = await add(hass)
    assert window["type"] is FlowResultType.CREATE_ENTRY
    assert (window["title"], window["description"]) == ("Mind the Meeting", "invite")
    assert household(hass).state is ConfigEntryState.LOADED
    assert names(hass) == []

    assert await extension.join(code, ANNA, "Anna") == ACCEPTED
    assert extension.answer == {
        "app": "mind_the_meeting",
        "result": "accepted",
        "name": "Anna",
        "outside": None,
    }
    assert names(hass) == ["Anna"]
    # Nobody has said anything yet, so nothing may look like "off".
    assert shown(hass) == "unknown unknown unknown unknown unknown unknown"
    assert await extension.report(ANNA, said("in_call", camera=True)) == ACCEPTED
    assert shown(hass) == "in_call on on off on off"


async def test_the_link_uses_the_address_in_the_browser(hass, hass_client):
    client = await hass_client()
    response = await client.post(
        "/api/config/config_entries/flow",
        json={"handler": DOMAIN},
        headers={"HA-Frontend-Base": 'https://home.example/"><b>'},
    )
    link = (await response.json())["description_placeholders"]["link_start"]
    assert link.startswith(
        '<a href="https://home.example/&quot;&gt;&lt;b&gt;/api/mind_the_meeting/join#'
    )


async def test_adding_it_again_shows_the_same_invitation(hass, extension, code, pass_time):
    await pass_time(WEEK - 60)
    window, again = await add(hass)
    assert (window["type"], window["step_id"]) == (FlowResultType.FORM, "invite")
    assert again == code
    done = await hass.config_entries.flow.async_configure(window["flow_id"], {})
    assert (done["type"], done["reason"]) == (FlowResultType.ABORT, "invited")
    assert household(hass)
    # It has a new week now.
    await pass_time(WEEK - 60)
    assert await extension.join(code, BEN, "Ben") == ACCEPTED


async def test_the_button_on_the_page_of_the_integration(hass, extension, code, pass_time):
    await pass_time(WEEK + 1)
    assert await extension.join(code, BEN, "Ben") == NO_INVITATION
    subentries = hass.config_entries.subentries
    window = await subentries.async_init(
        (household(hass).entry_id, "browser"), context={"source": SOURCE_USER}
    )
    # Links that were sent before work again.
    assert code_in(window) == code
    assert await extension.join(code, BEN, "Ben") == ACCEPTED
    done = await subentries.async_configure(window["flow_id"], {})
    assert (done["type"], done["reason"]) == (FlowResultType.ABORT, "invited")
    assert names(hass) == ["Anna", "Ben"]


async def test_a_window_left_open_in_another_tab_is_not_in_the_way(hass, code):
    for _ in range(2):
        window, again = await add(hass)
        assert (window["type"], again) == (FlowResultType.FORM, code)


async def test_every_text_has_its_words(hass, extension, code):
    """Home Assistant shows nothing, or a bare key, where they are missing."""
    link = f'<a href="{HOME}/api/mind_the_meeting/join#{code}" target="_blank" rel="noreferrer">'
    start = f"{link}Connect a computer or invite someone</a>\n\nIt opens in a new tab."
    config, invite = ENGLISH["config"], ENGLISH["config_subentries"]["browser"]
    window, _ = await add(hass)
    placeholders = window["description_placeholders"]
    for text in (config["step"]["invite"], invite["step"]["user"]):
        assert text["description"].format(**placeholders).startswith(start)
    assert start in config["create_entry"]["invite"].format(**placeholders)
    # What the flows can end with, see config_flow.py.
    assert (*config["abort"], *invite["abort"]) == ("invited", "removed", "invited")

    entities = er.async_get(hass).entities.values()
    assert len(entities) == 6
    for entity in entities:
        texts = ENGLISH["entity"][entity.domain][entity.translation_key]
        assert entity.original_name == texts["name"]
    phases = set(hass.states.get("sensor.anna_google_meet_status").attributes["options"])
    status = ENGLISH["entity"]["sensor"]["status"]
    assert set(status["state"]) == phases
    for device in ("camera", "microphone"):
        attributes = ENGLISH["entity"]["binary_sensor"][device]["state_attributes"]
        assert attributes == {"status": status}


# ---- Letting browsers in ---------------------------------------------------------------------------------------------------


async def test_only_the_code_lets_a_new_browser_in(hass, extension, code):
    for wrong in ("", "AAAAAAAAAA", code.lower(), f"{code}A", "ä"):
        assert await extension.join(wrong, BEN, "Ben") == NO_INVITATION
    # However often: a limit would let strangers lock out the family.
    for _ in range(50):
        assert await extension.join("AAAAAAAAAA", BEN, "Ben") == NO_INVITATION
    assert names(hass) == ["Anna"]
    assert await extension.join(code, BEN, "Ben") == ACCEPTED


async def test_the_same_browser_keeps_its_name(hass, extension, code, pass_time):
    """Its answer got lost, or it comes from another address."""
    assert await extension.join(code, ANNA, "Anna") == ACCEPTED
    assert await extension.join(code, ANNA, "Somebody") == ACCEPTED
    assert extension.answer["name"] == "Anna"
    await pass_time(WEEK + 1)
    assert await extension.join("AAAAAAAAAA", ANNA, "Anna") == ACCEPTED
    assert names(hass) == ["Anna"]


async def test_a_taken_name_can_be_replaced(hass, extension, code):
    """After a reinstall, automations go on working."""
    before = {entry.entity_id: entry.unique_id for entry in er.async_get(hass).entities.values()}
    await extension.report(ANNA, said("in_call", camera=True, mic=True))
    assert await extension.join(code, BEN, "anna") == TAKEN
    assert await extension.report(BEN) == REMOVED
    assert await extension.join(code, BEN, "anna", "replace") == ACCEPTED
    assert extension.answer["name"] == "Anna"
    assert names(hass) == ["Anna"]
    # The old browser hears it, and can no longer say anything.
    assert await extension.report(ANNA) == REMOVED
    assert shown(hass) == "in_call on on on on off"
    assert await extension.report(BEN) == ACCEPTED
    assert shown(hass) == "none off off off unknown off"
    after = {entry.entity_id: entry.unique_id for entry in er.async_get(hass).entities.values()}
    assert after == before


async def test_a_taken_name_can_be_kept_twice(hass, extension, code):
    assert await extension.join(code, BEN, "Anna", "keep-both") == ACCEPTED
    assert extension.answer["name"] == "Anna 2"
    assert await extension.join(code, CARA, "ANNA", "keep-both") == ACCEPTED
    assert extension.answer["name"] == "ANNA 3"
    await extension.report(BEN, said("in_call", camera=True))
    assert shown(hass, "anna_2") == "in_call on on off on off"
    assert shown(hass) == "unknown unknown unknown unknown unknown unknown"


async def test_someone_new_does_not_disturb_the_others(hass, extension, code):
    await extension.report(ANNA, said("in_call", camera=True, mic=True))
    changes = []

    @callback
    def note(event):
        changes.append(event.data["entity_id"])

    hass.bus.async_listen("state_changed", note)
    assert await extension.join(code, BEN, "Ben") == ACCEPTED
    await extension.report(BEN, said("lobby"))
    assert changes
    assert all("ben_google_meet" in entity_id for entity_id in changes)
    assert shown(hass) == "in_call on on on on off"
    assert shown(hass, "ben") == "lobby off off off on off"


async def test_every_browser_is_a_device_of_its_own(hass, extension, code):
    await extension.join(code, BEN, "Ben")
    entry = household(hass)
    devices = dr.async_entries_for_config_entry(dr.async_get(hass), entry.entry_id)
    assert {device.name for device in devices} == {"Anna Google Meet", "Ben Google Meet"}
    # Home Assistant removes what belongs to a browser together with it.
    for browser in entry.subentries.values():
        [device] = [one for one in devices if one.name == f"{browser.title} Google Meet"]
        entities = er.async_entries_for_device(er.async_get(hass), device.id)
        assert len(entities) == 6
        assert {one.config_subentry_id for one in entities} == {browser.subentry_id}


async def test_names_are_cleaned(hass, extension, code):
    assert await extension.join(code, BEN, "  Ben\n\u202e\x00 of   the attic ") == ACCEPTED
    assert extension.answer["name"] == "Ben of the attic"
    assert await extension.join(code, CARA, "x" * 500) == ACCEPTED
    assert extension.answer["name"] == "x" * 40


@pytest.mark.parametrize(
    ("typed", "kept"),
    [
        ("علی\u200cرضا", "علی\u200cرضا"),
        ("ශ්\u200dරී", "ශ්\u200dරී"),
        ("👨\u200d👩\u200d👧", "👨\u200d👩\u200d👧"),
        # Between nothing they are only invisible.
        ("\u200cAnna \u200d Lee\u200d", "Anna Lee"),
        ("x" * 39 + "\u200dx", "x" * 39),
    ],
)
async def test_names_in_every_script_keep_their_spelling(hass, extension, code, typed, kept):
    assert await extension.join(code, BEN, typed) == ACCEPTED
    assert extension.answer["name"] == kept
    assert await extension.join(code, CARA, "\u200c\u200d") == NOT_UNDERSTOOD


async def test_the_outside_address_is_only_named_when_it_is_safe(hass, extension, code):
    for address, named in [
        ("https://home.example", "https://home.example"),
        ("https://home.example:8443", "https://home.example:8443"),
        ("http://home.example", None),
        ("https://203.0.113.7", None),
    ]:
        hass.config.external_url = address
        assert await extension.join(code, ANNA, "Anna") == ACCEPTED
        assert extension.answer["outside"] == named


# ---- What browsers say -----------------------------------------------------------------------------------------------------


async def test_every_phase(hass, extension, code):
    for message, expected in [
        (said("lobby", camera=True, mic=True), "lobby off on on on off"),
        (said("in_call", camera=True, mic=None), "in_call on on unknown on off"),
        (said("unknown", camera=None, mic=None), "unknown unknown unknown unknown on off"),
        (said("unknown", None, None, healthy=False), "unknown unknown unknown unknown on on"),
        (said(), "none off off off unknown off"),
    ]:
        assert await extension.report(ANNA, message) == ACCEPTED
        assert shown(hass) == expected


async def test_what_is_not_understood_changes_nothing(hass, extension, code):
    await extension.report(ANNA, said("in_call", camera=True, mic=True))
    without_camera = said()
    del without_camera["camera"]
    for message in (
        said(version=2),
        said("elsewhere"),
        said(camera="yes"),
        said(healthy=None),
        without_camera,
    ):
        assert await extension.report(ANNA, message) == NOT_UNDERSTOOD
    joins = (
        {"version": 2},
        {"name": " \n "},
        {"name": None},
        {"key": "A" * 64},
        {"key": "a" * 63},
        {"code": 7},
        {"choice": "delete"},
    )
    for wrong in joins:
        body = {"version": 1, "code": code, "key": BEN, "name": "Ben", **wrong}
        assert await extension.post("join", json=body) == NOT_UNDERSTOOD
    assert names(hass) == ["Anna"]
    assert shown(hass) == "in_call on on on on off"


@pytest.mark.parametrize("path", ["join", "report"])
async def test_nonsense_from_strangers(extension, code, path):
    long = json.dumps({**said(), "key": ANNA, "more": "x" * 5000})
    for body in (b"", b"off", b"[]", b"null", b"\xff\xfe", b"[" * 4000, long.encode()):
        assert await extension.post(path, data=body) == NOT_UNDERSTOOD


@pytest.mark.parametrize("path", ["join", "report"])
async def test_a_body_that_cannot_be_unpacked(extension, code, path):
    answer = await extension.post(path, data=b"not packed", headers={"Content-Encoding": "gzip"})
    assert answer == NOT_UNDERSTOOD


async def test_silence_clears_everything_and_says_why(hass, extension, code, pass_time):
    await extension.report(ANNA, said("in_call", camera=True, mic=True))
    changes = []

    @callback
    def note(event):
        changes.append(event.data["entity_id"].split("google_meet_")[1])

    hass.bus.async_listen("state_changed", note)
    await pass_time(110)
    assert shown(hass) == "in_call on on on on off"
    await pass_time(11)
    assert shown(hass) == "unknown off off off off off"
    # An automation that waits for "off" can already see that the connection went.
    assert changes[0] == "connection"
    assert sorted(changes[1:]) == ["camera", "in_call", "microphone", "status"]
    # The computer wakes up, still in the call.
    await extension.report(ANNA, said("in_call", camera=True, mic=True))
    assert shown(hass) == "in_call on on on on off"


async def test_heartbeats_keep_a_call_alive_and_between_calls_silence_is_normal(
    hass, extension, code, pass_time
):
    for _ in range(6):
        await extension.report(ANNA, said("in_call", camera=True, mic=True, reason="heartbeat"))
        await pass_time(60)
    assert shown(hass) == "in_call on on on on off"
    await extension.report(ANNA)
    await pass_time(3600)
    assert shown(hass) == "none off off off unknown off"


async def test_a_restart_keeps_the_state_but_not_forever(hass, extension, code, pass_time):
    await extension.report(ANNA, said("in_call", camera=True, mic=False))
    await pass_time(2)
    assert await hass.config_entries.async_reload(household(hass).entry_id)
    await hass.async_block_till_done()
    assert shown(hass) == "in_call on on off on off"
    await pass_time(121)
    assert shown(hass) == "unknown off off off off off"
    # Someone can join after it, too.
    assert await extension.join(code, BEN, "Ben") == ACCEPTED
    assert shown(hass, "ben") == "unknown unknown unknown unknown unknown unknown"


@pytest.mark.parametrize(
    ("stored", "expected"),
    [
        (
            {"phase": "in_call", "in_call": True, "camera": True, "hand_raised": True},
            "in_call on on unknown unknown unknown",
        ),
        (
            {"phase": "elsewhere", "in_call": True, "camera": "on", "connected": True},
            "unknown on unknown unknown on unknown",
        ),
        (
            {"phase": "lobby", "in_call": False, "camera": True, "microphone": True},
            "lobby off on on unknown unknown",
        ),
        (
            {"phase": "presenting", "in_call": None, "camera": True, "microphone": True},
            "unknown unknown on on unknown unknown",
        ),
    ],
)
async def test_what_another_version_stored_is_understood_as_far_as_possible(
    hass, extension, code, hass_storage, pass_time, stored, expected
):
    await extension.report(ANNA)
    await pass_time(2)
    entry = household(hass)
    [anna] = entry.subentries
    hass_storage[f"{DOMAIN}.{anna}"]["data"] = stored
    assert await hass.config_entries.async_reload(entry.entry_id)
    await hass.async_block_till_done()
    assert shown(hass) == expected
    # It ends by itself too, when nothing more is heard.
    await pass_time(121)
    assert shown(hass) == "unknown off off off off unknown"
    assert await extension.report(ANNA) == ACCEPTED
    assert shown(hass) == "none off off off unknown off"


@pytest.mark.parametrize(
    "file",
    [{"version": 2}, {"data": ["in_call"]}, {"data": "in_call"}, {"data": 7}],
)
async def test_one_file_that_cannot_be_read_stops_nobody(
    hass, extension, code, hass_storage, pass_time, file
):
    await extension.join(code, BEN, "Ben")
    for key in (ANNA, BEN):
        await extension.report(key, said("in_call", camera=True))
    await pass_time(2)
    entry = household(hass)
    [ben] = [one.subentry_id for one in entry.subentries.values() if one.title == "Ben"]
    hass_storage[f"{DOMAIN}.{ben}"].update(file)
    assert await hass.config_entries.async_reload(entry.entry_id)
    await hass.async_block_till_done()
    assert shown(hass) == "in_call on on off on off"
    assert shown(hass, "ben") == "unknown unknown unknown unknown unknown unknown"
    # And it is kept again from now on.
    await extension.report(BEN)
    await pass_time(2)
    assert await hass.config_entries.async_reload(entry.entry_id)
    await hass.async_block_till_done()
    assert shown(hass, "ben") == "none off off off unknown off"


# ---- Removing --------------------------------------------------------------------------------------------------------------


async def test_while_it_starts_nobody_is_told_to_start_over(hass, extension, code):
    entry = household(hass)
    assert await hass.config_entries.async_unload(entry.entry_id)
    assert hass.states.get("binary_sensor.anna_google_meet_camera").state == STATE_UNAVAILABLE
    assert await extension.report(ANNA) == STARTING
    assert await extension.join(code, BEN, "Ben") == STARTING
    # Nor while someone has switched it off.
    await hass.config_entries.async_set_disabled_by(entry.entry_id, ConfigEntryDisabler.USER)
    assert await extension.report(ANNA) == STARTING


async def test_a_removed_browser_cannot_return_with_the_old_link(
    hass, extension, code, hass_storage, pass_time
):
    await extension.join(code, BEN, "Ben")
    await extension.report(BEN, said("in_call", camera=True, mic=True))
    await extension.report(ANNA, said("in_call"))
    await pass_time(2)
    entry = household(hass)
    [ben] = [one.subentry_id for one in entry.subentries.values() if one.title == "Ben"]
    assert f"{DOMAIN}.{ben}" in hass_storage

    await remove(hass, "Ben")
    assert await extension.report(BEN) == REMOVED
    assert await extension.join(code, BEN, "Ben") == NO_INVITATION
    assert f"{DOMAIN}.{ben}" not in hass_storage
    assert not [one for one in er.async_get(hass).entities if "ben_google_meet" in one]
    # Nothing of Ben wakes up later, and Anna notices nothing.
    assert shown(hass) == "in_call on off off on off"
    await extension.report(ANNA, said("in_call"))
    await pass_time(119)
    assert shown(hass) == "in_call on off off on off"

    _, new = await add(hass)
    assert new != code
    assert await extension.join(new, BEN, "Ben") == ACCEPTED


async def test_nor_when_it_was_removed_while_the_integration_was_off(
    hass, extension, code, hass_storage, pass_time
):
    await extension.join(code, BEN, "Ben")
    await extension.report(BEN)
    await pass_time(2)
    entry = household(hass)
    [ben] = [one.subentry_id for one in entry.subentries.values() if one.title == "Ben"]
    disable = hass.config_entries.async_set_disabled_by
    await disable(entry.entry_id, ConfigEntryDisabler.USER)
    await remove(hass, "Ben")
    await disable(entry.entry_id, None)
    await hass.async_block_till_done()
    assert await extension.join(code, BEN, "Ben") == NO_INVITATION
    assert f"{DOMAIN}.{ben}" not in hass_storage
    assert await extension.report(ANNA) == ACCEPTED

    # Once: the new invitation outlives the next restart.
    _, new = await add(hass)
    assert await hass.config_entries.async_reload(entry.entry_id)
    assert await extension.join(new, BEN, "Ben") == ACCEPTED


async def test_removing_everything_leaves_nothing(hass, extension, code, hass_storage, pass_time):
    await extension.report(ANNA, said("in_call", camera=True, mic=True))
    await pass_time(2)
    entry = household(hass)
    [anna] = entry.subentries
    assert f"{DOMAIN}.{anna}" in hass_storage
    await hass.config_entries.async_remove(entry.entry_id)
    await hass.async_block_till_done()
    assert f"{DOMAIN}.{anna}" not in hass_storage
    assert not er.async_get(hass).entities.get_entries_for_config_entry_id(entry.entry_id)
    assert await extension.report(ANNA) == REMOVED
    assert await extension.join(code, ANNA, "Anna") == NO_INVITATION
    # And it can be added again.
    _, new = await add(hass)
    assert await extension.join(new, ANNA, "Anna") == ACCEPTED


async def test_the_key_itself_is_not_kept(hass, extension, code):
    kept = json.dumps([dict(one.data) for one in household(hass).subentries.values()])
    assert ANNA not in kept


async def test_the_guide_keeps_every_call_out_of_the_history(hass, extension, code):
    """With the globs in homeassistant/README.md, also when nothing of a name is left in the entities."""
    for key, name in ((BEN, "😀"), (CARA, ".")):
        assert await extension.join(code, key, name) == ACCEPTED
    guide = (PROJECT / "homeassistant" / "README.md").read_text("utf-8")
    recorder, purge = (
        parse_yaml(block) for block in re.findall(r"```yaml\n(.*?)```", guide, re.DOTALL)
    )
    globs = recorder["recorder"]["exclude"]["entity_globs"]
    assert purge["data"]["entity_globs"] == globs
    records = convert_include_exclude_filter(
        INCLUDE_EXCLUDE_BASE_FILTER_SCHEMA({"exclude": {"entity_globs": globs}})
    )
    entities = er.async_get(hass).entities
    assert len(entities) == 18
    assert "binary_sensor.google_meet_camera" in entities
    assert not [entity_id for entity_id in entities if records(entity_id)]


# ---- The page behind the link ----------------------------------------------------------------------------------------------


async def test_the_page_allows_only_itself(hass, hass_client_no_auth, code):
    client = await hass_client_no_auth()
    response = await client.get("/api/mind_the_meeting/join?x=<b>")
    page = await response.text()
    assert response.status == HTTPStatus.OK
    # Nothing that came with the request, and nothing about this household.
    before, after = re.split(r"(?<=json\">)\s*{}\s*(?=<)", PAGE)
    assert page.startswith(before)
    assert page.endswith(after)
    assert code not in page
    policy = response.headers["Content-Security-Policy"]
    assert re.fullmatch(
        r"default-src 'none'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'; "
        r"script-src 'sha256-[\w+/]{43}='; style-src 'sha256-[\w+/]{43}='",
        policy,
    )
    assert "unsafe" not in policy


class Words(HTMLParser):
    """The words in the page, by their key."""

    def __init__(self):
        super().__init__()
        self.found = {}
        self._key = None

    def handle_starttag(self, tag, attrs):
        attrs = dict(attrs)
        self._key = attrs.get("data-text")
        if label := attrs.get("data-label"):
            self._keep(label, attrs["aria-label"])

    def handle_data(self, data):
        if self._key:
            self._keep(self._key, " ".join(data.split()))
            self._key = None

    def _keep(self, key, text):
        assert self.found.setdefault(key, text) == text


async def test_the_english_in_the_page_is_the_english_in_its_file():
    """The page has it too, so that it works without its script and with a broken file."""
    words = Words()
    words.feed(PAGE)
    assert words.found == json.loads((TEXTS / "en.json").read_text("utf-8"))


async def languages_of(client):
    response = await client.get("/api/mind_the_meeting/join")
    page = await response.text()
    script = re.search(r"<script>(.*?)</script>", page, re.DOTALL)[1]
    seal = b64encode(sha256(script.encode()).digest()).decode()
    assert f"script-src 'sha256-{seal}'" in response.headers["Content-Security-Policy"]
    assert f"<script>{script}</script>" in PAGE
    texts = re.search(r'<script id="texts" type="application/json">(.*?)</script>', page)[1]
    # Nothing in it can end the element, or start another.
    assert "<" not in texts
    return json.loads(texts)


async def test_the_page_has_every_language_that_has_a_file(hass_client_no_auth):
    languages = await languages_of(await hass_client_no_auth())
    assert languages == {file.stem: json.loads(file.read_text("utf-8")) for file in TEXTS.iterdir()}
    for language, texts in languages.items():
        assert not texts.keys() - languages["en"].keys(), language


@pytest.mark.parametrize(
    "more_languages",
    [
        {
            "xx.json": '{"title": "Žlutý </script><b>&", "link": "", "phone": 7}'.encode(),
            "broken.json": b'{"title": "Half a',
            "list.json": b"[]",
            "bytes.json": b"\xff\xfe",
            "empty.json": b"",
            "nothing.json": b"{}",
            "notes.txt": b"Not a language.",
        }
    ],
    indirect=True,
)
async def test_a_language_is_a_file_and_a_bad_one_is_left_out(hass, hass_client_no_auth):
    languages = await languages_of(await hass_client_no_auth())
    assert languages.keys() == {file.stem for file in TEXTS.iterdir()} | {"xx"}
    # Only what is translated, so that the rest stays English.
    assert languages["xx"] == {"title": "Žlutý </script><b>&"}
    window, _ = await add(hass)
    assert window["type"] is FlowResultType.CREATE_ENTRY


@pytest.mark.parametrize("more_languages", [{"en.json": b"oops"}], indirect=True)
async def test_the_page_works_without_any_file(hass_client_no_auth):
    assert "en" not in await languages_of(await hass_client_no_auth())


# ---- The ready-made automation ---------------------------------------------------------------------------------------------


async def test_the_light_follows_the_camera(hass, extension, code, freezer, tmp_path):
    hass.config.config_dir = str(tmp_path)
    folder = tmp_path / "blueprints" / "automation" / "mind_the_meeting"
    folder.mkdir(parents=True)
    copy(PROJECT / "homeassistant" / "meeting-light.yaml", folder)
    await extension.join(code, BEN, "Ben")
    for key in (ANNA, BEN):
        await extension.report(key)
    anna, ben = (household(hass).runtime_data.find(key) for key in (ANNA, BEN))
    # Known only once Home Assistant has loaded it from its own folder.
    parse = import_module("custom_components.mind_the_meeting.message").Message.parse
    asked = [async_mock_service(hass, "light", action) for action in ("turn_on", "turn_off")]
    light = {
        "path": "mind_the_meeting/meeting-light.yaml",
        "input": {
            "light": "light.door",
            "cameras": [
                "binary_sensor.anna_google_meet_camera",
                "binary_sensor.ben_google_meet_camera",
            ],
        },
    }
    assert await async_setup_component(hass, "automation", {"automation": {"use_blueprint": light}})
    await hass.async_block_till_done()

    async def after(seconds, message=None, who=anna):
        """What the light is told within this time, even if more than once."""
        for calls in asked:
            calls.clear()
        if message:
            who.receive(parse(message))
        # Not `async_block_till_done`: that would wait for the automation, which waits for the clock.
        for step in (0, seconds):
            for _ in range(100):
                await asyncio.sleep(0)
            freezer.tick(step)
            async_fire_time_changed(hass)
        for _ in range(100):
            await asyncio.sleep(0)
        return [calls[0].service for calls in asked if calls]

    camera_on = said("in_call", camera=True, mic=True)
    assert "turn_on" not in await after(2, said("lobby", camera=True, mic=True))
    assert await after(2, camera_on) == ["turn_on"]
    assert await after(2, said("in_call", camera=False, mic=True)) == ["turn_off"]

    # The computer falls asleep with the camera on: the light is left alone for a while, then goes off.
    assert await after(2, camera_on) == ["turn_on"]
    assert await after(110) == []
    assert await after(10) == []
    assert await after(2) == []
    assert await after(290) == []
    assert await after(20) == ["turn_off"]

    # Someone else's camera keeps it on, and someone else's lost connection does not hold it up.
    assert await after(2, camera_on) == ["turn_on"]
    assert await after(2, camera_on, ben) == ["turn_on"]
    assert "turn_off" not in await after(2, said())
    assert await after(2, said(), ben) == ["turn_off"]
    assert await after(2, said("lobby", camera=True), ben) == ["turn_off"]
    await after(121)
    assert await after(302) == ["turn_off"]
    assert await after(2, camera_on) == ["turn_on"]
    assert await after(2, said()) == ["turn_off"]

    # When the test ends all sensors go away, and the automation would wait for them to come back.
    await hass.services.async_call("automation", "turn_off", {"entity_id": "all"}, blocking=True)
