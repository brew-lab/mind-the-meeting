# Releasing

Parts 1 to 7 happen once, in this order. Part 8 is every release after that.

A box is something that a person does. **By itself** marks what the workflows do. Rules looked up on 30 December 2026: the
[Chrome Web Store](https://developer.chrome.com/docs/webstore/program-policies/policies), the
[HACS catalog](https://hacs.xyz/docs/publish/include/) that Home Assistant's Marketplace uses, and
[GitHub](https://docs.github.com/). Look again before each part.

| By hand, always or the first time                                  | By itself                                                     |
| ------------------------------------------------------------------ | ------------------------------------------------------------- |
| The first item in the store, its listing and its first publication | Every test, on each pull request and on `main`                |
| Settings of the repository, and making it public                   | The tag, the release on GitHub and its zip                    |
| Changes to the store's listing and data questions                  | Sending later versions to the store, which publishes them     |
| The request to the catalog                                         | The website, after a change in it or in the extension's texts |
| Merging a new version                                              | A look at new rules and the next Home Assistant, twice a week |

## 1. Get the extension's permanent ID

The invitation page has to know the extension's ID, and only the store gives it one. The store's API cannot make a new item, so this
is done by hand.

- [ ] `bun run package --draft`.
- [ ] In the [store's dashboard](https://chrome.google.com/webstore/devconsole), choose **Add new item** and upload the zip from
      `release/`. **Do not submit it.** The upload is also the first test of whether the store takes `externally_connectable`.
- [ ] Copy the item's ID. On the **Package** tab choose **View public key** and copy that too.
- [ ] Put the key on one line into `key` in `src/manifest.json`.
- [ ] Put the ID into `custom_components/mind_the_meeting/join.html`, `test/support/browser.ts` and
      `test/homeassistant/test_mind_the_meeting.py`.
- [ ] On the branch `launch`, which has the README for the day of part 5, replace `{{STORE_URL}}` with
      `https://chromewebstore.google.com/detail/<ID>`.
- [ ] `bun run check`. Then remove the extension from your own browser and load it again, because its ID has changed.

## 2. Put the repository on GitHub, private

- [ ] Create it with a description. The checks of the catalog want one.

  ```sh
  R=brew-lab/mind-the-meeting
  gh repo create "$R" --private --disable-wiki --description "Browser extension and integration that tell your own Home Assistant when you are in a Google Meet call, and whether your camera and microphone are on."
  ```

- [ ] Add the topics: `home-assistant` `home-assistant-integration` `hacs-integration` `google-meet` `on-air-light`
      `browser-extension` `chrome-extension` `manifest-v3` `privacy` `local-first`.
- [ ] Push `main`. **By itself:** the tests run. "Marketplace" in the workflow **Validate** fails, and with it **Release**, because that
      check refuses a private repository. This is expected. Nothing is released yet anyway, because `CHANGELOG.md` has no version.
- [ ] Look at everything as a stranger would: the files, the history, the names in the commits. After the next part, others have copies.

## 3. Make it public

- [ ] Replace `{{DATE}}` in `PRIVACY.md` with today's date: from now on, others can read the policy. After that,
      `git grep -nE '\{\{[A-Z_]+\}\}' -- ':!docs'` must find nothing.
- [ ] `gh repo edit "$R" --visibility public --accept-visibility-change-consequences`
- [ ] **Security.** Under **Settings > Advanced Security**, turn on **Private vulnerability reporting**, which `SECURITY.md` promises, and
      the alerts of Dependabot. Turn on secret scanning with push protection.
- [ ] **Conduct.** Under **Settings > Moderation options > Reported content**, allow reports, which `CODE_OF_CONDUCT.md` promises.
- [ ] **Issues** are on, and the forms open: <https://github.com/brew-lab/mind-the-meeting/issues/new/choose>.
- [ ] **Actions** may only read by default, and may not approve pull requests.
- [ ] **Releases** are immutable, so that a published zip can never change.
- [ ] **Merging:** only by rebase. Delete branches after merging.
- [ ] Run **Validate** by hand, and run the failed **Release** again. Both must be green, without ignoring anything.
- [ ] **Rules for `main`,** after that first green run: a pull request, a linear history, no force pushes, and these checks: "Checks",
      "Browser tests", "Website", "Home Assistant (oldest)", "Home Assistant (current)" and "Hassfest". "Marketplace" is not required
      for merging, because its servers are not ours. It does hold up a release.
- [ ] **Rules for tags** that start with `v`: nobody can move or delete them.
- [ ] **Website:** under **Settings > Pages**, choose **GitHub Actions** as the source and run the workflow **Website**. Put
      `https://brew-lab.github.io/mind-the-meeting/` into the repository's **About**.
- [ ] Add `docs/images/social.png` under **Settings > General > Social preview**.

## 4. Make the first release

The version has to be higher than the one of the draft in the store.

- [ ] On a branch: `bun run bump minor`. Commit it as `chore: release <version>`, open a pull request and merge it.
- **By itself:** all checks run on `main`. Then **Release** tags `v<version>` and publishes the release with the extension's zip. The
  job for the store is skipped, because it does not know the item yet.
- [ ] On the current Home Assistant and on one older than 2026.11 with HACS: open **Add Mind the Meeting to Home Assistant** from the
      starting page, install it, connect a browser, run the guided check, and delete the browser again.

## 5. Publish the extension

All of this is by hand, also the publication. The texts and pictures for the fields are in [`docs/store`](store/listing.md).

- [ ] **Package > Upload new package:** the zip of the release from part 4, not one that you built yourself.
- [ ] Fill in **Store listing**, **Privacy**, **Distribution** and **Test instructions**. Check the title and the short text, which come
      from the package.
- [ ] Open every link in them without being signed in: the privacy policy, the website, the issues.
- [ ] **Submit for review.** To choose the day yourself, untick automatic publishing. An approved version that waits longer than 30
      days becomes a draft again. A review usually takes days, and can take weeks.
- [ ] When it is approved, publish it.
- [ ] On the branch `launch`, put the address of the store page into `IN_STORE` in `site/src/site.ts`, and merge the branch. The
      README and the website then send people to the store.
- [ ] Release once more, with `bun run bump minor`. Home Assistant shows the README of the newest full release, and not the one on `main`.

If the store refuses `externally_connectable`, appeal first. Otherwise remove it: people can still connect by pasting the link on the
starting page, and the invitation page has to say so.

## 6. Let the workflow send later versions

A publisher has one service account for the store, and it covers new items. GitHub gets access to it without a password.

- [ ] In Google Cloud, add a provider that trusts only this repository's `main`. Use the repository's number (`repository_id`), and not
      `sub`: that has [another form](https://github.blog/changelog/2026-04-23-immutable-subject-claims-for-github-actions-oidc-tokens/)
      in repositories made after 15 July 2026.
- [ ] Set four variables under **Settings > Secrets and variables > Actions > Variables**: `CWS_ITEM_ID`, `CWS_PUBLISHER_ID`,
      `CWS_SERVICE_ACCOUNT` and `GCP_WIF_PROVIDER`. None of them is a secret.
- [ ] Run the workflow **Chrome Web Store** without a version. It changes nothing, and shows what the store has published.

## 7. Apply for the catalog

Until the catalog has it, Home Assistant asks people to connect a GitHub account before they can add the integration. It works without
the catalog, so nothing waits for this.

- [ ] The extension is public in the store. The invitation page sends people there.
- [ ] A **full** release, and not a pre-release, that was made after a green run of **Validate** on `main`.
- [ ] A person with a good share of the commits opens the pull request, from their own account and not from the organisation's.
- [ ] Change one line in [`integration`](https://github.com/hacs/default/edit/master/integration), in alphabetical order, on a new branch.
      Fill in the whole form, and leave **Allow edits by maintainers** ticked. Do not ask for a review.
- [ ] Wait. Answer questions yourself. If it is turned into a draft: repair it, make a new full release, and press **Ready for review**.
      In December 2026 most took one to three weeks. HACS itself says months, so promise nobody a day.

When it is accepted:

- [ ] Take the sentences about the GitHub account out of the starting page, `README.md`, `homeassistant/README.md` and the website
      (`site/src/texts`).

## 8. Every release after that

- [ ] Changes that people notice are under **Unreleased** in `CHANGELOG.md`.
- [ ] If the extension reads, sends or stores something new: `PRIVACY.md` with a new date, and the store's **Privacy** tab, before the
      release. The workflow does not change them.
- [ ] On a branch: `bun run bump patch`, `minor` or `major`. Commit it as `chore: release <version>`, open a pull request and merge it.

**By itself**, after the checks have passed:

1. The version is tagged and released on GitHub, with the zip.
2. **If only the extension changed, the release is a pre-release.** Home Assistant offers every full release as an update and asks for
   a restart after it. It leaves pre-releases alone, unless somebody chose to get them. The next full release has everything.
3. The zip goes to the store for review, and is published as soon as it is approved. This also happens when only the integration
   changed, so that both parts keep the same version.

Home Assistant finds a new version of an integration from the catalog within hours. One that was added by its link can take two days.

### When something goes wrong

| What                                            | What to do                                                                               |
| ----------------------------------------------- | ---------------------------------------------------------------------------------------- |
| A check failed on `main`                        | Nothing was released. Repair it, or run it again                                         |
| The release is out, but the store's job failed  | Run **Chrome Web Store** by hand with that version                                       |
| The store is still reviewing the version before | Wait, or cancel that review in the dashboard. Then run **Chrome Web Store** by hand      |
| The store rejected a version                    | Read why in the dashboard. Repair it in a new version: the same one cannot be sent again |
| A released version is broken                    | Release a new one. Tags and releases cannot be changed                                   |
| **Validate** no longer runs twice a week        | GitHub stops it after 60 days without activity. Turn it on again under **Actions**       |
