# Privacy policy of Mind the Meeting

> Draft. Before it is published it needs a date and a way to reach the maker.

Mind the Meeting is a browser extension that tells a Home Assistant of your choice whether you are in a Google Meet call. The maker of
Mind the Meeting gets nothing: there is no server of ours, no account, no analytics and no advertising.

## What it reads

Nothing until you connect it to a Home Assistant, unless you try it first. After that it looks at the page of Google Meet to
tell whether you are about to join a call, in one or not, and whether Meet's buttons say that your camera and microphone are
on. It stops when you disconnect.

**Try it here first** shows the same in your browser, without a Home Assistant, and sends nothing. It ends when you choose
**Stop** or close the browser.

It never reads out, stores or sends meeting codes, meeting titles, chat, captions, names of people, addresses of pages, sound or
pictures.

## What it sends, and to whom

Only to the Home Assistant whose address you saw and confirmed:

- the name that you typed,
- whether you are in a call or its lobby, and whether your camera and microphone are on,
- whether Mind the Meeting could read the page, and the time,
- a random key by which that Home Assistant recognises this browser.

This happens on every change and every 30 seconds while Google Meet is open in a lobby or a call. If that Home Assistant has an
encrypted address for use away from home, Mind the Meeting learns it when it connects and may use it too.

If the address starts with `http`, the connection is not encrypted, and others on the same network could read along. Mind the Meeting says
so before you connect.

What happens to it there is up to whoever runs that Home Assistant. Normally everyone who can sign in to it can see the current
state and a history.

## What stays in your browser

The address, your name, the key, the last state that was sent and, if you do the guided check, its latest report. The report
leaves your browser only if you save the file and give it to someone. **Disconnect** makes Mind the Meeting forget the address and the
name. It keeps the key, so that your Home Assistant recognises this browser if you connect again. Removing the extension removes everything.

## What it is used for

Only to show your call status in your home. It is not sold, not given to anyone else, and not used for anything else.
