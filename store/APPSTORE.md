# App Store listing and release: Blind Spot (iPhone)

Paste into App Store Connect → Apps → Blind Spot. The same text is in the "Blind Spot store launch" Claude Doc.

## Listing

| Field | Text | Limit |
|---|---|---|
| **Name** | `Blind Spot: Count the Apples` | 28 / 30 |
| **Subtitle** | `One look. Can you trust it?` | 27 / 30 |
| **Keywords** | `illusion,brain teaser,puzzle,perception,memory,attention,focus,optical,trick,iq,mind game,bakery,pie` | 100 / 100 |
| **Promotional text** | `One look at a spinning bag of apples, then the lights go out. 15 bags built on real perception science, a new Daily Bag every day, and Gala's Bakery to build.` | 158 / 170 |
| **Primary category** | Games → Puzzle | |
| **Secondary category** | Games → Casual | |
| **Privacy policy URL** | https://paimaxx.github.io/blindspot/privacy.html | |
| **Support URL** | https://paimaxx.github.io/blindspot/support.html | |
| **Copyright** | `2026 Paimaxx Productions LLC` | |

Words already in the name (blind, spot, count, apples) are indexed by Apple, so they are not repeated in Keywords.

**Description** (4000 max):

```
You get one look.

A net bag of apples spins in front of you, then the lights go out. How many were in there? Apples hide behind apples, the bag turns, a hand reaches in, and your brain fills in what it didn't really see. That's your blind spot.

HOW IT PLAYS
• One look at the bag, no hints, no clock you can trust
• Then the questions: how many apples, and a few you weren't warned about
• Answer them all to pass the bag. Close earns points, perfect earns stars
• Every bag adds a new trick: look-alikes, hiders, a gold apple, a sneaky tomato, a thief

FAIR, BUT IT WILL FOOL YOU
Every trick comes from real perception research: inattentional blindness, change blindness, anchoring and more. The game checks every bag frame by frame so each apple is in plain view long enough. If you missed it, your brain did the hiding. "How it got you" shows the replay.

GALA'S BAKERY
Every bag fills your basket. Every 3 bags it's Pie Night: slice, top and bake from memory, then spend your coins building Gala's Bakery. Careful: a tomato you counted ends up in the pie.

MADE TO FEEL GOOD
• A soft kitchen radio that follows the game
• Gala learns your name and talks to you like a regular
• A new Daily Bag every day, the same for everyone
• Plays fully offline, in flight mode too
• Short rounds: one bag takes under a minute

TRY IT FREE
The Daily Bag and the first 5 bags are free. One purchase unlocks the Full Basket: bags 6 to 15 and every bag added later. No subscription.

NO NONSENSE
No ads. No accounts. No tracking.
```

## In-app purchase: the Full Basket

App Store Connect → your app → Monetization → In-App Purchases → **+**:

| Field | Value |
|---|---|
| Type | **Non-Consumable** |
| Reference name | Full Basket |
| Product ID | `com.paimaxx.blindspot.fullbasket` (must match `ios/BlindSpot/Shop.swift`) |
| Price | USD 2.99 (Apple sets the other countries; adjust any you like) |
| Display name | Full Basket |
| Description | Unlock bags 6 to 15 and every bag added later. |
| Review screenshot | the Full Basket sheet (play to bag 6, or open bag 6 from the title) |
| Review notes | Opens from bag 6 onward. Restore purchase is on the same sheet. |

The first in-app purchase is reviewed together with an app version: add it under "In-App Purchases" on the version
page before you submit. Selling needs the **Paid Apps agreement** plus bank and tax details (Business → Agreements).

Test it before release: TestFlight builds buy with a free sandbox purchase.

## App Privacy (nutrition label)

App Store Connect → App Privacy → Get Started → "No, we do not collect data from this app" → **Data Not Collected**.
Matches `ios/BlindSpot/PrivacyInfo.xcprivacy` and `privacy.html`.

## Age rating

App Information → Age Rating → Edit. Answer **None / No** to every content question (violence, horror, sexual content,
language, drugs, alcohol, gambling, contests, medical), and **No** to unrestricted web access, user-generated content,
messaging/chat, and advertising. Coins are earned in play and can't be bought or cashed out (the only purchase is the Full Basket unlock). Expected result: **4+**.

## Export compliance

Already answered in the app: `ITSAppUsesNonExemptEncryption = NO` (it only uses HTTPS and SHA-256 hashing, both exempt).

## App Review notes (App Review Information → Notes)

```
Blind Spot is a 3D counting game. No sign-in is needed: tap "Play bag 1".
The game (Three.js/WebGL) and all its art, sound and levels are bundled in the app and play fully offline.
The native app adds Taptic Engine haptics for the game's feedback, the system share sheet for results,
an audio session that follows the silent switch, immersive full-screen play and background pause.
This build does not download or execute any remote code; new content ships through App Store updates.
In-app purchase "Full Basket" (non-consumable) unlocks bags 6 to 15. To reach it, open bag 6 on the title screen
(the padlocked bags); the sheet has Unlock and Restore purchase.
Privacy policy and help: Rules → Privacy / Help & contact.
```

## Screenshots

iPhone-only app (`TARGETED_DEVICE_FAMILY = 1`), so no iPad screenshots.

| Display | Size | Files |
|---|---|---|
| iPhone 6.9" (Dynamic Island, large) | 1320 × 2868 | `store/appstore/6.9in_1320x2868/1-look.png` … `6-bakery.png` |
| iPhone 6.1" (Dynamic Island, medium) **required** | 1206 × 2622 | `store/appstore/6.1in_1206x2622/1-look.png` … `6-bakery.png` |

They are the Play screenshots framed with a headline. Rebuild after new Play shots with the script in the PR notes.

## Upload without a Mac

`.github/workflows/ios-release.yml` builds the Release app on GitHub's Macs with Xcode 26 (required by App Store Connect
since 28 April 2026) and uploads it to App Store Connect. Setup steps are at the top of that file. Then: GitHub → Actions →
**iPhone release** → Run workflow → version `1.0`. About 20 minutes later the build appears in TestFlight.

With a Mac instead: open `ios/BlindSpot.xcodeproj` in Xcode 26, pick your team under Signing & Capabilities,
Product → Archive → Distribute App → App Store Connect → Upload.

## Over-the-air updates

`BSOverTheAirUpdates` in `ios/Info.plist` is **NO**: App Review guideline 2.5.2 doesn't allow downloading code that
changes an app's features, so the App Store build plays the bundled game and gets new bags through App Store updates.
Set it to YES only for builds you install yourself. Android (Play allows JavaScript updates in a WebView) is unchanged.

## Release checklist

1. Apple Developer Program (USD 99/year): enroll as an individual, or as Paimaxx Productions LLC with a D-U-N-S number,
   a website on the company's own domain and an email on that domain.
2. Turn on GitHub Pages (Settings → Pages → `main`, `/ (root)`) so the privacy and support pages are live.
3. Contact email on the privacy and help pages: paimaxxproductions@gmail.com (already filled in).
4. App Store Connect → Apps → **+** → New App: iOS, name above, bundle id `com.paimaxx.blindspot`, SKU `blindspot-ios`.
5. Agreements, Tax and Banking: accept the Paid Apps agreement and add bank and tax details (needed to sell).
6. Optional: App Store Small Business Program (15% commission instead of 30%).
7. Upload a build (above), test it in TestFlight.
8. Price: Free. Create the Full Basket in-app purchase (above) and add it to the version.
9. Fill in the listing, privacy, age rating, screenshots and review notes from this file.
10. Add for Review → Submit.
