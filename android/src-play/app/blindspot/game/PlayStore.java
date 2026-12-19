package app.blindspot.game;

import com.android.billingclient.api.AcknowledgePurchaseParams;
import com.android.billingclient.api.BillingClient;
import com.android.billingclient.api.BillingClientStateListener;
import com.android.billingclient.api.BillingFlowParams;
import com.android.billingclient.api.BillingResult;
import com.android.billingclient.api.PendingPurchasesParams;
import com.android.billingclient.api.ProductDetails;
import com.android.billingclient.api.Purchase;
import com.android.billingclient.api.PurchasesUpdatedListener;
import com.android.billingclient.api.QueryProductDetailsParams;
import com.android.billingclient.api.QueryPurchasesParams;
import java.util.ArrayList;
import java.util.Collections;
import java.util.List;
import org.json.JSONObject;

/**
 * The Full Basket in-app purchase for the Google Play build (Play Billing Library 8): one one-time product that unlocks
 * bags 6 to 15 and every bag added later. Compiled only into the Play bundle (build-apk.sh play); MainActivity finds
 * it by name. Same contract as the iPhone app's Shop.swift: the game hears back through window.BS_STORE.
 *
 * Play Console: Monetize with Play -> Products -> One-time products -> create this product id, price USD 2.99, activate.
 */
final class PlayStore implements MainActivity.Store, PurchasesUpdatedListener {
  static final String ID = "com.paimaxx.blindspot.fullbasket";
  final MainActivity act;
  final BillingClient client;
  ProductDetails details;
  Boolean owned;                      // null until Play has answered
  final List<Runnable> waiting = new ArrayList<>();
  boolean connecting;

  PlayStore(MainActivity a) {
    act = a;
    client = BillingClient.newBuilder(a)
        .setListener(this)
        .enablePendingPurchases(PendingPurchasesParams.newBuilder().enableOneTimeProducts().build())
        .enableAutoServiceReconnection()
        .build();
  }

  // ------------------------------------------------------------------ what the game asks
  @Override public void refresh(String state) { ready(() -> details(() -> purchases(state, false))); }
  @Override public void restore() { report("buying"); ready(() -> details(() -> purchases("ready", true))); }

  @Override public void buy() {
    report("buying");
    ready(() -> details(() -> {
      if (details == null) { report("failed"); return; }
      BillingFlowParams f = BillingFlowParams.newBuilder()
          .setProductDetailsParamsList(Collections.singletonList(
              BillingFlowParams.ProductDetailsParams.newBuilder().setProductDetails(details).build()))
          .build();
      act.runOnUiThread(() -> {
        BillingResult r = client.launchBillingFlow(act, f);
        int c = r.getResponseCode();
        if (c == BillingClient.BillingResponseCode.ITEM_ALREADY_OWNED) refresh("ready");
        else if (c != BillingClient.BillingResponseCode.OK) report(c == BillingClient.BillingResponseCode.USER_CANCELED ? "cancelled" : "failed");
      });
    }));
  }

  // ------------------------------------------------------------------ Play's answers
  @Override public void onPurchasesUpdated(BillingResult r, List<Purchase> list) {
    int c = r.getResponseCode();
    if (c == BillingClient.BillingResponseCode.OK && list != null) { take(list, "ready", false); return; }
    if (c == BillingClient.BillingResponseCode.ITEM_ALREADY_OWNED) { refresh("ready"); return; }
    report(c == BillingClient.BillingResponseCode.USER_CANCELED ? "cancelled" : "failed");
  }

  void purchases(String state, boolean restoring) {
    client.queryPurchasesAsync(
        QueryPurchasesParams.newBuilder().setProductType(BillingClient.ProductType.INAPP).build(),
        (r, list) -> {
          if (r.getResponseCode() != BillingClient.BillingResponseCode.OK) { report(restoring ? "failed" : state); return; }   // owned stays as it was
          take(list, state, restoring);
        });
  }

  /** Purchases Play reports: unlock what's paid for (and acknowledge it, or Play refunds it after 3 days). */
  void take(List<Purchase> list, String state, boolean restoring) {
    boolean has = false, pending = false;
    for (Purchase p : list) {
      if (!p.getProducts().contains(ID)) continue;
      if (p.getPurchaseState() == Purchase.PurchaseState.PURCHASED) {
        has = true;
        if (!p.isAcknowledged())
          client.acknowledgePurchase(AcknowledgePurchaseParams.newBuilder().setPurchaseToken(p.getPurchaseToken()).build(), ack -> { });
      } else if (p.getPurchaseState() == Purchase.PurchaseState.PENDING) pending = true;
    }
    owned = has;
    report(has ? "ready" : pending ? "pending" : restoring ? "restored-none" : state);
  }

  // ------------------------------------------------------------------ plumbing
  /** Run once connected to Play (connecting at most once at a time). */
  void ready(Runnable then) {
    if (client.isReady()) { then.run(); return; }
    waiting.add(then);
    if (connecting) return;
    connecting = true;
    client.startConnection(new BillingClientStateListener() {
      @Override public void onBillingSetupFinished(BillingResult r) {
        act.runOnUiThread(() -> {
          connecting = false;
          List<Runnable> go = new ArrayList<>(waiting); waiting.clear();
          if (r.getResponseCode() == BillingClient.BillingResponseCode.OK) for (Runnable x : go) x.run();
          else report("unavailable");
        });
      }
      @Override public void onBillingServiceDisconnected() { act.runOnUiThread(() -> connecting = false); }
    });
  }

  void details(Runnable then) {
    if (details != null) { then.run(); return; }
    QueryProductDetailsParams q = QueryProductDetailsParams.newBuilder()
        .setProductList(Collections.singletonList(QueryProductDetailsParams.Product.newBuilder()
            .setProductId(ID).setProductType(BillingClient.ProductType.INAPP).build()))
        .build();
    client.queryProductDetailsAsync(q, (r, result) -> {
      if (r.getResponseCode() == BillingClient.BillingResponseCode.OK && result != null && !result.getProductDetailsList().isEmpty())
        details = result.getProductDetailsList().get(0);
      act.runOnUiThread(then);
    });
  }

  void report(String state) {
    try {
      JSONObject o = new JSONObject().put("available", true).put("state", state);
      if (details != null && details.getOneTimePurchaseOfferDetails() != null)
        o.put("price", details.getOneTimePurchaseOfferDetails().getFormattedPrice());
      if (owned != null) o.put("owned", owned.booleanValue());
      act.storeState(o);
    } catch (Exception e) { /* nothing to tell */ }
  }
}
