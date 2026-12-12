# Padel App

Match scheduler and score keeper for Padel Americano and Mexicano tournaments. Plain HTML/CSS/JS with no build step and no dependencies.

## Run

Open `index.html` in a browser. All data is saved in the browser's `localStorage`, so a page reload keeps the tournament.
**Clear saved data** at the bottom of the standings deletes the saved tournament after a confirmation and returns to the setup page.

## Security

The app has no server, login, cookies, network calls or third-party code; data never leaves the browser.

- Names typed by the user are HTML-escaped wherever they are shown.
- A saved tournament is checked when it is loaded (player and court counts, points 1–99, scores 0–points,
  round structure). Anything unexpected is discarded and the setup page is shown instead.
- `index.html` sets a Content-Security-Policy that allows only the app's own scripts, styles and images,
  so injected inline script cannot run.
- When hosting the app on a web server, serve it over HTTPS.

## Features

- **Language**: the menu (☰) in the top right corner switches the whole app between **FI** (Suomi), **SV** (Svenska) and **EN** (English, default).
  The choice is saved in the browser (also kept by **Clear saved data**). Default player and court names ("Player 1", "Court 1")
  follow the language; names typed by the user stay as they are. All texts are in `i18n.js`.

- The setup page asks for a **tournament name** (optional) and the **playing mode**:
  - **Americano** (default): a fixed schedule, described below.
  - **Mexicano**: every round is paired from the current standings, in groups of four, using the **Pair selection**.
    Round 1 follows the player order (shuffled when *Shuffle players randomly* is on).
    Each round's pairs are fixed once its first score is entered.
    A Mexicano tournament has red backgrounds instead of green.

  The name and mode are shown in the header and the name in the browser tab.
  The name can be changed under **Edit names**; the mode cannot be changed after the tournament has started.
- 4, 8, 12 or 16 players (1–4 courts). Players and courts can be named and renamed during play.
  Player names must be unique and cannot contain `&` (pairs are shown as "name & name").
- Points per match are configurable. Defaults: 4 → 32, 8 → 32, 12 → 20, 16 → 16. Maximum 99.
- `n − 1` regular rounds. In Americano every player partners every other player **exactly once** and plays against every other player **exactly twice**.
- Courts are assigned so that each player spreads their matches over the courts as evenly as the schedule allows.
- Buttons appear under a round as soon as all of its scores are valid:
  - **Next round** moves to the next unplayed round.
  - When every round has been played you can choose **Continue playing** or **Start final round**.
    Rounds can be played in any order (pick a round from the round buttons, or in **Show all rounds** press **Play this round**;
    the "Now playing" round then has a light green background); these buttons appear under whichever round is completed last.
    Once a round's first score is entered, that round must be completed before scores can be entered in any other round
    (the other rounds show a notice with a link back to it; clearing the round's scores unlocks them again).
    While a round is being scored it shows **Cancel scoring**, which clears all of that round's scores after a confirmation
    (for when scores were started in the wrong round).
    Continuing adds extra rounds; in Americano they repeat the schedule from round 1.
  - Every extra round has **Start final round**, enabled once that round is complete, and **Next extra round**.
  - **End tournament** is shown under every completed round, so the tournament can be stopped at any time.
    Games without a score are left out of the results.
  - After the final, **End tournament** shows the results: podium, final standings and every played game with its pairs and score.
  - **Back to scoring** on the results page lets scores be corrected; the button is then called **Save** and returns to the results.
    Continuing play (a new round or the final) makes it **End tournament** again.
    It also offers Print and Back to scoring.
- The final round is built from the standings. The **Pair selection** in the setup sets how each group of four is paired
  (in Americano for the final round, in Mexicano for every round):
  - **1 & 4 vs 2 & 3** (default): 1 + 4 vs 2 + 3, 5 + 8 vs 6 + 7, and so on.
  - **1 & 3 vs 2 & 4**: 1 + 3 vs 2 + 4, 5 + 7 vs 6 + 8, and so on.

  It can be changed under **Edit names** until **Start final round** is pressed (Americano) or until the first score is entered (Mexicano).
  The final's players are fixed once the first final score is entered.
- Enter the score for either pair; the other pair gets `points − score`. Anything that isn't a whole number from 0 to `points` is rejected.
  Clicking or tapping a score field opens a score picker with a button for every score from 0 to `points` (each button also shows the other pair's score); **Clear score** empties the match, Esc or **Cancel** closes it. A keyboard can still type the score directly.
- Pairings with score entry on the left, live standings on the right (points, matches, W-D-L, +/-).
  Ties in the standings are broken by wins, then point difference.

## Files

| File | Purpose |
| --- | --- |
| `index.html` | Page shell |
| `padel.png` | Icon for the browser tab and the home-screen shortcut |
| `styles.css` | Styling (light and dark mode) |
| `i18n.js` | User interface texts in English, Finnish and Swedish |
| `schedules.js` | Pre-computed, verified whist-tournament schedules plus court balancing |
| `app.js` | Setup, scoring, standings, final round, persistence |
| `padel.robot` | Robot Framework UI tests in one browser window, Americano and Mexicano (SeleniumLibrary) |
| `md2pdf.py` | Converts this README to `README.pdf` |

## README as PDF

`README.pdf` is a printable copy of this file. After changing the README, rebuild it with:

```
pip install markdown-it-py
python md2pdf.py
```

The script prints the page with headless Chrome (or Edge, if Chrome isn't installed); other files can be given as
`python md2pdf.py <input.md> <output.pdf>`.

## Robot Framework tests

### padel.robot

A test suite (10 tests) that runs all its tests in one browser window and presses **New tournament** after each tournament.
Every test uses a random number of players, random names from `@{NAMES}` and the default points per match, and selects a random score for one pair per match with the score picker. Every match is logged as
`Round:number      point  player 1 / player 2   -  player 3 / player 4    point` and the rows are saved to a list.

Each test is a single keyword call; the steps are in the keywords.

**Tournament tests** – keyword `Play Tournament    <mode>    final=    extra_rounds=    random_order=` (4, 8, 12 or 16 players):

| Test | Mode | Rounds |
| --- | --- | --- |
| `Americano Tournament With Final` | americano | all rounds in order + final |
| `Americano Tournament Without Final` | americano | all rounds in order, ended with **End tournament** |
| `Americano Tournament With 1 To 3 Extra Rounds And Final` | americano | all rounds + 1–3 extra rounds + final |
| `Americano Tournament Rounds In Random Order With Final` | americano | all rounds in random order + final |
| `Mexicano Tournament With Final` | mexicano | all rounds in order + final |
| `Mexicano Tournament Without Final` | mexicano | all rounds in order, ended with **End tournament** |
| `Mexicano Tournament With 1 To 3 Extra Rounds And Final` | mexicano | all rounds + 1–3 extra rounds + final |
| `Language Selection` | americano | all rounds in order + final |

There is no Mexicano random-order test: Mexicano rounds are paired from the standings, so they can only be played in order.

Each tournament test checks:

- the mode badge and theme (red for Mexicano) after the tournament starts
- that the app fills in the other pair's score
- before the first score of every Mexicano round and of the final: court k plays standings places 4k+1 … 4k+4,
  paired 1 & 4 vs 2 & 3 (the default pair selection)
- on the results page: the standings list every player, everybody played every round, the points add up,
  every round is listed and every player plays exactly once in every round
- Americano only, for the scheduled rounds (not extra rounds or the final): every player partners every other player
  exactly once and plays against every other player exactly twice

**Cancel scoring tests** – keyword `Play Tournament With Cancelled Round    <mode>` (8, 12 or 16 players;
a 4-player round has one match, so its first score already completes it):

- `Americano Cancel Scoring Of Wrong Round`: enters a score in a random round other than round 1 and checks that round 1
  is locked, shows "Round X is being scored" and has no **Cancel scoring**.
- `Mexicano Cancel Scoring Of Started Round`: plays round 1, checks that round 3 is locked and enters a score in round 2
  (Mexicano rounds are scored in order).

Both then dismiss the confirmation (the score and the button stay), accept it (the round's scores are cleared, the button goes away
and the standings only count the rounds played before), check that the next round can be scored (Americano: round 1 is unlocked;
Mexicano: round 2 is paired from the standings again), play it, end the tournament and check the results.
The steps are in the keywords `Start Scoring Round`, `Verify Round Is Locked`, `Verify Other Round Is Locked By Scoring`,
`Dismiss Cancel Scoring` and `Accept Cancel Scoring`.

**Language test** – `Language Selection` (keywords `Check Language Menu` and `Check Language Of Tournament`):

- English is the default; selecting FI, SV and EN from the menu changes the setup page texts and the default
  player and court name placeholders; the menu closes after a choice, with Escape and with a click outside it
- an 8-player tournament is started in Finnish with one typed name; switching to Swedish renames the default players
  and courts and keeps the typed name; the language survives a page reload; English is selected again at the end

The random choices (mode, players, extra rounds, cancelled round) are shown as each test's documentation in the report. Run it with:

```
python -m robot --outputdir results padel.robot
python -m robot --outputdir results --test "Mexicano*" padel.robot
python -m robot --outputdir results --test "*Cancel*" padel.robot
```

Open `results/log.html` to see the logged match rows, standings, games table and screenshots.
`results/report.html` has the pass/fail summary.
