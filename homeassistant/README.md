# Mind the Meeting in Home Assistant

The **Mind the Meeting** integration shows what the browser extension reads in Google Meet as sensors, for each person
their own. It needs Home Assistant 2026.3 or newer.

## Set it up

An administrator does this, once.

1. [**Add Mind the Meeting to Home Assistant**](https://my.home-assistant.io/redirect/hacs_repository/?owner=brew-lab&repository=mind-the-meeting&category=integration).
   - Home Assistant 2026.11 or newer opens its Marketplace. Choose **Install**, and the set-up starts. Until Mind the Meeting
     is in the Marketplace's own list, you are asked to connect a free GitHub account first.
   - An older one needs [HACS](https://hacs.xyz/). Choose **Download** there and restart Home Assistant. Then go to
     **Settings > Devices & services > Add integration** and choose **Mind the Meeting**.
2. Home Assistant opens a page in a new tab. Choose **Connect this computer** there if you use it for Google Meet, and copy an
   invitation for the people you live with. They need no account in Home Assistant. When a computer has connected, the window in
   Home Assistant says so.

If no tab opens, or on Home Assistant 2026.3, go to **Settings > Devices & services > Mind the Meeting** and choose **Connect a
computer**.

### Copy it by hand

Without the Marketplace or HACS, nothing tells you about new versions. Copy the folder
[`custom_components/mind_the_meeting`](../custom_components/mind_the_meeting) into the `custom_components` folder next to your
`configuration.yaml`, and make that folder if it is not there. Restart Home Assistant and add the integration as above.

## A light that warns when a camera is on

This automation turns a light red while a camera is on in a call, and off afterwards.

1. [**Import it into Home
   Assistant**](https://my.home-assistant.io/redirect/blueprint_import/?blueprint_url=https%3A%2F%2Fgithub.com%2Fbrew-lab%2Fmind-the-meeting%2Fblob%2Fmain%2Fhomeassistant%2Fmeeting-light.yaml),
   or copy [`meeting-light.yaml`](meeting-light.yaml) to `config/blueprints/automation/mind_the_meeting/`.
2. Go to **Settings > Automations & scenes > Blueprints** and choose **Mind the Meeting light**.
3. Choose whose camera it follows, and a light with no other job. The automation also turns it off, and the light above the
   stairs has a job.

When the connection is lost or Mind the Meeting cannot tell, the light stays as it was for five more minutes and then turns
off. You can change that time. A light that is off promises nothing, so it never turns green.

## The sensors

A computer that you call Desk gets the device **Desk Google Meet**. The name can be anything you like.

| Entity                                           | What it means                                                              |
| ------------------------------------------------ | -------------------------------------------------------------------------- |
| `binary_sensor.desk_google_meet_in_call`         | You are in a call                                                          |
| `binary_sensor.desk_google_meet_camera`          | The camera is on in Meet                                                   |
| `binary_sensor.desk_google_meet_microphone`      | The microphone is on in Meet                                               |
| `sensor.desk_google_meet_status`                 | Not in a call, in the lobby or in a call: `none`, `lobby`, `in_call`       |
| `binary_sensor.desk_google_meet_connection`      | Whether messages still arrive during a call                                |
| `binary_sensor.desk_google_meet_reading_problem` | The extension can probably no longer read Meet, for example after a change |

In the lobby, camera and microphone show what you would join with. For "people can see me", check **In call** as well, or the
attribute `status` of the camera.

- **Off** means that Mind the Meeting looked, and it is off.
- **Unknown** means that it could not tell. Treat it as "maybe on". Between calls, only **Connection** is unknown, because the extension has nothing to say then.
- **Off, and Connection is off too**, means that the messages stopped during a call: the browser closed, the computer went to sleep or the network failed. Home Assistant clears the sensors after two minutes. The camera may still be on. The next message, or
  **Send a test** in Mind the Meeting's settings, ends that.

In your own automations:

- Trigger on `to: "off"`, without `from: "on"`. A sensor can go from on to unknown and then to off.
- To hear about a lost connection, trigger on **Connection** with `to: "off"`. It turns off just before the others.
- Home Assistant does not run state triggers for what changed while it restarted. Add a trigger for its start too.

## Invitations

There is one invitation for everybody. It works for 7 days.

- **To see it again**, go to **Settings > Devices & services > Mind the Meeting** and choose **Connect a computer**.
  That gives it 7 new days, also in messages that you sent before.
- **To end it**, remove a browser, as below. The old invitation stops working at once.
- The link holds the address at which you opened Home Assistant. Open it at one that the others can use too, such as
  `http://homeassistant.local:8123`, and not `localhost`.

If a name is taken, choose **Replace it** after a reinstall or on a new computer: the sensors stay, and the old browser is
disconnected. Choose **Keep both** for another computer.

## Remove someone

On the same page of Home Assistant, choose **Delete** in the menu next to the name. The sensors go, and there is a new
invitation. If somebody chooses **Disconnect** in Mind the Meeting's settings, their sensors stay until you delete them here.

## Calls away from home

If your Home Assistant has an `https` address for outside under **Settings > System > Network**, the extension learns it when
it connects, and uses it when the one at home does not answer. If you add it later, open the invitation again on each computer
and connect with the same name.

Without such an address or a VPN, Home Assistant hears nothing about calls elsewhere until you are back.

## Is it safe that these addresses need no login?

The extension has no account in your Home Assistant. So `/api/mind_the_meeting/join` and `/api/mind_the_meeting/report` answer
without a login, and check something else:

- **To report, a browser needs its own key.** It can change its own sensors with it, and nothing else. The secret half of the key
  never leaves the browser. Home Assistant keeps the open half.
- **To join, a browser needs the code from the invitation.** That has 10 random letters and digits (50 bits) and ends after 7
  days. Whoever has it can add a browser, or replace one if they know its name.
- **Nothing else in Home Assistant can be read or controlled there.** A message can be 4 KB at most. The answer says whether it
  worked and, after joining, the name and your `https` address for outside.

There is also an icon at `/api/mind_the_meeting/icon.png`. The extension's starting page looks for it, to see whether Mind the
Meeting is there.

The messages are encrypted, also over plain `http`. Others on the same network can still see when a browser sends, which is
during calls and at every change. An invitation is safer from an `https` address: over plain `http`, somebody who can change
the traffic while a browser connects could take the place of your Home Assistant.

For this, the integration has a key of its own. It is in the configuration of Home Assistant, and so in every backup. Whoever has it
can fake these sensors, and read messages that they recorded. To get a new one, remove Mind the Meeting, add it again, and connect
every browser again.

## Keep call times out of the history

These sensors record when people are in calls. Everyone who can sign in to your Home Assistant can see them, now and in the
history. To store nothing, add this to `configuration.yaml`, or to the `recorder:` that is there, and restart:

```yaml
recorder:
  exclude:
    entity_globs:
      - binary_sensor.*google_meet_*
      - sensor.*google_meet_*
    entities:
      # The light and its automation give away the same times. Use your own names.
      - automation.meeting_light
      - light.your_light
```

The sensors keep working. What was already stored stays until you run this once under **Settings > Tools > Actions**, with your
own names:

```yaml
action: recorder.purge_entities
data:
  keep_days: 0
  entity_globs:
    - binary_sensor.*google_meet_*
    - sensor.*google_meet_*
  entity_id:
    - automation.meeting_light
    - light.your_light
```

Others who sign in still see the current state, and backups made earlier still contain the old history.

## Troubleshooting

**Home Assistant cannot find "Mind the Meeting".** Restart it. If you copied the folder by hand, there should be a file
`custom_components/mind_the_meeting/manifest.json` next to your `configuration.yaml`.

**The invitation does not notice the extension.** Open it in the same browser and the same profile. If it still asks you to
add the extension, copy the link, open Mind the Meeting's settings, and paste it under **I have a link, but it doesn't open
Mind the Meeting**.

**The extension cannot reach Home Assistant, but your browser can.** If your browser warns about the certificate of an `https`
address, the extension cannot use that address, even after you accepted the warning. Open Home Assistant at another one, and use
the invitation from there.

**Reading problem says Problem.** The extension has trouble reading Meet's page, for example because Google changed it. The other sensors turn unknown and do not guess. Run the guided
check in Mind the Meeting's settings to see what it can still read.
