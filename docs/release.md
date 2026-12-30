# Releasing Mind the Meeting

The order matters. Until Mind the Meeting is in the catalog of Home Assistant's Marketplace, everyone who adds the integration has to
connect a GitHub account first. So the extension goes into the Chrome Web Store last.

Rules looked up on 30 December 2026: [HACS](https://hacs.xyz/docs/publish/include/), whose catalog the Marketplace uses, and the
[Chrome Web Store](https://developer.chrome.com/docs/webstore/cws-dashboard-privacy). Look again before each step.

## 1. Decide

- [ ] The owner and name of the public repository. Put them in `src/ui/install.ts`.
- [ ] The licence. The catalog only takes one that is approved by the Open Source Initiative and recognised by GitHub.
- [ ] How people reach the maker, for the privacy policy.

## 2. Get the extension's permanent ID

The integration's page has to know the extension's ID, and only the store gives it one. The ID in the code now is a stand-in.

- [ ] `bun run package --draft`, and upload `release/mind-the-meeting-<version>-draft.zip` as a new item. Do not publish it.
- [ ] On the **Package** tab choose **View public key**. Put it on one line into `key` in `src/manifest.json`.
- [ ] Put the item's ID in `custom_components/mind_the_meeting/join.html` and `test/support/browser.ts`. A unit test compares ID and key.
- [ ] `bun run check`. Then remove the extension from your own browser and load it again, because its ID has changed.

This is also the first test of whether the store takes `externally_connectable` for every address with this path.

## 3. Publish the repository

- [ ] A description, topics, and issues switched on.
- [ ] `documentation`, `issue_tracker` and `codeowners` in `custom_components/mind_the_meeting/manifest.json`.
- [ ] A workflow with the [HACS action](https://hacs.xyz/docs/publish/action/) (category `integration`) and
      [hassfest](https://github.com/home-assistant/actions#hassfest). Both must pass without ignoring anything.
- [ ] A full release on GitHub, not just a tag, after they pass.
- [ ] Try **Add Mind the Meeting to Home Assistant** from the starting page, with a real GitHub account, on the current Home Assistant and on
      one older than 2026.11 with HACS.

## 4. Apply for the catalog

- [ ] A pull request to `hacs/default` that adds the repository to `integration`, in alphabetical order. It has to come from the
      owner's own account, not from an organization, and stay open to edits.
- [ ] Wait. HACS says that this takes months.

## 5. Publish the extension

- [ ] Take the sentence about the GitHub account off the starting page, and the notes about loading it by hand out of the READMEs.
- [ ] The privacy policy at a public address, with a date and a way to reach the maker.
- [ ] `bun run package`, which refuses to go on while anything above is undecided, and upload the zip.
- [ ] At least one screenshot of 1280 x 800, and the texts below.

Only in the Chrome Web Store. Edge and Brave can install from there, and a second store would mean a second ID.

## Texts for the store

**Single purpose.** Shows in the user's own Home Assistant whether they are in a Google Meet call, and whether their camera and
microphone are on.

**Permissions.**

- `https://meet.google.com/*`: to read from Meet's buttons whether the user is in a call and whether camera and microphone are on.
- `scripting`: to start reading Meet only after the user has connected Mind the Meeting or chosen **Try it here first**, and to stop when
  they disconnect or stop trying it.
- `storage`: to keep the address of the user's Home Assistant, their name and the last state sent.
- `alarms`: to repeat the state every 30 seconds during a call, so that Home Assistant notices when the browser is gone.

**Pages that can contact the extension** (`externally_connectable`). Everyone's Home Assistant has an address of its own, often
in the home network, so the addresses cannot be listed. It is limited to the one path of the invitation page. Such a page can
only ask whether Mind the Meeting is there and open Mind the Meeting's own window. Nothing is read, stored or sent before the user has seen the address
there, typed a name and chosen **Connect**, unless they try it first. Trying shows their calls only in the browser and sends
nothing.

**Remote code.** None.

**Data.** The name that the user types, and their call status. It goes only to the server that the user chose and confirmed, and
never to the maker.

**For the reviewer.** Without a Home Assistant: the starting page opens after installing. Choose **Try it here first** there, start
a call in Google Meet, and choose the Mind the Meeting button in the toolbar. It shows whether you are in a call, and whether your camera
and microphone are on. Nothing is read from Meet before you choose that, and nothing is sent. Testing the rest needs a Home
Assistant with the Mind the Meeting integration. A video of the whole way, from the invitation to a light that turns on, says more than
instructions.
