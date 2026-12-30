# How Mind the Meeting speaks

For everything that people read: the README, the website, the store, release notes, and the words in the extension and in Home
Assistant.

**Plain first, dry second.** Say what is true and what to do. If there is room for a remark after that, make it a good one.

## Who is speaking

Somebody who looks after a house and has seen a few things happen in it. They like people, and are not surprised by them. They
treat machines the same way. They explain exactly, never sell, and do not raise their voice.

The reader is **you**. The software is **Mind the Meeting**, or **it**. **We** are the makers, and only appear to promise something or
to be asked something. The humour is dry and English. The voice is our own: we quote nobody and imitate nobody.

## Talk to the reader, not to a colleague

The reader has a door, a lamp and two minutes. They did not follow how this was built, and do not need to.

- **Say what they get or do.** _You_ comes before _it_. If a sentence is about how the thing works inside, it belongs in
  `docs/design.md`.
  - Do: _Everything it sends is encrypted._
  - Do not: _It sends the time, the open half of a key, and whether this is a change, a repeat or a test._
- **Say it once, where it matters.** A page does not have to be complete. Privacy has the whole list, and others link to it.
- **Leave out the exception that nobody in this place will meet.** Keep the one that costs them something.
- **No reports about ourselves.** What has been tested so far, what we decided and why, and what is planned are notes. The
  reader wants to know whether it works for them.
- **No loose pointers.** _That_, _this one_ and _it_ need something close by to point at. If in doubt, name it.

## How much humour, and where

| Level | Where                                                                                         | What is allowed                                                        |
| ----- | --------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------- |
| **0** | Privacy, consent, errors, warnings, permissions, security, the code of conduct, commands      | Nothing but the facts, and what to do next                             |
| **1** | Buttons, labels, settings, sensors, troubleshooting, issue forms, the short text in the store | Plain and friendly. No jokes. A button says what it does               |
| **2** | Set-up steps, guides, release notes, and the moment something has worked                      | One dry line on a page, after the instruction and never in place of it |
| **3** | The opening of the README, the website, the first lines in the store, the social image        | One in each section, and never two in a row                            |

If two levels meet, the lower one wins: a privacy promise on the website is still level 0. **Privacy, errors, security and consent
never get a joke**, however good it is. Somebody is deciding there whether to trust us, or something went wrong for them.

## How it works

1. **The fact comes first, and the joke rides on it.** Take the joke out. What is left must still tell the reader everything.
   - Do: _If the light is off, knock anyway. It only knows what it has been told._
   - Do not: _Our lamp is no mind reader!_ (So what do I do at the door?)
2. **The exact understatement.** Describe the trouble precisely, and slightly smaller than it is. Say "two minutes", not "quickly".
   - Do: _From the hall, a camera that is on looks exactly like a camera that is off._
   - Do not: _Never suffer an embarrassing interruption again!_
3. **Things have reasons.** Lamps, vacuum cleaners and large companies may know, want or refuse things, if that explains what they do.
   - Do: _Google moves buttons, and doesn't tell us first._
   - Do not: _Your cheeky little vacuum wants to join the party!_
4. **One step further than expected, then stop.** One step is dry. Three are a sketch.
   - Do: _A siren also works. We would ask the rest of the household first._
   - Do not: _…and then your boss sees it, and then the whole company, and then the internet._
5. **Kind about people.** They open doors, forget things and mute the wrong button. That is normal, and nobody is to blame.
   - Do: _People find out which it is by opening the door._
   - Do not: _Keep the kids out!_ (We do not know who lives there.)
6. **Limits are said as flatly as features.** No apology and no small print.
   - Do: _It does not notice the mute switch on your headset._
   - Do not: _Some headset functionality may not be fully supported at this time._
7. **We do not know their home.** Say what Mind the Meeting does. Do not guess how somebody's Home Assistant is set up, what it runs
   on, which computer they have or who lives there. A number that belongs to somebody else's software can change, so leave
   it out.
   - Do: _Everyone who can sign in can see it, now and in its history if it keeps one._
   - Do not: _It normally keeps the history for 10 days._

## For everybody, in every language

Many readers have English as a second language, and some are standing in front of something that does not work.

- Short sentences with one idea each. Over 25 words, cut it in two. If a remark needs a second reading, it goes.
- A joke must work with the first meaning of each word in a dictionary. No puns, no sayings, no references. That includes our own
  name: no jokes about trains, platforms or gaps.
- Name things exactly as the screen does, in **bold**.
- Write whole sentences, and never build one from pieces of text. Translate what a sentence says, not its words. If a joke does not
  survive, leave it out: the fact is still there. The name is not translated.
- British English: colour, licence (the noun), recognise. Use contractions, as people do when they talk: _isn't_, _you're_. Only
  the privacy policy writes the words out.

| We say                                                     | Not                                                     |
| ---------------------------------------------------------- | ------------------------------------------------------- |
| Mind the Meeting                                           | MtM, Mind The Meeting (`mind_the_meeting` only in code) |
| Google Meet the first time, then Meet                      | GMeet, Google Meets                                     |
| your Home Assistant, always in full                        | HA, your hub, the server                                |
| in a call; about to join                                   | live, busy                                              |
| the camera **is on in Meet**                               | the camera is in use (it cannot know that)              |
| unknown; it cannot tell                                    | error, N/A, and never "off" when we do not know         |
| tells, shows, knows                                        | detects, monitors, tracks                               |
| the people you live with                                   | wife, husband, kids                                     |
| a light, on screen and in Home Assistant; a lamp elsewhere | smart lighting                                          |
| It never sends **other people's** names                    | It never sends names (it sends the one you typed)       |

Never: seamless, effortless, powerful, smart, simply, just, easily, magic, solution, experience, unlock, privacy-first, peace of
mind. No exclamation marks and no emoji. No questions that we answer ourselves, except in a list of
questions.

## A joke is used once

The headline may be everywhere. Every other line has one home. Look here before you write one, and add yours.

| Line                                                              | Its home                             |
| ----------------------------------------------------------------- | ------------------------------------ |
| This door opens into a meeting.                                   | Headline: wherever the door is       |
| What the vacuum cleaner is told is up to you.                     | README, opening                      |
| A siren also works. We would ask the rest of the household first. | README, what you need                |
| …somebody has to load it by hand… You can probably guess who.     | README, until it is in the store     |
| …that you're asleep, or that the wind did it.                     | Store, opening                       |
| From the hall, a camera that is on looks exactly like…            | Website, under the headline          |
| …which has never once asked whether this is a good time.          | Website, after the steps             |
| …somebody in a towel ends up in a meeting.                        | Website, questions                   |
| Let the lamp do the explaining.                                   | Website, at the end                  |
| This page is not here. It may be in a meeting.                    | Website, page not found              |
| The light above the stairs already has a job.                     | `homeassistant/README.md`, the light |
| The light only knows what it has been told.                       | `docs/limits.md`, when it is wrong   |
| Google moves buttons, and doesn't tell us first.                  | `CONTRIBUTING.md`                    |
| As meetings go, it was a short one.                               | Guided check, at the end             |

## Before it goes out

1. Take every joke out. Is anything missing that the reader needs? Put it back in plain words.
2. Is each statement true in the code today? Check _never_, _only_, _nothing_ and _all_ twice. _Normally_, _usually_ and _probably_
   often mean that we are guessing.
3. Which level is this place? Is there more than that allows?
4. Does the joke laugh at a person, or is it used elsewhere? Cut it.
5. Could any other product say this sentence? Then it says nothing. Write what this one does.
6. Would you say it like this to somebody at the door? If it sounds like a note for whoever works on this next, write it again.
7. Read it aloud. Where you would skip a line, delete the line.
