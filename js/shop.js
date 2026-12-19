// The Full Basket: one purchase that unlocks bags 6 to 15 (and every bag added later). The Daily Bag and bags 1 to 5
// are free for everyone. No ads, no accounts.
//
// The store lives in the app, not here: the iPhone app talks to the App Store (StoreKit), the Google Play build to
// Google Play Billing. They answer through window.BS_STORE({ available, owned, price, state }):
//   available  true when this copy can sell (App Store or Play build); false on the web and the sideload APK
//   owned      true / false once the store has checked; null when it couldn't (offline): the last answer is kept
//   price      the store's own price text, in the player's currency ("$2.99", "KSh 390")
//   state      'ready' | 'buying' | 'pending' (a payment waiting on a parent or a bank) | 'cancelled' | 'failed' | 'restored-none'
// The game asks with BlindSpotApp.storeRefresh(), BlindSpotApp.buy() and BlindSpotApp.restore().
import { store } from './stats.js';

export const FREE_BAGS = 5;
export const PRODUCT_ID = 'com.paimaxx.blindspot.fullbasket';
// Where the full game can be bought, for the web version (fill in the App Store link once the app has one)
export const STORE_LINKS = {
  ios: '',
  android: 'https://play.google.com/store/apps/details?id=com.paimaxx.blindspot',
};

const app = () => window.BlindSpotApp || null;
let st = { available: !!(app() && app().canBuy && app().canBuy()), owned: null, price: '', state: 'ready' };
const listeners = new Set();

/** True if the player may play this bag key ('L7', a daily key, ...). */
export function canPlay(key) {
  if (!/^L\d+$/.test(key)) return true;                  // the Daily Bag and the demo are always free
  return +key.slice(1) <= FREE_BAGS || owned();
}

/** The Full Basket is unlocked: bought (as the store last said), or an early player who got past bag 5 before it existed. */
export function owned() {
  return store.get('fullBasket', false) === true || early();
}
function early() {
  if (store.get('earlyPlayer', null) === null) {
    const r = store.get('results2', {});
    const beyond = Object.keys(r).some(k => /^L\d+$/.test(k) && +k.slice(1) > FREE_BAGS);
    store.set('earlyPlayer', beyond);                    // decided once, on the first start of this version
  }
  return store.get('earlyPlayer', false) === true;
}

export const canBuy = () => st.available;
export const price = () => st.price || store.get('fullBasketPrice', '') || '';
export const state = () => st.state;
export function onChange(fn) { listeners.add(fn); return () => listeners.delete(fn); }

export function buy() {
  if (!canBuy()) return false;
  st.state = 'buying'; emit();
  app().buy(PRODUCT_ID);
  return true;
}
export function restore() {
  if (!canBuy()) return false;
  st.state = 'buying'; emit();
  app().restore(PRODUCT_ID);
  return true;
}

// The app's answer. Only what the store says changes what's owned; null (couldn't check) keeps the last answer.
window.BS_STORE = s => {
  if (!s || typeof s !== 'object') return;
  if (typeof s.available === 'boolean') st.available = s.available;
  if (typeof s.price === 'string' && s.price) { st.price = s.price; store.set('fullBasketPrice', s.price); }
  if (s.owned === true || s.owned === false) store.set('fullBasket', s.owned);
  if (typeof s.state === 'string') st.state = s.state;
  emit();
};
function emit() { for (const fn of listeners) { try { fn(st); } catch { /* a closed sheet */ } } }

/** Ask the app what the store says now (at start, and when the game comes back to the title). */
export function refresh() {
  early();
  const a = app();
  if (a && a.storeRefresh) { try { a.storeRefresh(PRODUCT_ID); } catch { /* old app */ } }
}
