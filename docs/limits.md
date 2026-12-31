# What it can and cannot see

Mind the Meeting looks at Google Meet's own page, mainly at its buttons. What the page doesn't show, it doesn't know.

## What it tells you

| It says                       | It means                                                            |
| ----------------------------- | ------------------------------------------------------------------- |
| In a call                     | You have joined                                                     |
| About to join                 | You're on the screen before joining, or waiting to be let in        |
| Camera, microphone: on or off | What Meet is set to send. Before you join: what you would join with |
| Can't tell                    | Treat it as "maybe on". Home Assistant shows it as Unknown          |

## What it can't see

- **Calls anywhere else.** It only knows Google Meet in a tab of the browser you added it to. Teams, Zoom, Meet on your phone, and other
  browsers or profiles go unnoticed. So does a Meet call in the side panel of Docs, Sheets or Slides.
- **Your devices.** It doesn't notice the mute switch on your headset, or a microphone that you mute in your system's
  settings. A camera with its cover closed can still be on in Meet.
- **What is said, shown or typed.** It doesn't know which call you're in, who else is in it, or what happens there.

## When it can be wrong

If the light is off, ask people to knock anyway. The light only knows what it has been told, and that can be wrong or late:

- **Google has changed Meet.** When Mind the Meeting notices that it can no longer read a call, it says that it can't tell, and shows a
  `!` on its button. You only see the `!` if you have pinned the button. It notices because the tab makes sound, so it can miss a
  silent call.
- **Meet is out of sight.** If the host mutes you while Meet's tab is hidden and its floating window is closed, that may not
  show until you go back to the tab.
- **Your connection was lost.** After about ten seconds, Meet takes the call off its page. Until the call is back, Mind the
  Meeting can't tell.
- **The messages have stopped.** When the browser closes, the computer sleeps or the network fails, nobody is left to say how
  the call goes on. After two minutes, Home Assistant clears the sensors, even if your camera is still on.
- **You're away from home**, and Home Assistant can't be reached from there. It hears nothing about your calls until it can be.

## The guided check

Meet doesn't look the same for everybody. The guided check takes you through a call of your own in eight steps, and shows
whether Mind the Meeting noticed each one. Do it once before you rely on a lamp, and again when a status looks wrong. You don't
need Home Assistant for it: **Try it here first** is enough.

1. Open your browser's extensions menu, the puzzle piece beside the address bar, and choose Mind the Meeting. If you aren't connected,
   choose **Try it here first**. Then choose **Guided check**.
2. Choose **Start the check** and follow the steps.
3. If Mind the Meeting missed a step, choose **Save report** at the end, and attach the file to
   [an issue about a wrong status](https://github.com/brew-lab/mind-the-meeting/issues/new?template=wrong_status.yml).

The report says when each step happened, what was on or off, how many people Meet showed, and how Meet used cameras,
microphones and connections. That includes when somebody else's was switched, but not whose. It has no meeting codes, names or
words from the page, and stays in your browser unless you save it and give it to somebody. Issues on GitHub are public. The
[privacy policy](../PRIVACY.md#the-guided-check) lists everything in it.
