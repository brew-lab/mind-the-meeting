# What it can and cannot see

Mind the Meeting looks at the buttons on Google Meet's own page. Everything below follows from that.

## What it reports

| It reports                    | Meaning                                                                      |
| ----------------------------- | ---------------------------------------------------------------------------- |
| In a call                     | You have joined. Waiting to be let in counts as the lobby, and not as a call |
| In the lobby                  | You are on the screen before joining, or waiting to be let in                |
| Camera, microphone: on or off | What Meet is set to send. In the lobby: what you would join with             |
| Unknown                       | It could not tell. Treat it as "maybe on"                                    |

When it notices that something cannot be read, it says "unknown", and not "off".

## What it cannot see

- **Anything but Meet, in this browser.** Calls in Teams or Zoom, in Meet on your phone, and in other browsers or profiles go
  unnoticed. So does a call in the side panel of Docs, Sheets or Slides: the call needs its own Meet tab.
- **The hardware.** It does not notice the mute switch on your headset, or that you mute in your system's settings. A camera with
  its cover closed can still be on in Meet.
- **What is said, shown or typed.** It does not know which call you are in, who else is in it, or what happens there.

## When it can be wrong

- **Google can change Meet at any time.** When a call can no longer be recognised, it says "unknown" and shows a `!` on its button, which you only see if you have pinned it.
  It notices this by sound: a meeting tab makes sound for 20 seconds in all, no call is found in it, and there is no quiet
  minute in between. A silent call that it cannot recognise can go unnoticed.
- **It can only read what Meet has drawn.** While the Meet tab is hidden and Meet's floating window is closed, a change of microphone
  or camera that was made elsewhere may show only when you return to the tab.
- **When the connection is lost for about ten seconds**, Meet takes the call off its page until it is back. Meanwhile the answer is
  "unknown". This comes from Meet's code. We have not seen it in a real call.
- **When the browser closes or the laptop sleeps**, nobody is left to say that the call is over. Home Assistant clears the sensors by
  itself after two minutes without a message, whatever the camera does.
- **When Home Assistant cannot be reached**, for example away from home, it hears nothing until it can be.
- **Leaving a call** is reported after about two seconds, because Meet's page sometimes redraws itself. Other changes are usually
  reported within a second.

So a light that is off promises nothing. It can also mean that the connection was lost.

## What has been tried

One real call so far, on 30 December 2026: in Brave 159, in English, with nobody else in it. Every step of the guided check was read
correctly. Everything else is tested against a pretend Meet page.

[What we know about Meet's page](meet-evidence.md) has what was seen, what was read in Meet's code, and what is still open. If you
use Meet in another language, or in calls with other people, the report of your guided check helps.

## The guided check

The guided check takes you through a call of your own and shows whether each step was noticed. Do it once before you rely on a lamp,
and again when a status looks wrong. You do not need Home Assistant: **Try it here first** is enough.

1. Open your browser's extensions menu, the puzzle piece beside the address bar, and choose Mind the Meeting. Then choose **Guided
   check**.
2. Choose **Start the check**. It asks you to open a new meeting, or to reload the Meet tab that you have.
3. Follow the eight steps: before you join, joined, muted, unmuted, camera off, camera on, Meet in the background, left.
4. At the end, choose **Save report**. If a step did not match, attach the file to
   [an issue about a wrong status](https://github.com/brew-lab/mind-the-meeting/issues/new?template=wrong_status.yml).

The report has times, what was on or off, which of Meet's known buttons were found, how many people Meet showed, how wide its window
was and your browser's version. It also has when Meet opened, switched or stopped cameras, microphones and screen sharing, and how
its sound volumes and connections behaved, but not what anybody said or showed. It has no meeting codes, names or words from the page. It stays in your
browser unless you save it and give it to somebody. Issues on GitHub are public.

**Also offer Meet a pretend headset** is an experiment. It shows Meet a headset that does not exist, to see whether Meet tells
headsets when you mute. You can leave it off.

The check ends by itself after an hour, and also when you disconnect, stop trying or restart the browser.
