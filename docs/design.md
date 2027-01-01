# Mind the Meeting: design

A browser extension (Chrome, Brave, Edge; Manifest V3) that tells Home Assistant whether you are in a Google Meet call,
whether your camera is on in Meet and whether your microphone is live in Meet. A small Home Assistant integration receives
that, for everyone in the household. Nothing else is needed: no desktop app, no broker, no YAML.

## Promises

1. **Honest.** `unknown` is a real answer. Never report "off" because something could not be read.
2. **Read-only.** It never clicks, mutes, joins or sends anything to Meet.
3. **Private.** It never stores or sends meeting codes, titles, names from Meet, URLs, words from the page, audio or video. It
   reads nothing before the user has connected it, unless they try it first. Trying shows calls only in the browser and sends
   nothing.
4. **Fails safe.** When the browser dies or the laptop sleeps, Home Assistant clears the state itself.
5. **Small.** No runtime dependencies. Plain TypeScript, built with Bun.

## Parts

| Path                                 | What                                                                 |
| ------------------------------------ | -------------------------------------------------------------------- |
| `src/shared/contract.ts`             | Every type, message, storage key and file name shared between parts  |
| `src/_locales/`                      | The extension's texts, one file for each language                    |
| `src/content/`                       | Reads Meet's page (isolated world, DOM only)                         |
| `src/background/`                    | Merges tabs, sends to Home Assistant, heartbeat, badge               |
| `src/diagnostics/`                   | Off by default: page hook, recorder                                  |
| `src/ui/`                            | Popup, starting and settings page, connect window, guided check      |
| `brand/`                             | What the icons and pictures are drawn from                           |
| `static/`                            | Pictures, font and symbols, with the licences of the last two        |
| `custom_components/mind_the_meeting` | The Home Assistant integration                                       |
| `homeassistant/`                     | What to do in Home Assistant, and a blueprint for a light            |
| `site/`                              | The website, a package of its own                                    |
| `test/`                              | Pretend Meet page, pretend Home Assistant, browser tests, hook check |

## Reading the page

- Runs on `https://meet.google.com/*`. DOM only, no hooks into Meet's code in normal use, so it cannot break a call.
- A meeting URL has a meeting code anywhere in its path, so `/meet/<code>` counts as well as `/<code>`.
- `in_call` = leave button + at least one admitted-only sign + no exit heading, on any page that Meet has not set aside for
  something else (`/`, `/landing`, `/new`, `/lookup`, `/unsupported`). One-to-one calls may have an address without a code.
  `lobby` = meeting URL + a toggle or leave button, but not in call, no exit heading.
  `unknown` = clear signs of a call (captions, chat, a participant's tile) but no leave button. Otherwise `none`.
- A call that turns into a `lobby` without having ended is `unknown`: when the connection is lost, Meet shows only what the
  waiting room has too.
- While Meet is in the background its tiles are in its floating window, so the tab's own buttons have to be enough.
- Mic and camera are Meet's own toggles: `on` means Meet is set to send. In `none` both are `off`. In `lobby` they show the
  setting you would join with. A toggle that is missing, ambiguous or shows a device problem is `unknown`. Hidden toggles do
  not count, and two visible ones that disagree are `unknown`.
- Watch with a MutationObserver plus a 2 s safety poll. Evaluate at most every 150 ms. Do not use requestAnimationFrame:
  it stops in hidden tabs. Meet's page changes constantly, so evaluation must be cheap.
- Steps towards a call, and toggles that can be read, are reported at once. Leaving `in_call` or `lobby`, turning `unknown`
  and losing sight of a toggle must hold for 1.5 s first, so that a redraw is not news.
- A page that goes away says `none` at once. A reading that nobody took is sent again at the next poll, and so is one that
  was the answer to a question, because an answer can come too late to count.
- It can only read what Meet has drawn. In a hidden tab without a floating window Meet may draw nothing, so a change made
  elsewhere can go unseen until the tab is shown. Nothing on the page tells, so this is a limit and not a case of `unknown`.

## Merging and sending

- One state for the browser: any tab in a call wins, then unknown, then lobby, then none. A lobby does not win from
  unknown: it is certain, but only about its own tab. Among tabs in the winning phase, a device is `on` if any says on,
  else `unknown` if any says unknown, else `off`.
- `health` is `degraded` when a meeting tab has been audible for 20 s while no call is read from it, unless it left a call
  in the last 30 s: probably in a call that can no longer be read. Pauses are left out of the 20 s, and a quiet minute
  starts the count again: a browser calls a tab silent after two seconds, and people pause longer than that. Before tabs
  are merged, the phase of such a tab becomes `unknown`. Its mic and camera become `unknown` too if the page read `none`,
  and stay as read if it read `lobby`. A call in another tab stays `in_call`.
- `degraded` ends when the page shows another phase, or after a quiet minute. Not at the first silence: people pause, and
  "off" in the middle of an unreadable call would break the first promise.
- A tab that does not answer for two heartbeats is `unknown`, unless it showed `none`. A meeting that nothing is known
  about yet and that does not answer is `unknown` at once. Nobody waits longer than 3 s for a tab, neither for an answer nor
  for the script to get in. A tab that the browser has put to sleep counts as one without a page: nothing runs in it, and
  browsers do not do that to a tab with a call.
- POST to `<address>/api/mind_the_meeting/report` on every change; heartbeat every 30 s by `chrome.alarms` while phase is not
  `none`. On each heartbeat ask every known Meet tab to read again, and drop tabs that are gone.
- There can be two addresses: the one in the invitation, and Home Assistant's `https` address for outside. The one that worked
  last goes first. The other is tried even after a refusal, because away from home somebody else's Home Assistant can have the
  same address.
- Only the newest state matters: never queue old ones, never send out of order. 5 s timeout, no cookies, no redirects.
- An undelivered final `none` is retried every 30 s for 5 min, then every 5 min, and at browser start.
- Pausing sends one last `none`, then nothing until sending is turned on again.
- The service worker can die at any moment: keep state in `chrome.storage.session`, re-read it on wake. What Home Assistant
  was last told is in `chrome.storage.local` as well, so that a call cut off by a browser crash is still ended at the next
  start. When the disk is full only that is lost, and everything is sent as usual.
- After an install, update or browser start nothing is sent until the Meet tabs already open have been read. Otherwise an
  update during a call would say that the call is over.
- Only `accepted` from the Home Assistant that it connected to counts as delivered. Anything else is a failure, shown as such
  and tried again, so nothing is lost while Home Assistant restarts. That includes `removed`, because away from home another
  one can say it.
- The extension's pages change settings by writing them to storage, and the background reacts to that. Storage is closed to
  content scripts, because the key is in it.
- The script that reads Meet is registered when a browser is connected or the user tries it first, and unregistered when
  neither is so. Open tabs are told to stop. What tabs say in between is ignored, and read again after connecting.
- Right after connecting or trying, the popup and the button say `unknown` until the open tabs have been read, unless a call
  was found already: a busy page can take seconds to answer.
- Trying ends when the browser closes, when the user stops it and when they connect.
- The user can take away access to Meet in the browser. Open tabs that were being read go on, new ones cannot be read. The
  button and popup say so instead of "not in a call". Home Assistant is told nothing about tabs that cannot be read.

## Connecting

The administrator adds the integration, and Home Assistant opens one link for the whole household:
`<address>/api/mind_the_meeting/join#<code>`. The page behind it is the same for everyone and holds nothing secret. The code
comes after the `#`, so it is not sent when the page is opened and does not end up in logs.

Most people have the extension first. Its starting page asks for the address of Home Assistant, looks what is there, and shows only
the steps that are left. Their buttons open the right page of that Home Assistant.

1. The page asks the extension whether it is there (`externally_connectable`, only for this path). If not, it links to the
   store and waits.
2. **Connect this computer** hands over the code. The address comes from the browser, not from the page, so a page cannot
   pretend to be another. Only a page of its own can do this, not a frame inside another website, and there is one window at
   most.
3. The extension's own window shows the address, what Home Assistant will know and who can see it, and asks for a name for the
   computer. That is the consent: nothing is sent before, and nothing is read unless the user tries it first.
4. The browser makes its own key. It sends the open half with the code and the name, and learns the open half of Home Assistant's
   key. See below.

Why this and not something else:

- **Not signing in from the extension.** That would give a browser extension the rights of an administrator, and usually one
  person looks after Home Assistant for several others.
- **Not a pasted link for each browser**, as before. Somebody had to make a new one in Home Assistant for every person.
- **Not finding Home Assistant by itself.** Extensions cannot search the network, and it would not say who may join.

Choices that follow:

- A code has 10 of 32 letters and digits (50 bits) and works for 7 days. Showing the invitation again gives it 7 new
  days, so links that were sent before go on working. Wrong codes are not counted, because a limit would let a stranger lock
  the family out.
- Removing a browser makes a new code. Otherwise whoever was removed could come straight back.
- A browser that is in already is recognised by its key, also when the invitation is over.
- A name that is taken is a question: replace it (the same sensors, for a reinstall), or keep both ("Desk 2").
- Nothing is kept in the extension until Home Assistant has said yes.
- Home Assistant opens the link by itself (`async_external_step`), and its window waits until somebody has connected. Before, the
  link was a line of text above a **Submit** button that did nothing, and the first person to try it did not see it.
- There is one button in Home Assistant, **Connect a computer**, which is why the manifest says `single_config_entry`. There were two
  that did the same.
- The household is added before the window opens, so an invitation also works when nobody waits for it.
- A tab that a script opens goes on with the window of the empty page before it, and Chrome shows no extensions in there. So the
  page loads once more.
- The starting page does not go through `my.home-assistant.io`. That website asks for the address too, shows a page of its own in
  between, and tells the extension nothing. It is only in the message for somebody else, whose address nobody knows.
- Looking for Home Assistant means looking whether two pictures load: its own icon, which every version has, and ours at
  `/api/mind_the_meeting/icon.png`. Every website may show a picture of another, so nobody has to allow anything. Reading an
  answer needs `Access-Control-Allow-Origin`, which Home Assistant does not send for what is not there, and the browser then lists
  an error for the extension.
- One such error is left. When a proxy answers in place of Home Assistant, for example while that restarts, the browser lists
  that the report was blocked. Nothing is wrong then: the report is sent again.
- The answers carry `Access-Control-Allow-Origin`, so the extension needs no access to the address and the browser asks nothing.
  The page has a strict content security policy, because it shares its address with Home Assistant.

## What goes over the line

Many homes reach Home Assistant only over plain `http`, and away from home something else can have the same address. So every
message is sealed, whatever the address, and each takes two requests to `POST /api/mind_the_meeting/join` or `…/report`:

| Request                                                      | Answer                                                          |
| ------------------------------------------------------------ | --------------------------------------------------------------- |
| `version`                                                    | `go-on`, with Home Assistant's `key` and a `challenge`          |
| `version`, the browser's `key`, and a `box` with the message | `accepted`, with a `box` that only this Home Assistant can make |

In the box is the challenge, and:

| To       | Message                                                                      | Answer                                |
| -------- | ---------------------------------------------------------------------------- | ------------------------------------- |
| `join`   | `code`, `name`, `choice` (null, `replace` or `keep-both`)                    | `name`, and `outside` if there is one |
| `report` | `reason`, `phase`, `in_call`, `lobby`, `camera`, `mic`, `healthy`, `sent_at` | nothing                               |

Every answer is `{"app":"mind_the_meeting","result":…}`:

| Result           | Status | Meaning                                                               |
| ---------------- | ------ | --------------------------------------------------------------------- |
| `go-on`          | 200    | Mind the Meeting is there, and this is its key                        |
| `accepted`       | 200    | Done. Without the box it counts for nothing                           |
| `not-understood` | 400    | Not a message of this version, so one of the two halves is too old    |
| `no-invitation`  | 403    | The code is wrong or over                                             |
| `taken`          | 409    | Somebody has this name                                                |
| `too-late`       | 409    | The challenge was used, or is older than 10 seconds                   |
| `removed`        | 410    | This key is not known                                                 |
| `starting`       | 503    | Home Assistant is starting, or Mind the Meeting is switched off in it |

A body may be 4 KB at most. The extension sends it as plain text, which spares a question beforehand (preflight).

- **The box.** Both sides have a P-256 key and know the open half of the other's. ECDH, HKDF-SHA-256 and AES-256-GCM make a box of
  that which only the two can make or open. These are the parts that push messages are sealed with (RFC 8291). Chrome has them in
  Web Crypto, and Home Assistant in `cryptography`, which it needs itself. So there is no new requirement and no permission.
- **Who is there.** Home Assistant's key comes from joining. When another key answers, the extension stops: that is somebody else's
  home, or this one after Mind the Meeting was added anew. A device that has the address by chance hears
  `{"version":1}`, and sees what every request shows: the path, the network address and the version of the browser. Anybody who can
  reach Home Assistant can ask for its open half and say it elsewhere. They get boxes that they cannot open.
- **Not again, and not later.** A challenge is random, works once and for 10 seconds, and only the browser itself can use it
  up. So a message that somebody recorded is not believed, nor one from before the laptop slept, nor one that was overtaken.
  It needs no clock that is right and no number that goes up, so neither a wrong clock nor a restored backup locks anybody
  out. Home Assistant keeps challenges only in memory.
- **The answer** is sealed about the box that it answers. So nobody else can say that a message arrived.
- **The length.** Every box is filled up to a multiple of 512 bytes, because `true` is shorter than `false`. A challenge of
  any other form than ours is refused, because a long one would push a box over that edge.
- **Not encrypted:** the open halves, the refusals, and when something is sent. Heartbeats come only during a lobby or call,
  and a change is sent at once, so whoever sees the traffic can tell that there is probably a call, and when something was
  switched. A refusal can be faked, so none is believed for good.
- **Not solved:** somebody who can change the traffic while a browser joins over `http` can give it a key of their own. The
  page behind the invitation comes over the same line, so a key in the link would not help either. Whoever has one of the two
  secret halves, from the files of Home Assistant, a backup or the browser, can read what they recorded and fake that side.
  And Home Assistant's own pages stay as they are: over `http`, the window with the invitation and the login can be read.

Considered and left out: trying the `http` address only at home (an extension cannot tell which network it is on), using only
`https` (many homes have none), and signing the messages without hiding them (the same code, and the call is still readable).

## Home Assistant side

- One entry is the household and holds the invitation. Every browser is a subentry with a device of its own.
- Requests are taken from any network. Home Assistant can refuse those from outside, but it takes some home networks for
  outside ones (IPv6, VPNs). A key cannot be guessed, and all it allows is faking the sensors of one person.
- The entry holds the secret half of the household's key, and every subentry the open half of a browser's.
- A message with an unknown `version`, or with anything missing or of the wrong kind, is refused as a whole.
- After 2 minutes without a message during a call or lobby, everything is cleared. Connection turns off first, so that an
  automation can tell "off" from "lost".
- `null` in the message shows as `unknown`. `healthy: false` shows as Reading problem.
- What was last heard is stored and shown again after a restart, because between calls the extension has no reason to say
  anything. If that was a call, two minutes of silence clear it as always.
- The camera and microphone carry the phase as the attribute `status`, so that the light needs only one thing to be chosen for
  each person.

## Guided check (diagnostics)

Off by default. The user opens it, joins a solo meeting, and is walked through: pre-join, joined, mute, unmute, camera off,
camera on, Meet in the background, left. At each step it compares what the user says with what was detected, and shows the
result. A step that does not match is looked at once more after 2 s, because the end of a call is only believed after 1.5 s.

The user has to make that call by hand, so one report must be enough to repair the reader. With every step, matched or not,
it holds what each Meet tab and its floating window showed: how many of each sign were found and how many could be seen, and
what each toggle had to go by. That is made of a fixed list of words, booleans and small numbers too. So a report from a
renamed Meet says which sign was not found, but not its new name: that can be looked up in Meet's public code.

While it runs, a page hook also records how Meet's tracks and connections behave, so we learn whether better signals exist.
Only the report has this, because the person in the call can do nothing with it. The report can be saved as a file, contains no
meeting codes, names or page words, and never leaves the browser by itself. The page could forge what the hook says, so only
events made of a fixed list of words and small numbers are kept.

The hook goes into pages that load while a check runs, and is out of them after a reload. When no page has loaded
with it, the window says so before the first step, and the report has no such events. A check
ends by itself after an hour, by an alarm, and when the browser restarts.

## The look

Things are drawn with grey lines that look cut by hand. When something is on, there is a red light behind it, and the lines change
colour where they cross the light. That is the whole idea, and the icon, the pages, the website and the pictures for the store all
use it.

Every page is a notice that somebody hung on a door. Such a line goes around the one thing to read, and there is one notice on a page.
Sizes and states are those of Material 3. The colours are our own, so that nobody takes this for something by Google.

- **Drawings.** `brand/things.ts` says what there is: the lamp, the camera, the microphone, the door, the sign. `brand/draw.ts` cuts the
  lines and the light, and the same numbers always give the same line. The build puts the drawings into the popup as `#thing-`, and the
  website takes them from the same file. `bun scripts/images.ts` makes the icons and pictures, and writes the line around a notice into
  the three stylesheets as `--frame`. After a change in `brand/`, run it. Only `brand/mark-16.svg` is drawn by hand, because at 16
  pixels each of them counts.
- **Tokens.** All colours are custom properties in `src/ui/style.css`, each with its value for light and dark. So are the styles
  of letters and most corners. The invitation's page may load nothing, so `join.html` repeats the tokens, parts and symbols that it
  uses, with the system's font. Its line around the notice is a picture inside the stylesheet, which is why its policy has
  `img-src data:`. Unit tests compare the pages, the website and the brand.
- **The red light** means one thing: a camera or microphone that is on in a call, or the lamp that says so. Not an error, and not a
  setting in the lobby. Something to act on is brass, with an icon and heavier letters, and so is the `!` on the toolbar button.
- **The camera and the microphone** in the popup have a drawing for each state. On in a call has the light, off is crossed out, and in
  the lobby there is no light yet. `unknown` must never look like off, so its lines are in pieces. The word below always says the same
  as the drawing. The light only moves when something changes while the popup is open, and not for people who have turned movement off.
- **Font.** Google Sans Flex, under the SIL Open Font License, in `static/fonts/`. It is cut down to weights 400 to 700 and to
  Latin letters, and every other script gets the system's font. Its ligatures are left out, because some of them draw Google's
  logo.
- **Symbols.** Google's Material Symbols Rounded, under the Apache License, all in `static/symbols/rounded.svg`. The build
  puts them into every page as `#symbol-` and Google's name: from a file of their own, Chrome sometimes never finished loading
  them, and it does not show a popup that is still loading. Those that point somewhere have the class `directional`, which turns
  them round in languages from right to left.
- **Names and addresses** keep their own direction inside a sentence: `apart()` marks them, and `write()` puts them into a `bdi`.

Both licences have to be in the extension, and `bun run package` fails without them. The integration has a copy of the one for the
symbols, `symbols-license.txt`. Nothing is loaded from the web.

`bun run looks` takes a picture of every page in every state, light and dark, into `test-results/looks/`. `bun run looks he` and
`bun run looks ru` do that in the made-up translations. Nothing compares the pictures: look at them.

## The website

One page and an error page in `site/`, which Astro turns into plain HTML and CSS. [`site/README.md`](../site/README.md) says how to
work on it.

- **Astro**, because each language needs a page of its own, with its own address, that is complete before it is sent. Pages written
  by hand would repeat everything but the words.
- **A package of its own**, so that nothing it needs is installed to build the extension.
- **No script, no cookies, nothing from other servers.** `PRIVACY.md` says that the website has no cookies and no trackers, and a test
  looks at the built pages.
- **Words** are in one file for each language, with the marks that the extension's texts have. A mistake in a translation stops the
  build. The extension's window on the page takes its words from the extension, so it cannot say something else.
