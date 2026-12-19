# Google Play listing: Blind Spot

Paste these into Play Console → Grow → Store presence → Main store listing.

**App name** (30 max): `Blind Spot: Count the Apples` (28)

**Short description** (80 max):
`One look at a bag of apples. Count them before they vanish. Then bake with Gala.` (80)

**Full description** (4000 max):

```
You get one look.

A net bag of apples swings in front of you, then the lights go out. How many were in there? Apples hide behind apples, bags turn, the light lies, and your brain fills in what it didn't really see. That's your blind spot.

HOW IT PLAYS
• Look at the bag before the timer runs out
• Count every apple you can, including the ones tucked behind the others
• Call your number. Spot on earns stars; close earns points
• Each level adds a new trick: spinning bags, shadows, decoys, and apples that look the same from the front

GALA'S BAKERY
Every bag you inspect earns coins for Gala's Bakery. Build the shop up, unlock Pie Night, and bake under your own neon sign.

MADE TO FEEL GOOD
• A soft lo-fi kitchen radio that changes with the game, low enough to ignore
• It learns your name and talks to you like a regular
• A new Daily Bag every day, the same for everyone
• Plays fully offline, in flight mode too
• Short rounds: one bag takes under a minute

TRY IT FREE
The Daily Bag and the first 5 bags are free. One purchase unlocks the Full Basket: bags 6 to 15 and every bag added later. No subscription.

NO NONSENSE
No ads. No accounts. No tracking.
New levels and fixes arrive by themselves.
```

**Category:** Game → Puzzle  ·  **Tags:** Brain games, Casual, Offline
**Contact email:** paimaxxproductions@gmail.com  ·  **Website:** https://paimaxx.github.io/blindspot/support.html
**Privacy policy:** https://paimaxx.github.io/blindspot/privacy.html

## In-app product: the Full Basket

Play Console → Monetize with Play → Products → **One-time products** → Create:
product ID `com.paimaxx.blindspot.fullbasket` (must match `android/src-play/.../PlayStore.java`), name "Full Basket",
description "Unlock bags 6 to 15 and every bag added later.", price USD 2.99, then **Activate**. Products can only be
created after a first bundle with the billing permission is uploaded (any testing track). Selling needs a payments
profile (Setup → Payments profile).

## Graphics
| Asset | File |
|---|---|
| App icon 512×512 | `store/icon-512.png` |
| Feature graphic 1024×500 | `store/feature-1024x500.png` (from `store/feature.html`) |
| Phone screenshots 1080×1920 | `store/screenshots/1-title.png` … `6-bakery.png` |

## App content answers
- **Privacy policy:** the URL above.
- **Ads:** No.
- **App access:** All functions are available without special access.
- **Content rating (IARC questionnaire):** category "Game"; answer No to violence, fear, sex, language, drugs,
  gambling (coins are earned in play and can't be bought or cashed out), user interaction/chat and sharing location;
  answer Yes to in-app purchases (the Full Basket). Expected result: Everyone / PEGI 3, "In-app purchases".
- **Target audience:** 13+ for the first release (choosing under-13 adds the Families policy review; the game
  collects nothing, so it can be added later).
- **Data safety:** the game itself collects nothing: the name and progress stay on the device, and the update check
  sends nothing about the user. The Play build includes Google's Play Billing Library (for the Full Basket), which
  brings Google's own diagnostic logging (datatransport). Before submitting, check Google's current guidance on whether
  that library's data must be declared; if in doubt, declare "App activity → In-app purchase history: collected,
  not shared, required for app functionality, processed by Google Play".
- **Government app / Financial features / Health / News:** No.
