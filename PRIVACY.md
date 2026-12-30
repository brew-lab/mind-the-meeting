# Privacy policy

Last changed: {{DATE}}

Mind the Meeting is made by Brew Studio Pte. Ltd. ([thisisbrew.com](https://thisisbrew.com/)). It has two parts, and this policy
covers both: the browser extension, and the integration for Home Assistant.

## The short version

Mind the Meeting tells the Home Assistant of your choice whether you are in a Google Meet call, and whether your camera and
microphone are on there. It tells us nothing. We have no server for it, so there is no place where your calls could reach us.

It never sends or keeps meeting codes, other people's names, chat, sound or pictures.

## What the extension reads

**Until you say so, nothing.** It reads nothing from Meet's page before you connect it to a Home Assistant or choose **Try it here
first**.

**After that,** it looks at pages of `meet.google.com`, and at no other website, for:

- Meet's own buttons, icons and headings. They tell whether you are about to join a call, in one or not, and whether your camera
  and microphone are on in Meet.
- Whether Meet shows people in the call. That is one of the signs that you have been let in.
- The address of the tab, to tell a meeting from Meet's other pages.
- Whether your browser says that the tab is making sound: yes or no. This is how it notices a call that it failed to recognise. It
  does not hear the sound.

To find these signs, it has to look at a page that also shows names and chat. It does not keep or send those, nor the address.

**It stops** when you choose **Disconnect**. If you were only trying it, it stops when you choose **Stop** or close the browser.

### If you only try it

**Try it here first** reads Meet in the same way, because you asked for it. The result is only shown in the extension's own windows
and on its button in the toolbar. Nothing is sent to anybody.

### Other websites

Your browser does not tell the extension which other websites you visit. There is one exception. The invitation page of a Home
Assistant can ask whether the extension is there, and can open the extension's own window. Another website could imitate that
page. It would learn that you have the extension, and nothing more. Nothing is connected until you have seen the address in that
window and chosen **Connect**.

## What the extension sends, and to whom

To the Home Assistant whose address you confirmed, and to the `https` address for use away from home that it gives, if it has one.
Away from home, another device can have the same address. What that learns is described below under **If the address starts with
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

This is sent on every change, and every 30 seconds while you are in a call, about to join one, or it cannot tell. If Home Assistant
does not answer, the extension tries again with the newest state. It does not save up old ones. As with every message from a
browser, the receiver can also see the network address of your computer and the version of your browser.

**If you pause sending,** the extension says once that you are not in a call. Then it sends nothing, unless you choose **Send a
test**. It goes on reading Meet, so that its button can show you your own call.

**If you choose Disconnect,** it says one last time that you are not in a call, if Home Assistant does not know that yet. Then it
neither reads nor sends.

**If your Home Assistant has an `https` address for use away from home,** the extension learns it when you connect, and shows it
in its settings. It then uses whichever of the two addresses answers.

**The extension encrypts what it sends,** also when the address starts with `http`. Only the Home Assistant that you connected
to can read it, and nobody who listens can send messages in your name. The secret half of the key stays in your browser.

**If the address starts with `http`,** some things still show:

- Others on the same network can see when the extension sends, and the open half of the key, which stays the same. It sends every
  half minute during a call, and at once when you switch something. So they can tell that you are probably in a call, and when you
  switched something, but not what, nor whether your camera or microphone is on.
- Away from home, the extension tries the same address. If another device has it there, the extension asks who it is. When it is
  not your Home Assistant, it is told nothing more. Like every website, it sees your network address and the version of your
  browser. It also sees when it is asked.
- Somebody who knows your Home Assistant from your home network could pretend to be it elsewhere. They receive messages that they
  cannot read.
- While you connect, somebody who can change what goes over the network could take the place of your Home Assistant, and would then
  receive everything. So connect on a network that you trust, or with an invitation from an `https` address.
- This is about our messages only. When you open Home Assistant itself at an `http` address, others on the network can read
  its pages and your login. That includes the window that shows the invitation.

**If you type the address of your Home Assistant** on the starting page, the extension looks whether Home Assistant and Mind the
Meeting are there, by loading the icon of each. It also tries `http`, `https` and port 8123 on the same computer, because people often leave them out. It
says nothing about you, and does not keep what you typed. As with every website, whatever answers sees your network address, the
version of your browser, and cookies if it left some there itself.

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

The extension keeps the key after **Disconnect**, so that your Home Assistant recognises this browser if you connect again.
Removing the extension deletes everything in this table. Your browser keeps it in the extension's own storage, which web pages
cannot read. It is not encrypted there.

## What Home Assistant keeps

The integration runs inside your Home Assistant. It answers the extension, and sends nothing to anybody else. It keeps:

- the name of each connected browser, and the open half of its key;
- a key of its own, with which it reads what the browsers send. It is in backups of Home Assistant too;
- the code of the invitation, and until when it works;
- the last state of each browser.

It shows the state as sensors. Everyone who can sign in to that Home Assistant can see them. Home Assistant can also keep a history of its sensors, which shows when you were in calls. How long is set there. You can [keep your calls out of
it](https://github.com/brew-lab/mind-the-meeting/blob/main/homeassistant/README.md#keep-call-times-out-of-the-history).

**Disconnect** in the extension does not delete anything there. When somebody deletes a browser in Home Assistant, the integration
deletes its name, key and last state. When the integration is removed, it deletes everything that it keeps.

Home Assistant itself remembers the names of removed sensors for some time, and the name that you typed is part of them. Its log
can contain that name too. The history and backups follow Home Assistant's own rules.

What else happens there is up to whoever runs that Home Assistant. If that is not you, ask them.

## The guided check

The guided check helps to find out why a call is read wrongly. It only runs when you start it.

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

The report stays in your browser. It leaves only if you choose **Save report** and give the file to somebody. If you attach it to an
issue on GitHub, everybody can read it there.

## What we collect

Nothing, from the extension or from the integration. They have no accounts, no analytics and no advertising.

The Chrome Web Store shows us totals, as it does for every extension: how many browsers have it, by region, language and operating
system. It does not show us who.

If you write to us or send us a report, we use it to answer you and to repair Mind the Meeting.

[Our website](https://brew-lab.github.io/mind-the-meeting/) sets no cookies and has no trackers. It is on GitHub Pages, and
[GitHub notes the network address of every
visitor](https://docs.github.com/en/pages/getting-started-with-github-pages/what-is-github-pages#data-collection) for
security.

The invitation page in your Home Assistant links to the Chrome Web Store. The message for whoever looks after Home Assistant, which
you can copy from the extension's starting page, has a link to `my.home-assistant.io`. That belongs to Home Assistant. They open only when
somebody chooses them, and those websites have policies of their own.

## What your data is used for

Only to show your call status, to you and in the Home Assistant that you chose. We cannot sell it or
pass it on, because we never receive it. It is not used for advertising or to judge anybody's credit.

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
