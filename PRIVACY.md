# Privacy policy

Last changed: 31 December 2026

Mind the Meeting is made by Brew Studio Pte. Ltd. ([thisisbrew.com](https://thisisbrew.com/)). This policy covers both of its
parts: the browser extension, and the integration for Home Assistant.

## The short version

Mind the Meeting tells the Home Assistant of your choice whether you are in a Google Meet call, and whether your camera and
microphone are on there. It tells us nothing. We have no server that it could tell.

It never sends or keeps meeting codes, other people's names, chat, sound or pictures.

## What the extension reads

**Nothing, until you say so.** It reads nothing from Meet's page before you connect it to a Home Assistant or choose **Try it here
first**.

**After that,** it looks at pages of `meet.google.com`, and at no other website. It looks for:

- Meet's own buttons, icons and headings. They show whether you are in a call or about to join one, and whether your camera and
  microphone are on in Meet.
- Whether Meet shows people in the call, which is one of the signs that you have been let in.
- The address of the tab, to tell a meeting from Meet's other pages.
- Whether the tab is making sound: your browser says yes or no. This is how the extension notices a call that it failed to
  recognise. It does not hear the sound.

To find these signs, it has to look at a page that also shows names and chat. It does not keep or send the names, the chat or the
address.

**It stops** when you choose **Disconnect**. If you were only trying it, it stops when you choose **Stop** or close the browser.

### If you only try it

**Try it here first** reads Meet in the same way. The result is only shown to you, in the extension's own windows and on its button in
the toolbar. Nothing is sent to anybody.

### Other websites

Your browser does not tell the extension which other websites you visit, with one exception. The invitation page of a Home Assistant
can ask whether the extension is there, and can open the extension's own window. Another website could imitate that page. It would
learn that you have the extension, and nothing more. Nothing is connected until you have seen the address in that window and chosen
**Connect**.

## What the extension sends, and to whom

It sends to the Home Assistant whose address you confirmed. If that Home Assistant has an `https` address for use away from home, the
extension learns it when you connect, and shows it in its settings. It then uses whichever of the two addresses answers.

Away from home, another device can have the same address. What that device learns is below, under **If the address starts with
`http`**.

**When you connect:**

- the name that you typed, which can be anything you like;
- the code from the invitation;
- the open half of a key that the extension made for this browser, so that your Home Assistant recognises it;
- if the name is already taken, whether to replace that browser or keep both.

**After that:**

- whether you are in a call or about to join one, and whether your camera and microphone are on, or that it cannot tell;
- whether it could read Meet's page;
- the time, and whether this is a change, a repeat or a test;
- the open half of the key.

It sends this at every change. It also sends it every 30 seconds while you are in a call or about to join one, or while it cannot
tell. If Home Assistant does not answer, it tries again with the newest state, and does not save up old ones. As with every message
from a browser, the receiver can also see the network address of your computer and the version of your browser.

**If you pause sending,** the extension says once that you are not in a call. After that it sends nothing, unless you choose **Send a
test**. It goes on reading Meet, so that its button can show you your own call.

**If you choose Disconnect,** it says one last time that you are not in a call, if Home Assistant does not know that yet. Then it
neither reads nor sends.

**The extension encrypts what it sends,** also when the address starts with `http`. Only the Home Assistant that you connected
to can read it, and nobody who listens can send messages in your name. The secret half of the key stays in your browser. Others on the
same network can still see when something is sent.

**If the address starts with `http`,** others can learn or do more:

- **On the same network,** others can see when the extension sends: every half minute during a call, and at once when you switch
  something. So they can tell that you are probably in a call, and when you switched something. They cannot tell what you switched, or
  whether your camera or microphone is on. They also see the open half of the key, which stays the same.
- **Away from home,** the extension tries the same address. If another device has that address there, the extension asks who it is,
  and tells it nothing more unless it is your Home Assistant. Like every website, the device sees your network address and the version
  of your browser. It also sees when it is asked.
- **Somebody who knows your Home Assistant** from your home network could pretend to be it elsewhere. They would receive messages that
  they cannot read.
- **While you connect,** somebody who can change what goes over the network could take the place of your Home Assistant. They would
  then receive everything. So connect on a network that you trust, or with an invitation from an `https` address.
- **When you open Home Assistant itself** at an `http` address, others on the network can read its pages and your login. That includes
  the window that shows the invitation. The extension encrypts only its own messages.

**If you type the address of your Home Assistant** on the starting page, the extension checks whether Home Assistant and Mind the
Meeting are there, by loading the icon of each. People often leave out `http`, `https` or port 8123, so it tries the address with
those too. It says nothing about you, and does not keep what you typed. As with every website, whatever answers sees your network
address, the version of your browser, and any cookies that it left there itself.

## What stays in your browser, and until when

| What                                                                                        | Until                                                             |
| ------------------------------------------------------------------------------------------- | ----------------------------------------------------------------- |
| The addresses of your Home Assistant, the open half of its key, and the name that you typed | You disconnect                                                    |
| Whether you paused sending, and whether you are trying it                                   | You change it. Trying also ends when the browser closes           |
| The key of this browser, both halves                                                        | You remove the extension                                          |
| What Home Assistant was last told, and whether it arrived                                   | The next message, or you disconnect                               |
| The report of your last guided check, if you did one                                        | You start another, choose **Start again** or remove the extension |
| That the starting page has been shown                                                       | You remove the extension                                          |
| What each open Meet tab last showed, such as "in a call, camera on"                         | The tab closes, or the extension stops reading                    |
| Which address answered last                                                                 | You disconnect or close the browser                               |
| An invitation that you opened, with its address and code                                    | You connect with it or close the browser                          |

The extension keeps its key after **Disconnect**, so that your Home Assistant recognises this browser if you connect again. Removing
the extension deletes everything in this table. Until then, it is in the extension's own storage in your browser. Web pages cannot
read it there, but it is not encrypted.

## What Home Assistant keeps

The integration runs inside your Home Assistant. It answers the extension, and sends nothing to anybody else. It keeps:

- the name of each connected browser, and the open half of its key;
- a key of its own, with which it reads what the browsers send. It is in backups of Home Assistant too;
- the code of the invitation, and until when it works;
- the last state of each browser.

It shows the state as sensors. **Everyone who can sign in to that Home Assistant can see them.** Home Assistant can also keep a
history of its sensors, which shows when you were in calls. Its own settings decide for how long. You can
[keep your calls out of the history](https://github.com/brew-lab/mind-the-meeting/blob/main/homeassistant/README.md#keep-call-times-out-of-the-history).

Choosing **Disconnect** in the extension deletes nothing in Home Assistant. When somebody deletes a browser there, the integration
deletes its name, key and last state. When somebody removes the integration, it deletes everything that it keeps.

Home Assistant itself remembers the names of removed sensors for some time, and the name that you typed is part of them. That name can
also be in its log. The history and backups follow Home Assistant's own rules.

What else happens there is up to whoever runs that Home Assistant. If that is not you, ask them.

## The guided check

The guided check helps to find out why a call is read wrongly. It runs only when you start it.

While it runs, a second script in Meet's page notes how Meet uses cameras, microphones, screen sharing, sound volumes and
connections: for example opened, switched off or replaced. It does not record sound, pictures or what is on a shared screen.

The check ends when you finish it, choose **End the check here**, disconnect, stop trying or restart your browser, or after an hour.
The script stays in a Meet tab until you reload it, but nothing more is noted.

The report holds:

- times, and what was on or off at each step;
- when Meet opened, switched, stopped or was refused a camera, a microphone or screen sharing, but not what they showed;
- when Meet switched or stopped the sound or picture of somebody else in the call, but not whose;
- when volumes in Meet's sound went to zero or came back, and when parts of it were connected;
- how many of each sign that the extension knows were on Meet's page, which includes how many people Meet showed;
- how Meet's camera and microphone buttons were made, in words from a fixed list;
- which form the address had, without the meeting code, and whether the tab was in the background;
- the width of Meet's window, and how its connections behaved;
- the versions of your browser and the extension.

It has no names, meeting codes or words from the page.

The report stays in your browser, unless you choose **Save report** and give the file to somebody. If you attach it to an issue on
GitHub, everybody can read it there.

## What we collect

Nothing, from the extension or from the integration. They have no accounts, no analytics and no advertising.

The Chrome Web Store shows us totals, as it does for every extension: how many browsers have it, by region, language and operating
system. It does not show us who.

If you write to us or send us a report, we use it to answer you and to repair Mind the Meeting.

[Our website](https://brew-lab.github.io/mind-the-meeting/) sets no cookies and has no trackers. It is on GitHub Pages, and
[GitHub notes the network address of every
visitor](https://docs.github.com/en/pages/getting-started-with-github-pages/what-is-github-pages#data-collection) for
security.

The invitation page in your Home Assistant links to the Chrome Web Store. On the extension's starting page you can copy a message for
whoever looks after Home Assistant. It has a link to `my.home-assistant.io`, which belongs to Home Assistant. These links open only when
somebody chooses them, and both websites have policies of their own.

## What your data is used for

Only to show your call status, to you and in the Home Assistant that you chose. We cannot sell it or pass it on, because we never
receive it. It is not used for advertising or to judge anybody's credit.

The use of information received from Google APIs will adhere to the
[Chrome Web Store User Data Policy](https://developer.chrome.com/docs/webstore/program-policies/limited-use), including the Limited
Use requirements.

## Questions

Ask in an [issue on GitHub](https://github.com/brew-lab/mind-the-meeting/issues/new/choose). **Issues are public.** Leave out
anything that you would not tell everybody, such as names, addresses, invitation links and when you are at home.

For security problems there is a private way: see [Security](https://github.com/brew-lab/mind-the-meeting/blob/main/SECURITY.md).

## Changes

If this policy changes, we will update this page and the date at the top. The
[history of this page](https://github.com/brew-lab/mind-the-meeting/commits/main/PRIVACY.md) shows every change.
