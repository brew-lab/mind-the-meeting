# OnAir in Home Assistant

The **OnAir for Google Meet** integration takes messages from the browser extension and shows them as sensors, for each person
their own. The extension sends one when a Google Meet call starts, changes or ends, and every 30 seconds while you are in a
call or its lobby.

Needs Home Assistant 2025.12 or newer. Tried by hand with 2026.12, and tested automatically with five versions from 2025.12 to
2026.10.

## Set it up

1. Install the integration. Until it can be [installed from Home Assistant](../docs/release.md), copy the folder
   [`custom_components/onair`](../custom_components/onair) into the `custom_components` folder next to your
   `configuration.yaml`, and restart Home Assistant. Make that folder if it isn't there.
2. Go to **Settings > Devices & services > Add integration** and choose **OnAir for Google Meet**.
3. Open **Connect a computer or invite someone**. On that page you connect the computer you are at, and copy an invitation for
   the people you live with.

Only an administrator can do this, and only once. The others need no account in Home Assistant: they open the link in the
browser they use for Meet, and type their name.

## Invitations

- There is one invitation for everybody. It works for 7 days.
- **See it again:** under **Settings > Devices & services > OnAir for Google Meet**, choose **Connect or invite**. That gives
  it 7 new days, also in messages that you sent before.
- **Make it useless:** remove a browser, as below. That makes a new invitation, and the old one stops working at once.
- Whoever has the link can add a browser with a name of their choice, as long as it works. They cannot see anything in Home
  Assistant or change anything else.
- The link holds the address at which you opened Home Assistant. Open it at one that the others can use too, such as
  `http://homeassistant.local:8123`, and not `localhost`.

### When a name is taken

OnAir asks what you want:

- **Replace it**, after a reinstall or on a new computer. The sensors stay the same, so automations go on working, and the old
  browser is disconnected.
- **Keep both**, for a second computer of the same person. It becomes "Anna 2".

## The sensors

Someone who connects as Anna gets the device **Anna Google Meet**:

| Entity                                           | What it means                                                              |
| ------------------------------------------------ | -------------------------------------------------------------------------- |
| `binary_sensor.anna_google_meet_in_call`         | Anna is in a call                                                          |
| `binary_sensor.anna_google_meet_camera`          | The camera is on in Meet                                                   |
| `binary_sensor.anna_google_meet_microphone`      | The microphone is live in Meet                                             |
| `sensor.anna_google_meet_status`                 | Not in a call, in the lobby or in a call: `none`, `lobby`, `in_call`       |
| `binary_sensor.anna_google_meet_connection`      | Whether messages still arrive during a call                                |
| `binary_sensor.anna_google_meet_reading_problem` | The extension can probably no longer read Meet, for example after a change |

In the lobby, camera and microphone show what you would join with. For "people can see me", check **In call** as well, or the
attribute `status` of the camera, which says the same as the status sensor.

### Off is not the same as unknown

- **Off** means the extension looked and it is off.
- **Unknown** means it could not tell. Treat it as "maybe on".
- **Off, and Connection is off too**: the messages stopped without a goodbye, because the browser closed, the laptop went
  to sleep or the network failed. After two minutes the integration clears the sensors itself. It does not know whether
  the camera is really off.

**Connection** is `on` while messages arrive, `off` when they stopped too early, and `unknown` between calls. Unknown is
normal there: the extension is silent when you are not in a call. It stays `off` until the next message.

### In your own automations

- Trigger on `to: "off"`, without `from: "on"`. A sensor can go from on to unknown and then to off, and `from: "on"` misses
  that.
- To hear about a lost connection, trigger on the connection with `to: "off"`. It turns off just before the other sensors are
  cleared, and never during a normal join or leave.
- Home Assistant does not fire state triggers for what changed while it was restarting. Add a trigger for its start and
  look at the states then.

## Example: a light that warns when a camera is on

[`onair-light.yaml`](onair-light.yaml) turns a light red while a camera is on in a call, and off afterwards.

1. Copy it to `config/blueprints/automation/onair/onair-light.yaml`.
2. Go to **Settings > Automations & scenes > Blueprints** and choose **OnAir light**.
3. Pick whose camera it follows, or several if you share the light. Then pick a light with no other job, because the
   automation also turns it off.

A light without colours simply turns on. When the connection is lost or the extension cannot tell, the light stays as it
was for five more minutes and then turns off. You can change that time. A light that is off promises nothing, so it never
turns green.

## Calls away from home

If your Home Assistant has an `https` address for outside under **Settings > System > Network**, the extension learns it when
it connects, and uses it whenever the one at home does not answer. If you add that address later, open the invitation again on
each computer and connect again with the same name.

Without such an address, calls elsewhere are not shown, and Home Assistant hears the current state once you are back. A VPN to
your home works as well.

## Remove someone

- **From Home Assistant:** go to **Settings > Devices & services > OnAir for Google Meet** and choose **Delete** in the menu
  next to the name. The sensors go, that extension says that it was removed, and the invitation is replaced by a new one.
- **From the browser:** choose **Disconnect** in OnAir's settings. The sensors stay in Home Assistant until you delete them
  there.

## Keep call times out of the history

These sensors record when people work and when they are in calls. Everyone with a login to your Home Assistant can see them,
now and in the history. To store nothing, add this to `configuration.yaml` and restart:

```yaml
recorder:
  exclude:
    entity_globs:
      - binary_sensor.*_google_meet_*
      - sensor.*_google_meet_*
    entities:
      # The light and its automation give away the same times. Use your own names.
      - automation.onair_light
      - light.your_light
```

If you already have a `recorder:` section, merge this into it. The sensors keep working and still survive a restart.

What was already stored stays until you remove it. Run this once under **Settings > Tools > Actions**, with your own names:

```yaml
action: recorder.purge_entities
data:
  keep_days: 0
  entity_globs:
    - binary_sensor.*_google_meet_*
    - sensor.*_google_meet_*
  entity_id:
    - automation.onair_light
    - light.your_light
```

This does not hide the current state from other people who log in. Backups made earlier still contain the old history.

## Troubleshooting

**Home Assistant cannot find "OnAir for Google Meet".** The folder is in the wrong place, or Home Assistant was not restarted
since. There should be a file `custom_components/onair/manifest.json` next to your `configuration.yaml`.

**The invitation doesn't notice the extension.** It has to be open in the same browser and the same profile. If it still says
to get OnAir first, copy the link, open OnAir's settings, and paste it under **I have a link, but it doesn't open OnAir**.

**"This invitation no longer works".** It is older than 7 days, or somebody was removed since. An administrator finds the new
one under **Connect or invite**.

**"Home Assistant no longer knows this browser".** It was removed there. Open an invitation to connect it again.

**The extension cannot reach Home Assistant, though your browser opens it.** If the address starts with `https` and your
browser warns about its certificate, the extension cannot use it, even after you accepted the warning. Open Home Assistant at
an address whose certificate the browser trusts, and use the invitation from there.

**Connection says Disconnected.** The messages stopped during a call. It clears with the next message. **Send a test** in the
extension's settings does it too.

**Reading problem says Problem.** Google probably changed Meet. The other sensors turn unknown rather than guess. Run the
guided check in the extension's settings to see what it can still read.

**An older OnAir entry says "Migration error".** It is from before there were invitations. Delete it.
