# Mind the Meeting in Home Assistant

If you look after Home Assistant where you live, this page is for you. Mind the Meeting adds sensors to it that show when somebody
is in a Google Meet call, and whether their camera and microphone are on.

## Set it up

You need Home Assistant 2026.3 or newer, and to be an administrator in it. You do this once.

1. Open [**Add Mind the Meeting to Home Assistant**](https://my.home-assistant.io/redirect/hacs_repository/?owner=brew-lab&repository=mind-the-meeting&category=integration).
   - **Home Assistant 2026.11 or newer** opens its Marketplace. Choose **Install**, and the set-up starts.
   - **An older one** needs [HACS](https://hacs.xyz/). Choose **Download** there and restart Home Assistant. Then go to
     **Settings > Devices & services > Add integration** and choose **Mind the Meeting**.

   Either way, you need a free GitHub account. Home Assistant asks you to connect it the first time. It also tells you that it doesn't
   check what the community makes, and that includes Mind the Meeting.

2. Home Assistant opens a page in a new tab. If you use this computer for Google Meet, choose **Connect this computer** there.
3. Copy an invitation from the same page for the people you live with. They need no account in your Home Assistant.

If no tab opens, go to **Settings > Devices & services > Mind the Meeting** and choose **Connect a computer**.

### Copy it by hand

You can also do without the Marketplace and HACS. Copy the folder
[`custom_components/mind_the_meeting`](../custom_components/mind_the_meeting) into `custom_components` next to your
`configuration.yaml`, and make that folder if it isn't there. Restart Home Assistant and add the integration as above. Nothing tells
you about new versions then.

## A light that warns when a camera is on

This automation turns a light red while a camera is on in a call, and off afterwards.

1. [**Import it into Home Assistant**](https://my.home-assistant.io/redirect/blueprint_import/?blueprint_url=https%3A%2F%2Fgithub.com%2Fbrew-lab%2Fmind-the-meeting%2Fblob%2Fmain%2Fhomeassistant%2Fmeeting-light.yaml).
2. Go to **Settings > Automations & scenes > Blueprints** and choose **Mind the Meeting light**.
3. Choose whose camera it follows, and a light with no other job, because the automation also turns it off. The light above the
   stairs already has a job.

If the connection is lost or Mind the Meeting can't tell, the light stays on for five minutes and then turns off. You can change that
time. The camera may still be on by then, so a light that is off never means "come in".

## The sensors

A computer with the name Desk becomes the device **Desk Google Meet**, with sensors such as
`binary_sensor.desk_google_meet_camera`.

| Sensor              | What it tells you                                                     |
| ------------------- | --------------------------------------------------------------------- |
| **In call**         | On during a call                                                      |
| **Camera**          | On while the camera is on in Meet, also just before you join          |
| **Microphone**      | The same for the microphone                                           |
| **Status**          | `none`, `lobby` or `in_call`, in `sensor.desk_google_meet_status`     |
| **Connection**      | Off when the connection was lost during a call. Unknown between calls |
| **Reading problem** | On when Mind the Meeting has trouble reading Meet                     |

**Unknown** means that Mind the Meeting couldn't tell. Treat it as "maybe on". Only for **Connection** is it normal, between calls.

If the browser closes, the computer sleeps or the network fails during a call, **In call**, **Camera** and **Microphone** turn off
after two minutes, and so does **Connection**. The camera may still be on.

In your own automations:

- Trigger on `to: "off"` without a `from`. A sensor can go from on to unknown, and then to off.
- To know that others can see you, trigger on **In call** and on **Camera**, and check that both are on. The camera can already be on
  before you join.
- Add a trigger for the start of Home Assistant. It doesn't trigger on what changed while it restarted.

## Invite, replace or remove a computer

There is one invitation for everybody, and it works for 7 days. Go to **Settings > Devices & services > Mind the Meeting**.

- **To invite somebody later,** choose **Connect a computer**. The invitation then works for another 7 days, also in messages that
  you sent before.
- **To replace a computer or a reinstalled browser,** open the invitation there, type the old name and choose **Replace it**. The
  sensors and automations stay.
- **To remove a computer,** choose **Delete** in the menu next to its name. Its sensors go, and the old invitation stops working.
  **Disconnect** in the extension leaves the sensors where they are.

The invitation has the address at which you opened Home Assistant. Use one that works for the others too, such as
`http://homeassistant.local:8123`, and not `localhost`.

## Calls away from home

If your Home Assistant has an `https` address for outside under **Settings > System > Network**, the extension learns it when it
connects, and uses it when the one at home doesn't answer. If you add one later, open the invitation on each computer and connect
again. Without it or a VPN, Home Assistant hears nothing about calls elsewhere.

## Keep call times out of the history

Everyone who can sign in to your Home Assistant can see these sensors. If it keeps a history, that shows when people were in calls.
To keep calls out of it, add this to `configuration.yaml`, or to the `recorder:` that is already there, and restart:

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

The sensors keep working. To delete what was stored before, run this once under **Settings > Tools > Actions**, with the same names:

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

The current state stays visible to everyone who can sign in, and older backups still contain the old history.

## Why it answers without a login

The people who connect need no account, so Mind the Meeting answers at `/api/mind_the_meeting/` without a login. A browser needs the
invitation to connect, and its own key to report. It can only change its own sensors. Nothing else in Home Assistant can be read or
controlled there.

- **Whoever has the invitation can connect a browser,** or replace one if they know its name. They also learn your `https`
  address for outside, if you have one. To end an invitation early, delete a computer.
- **What a browser reports is encrypted,** also over plain `http`. Others on the same network can still see when it sends something.
- **Over plain `http`, connect at home and not in a café.** Somebody who can change the traffic at that moment could take the place of
  your Home Assistant.
- **Your backups contain Mind the Meeting's key.** Whoever has it can fake the sensors, and read messages that they recorded. For a
  new key, remove Mind the Meeting, add it again and connect every computer again.

[Security](../SECURITY.md) has the rest.

## Troubleshooting

**The light does nothing.** Start a call and turn your camera on. Then choose the puzzle piece beside your browser's address bar, and
Mind the Meeting.

- If it doesn't show your call, run the **Guided check** there.
- If something is wrong with Home Assistant, it says so, and what to do.
- If it shows your call and when it was last sent, look at the light's automation: whose camera it follows, and whether it's turned on.

**Home Assistant can't find Mind the Meeting.** Restart it. If you copied the folder by hand, look for
`custom_components/mind_the_meeting/manifest.json` next to your `configuration.yaml`.

**The invitation asks for the extension, but you have it.** Open the invitation in the browser and profile where you added it. If
that doesn't help, copy the link, open Mind the Meeting's settings, and paste it under **I have a link, but it doesn't open Mind the
Meeting**.

**The extension can't reach Home Assistant, but your browser can.** If your browser warns about the certificate of an `https`
address, the extension can't use it, even after you accepted the warning. Open Home Assistant at another address and use the
invitation from there.

**A sensor is wrong, or Reading problem says Problem.** Google may have changed Meet. Run the **Guided check** in the extension, and
[send us the report](https://github.com/brew-lab/mind-the-meeting/issues/new?template=wrong_status.yml).
