package app.blindspot.game;

import android.app.Activity;
import android.graphics.Color;
import android.graphics.drawable.ColorDrawable;
import android.net.Uri;
import android.os.Build;
import android.content.Intent;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.view.DisplayCutout;
import android.view.View;
import android.widget.FrameLayout;
import android.window.OnBackInvokedDispatcher;
import android.view.WindowInsets;
import android.view.WindowInsetsController;
import android.view.WindowManager;
import android.webkit.JavascriptInterface;
import android.widget.Toast;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import java.io.File;
import java.io.InputStream;
import java.util.concurrent.atomic.AtomicBoolean;
import org.json.JSONObject;
import java.util.HashMap;
import java.util.Map;

/**
 * Blind Spot: the web game inside a full-screen WebView. The game's files come from the APK, or from a newer copy
 * the Updater downloaded (game updates arrive without reinstalling). Works fully offline.
 */
public class MainActivity extends Activity {
  // A https origin (not file://) so ES modules, the import map and localStorage behave as on the web.
  static final String HOST = "appassets.androidplatform.net", START = "https://" + HOST + "/index.html";
  static final int NATIVE = 3;    // this app shell; the feed's minNative asks for a newer APK when the Java side changes
  static final String FEED = "https://raw.githubusercontent.com/paimaxx/blindspot/main/update/latest.json";
  static final String[] OPENABLE = { "https://github.com/paimaxx/", "https://raw.githubusercontent.com/paimaxx/", "https://paimaxx.github.io/",
    "https://play.google.com/store/apps/details?id=" };
  // The Play Store build (com.paimaxx.blindspot) may not install APKs itself: a new app version comes from Play.
  boolean fromPlay() { return "com.paimaxx.blindspot".equals(getPackageName()); }
  String storeUrl() { return "https://play.google.com/store/apps/details?id=" + getPackageName(); }
  /** The Full Basket purchase. Only the Google Play build has one (PlayStore, compiled from android/src-play). */
  interface Store { void refresh(String state); void buy(); void restore(); }
  Store store;
  Store makeStore() {
    if (!fromPlay()) return null;
    try { return (Store) Class.forName("app.blindspot.game.PlayStore").getConstructor(MainActivity.class).newInstance(this); }
    catch (Throwable t) { return null; }   // a Play build without billing compiled in: the game treats it like the web
  }
  /** The store's answer for the game (js/shop.js reads it in window.BS_STORE). */
  void storeState(JSONObject st) { final String j = st.toString(); ui.post(() -> web.evaluateJavascript("window.BS_STORE && BS_STORE(" + j + ")", null)); }
  WebView web;
  Updater up;
  volatile Updater.Found found;          // a downloaded update waiting for "Open it", or a new APK to get
  volatile boolean booted;               // the game reached its title screen this load
  long lastCheck = 0;
  final AtomicBoolean checking = new AtomicBoolean();
  final Handler ui = new Handler(Looper.getMainLooper());

  @Override protected void onCreate(Bundle saved) {
    super.onCreate(saved);
    up = new Updater(new File(getFilesDir(), "updates"), p -> getAssets().open("www/" + p), NATIVE, bundledVersion(), false);
    up.startup();                          // switches to a downloaded update, or rolls back one that never started
    int bg = Color.rgb(18, 12, 10);
    getWindow().setBackgroundDrawable(new ColorDrawable(bg));
    getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
    web = new WebView(this);
    web.setBackgroundColor(bg);
    WebSettings s = web.getSettings();
    s.setJavaScriptEnabled(true);
    s.setDomStorageEnabled(true);                    // progress, stars, the bakery
    s.setMediaPlaybackRequiresUserGesture(false);     // the synthesized sounds
    s.setAllowFileAccess(false);
    s.setAllowContentAccess(false);
    s.setTextZoom(100);
    web.setWebChromeClient(new WebChromeClient());
    web.addJavascriptInterface(new Bridge(), "BlindSpotApp");   // only the bundled game is ever loaded
    web.setWebViewClient(new WebViewClient() {
      @Override public WebResourceResponse shouldInterceptRequest(WebView v, WebResourceRequest r) {
        Uri u = r.getUrl();
        if (!HOST.equals(u.getHost())) return null;
        String p = u.getPath();
        if (p == null || p.isEmpty() || p.equals("/")) p = "/index.html";
        String type = mime(p);
        Map<String, String> h = new HashMap<>();
        h.put("Access-Control-Allow-Origin", "*");
        h.put("Cache-Control", "no-store");            // after an update, every file comes from the new copy
        try {
          InputStream in = up.open(p.substring(1));
          return new WebResourceResponse(type, type.startsWith("text/") ? "utf-8" : null, 200, "OK", h, in);
        } catch (Exception e) {
          return new WebResourceResponse("text/plain", "utf-8", 404, "Not Found", h, null);
        }
      }
      @Override public boolean shouldOverrideUrlLoading(WebView v, WebResourceRequest r) {
        return !HOST.equals(r.getUrl().getHost());     // stay inside the game
      }
    });
    // Android 15+ draws apps edge to edge: keep the game clear of a camera notch or punch-hole.
    FrameLayout box = new FrameLayout(this);
    box.setBackgroundColor(bg);
    box.addView(web);
    box.setOnApplyWindowInsetsListener((v, ins) -> {
      if (Build.VERSION.SDK_INT >= 28) {
        DisplayCutout c = ins.getDisplayCutout();
        if (c != null) v.setPadding(c.getSafeInsetLeft(), c.getSafeInsetTop(), c.getSafeInsetRight(), c.getSafeInsetBottom());
        else v.setPadding(0, 0, 0, 0);
      }
      return ins;
    });
    setContentView(box);
    // Android 13+ back gestures (from Android 16 onBackPressed is no longer called)
    if (Build.VERSION.SDK_INT >= 33)
      getOnBackInvokedDispatcher().registerOnBackInvokedCallback(OnBackInvokedDispatcher.PRIORITY_DEFAULT, () -> handleBack(() -> moveTaskToBack(true)));
    immersive();
    store = makeStore();
    load();
    checkSoon(5000);
  }

  void load() { booted = false; web.loadUrl(START); armWatchdog(); }
  // If a freshly updated game never reaches its title screen, go back to the version before.
  void armWatchdog() {
    final int v = up.version();
    ui.postDelayed(() -> { if (!booted && up.version() == v && up.rollback()) load(); }, 30000);
  }
  int bundledVersion() {
    try (InputStream in = getAssets().open("www/version.json")) {
      return new JSONObject(new String(readAll(in), "UTF-8")).getInt("version");
    } catch (Exception e) { return 1; }
  }
  static byte[] readAll(InputStream in) throws java.io.IOException {
    java.io.ByteArrayOutputStream o = new java.io.ByteArrayOutputStream(); byte[] b = new byte[8192]; int r;
    while ((r = in.read(b)) > 0) o.write(b, 0, r);
    return o.toByteArray();
  }
  // Look for a game update in the background: at start, then when the app comes back after a while.
  void checkSoon(long delay) {
    ui.postDelayed(() -> {
      if (!checking.compareAndSet(false, true)) return;
      lastCheck = System.currentTimeMillis();
      new Thread(() -> {
        try {
          Updater.Found f = up.check(FEED);
          if (f != null) { found = f; ui.post(this::tellGame); }
        } catch (Exception e) { /* offline, or the feed is not there yet: try again later */ }
        finally { checking.set(false); }
      }).start();
    }, delay);
  }
  String foundJson() {
    Updater.Found f = found;
    if (f == null) return "";
    try { return new JSONObject().put("version", f.version).put("notes", f.notes).put("needsApp", f.needsApp).put("apk", fromPlay() ? storeUrl() : f.apkUrl).toString(); }
    catch (Exception e) { return ""; }
  }
  void tellGame() { String j = foundJson(); if (!j.isEmpty()) web.evaluateJavascript("window.BS_UPDATE && BS_UPDATE(" + j + ")", null); }

  static String mime(String p) {
    String e = p.substring(p.lastIndexOf('.') + 1).toLowerCase();
    switch (e) {
      case "html": return "text/html";
      case "js": case "mjs": return "text/javascript";
      case "css": return "text/css";
      case "json": case "webmanifest": return "application/json";
      case "png": return "image/png";
      case "jpg": case "jpeg": return "image/jpeg";
      case "svg": return "image/svg+xml";
      case "woff2": return "font/woff2";
      case "glb": return "model/gltf-binary";
      default: return "application/octet-stream";
    }
  }

  @SuppressWarnings("deprecation")
  void immersive() {
    if (Build.VERSION.SDK_INT >= 30) {
      WindowInsetsController c = getWindow().getInsetsController();
      if (c != null) {
        c.hide(WindowInsets.Type.systemBars());
        c.setSystemBarsBehavior(WindowInsetsController.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE);
      }
    } else {
      getWindow().getDecorView().setSystemUiVisibility(View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY
          | View.SYSTEM_UI_FLAG_FULLSCREEN | View.SYSTEM_UI_FLAG_HIDE_NAVIGATION
          | View.SYSTEM_UI_FLAG_LAYOUT_STABLE | View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION | View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN);
    }
  }
  // What the game can ask of the app (window.BlindSpotApp). Only the bundled game is ever loaded.
  class Bridge {
    @JavascriptInterface public void booted() { booted = true; up.confirm(); }
    @JavascriptInterface public String update() { return foundJson(); }
    @JavascriptInterface public int version() { return up.version(); }
    @JavascriptInterface public void applyUpdate() {
      ui.post(() -> { Updater.Found f = found; if (f != null && !f.needsApp && up.applyPending()) { found = null; load(); } });
    }
    @JavascriptInterface public void openUrl(final String url) {
      for (String ok : OPENABLE) if (url != null && url.startsWith(ok)) {
        ui.post(() -> {
          try {   // a Play link opens the Play Store app when there is one
            if (url.startsWith("https://play.google.com/")) {
              try { startActivity(new Intent(Intent.ACTION_VIEW, Uri.parse("market://details?id=" + getPackageName()))); return; } catch (Exception e) { /* no Play app */ }
            }
            startActivity(new Intent(Intent.ACTION_VIEW, Uri.parse(url)));
          } catch (Exception e) { /* no browser */ }
        });
        return;
      }
    }
    // The Full Basket (js/shop.js). The sideload APK can't sell: it tells the game so, and the game shows the store links.
    @JavascriptInterface public boolean canBuy() { return store != null; }
    @JavascriptInterface public void storeRefresh(String id) {
      if (store == null) { try { storeState(new JSONObject().put("available", false)); } catch (Exception e) { /* no */ } return; }
      ui.post(() -> store.refresh("ready"));
    }
    @JavascriptInterface public void buy(String id) { if (store != null) ui.post(() -> store.buy()); }
    @JavascriptInterface public void restore(String id) { if (store != null) ui.post(() -> store.restore()); }
    // "Share result" on the end-of-bag screen opens the phone's share sheet.
    @JavascriptInterface public void share(final String text) {
      runOnUiThread(() -> {
        Intent i = new Intent(Intent.ACTION_SEND).setType("text/plain").putExtra(Intent.EXTRA_TEXT, text);
        startActivity(Intent.createChooser(i, "Share your result"));
      });
    }
  }

  // Back: the game decides (BS_BACK in js/game.js). On the title it leaves; on a screen with its own Back/Menu
  // button it presses it; mid-bag or mid-pie it takes a second press within 2 s, so a stray thumb can't end a run.
  long lastBack = 0;
  @SuppressWarnings("deprecation")
  @Override public void onBackPressed() { handleBack(() -> super.onBackPressed()); }   // Android 7 to 12
  void handleBack(Runnable exit) {
    web.evaluateJavascript("window.BS_BACK ? BS_BACK() : 'exit'", r -> {
      String a = r == null ? "" : r.replace("\"", "");
      if (a.equals("done")) return;
      if (a.equals("busy")) {
        long now = System.currentTimeMillis();
        if (now - lastBack > 2000) { lastBack = now; Toast.makeText(this, "Press back again to quit", Toast.LENGTH_SHORT).show(); return; }
      }
      exit.run();
    });
  }
  @Override public void onWindowFocusChanged(boolean f) { super.onWindowFocusChanged(f); if (f) immersive(); }
  @Override protected void onPause() { super.onPause(); web.evaluateJavascript("window.BS_PAUSE && BS_PAUSE(true)", null); web.onPause(); }
  @Override protected void onResume() {
    super.onResume(); web.onResume(); web.evaluateJavascript("window.BS_PAUSE && BS_PAUSE(false)", null);
    if (lastCheck > 0 && System.currentTimeMillis() - lastCheck > 2 * 3600 * 1000) checkSoon(1500);
  }
  @Override protected void onDestroy() { web.destroy(); super.onDestroy(); }
}
