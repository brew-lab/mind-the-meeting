"""The integration in a Home Assistant that exists only in memory. Run with `bun run test:ha`."""

import asyncio
import json
import re
from http import HTTPStatus
from importlib import import_module
from pathlib import Path
from shutil import copy

import pytest
from homeassistant.config_entries import SOURCE_USER, ConfigEntryDisabler, ConfigEntryState
from homeassistant.const import STATE_UNAVAILABLE
from homeassistant.core import callback
from homeassistant.data_entry_flow import FlowResultType
from homeassistant.helpers import device_registry as dr
from homeassistant.helpers import entity_registry as er
from homeassistant.setup import async_setup_component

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
DOMAIN = "onair"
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


@pytest.fixture(autouse=True)
async def home(hass, enable_custom_integrations):
    """A Home Assistant that knows its own address and can load custom integrations."""
    hass.config.internal_url = HOME
    # OnAir too, because the test client allows no new addresses once it has started. Home Assistant itself does.
    for part in ("http", "config", DOMAIN):
        assert await async_setup_component(hass, part, {})


class Extension:
    """Talks to Home Assistant as the extension does: without being logged in."""

    def __init__(self, hass, client):
        self._hass = hass
        self._client = client
        self.answer = {}

    async def post(self, path, **body):
        response = await self._client.post(f"/api/onair/{path}", headers=EXTENSION, **body)
        await self._hass.async_block_till_done()
        # Without this the browser keeps the answer from the extension.
        assert response.headers["Access-Control-Allow-Origin"] == EXTENSION["Origin"]
        self.answer = await response.json()
        assert self.answer["app"] == "onair"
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
    """Choose OnAir under "Add integration" and return what the window shows, and the code in it."""
    window = await hass.config_entries.flow.async_init(DOMAIN, context={"source": SOURCE_USER})
    await hass.async_block_till_done()
    return window, code_in(window)


def code_in(window):
    return re.search(
        r'^<a href="http[^"]+/api/onair/join#([A-Z2-9]{10})" target="_blank"',
        window["description_placeholders"]["link"],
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
    assert (window["title"], window["description"]) == ("OnAir for Google Meet", "invite")
    assert household(hass).state is ConfigEntryState.LOADED
    assert names(hass) == []

    assert await extension.join(code, ANNA, "Anna") == ACCEPTED
    assert extension.answer == {
        "app": "onair",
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
    link = (await response.json())["description_placeholders"]["link"]
    assert link.startswith('<a href="https://home.example/&quot;&gt;&lt;b&gt;/api/onair/join#')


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


# ---- The page behind the link ----------------------------------------------------------------------------------------------


async def test_the_page_allows_only_itself(hass, hass_client_no_auth, code):
    client = await hass_client_no_auth()
    response = await client.get("/api/onair/join?x=<b>")
    page = await response.text()
    assert response.status == HTTPStatus.OK
    # Nothing that came with the request, and nothing about this household.
    assert page == (PROJECT / "custom_components/onair/join.html").read_text("utf-8")
    assert code not in page
    policy = response.headers["Content-Security-Policy"]
    assert re.fullmatch(
        r"default-src 'none'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'; "
        r"script-src 'sha256-[\w+/]{43}='; style-src 'sha256-[\w+/]{43}='",
        policy,
    )
    assert "unsafe" not in policy


# ---- The ready-made automation ---------------------------------------------------------------------------------------------


async def test_the_light_follows_the_camera(hass, extension, code, freezer, tmp_path):
    hass.config.config_dir = str(tmp_path)
    folder = tmp_path / "blueprints" / "automation" / "onair"
    folder.mkdir(parents=True)
    copy(PROJECT / "homeassistant" / "onair-light.yaml", folder)
    await extension.join(code, BEN, "Ben")
    for key in (ANNA, BEN):
        await extension.report(key)
    anna, ben = (household(hass).runtime_data.find(key) for key in (ANNA, BEN))
    # Known only once Home Assistant has loaded it from its own folder.
    parse = import_module("custom_components.onair.message").Message.parse
    asked = [async_mock_service(hass, "light", action) for action in ("turn_on", "turn_off")]
    light = {
        "path": "onair/onair-light.yaml",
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
