# What we know about Google Meet's page

- "Seen" means recorded by the guided check on a real call: one call on 30 December 2026, one person alone in it, English,
  Brave 159, a window 1790 pixels wide, microphone and camera both on from the start. All eight steps were read correctly.
- "Code" means read in the script bundle that meet.google.com serves publicly (Dec 2026).
- "Reported" means another project measured it.

Not seen on a real call yet: other people in the call, the waiting room, a lost connection, a blocked or missing device, a
change made while Meet is hidden without its floating window, a one-to-one call, a narrow window, another language, a `/meet/` address. To
settle one of these, run the guided check that way: its report says for each step which of the signs below were found, which
could be seen, and what each toggle had to go by.

## Microphone and camera buttons

- Seen, before joining, in the call, in the background and in the floating window: `data-is-muted`, `data-promo-anchor-id`,
  jsname, icon and English label were all there on both toggles, and always agreed.
- Code: both toggles carry `data-is-muted="true|false"`, in every language.
- Code: the microphone has `data-promo-anchor-id="aSBQL"` and jsname `hw0c9`; the camera has `yhZxwc` and jsname `psRWwc`.
  These tell the two apart without reading any words. Attributes are only set in some renderings, so keep fallbacks.
- Code: icon names are text in Google's icon font: `mic`, `mic_off`, `videocam`, `videocam_off`. Not translated.
- Code: English labels: "Turn on/off microphone (ctrl + d)", "Turn on/off camera (ctrl + e)", with a command symbol on a Mac.
- Code, a trap: when the device has a PROBLEM (blocked, missing, failed), the button can still say `data-is-muted="false"`.
  It then contains a warning `svg` with `viewBox="0 0 12 16"`, and in English usually the label "Camera problem. Show more
  info" / "Microphone problem. Show more info". The same svg can appear while the label is still "Turn off camera"
  (working, with a warning). So: svg present and the label does not settle it -> unknown.
- Code, another trap: before Meet knows the state, both buttons count as not muted. The microphone then has no label, so
  it can be told apart. The camera looks exactly like "on".
- Seen: the toggles said "on" before Meet had asked for the camera. It was on in the end, so this does not tell whether that
  was the default or the setting. UNKNOWN: whether the lobby says "camera on" for a moment when Meet remembers it as off.
- Seen: before joining there is a third button with the camera's icon, a picker with words in it. It is not a toggle.
- Reported: `button[data-mute-button]` also marks the toggles. Seen: it was not there on any of them.
- Reported: the same toggles exist on the pre-join screen, in the waiting room and in the call.
- Code: after a change Meet redraws the buttons in an animation frame, and a hidden tab gets none while no floating window
  is open. A variant that falls back to a timer after 100 ms is switched off on the signed-out page. So a change made
  elsewhere, such as with a headset's button or by the host, may not be drawn until the tab is shown. UNKNOWN on a real call.
- Seen, in Brave too: when you switch tabs Meet opens a floating window (picture-in-picture). It has its own toggles, leave
  and present buttons. The tab keeps all of its buttons, but the participants' tiles move to the floating window.
- Tried by hand on a real call: muting and turning the camera off or on in the floating window is noticed. Before joining, a
  microphone and camera that are off are read as off.
- UNKNOWN: whether Meet hides the buttons with CSS when nobody moves the mouse, and what it moves into a menu in a narrow
  window. Hidden buttons do not count, so the reading would become `unknown`, or `none` or `lobby` when you are alone.

## Where in the meeting am I?

- Seen: the address was `/xxx-xxxx-xxx` from the pre-join screen to the exit page.
- Reported: the URL `/xxx-xxxx-xxx` is identical on the pre-join screen, waiting room, call, exit and error pages. It can
  only rule pages out (`/`, `/landing`, `/new`, `/lookup/...`, `/unsupported`).
- Reported: since October 2026 calls are also served at `/meet/xxx-xxxx-xxx` (measured on a real call, where only the
  address had changed). Both forms count.
- Code: Meet also has `/calling/` and `/call/...` addresses without a meeting code, for one-to-one calls. UNKNOWN: which
  address such a call has while it runs, and whether its screen has the same signs. If it does, it counts as a call.
- Reported: the leave button (`button[jsname="CQylAd"]`, icon `call_end`) is there in the call AND in the waiting room.
- Reported: only after being admitted: the captions icon (`closed_caption` or `closed_caption_off`), the `chat` icon, and
  real participant tiles `[data-participant-id]`. A self tile for "Backgrounds and effects" (label starting with the
  `visual_effects` icon) also exists before admission and does not count. Present icons: `computer_arrow_up`,
  `present_to_all`, `screen_share`.
- Seen in the call: `button[jsname="CQylAd"]` with `call_end`, `chat`, `computer_arrow_up`, and a tile while the tab was
  shown. Not there: either captions icon. So in the background only `chat` and `computer_arrow_up` tell the call from the
  waiting room. If both go, a call that was seen before reads `unknown`, and any other reads `lobby`.
- Seen before joining: no leave button, no tile, and a `present_to_all` that is in the page but hidden.
- Code: 10 s after the connection is lost, Meet replaces the call by a message and a bar with only the microphone, camera and
  leave buttons, or only leave. No sign of having been admitted is left, so it looks like the waiting room. Not yet seen on a
  real call.
- Reported: exit, removed and can't-join pages show `h1[jsname="r4nke"]`. The URL does not change on leaving. Seen: the same
  on the page after leaving, which had no icons or toggles left.
- Code: Meet's dialogs use the same jsname on an `h2`, and they can open during a call. Only an `h1` means the exit page.
- Reported and seen: Meet opens a peer connection on every meeting page load, and has a connected one on the pre-join
  screen, so connections do not mean "in a call". The call then used that same connection.
- Words on the page are translated and change in English too. Never depend on them alone.

## Muting, underneath

Seen, once each:

| You        | What Meet did                                                                               |
| ---------- | ------------------------------------------------------------------------------------------- |
| join       | gave the two senders of the open connection, which had nothing to send, a track each        |
| mute       | switched the sent track off, then replaced it by another. The microphone itself stayed open |
| unmute     | switched the sent track on, then replaced it by another                                     |
| camera off | stopped the sent track and the camera, and gave the sender nothing to send                  |
| camera on  | opened the camera again and gave the sender a new track                                     |
| leave      | gave both senders nothing, stopped microphone and camera, closed the connection             |

- So whether the microphone is in use, which is what a system can tell, does not say whether you are muted.
- What the senders have to send says everything the buttons do, in every language and after any redesign of the page. Reading
  it takes a hook in Meet's page during every call, which the design avoids. It is the way out if the buttons stop working.

## Call-control headsets

- Reported and read in source: Meet drives the Off-Hook and Mute lights (LED page 0x08, usages 0x17 and 0x09) of a generic
  USB telephony device (usage page 0x0B) over WebHID, once the user connects it in Meet's settings.
- Unknown: whether it reconnects by itself, whether it works in Brave, and whether a pretend `navigator.hid` device works.
