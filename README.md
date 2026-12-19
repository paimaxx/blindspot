# Blind Spot

A net bag of fruit spins on a string. One look, then the lights go out: how many apples were inside?
Built to be fair but beat most people, using real perception tricks.

**Play in a browser:** https://paimaxx.github.io/blindspot/ (once GitHub Pages is on, see below) ·
**Android:** [download/BlindSpot.apk](download/BlindSpot.apk), which updates itself.

## Play / test

| Where | How |
|---|---|
| Web (any browser) | Serve this folder over http(s). Locally: `python3 -m http.server 8000`, then open http://localhost:8000. Opening `index.html` straight from disk will NOT work: browsers block module scripts on `file://`. |
| Android | Host the folder (below), open the link in Chrome, menu → **Add to Home screen**. It installs full-screen and works offline after the first open (live stats need a connection). |
| Android APK | `download/BlindSpot.apk`: install it on the phone (see **Android app** below). Fully offline; game updates arrive by themselves. |

**Hosting:** this repo is the host. Turn on GitHub Pages (Settings → Pages → Deploy from a branch → `main`, `/ (root)`)
and the game is live at https://paimaxx.github.io/blindspot/.

## What's in here

```
index.html            page, styles, screens
js/game.js            Three.js stage, net builder, game flow, x-ray reveal, trick explanations
js/puzzle.js          puzzle engine: levels, physics packing, motion, fairness ray-check (no Three.js; runs in Node)
js/stats.js           Supabase client for world stats + offline estimates
js/sfx.js             synthesized sounds (no audio files)
js/juice.js           the fun layer: Gala the mascot, reaction lines, confetti, points, ranks
js/bakery.js          Gala's Bakery: the basket, Pie Night (slice, lattice, bake), coins, the bakery build
js/music.js           Gala's kitchen radio: generative background music that follows the game
version.json          the game version and its update notes
fonts/                DM Sans + Unbounded, self-hosted (SIL OFL)
assets/fruit.glb      7 fruit meshes (incl. the tomato impostor) + the hand and its ring with baked skins, made by Blender
assets/icon-*.png     app icons, rendered in Blender (Cycles)
tools/blender/make_assets.py   rebuilds every 3D asset (see below)
tools/check.mjs       prints each level's truth, hiders and per-apple visible time
tools/seed-truths.mjs prints the SQL that registers true answers with the server
tools/release.mjs     writes the update feed (update/latest.json)
tools/publish-update.sh   publishes a game update to every installed app
update/latest.json    the feed the Android app checks
android/              the Android app: MainActivity.java, Updater.java, manifest, icons, build-apk.sh
download/BlindSpot.apk    the latest app
vendor/three/         Three.js r187 (MIT), so the game runs without any CDN
manifest.webmanifest, sw.js    Android install + offline cache
```

## How a bag plays (v2)

Before the look the player is told only **"Count the apples. One look."** No level names, no hints,
no question on screen while the bag spins. After the lights go out come the count question plus
**surprise questions** the player was never warned about. A bag passes only if every answer is right.

| Trick | Research it comes from | Levels |
|---|---|---|
| Surprise questions (lemon? direction? greens?) | Inattentional blindness: ~50% miss the gorilla while counting passes (Simons & Chabris) | 2-12 |
| The label "N° 13" on the brief | Incidental anchoring: an unrelated number pulls estimates toward it | all |
| Look-alikes | Identical items coming round again get double counted | all |
| The hider | An apple in the core of the bunch, half-visible for under 1 s | most |
| Mixed sizes | Numerosity judgements are biased by total area: big items look like fewer | 2, 9, 10, 12 |
| The gold one | Multiple object tracking: people track about 4 items, fewer when fast and crowded | 6, 11 |
| The blink | Change blindness: a red apple turns green during a 0.15 s blackout | 8, 12 |
| Now you see it | An apple leaves while hidden; the count is what's there at the end | 9, 12 |
| U-turn | The spin reverses mid-look | 4, 11 |
| The hand | Interruption: a hand on a sleeve covers part of the bag for about a second, knocking the running count out of working memory | 5, 7, 10, 12, 14, 15 |
| The thief | The hand leaves with an apple, in plain view. Counting up is automatic; taking one back off is not | 7, 10, 14, 15 |
| The ring | Inattentional blindness again: was the hand wearing a ring? Everyone watches the apples, not the hand | 5, 10, 12, 14, 15 |
| Tomatoes | Shape-first recognition: round + red gets counted before anyone checks for a stem. The green star on top is the tell | 3, 5, 7, 9-12 |
| Clones | Every red apple wears the same skin, so there are no landmarks to remember which ones you counted | 4, 6, 8, 10-12 |
| No clock | The timer bar is hidden and the ticks never speed up: you can't pace your count, so the lights catch you mid-sweep | 7-12 |
| "Was there anything else?" | Sometimes there was a lemon, sometimes nothing: you can't learn the answer | 3, 7, 10, 12 |

The reveal shows right/wrong per question and an x-ray replay (hiders glow red, the gold apple gets a gold
tag, the swapped apple a green tag). The explanations are folded away under "How it got you".

**Fairness contract** (enforced in `js/puzzle.js`): a ray-tracer samples the whole look at 15 fps and
rejects any layout where an apple (or the lemon) is never at least 30% in view for 0.27 s, where the
blink-swapped apple isn't clearly seen both before and after, or where the gold apple isn't clearly in
view while glowing and when the lights go out. `node tools/check.mjs` prints every level.

## The fun layer (v3, `js/juice.js`)

- **Instant reactions** after every answer: Gala the apple cheers (confetti, rising combo chime, +points flying up),
  gasps at a near miss (off by one: +30 points, "SO close"), or laughs/smirks at a wrong answer (sad trombone or boing,
  screen shake, a joke that fits the mistake: over-count, under-count, missed lemon, imagined lemon...).
- **Points**: 100 per right answer + up to 50 for answering fast, times a streak multiplier (x1.5 at 3, x2 at 5, x3 at 8).
  Passing a bag adds a bonus.
- **Stars** per bag (count right, everything right, everything right and fast) to chase on replays: 45 in total (15 bags).
- **Ranks** from Apple Intern to Unfoolable, with a bar that fills after every bag and a fanfare on rank-up.
- Faster pacing: snappier countdown, auto-advancing reactions (tap to skip), a pulsing Next button.

## v4: harder counting

More apples per bag (8 to 16), plus the tomatoes, clones and no-clock tricks above. Off by exactly the number of
tomatoes gets its own roast from Gala (held back if a later question would give the tomato away). If a daily bag can't
be made fair, `makePuzzle` loosens one trick at a time, the same way for everyone; checked on two years of dailies.

## v5: the hand

Three new bags (15 in all) and a hand that reaches in front of the bag mid-look. The fairness ray-check knows
where the hand is (`makeHand` in `js/puzzle.js`, silhouette `HAND_BOX` grown by a safety margin), so every apple
still gets its fair look with the hand in the way. The game scales the mesh so its silhouette lands exactly where
the engine put it. Testing hook: set `window.BS_PEEK = 2.5` in the console to freeze the look at 2.5 s.

## v6: Gala's Bakery

The game around the bags (`js/bakery.js`):

- **The basket.** Every bag drops its apples in: fresh if you passed it, bruised if it fooled you. A tomato you counted
  as an apple goes in too, and so does a "ghost" apple you counted after Sticky Fingers (the hand) stole it.
- **Pie Night**, every 3 bags (from the end-of-bag screen or the bakery card on the title):
  1. **Slice**: the apple spins at a wobbling speed under a fixed knife; 6 taps should make 6 slices of 60°.
  2. **Lattice**: pastry strips flash on the pie for under 2 s; tap them back from memory (5 to 8 strips, more each pie).
  3. **Bake**: take the pie out at exactly 7 seconds. No clock, no ticking, and the oven glow flickers at random so it can't be counted.
- **The pie**: score = 30% slice + 30% lattice + 40% bake, scaled by how fresh the basket was, minus 12 per tomato
  (it's in the pie, you can see it) and 8 per ghost apple (a slice is missing). A customer reviews it.
- **Coins** (50 + 2.5 x pie score, +50 for 3 stars) build the bakery: brick oven, shop, awning, pie window, neon sign,
  golden Gala statue (2,920 coins in all, about 15 pies). Sticky's stall across the street grows with every apple he steals.

Saved in the profile (`bs:profile` → `bake`). Next idea: the County Fair finale against Sticky Fingers.

## v7: music, your name, and updates that arrive by themselves

### Gala's kitchen radio (`js/music.js`)
Generative lo-fi background music, synthesized live (no audio files, no licences), kept low: about 11 dB under the
sound effects on a phone speaker. It follows the game:

| Moment | Music |
|---|---|
| Title, bakery, results | a café band: electric piano (two-operator FM), round bass, brushed drums, vinyl crackle, and a melody that never repeats |
| Bag intro | the band holds its breath (no drums, no melody) |
| The look | a heartbeat under a drone that slowly opens up; in "no clock" bags it wanders instead, so it can't tell you when the look ends |
| After the blackout | one quiet held chord |
| Pie Night bake | **no beat at all**: a steady pulse would let players count the hidden 7 seconds. Oven hum, a pad whose filter wanders at random, bells at random (Poisson) times |

The ♪ button turns music off (saved); the speaker button mutes everything. It pauses when the app goes to the background.

### Your name
Gala asks once, on the first launch (skippable). It shows up in the greeting ("Evening, Maya."), now and then in
Gala's reactions (about one in three, never twice close together), in the pie verdict, in the shared result, and
when the Neon sign is built the bakery reads **GALA & MAYA** in lights. Tap the name on the title (or Rules →
Change name) to change it. It stays on the phone.

### Updates (`android/src/.../Updater.java`, `tools/`)
Installed apps check `update/latest.json` in this repo at start (and when reopened after a while). The feed lists every
game file with its SHA-256; the app downloads **only the files that changed** (pinned to one commit), checks every
hash, and keeps playing the old copy until the new one is complete. The title then shows "Fresh delivery: Open it";
otherwise it switches at the next start. Saves are untouched (same in-app origin).

Safety nets: https only; paths are checked; a new version is "on trial" until the game reaches its title screen. If it
doesn't (a 30 s watchdog, or three starts in a row), the app goes back to the version before and never offers that one
again. A newer APK always wins over downloaded files.

**To push an update:**
1. change the game, test it (`python3 -m http.server`),
2. bump `"version"` and write `"notes"` in `version.json` (the notes show on the delivery card),
3. run `./tools/publish-update.sh`. It commits the files, then the feed pointing at that commit. Phones get it within
   minutes of their next start, and the web version updates too.

**When the Java side changes** (new permission, new bridge call): set `"minNative"` in `version.json` and `NATIVE` in
`MainActivity.java` to the new number, rebuild the APK, commit it as `download/BlindSpot.apk`, then publish. Older apps
then show "A new Blind Spot app is out: Get it", which opens the APK download.

## The Full Basket (in-app purchase)

The Daily Bag and bags 1 to 5 are free. One purchase, product id `com.paimaxx.blindspot.fullbasket` (USD 2.99),
unlocks bags 6 to 15 and every bag added later (`FREE_BAGS` in `js/shop.js`). No ads, no subscription.

- **Game:** `js/shop.js` decides what's playable and shows the Full Basket sheet (Unlock, Restore purchase, Not now).
  Players who had already passed bag 5 before this existed keep everything.
- **iPhone:** StoreKit 2 in `ios/BlindSpot/Shop.swift` (a Non-Consumable in App Store Connect).
- **Google Play:** Play Billing 8.3 in `android/src-play/app/blindspot/game/PlayStore.java`, compiled only into the
  Play bundle; `build-apk.sh play` fetches the library from Google's Maven (`android/fetch-deps.py`) and merges its
  manifest (`android/merge-manifest.py`). A one-time product in Play Console.
- **Web and the sideload APK** can't sell: bags 6+ show links to the stores (`STORE_LINKS` in `js/shop.js`; add the
  App Store link once the app has one).
- All three talk through one contract: the game calls `BlindSpotApp.storeRefresh/buy/restore`, the app answers with
  `window.BS_STORE({available, owned, price, state})`.

## Android app (`android/`)

`download/BlindSpot.apk` is the whole game inside a small native app: a full-screen WebView that serves the game
files from the APK itself, or from a newer copy it downloaded (see **v7: updates** below) (at `https://appassets.androidplatform.net/`, so ES modules and the import map work).
Three.js, the fruit model and the fonts (DM Sans, Unbounded, OFL licensed) are all bundled: it needs no connection.

**Install on a phone (Android 7+):**
1. Copy `BlindSpot.apk` to the phone (USB, Drive, email to yourself) and tap it.
2. Android asks to allow installs from that app (Files, Chrome, Drive...): allow it, go back, tap **Install**.
3. Play Protect may warn that it doesn't know the developer: **More details → Install anyway**.
   Or from a computer: `adb install -r download/BlindSpot.apk`.

Progress (stars, bakery, coins) is saved on the phone. Uninstalling the app deletes it; installing a new APK over the old
one keeps it, but only if both are signed with the same key (`android/blindspot-release.keystore`, which is NOT in this repo:
keep the copy from your blindspot.zip safe, and put it back in `android/` to build a new APK).

**What the app does:** package `app.blindspot.game`, portrait, immersive full-screen, screen stays on while playing,
vibration for the haptics, sound starts without an extra tap. No runtime permission prompts; it plays in flight mode.
It uses the internet only to check for game updates (and WebView needs the INTERNET permission for in-app https loads anyway).

- **Back button** (`window.BS_BACK` in `js/game.js`): on the title it leaves the app; on rules, bakery, bag intro and
  results it presses that screen's own Back/Menu; on the Pie Night intro it picks "Later"; mid-bag or mid-pie it shows
  "Press back again to quit" so a stray thumb can't end a run.
- **Share result** (the web version's "Copy result"): opens the phone's share sheet through `window.BlindSpotApp.share`.
- Needs a WebView with import maps and WebGL 2 (Android System WebView / Chrome 89+, i.e. any phone updated since 2021).

**Rebuild after changing the game** (no Gradle, no Android Studio; Java 17+ and the Android SDK command-line tools):

```
sdkmanager "build-tools;36.0.0" "platforms;android-36"
ANDROID_SDK=/path/to/sdk ./android/build-apk.sh      # -> download/BlindSpot.apk
```

It copies the game into the APK, compiles `MainActivity.java` and `Updater.java`, then aligns and signs.
You only need a new APK when the Java side changes; game changes go out as updates. Bump `versionCode` in
`AndroidManifest.xml` for each new APK.

**The key:** `blindspot-release.keystore` (alias and both passwords: `blindspot`) signs the sideload APK only, so
new APKs install over each other. The Play Store build has its own key (below).

## iPhone

**Play in Safari (no install, any iPhone on iOS 16.4+):** open https://paimaxx.github.io/blindspot (GitHub Pages
must be on: Settings → Pages → Deploy from branch `main`, folder `/`). Tap **Share → Add to Home Screen**: it gets its
own icon, opens full screen and works offline. The game says this once, in the menu's footer.

**The app (`ios/`):** the same game in a full-screen WKWebView, like the Android app: files served from inside the app on
`blindspot://game/`, the same update feed and updater (`ios/BlindSpot/Updater.swift`, a port of `Updater.java`),
Taptic Engine haptics for the game's vibrations, the iPhone share sheet, music that follows the silent switch and plays
over your own music. Bundle id `com.paimaxx.blindspot`, iPhone, portrait, iOS 16.4+.

**Put it on your iPhone with a free Apple ID (needs a Mac with Xcode 26 or later):**
1. Xcode → Settings → Accounts → **+** → Apple ID: sign in. That makes a free "Personal Team".
2. Open `ios/BlindSpot.xcodeproj`. Click **BlindSpot** (blue icon, top left) → target **BlindSpot** → **Signing &
   Capabilities** → Team: your Personal Team. If Xcode says the bundle id is taken, change it (e.g.
   `com.yourname.blindspot`).
3. Plug in the iPhone, unlock it, tap **Trust**. On the iPhone: Settings → Privacy & Security → **Developer Mode** → on
   (it restarts).
4. In Xcode pick your iPhone at the top, press **▶ Run**. The first time, the iPhone refuses to open it: Settings →
   General → **VPN & Device Management** → your Apple ID → **Trust**. Run again.
5. With a free Apple ID the app stops opening after **7 days**: plug in and press ▶ again (progress is kept). The paid
   Apple Developer Program ($99/year) removes that limit and is what the App Store and TestFlight need.

The build copies the game from the top of this repo into the app (build phase "Copy the game"), so there is one copy of
the game for web, Android and iPhone. Game updates published with `tools/publish-update.sh` reach the iPhone app too.
When the Swift side changes in a way the game needs, bump `GameViewController.native` and `"minNativeIOS"` in
`version.json` (Android's `minNative` is separate).

**App Store:** listing, privacy answers, age rating, review notes, screenshots and the release checklist are in
`store/APPSTORE.md`. `.github/workflows/ios-release.yml` builds with Xcode 26 and uploads to App Store Connect from
GitHub's Macs (no Mac needed). The App Store build doesn't take over-the-air updates (`BSOverTheAirUpdates` in
`ios/Info.plist`, guideline 2.5.2); set it to YES for your own Xcode installs.

**CI:** `.github/workflows/ios.yml` runs on GitHub's Macs at each push that touches the app or the game: the updater
tests (local server and the live feed), an unsigned build, and a launch in the iPhone simulator that must reach the
title screen. Script errors in the game show up as warnings on the run.

## Google Play build (`com.paimaxx.blindspot`)

```
ANDROID_SDK=/path/to/sdk BUNDLETOOL="java -jar bundletool-all.jar" ./android/build-apk.sh play   # -> android/out/BlindSpot-play.aab
```

Same game, same Java, packaged as an Android App Bundle under the package `com.paimaxx.blindspot` (the sideload APK
stays `app.blindspot.game`, so both can sit on one phone). The Play build knows where it came from: when a game
update needs new native code it sends players to the Play Store page instead of the APK download.

- **Upload key:** `android/blindspot-upload.keystore`, made on the first `play` build with a random password in
  `android/upload-key.properties`. Neither is in this repo (`.gitignore`). Back them up: losing them means asking
  Google for an upload-key reset. Play App Signing holds the real app-signing key.
- **Each Play release:** bump `versionCode` (and `versionName`) in `AndroidManifest.xml`, rebuild, upload the AAB.
- **Game updates still work in the Play build.** Play's policy forbids downloading executable native code, but
  explicitly allows JavaScript running in a WebView, which is all the update feed carries.
- Targets API 36 (Android 16): predictive back through `OnBackInvokedCallback`, edge-to-edge with notch padding.
- Store listing, privacy answers and graphics: `store/LISTING.md`, `PRIVACY.md`, `store/`.

**Getting it live (personal developer account):**
1. play.google.com/console: one-off $25 fee and an identity check.
2. Create app → "Blind Spot: Count the Apples", Game, Free. Fill in App content from `store/LISTING.md`.
3. Testing → Closed testing → create a track, upload `BlindSpot-play.aab`, add at least 12 testers (an email
   list or a Google Group) and send them the opt-in link.
4. Keep at least 12 of them opted in for 14 days in a row, then apply for production access from the Dashboard.
5. After approval: Production → create release with the same AAB (or a newer versionCode) → review (a few days).

## World stats (Supabase) — paused in v2

The game no longer sends answers. `js/stats.js` and the database are kept for later; the truth
seeds there are from v1 levels and must be re-generated before turning stats back on.

### v1 notes

Project `paimaxx-betas`, tables `blindspot_puzzles` (true answers) and `blindspot_answers`. Players can
only call two functions: `blindspot_submit` (one answer per player per bag; the first counts; the server
grades it) and `blindspot_stats`. The tables themselves are closed to the public.

Useful queries:

```sql
-- solve rate per level
select puzzle_key, count(*) players, round(100.0 * avg(is_correct::int)) pct_right
from blindspot_answers group by 1 order by 1;
-- which trick works best: answer spread on one bag
select answer, count(*) from blindspot_answers where puzzle_key = 'L10' group by 1 order by 1;
```

**If you change level definitions** (`LEVELS` in `js/puzzle.js`: count, question type, greens), the true
answers change. Re-run `node tools/seed-truths.mjs > seed.sql` and run that SQL in the Supabase SQL editor.
Daily bags are seeded through 2027-12-31; extend with `node tools/seed-truths.mjs 2028-01-01 2028-12-31`.

## Rebuilding the 3D assets with Blender

```
pip install bpy          # Blender as a Python module (Python 3.13 for bpy 5.3)
python tools/blender/make_assets.py          # or: blender -b -P tools/blender/make_assets.py
python tools/blender/make_assets.py --fast   # quick low-sample render
```

It sculpts the apples and lemon from UV spheres, generates Gala-style streak/blush/lenticel skins with
shader nodes, bakes them to textures in Cycles, exports `assets/fruit.glb`, and renders the icon and share image.
Edit `SKINS` in the script to change apple colours.

## Tuning difficulty

In `js/puzzle.js` each level has: `n` apples, `T` seconds of looking, `w` spin speed, `tilt`, `hiders`,
`reverse` (fraction of T when the spin flips), `anchor` (offset of the planted number), `decoy`,
`green`, `lemon`, `vanish`, `net` (mesh density). Change, run `node tools/check.mjs`, then re-seed truths.
`DESIGN_TARGET` in `js/stats.js` is the estimated % correct shown until real stats exist.
