# The request to the catalog

For the owner, by hand and personally: from their own GitHub account and not from the organisation's, whose copy the maintainers could
not edit. Everything below was compared with the form on 30 December 2026. Look again on the day, because the form can change.

## Before you open it

- [ ] The extension is public in the Chrome Web Store. The invitation page sends people there.
- [ ] The newest release is a **full** one, and not a pre-release, with the store's real ID in `join.html`.
- [ ] That release was made after a green run of **Validate** on `main`: both "Marketplace" and "Hassfest", without ignoring anything.
- [ ] <https://github.com/brew-lab/mind-the-meeting/graphs/contributors> shows your own account, with a good share of the commits.
- [ ] You tried it as a stranger: added from the link, connected, removed.

Fill in two things: `VERSION`, the number of that release (once), and `RUN_ID`, the last number in the address of that run of **Validate**
(twice).

## The change

Open <https://github.com/hacs/default/edit/master/integration>. GitHub makes a copy for you. Add this one line, in alphabetical order:

```diff
   "brevans/ha-eweather",
+  "brew-lab/mind-the-meeting",
   "brewmarsh/meraki-homeassistant",
```

If the neighbours have changed, `brew-lab/m…` comes after `brev…` and before `brewm…`. Let GitHub make a new branch, and not `master`:
the bot closes a request from `master` at once.

## The title

`Adds new integration [brew-lab/mind-the-meeting]`. The bot sets it to this anyway.

## The text

Paste it in place of the empty form. Tick a box only when it is true: a false one closes the request, and so does an empty one.

```markdown
<!--
DO NOT REQUEST REVIEWS, THAT IS JUST RUDE, IF YOU DO THE PULL REQUEST WILL BE CLOSED!
Make sure to check out the guide here: https://hacs.xyz/docs/publish/start
-->

## Checklist

<!-- Do not open a pull request before you have completed all these, it will be closed. -->

- [x] I've read the [publishing documentation](https://hacs.xyz/docs/publish/start).
- [x] I've added the [HACS action](https://hacs.xyz/docs/publish/action) to my repository.
- [x] (For integrations only) I've added the [hassfest action](https://developers.home-assistant.io/blog/2020/04/16/hassfest/) to my repository.
- [x] The actions are passing without any disabled checks in my repository.
- [x] I've added a link to the action run on my repository below in the links section.
- [x] I've created a new release of the repository after the validation actions were run successfully.

## Links

<!-- Do not open a pull request before you have provided all these, it will be closed. -->

Link to current release: <https://github.com/brew-lab/mind-the-meeting/releases/tag/vVERSION>
Link to successful HACS action (without the `ignore` key): <https://github.com/brew-lab/mind-the-meeting/actions/runs/RUN_ID>
Link to successful hassfest action (if integration): <https://github.com/brew-lab/mind-the-meeting/actions/runs/RUN_ID>

<!-- tid:73253df5-5376-4e68-8c16-b234da6a2de3 -->
```

Leave **Allow edits by maintainers** ticked. Ask nobody for a review.

## After that

- Say nothing unless somebody asks. Answer in your own words: Home Assistant does not want answers written by a machine.
- If it is turned into a draft: repair the points, make a **new full release**, and press **Ready for review**.
- In December 2026 most requests were accepted after one to three weeks. HACS itself says months.

Facts for likely questions:

| Question                            | Answer                                                                                                                                                                                                                                    |
| ----------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Why views that need no login?       | The extension has no account in Home Assistant. To report, a browser needs its own key, of which only the open half is kept. Messages are encrypted, also over http. To join, it needs the code of an invitation, which ends after 7 days |
| What can somebody do with a key?    | Change the sensors of that one browser. Nothing can be read or controlled there, and a message can be 4 KB at most                                                                                                                        |
| Is there something like it already? | No integration for Google Meet was found in Home Assistant or in the catalog on 30 December 2026                                                                                                                                          |
| Does it talk to a service?          | No. It answers the extension, polls nothing and has no requirements                                                                                                                                                                       |

## When it is accepted

Take the sentences about a free GitHub account out of the starting page, `README.md`, `homeassistant/README.md` and the website.
