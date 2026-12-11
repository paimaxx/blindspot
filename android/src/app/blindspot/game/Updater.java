package app.blindspot.game;

import java.io.File;
import java.io.FileInputStream;
import java.io.FileNotFoundException;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.security.MessageDigest;
import java.util.HashSet;
import java.util.Iterator;
import java.util.Locale;
import java.util.Properties;
import java.util.Set;
import java.util.regex.Pattern;
import org.json.JSONArray;
import org.json.JSONObject;

/**
 * Over-the-air game updates.
 *
 * The feed (update/latest.json) lists every game file with its SHA-256 and size, and a base URL pinned to one commit.
 * A check downloads only the files that changed (unchanged ones are copied from the copy being played), into a new
 * folder next to the old one, verifies every hash, and only then marks it ready. The switch happens at the next start,
 * or at once if the player taps "Open it". Everything is served from the same in-app origin, so saves are untouched.
 *
 * Safety: a new version is "on trial" until the game reports it reached the title screen. If it doesn't (a watchdog
 * in the activity, or three starts in a row), it is rolled back and never offered again.
 *
 * Plain Java (no Android classes) so it can be tested on a desktop JVM.
 */
public final class Updater {
  /** The copy of the game inside the APK. */
  public interface Source { InputStream open(String path) throws IOException; }

  public static final class Found {
    public int version; public String notes = ""; public boolean needsApp; public String apkUrl = "";
  }

  static final Pattern SAFE = Pattern.compile("[A-Za-z0-9_.-]+(/[A-Za-z0-9_.-]+)*");
  static final long MAX_FILE = 25L << 20, MAX_TOTAL = 80L << 20;
  static final int MAX_FILES = 3000;

  final File root;
  final Source bundled;
  final int nativeVersion, bundledVersion;
  final boolean allowHttp;            // tests only
  final Properties st = new Properties();
  volatile int active;                // the version being played; 0 = the copy inside the APK

  public Updater(File root, Source bundled, int nativeVersion, int bundledVersion, boolean allowHttp) {
    this.root = root; this.bundled = bundled; this.nativeVersion = nativeVersion; this.bundledVersion = bundledVersion;
    this.allowHttp = allowHttp;
    root.mkdirs();
    try (InputStream in = new FileInputStream(new File(root, "state.properties"))) { st.load(in); } catch (IOException e) { /* first run */ }
    active = num("active");
  }

  /** The game version being played. */
  public int version() { int a = active; return a == 0 ? bundledVersion : a; }

  // ------------------------------------------------------------------ the life cycle
  /** Once per app start, before the game loads. Returns true if it rolled back an update that never started. */
  public synchronized boolean startup() {
    int a = num("active");
    if (a != 0 && (a <= bundledVersion || !valid(a))) a = 0;           // a newer APK was installed, or the files are gone
    int p = num("pending");
    if (p > Math.max(a, bundledVersion) && valid(p) && !isBad(p)) { set("previous", a); a = p; set("trials", 0); }
    set("pending", 0);
    boolean rolledBack = false;
    if (a != 0 && num("confirmed") != a) {                              // still on trial
      int t = num("trials") + 1; set("trials", t);
      if (t > 3) { markBad(a); a = validOr0(num("previous")); set("trials", 0); rolledBack = true; }
    }
    set("active", a); save(); active = a;
    cleanup();
    return rolledBack;
  }

  /** The game reached its title screen: this version works. */
  public synchronized void confirm() {
    if (num("confirmed") != active) { set("confirmed", active); set("trials", 0); save(); }
  }

  /** The watchdog: the game never came up. Go back to the version before. */
  public synchronized boolean rollback() {
    int a = active;
    if (a == 0 || num("confirmed") == a) return false;
    markBad(a); a = validOr0(num("previous")); set("active", a); set("trials", 0); save(); active = a;
    return true;
  }

  /** The player tapped "Open it": switch to the downloaded version now. */
  public synchronized boolean applyPending() {
    int p = num("pending");
    if (p <= Math.max(active, bundledVersion) || !valid(p) || isBad(p)) return false;
    set("previous", active); set("active", p); set("pending", 0); set("trials", 1); save(); active = p;
    return true;
  }

  /** A file of the version being played. */
  public InputStream open(String path) throws IOException {
    if (!SAFE.matcher(path).matches() || path.contains("..")) throw new FileNotFoundException(path);
    int a = active;
    if (a != 0) { File f = new File(dir(a), path); if (f.isFile()) return new FileInputStream(f); }
    return bundled.open(path);
  }

  // ------------------------------------------------------------------ the check (on a background thread; not under the lock)
  /** Fetch the feed; if there is a newer version, download and verify it. Returns what was found, or null. */
  public Found check(String defaultFeed) throws Exception {
    String feed;
    synchronized (this) { feed = st.getProperty("feed", defaultFeed); }
    String bust = (feed.contains("?") ? "&" : "?") + "t=" + (System.currentTimeMillis() / 60000);
    JSONObject m = new JSONObject(new String(get(feed + bust, 512 * 1024), "UTF-8"));
    String moved = m.optString("moved", "");
    if (moved.startsWith("https://") && !moved.equals(feed)) {             // the feed has a new home
      synchronized (this) { st.setProperty("feed", moved); save(); }
      return null;
    }
    int v = m.getInt("version"), have;
    synchronized (this) { have = Math.max(Math.max(active, bundledVersion), num("pending")); if (isBad(v)) return null; }
    if (v <= have) return null;
    Found f = new Found(); f.version = v; f.notes = m.optString("notes", "");
    if (m.optInt("minNative", 1) > nativeVersion) { f.needsApp = true; f.apkUrl = m.optString("apk", ""); return f; }

    String base = m.getString("base");
    checkUrl(base);
    JSONObject files = m.getJSONObject("files");
    if (!files.has("index.html") || files.length() > MAX_FILES) throw new IOException("bad feed");
    File stage = new File(root, "v" + v + ".part");
    deleteTree(stage); stage.mkdirs();
    long total = 0;
    for (Iterator<String> it = files.keys(); it.hasNext(); ) {
      String path = it.next();
      if (!SAFE.matcher(path).matches() || path.contains("..")) throw new IOException("bad path " + path);
      JSONArray e = files.getJSONArray(path);
      String sha = e.getString(0).toLowerCase(Locale.ROOT); long size = e.getLong(1);
      if (size < 0 || size > MAX_FILE || (total += size) > MAX_TOTAL) throw new IOException("too big " + path);
      File out = new File(stage, path);
      out.getParentFile().mkdirs();
      if (copyIfSame(path, sha, out)) continue;
      download(base + path, out, sha, size);
    }
    synchronized (this) {
      File ready = new File(root, "v" + v);
      deleteTree(ready);
      if (!stage.renameTo(ready)) throw new IOException("could not finish v" + v);
      set("pending", v); save();
    }
    return f;
  }

  boolean copyIfSame(String path, String sha, File out) {
    try (InputStream in = open(path); OutputStream o = new FileOutputStream(out)) {
      MessageDigest d = MessageDigest.getInstance("SHA-256");
      byte[] b = new byte[16384]; int r;
      while ((r = in.read(b)) > 0) { d.update(b, 0, r); o.write(b, 0, r); }
      if (hex(d.digest()).equals(sha)) return true;
    } catch (Exception e) { /* not in the current copy */ }
    out.delete();
    return false;
  }

  void download(String url, File out, String sha, long size) throws Exception {
    checkUrl(url);
    HttpURLConnection c = (HttpURLConnection) new URL(url).openConnection();
    c.setConnectTimeout(10000); c.setReadTimeout(20000);
    try {
      if (c.getResponseCode() != 200) throw new IOException(url + " -> " + c.getResponseCode());
      MessageDigest d = MessageDigest.getInstance("SHA-256");
      long n = 0;
      try (InputStream in = c.getInputStream(); OutputStream o = new FileOutputStream(out)) {
        byte[] b = new byte[16384]; int r;
        while ((r = in.read(b)) > 0) { n += r; if (n > size) throw new IOException("too long " + url); d.update(b, 0, r); o.write(b, 0, r); }
      }
      if (n != size || !hex(d.digest()).equals(sha)) { out.delete(); throw new IOException("checksum mismatch " + url); }
    } finally { c.disconnect(); }
  }

  byte[] get(String url, int max) throws Exception {
    checkUrl(url);
    HttpURLConnection c = (HttpURLConnection) new URL(url).openConnection();
    c.setConnectTimeout(10000); c.setReadTimeout(15000);
    try (InputStream in = c.getInputStream()) {
      if (c.getResponseCode() != 200) throw new IOException(url + " -> " + c.getResponseCode());
      java.io.ByteArrayOutputStream o = new java.io.ByteArrayOutputStream();
      byte[] b = new byte[8192]; int r;
      while ((r = in.read(b)) > 0) { o.write(b, 0, r); if (o.size() > max) throw new IOException("feed too big"); }
      return o.toByteArray();
    } finally { c.disconnect(); }
  }

  void checkUrl(String u) throws IOException {
    if (!(u.startsWith("https://") || (allowHttp && u.startsWith("http://")))) throw new IOException("not https: " + u);
  }

  // ------------------------------------------------------------------ bookkeeping
  File dir(int v) { return new File(root, "v" + v); }
  boolean valid(int v) { return v > 0 && new File(dir(v), "index.html").isFile(); }
  int validOr0(int v) { return v > bundledVersion && valid(v) && !isBad(v) ? v : 0; }
  boolean isBad(int v) { for (String s : st.getProperty("bad", "").split(",")) if (s.equals(String.valueOf(v))) return true; return false; }
  void markBad(int v) { String b = st.getProperty("bad", ""); st.setProperty("bad", b.isEmpty() ? String.valueOf(v) : b + "," + v); }
  int num(String k) { try { return Integer.parseInt(st.getProperty(k, "0")); } catch (NumberFormatException e) { return 0; } }
  void set(String k, int v) { st.setProperty(k, String.valueOf(v)); }
  void save() {
    File tmp = new File(root, "state.tmp");
    try (OutputStream o = new FileOutputStream(tmp)) { st.store(o, "Blind Spot updates"); } catch (IOException e) { return; }
    tmp.renameTo(new File(root, "state.properties"));
  }
  void cleanup() {
    Set<String> keep = new HashSet<>();
    keep.add("v" + num("active")); keep.add("v" + num("pending")); keep.add("v" + num("previous"));
    File[] fs = root.listFiles();
    if (fs != null) for (File f : fs) if (f.isDirectory() && f.getName().startsWith("v") && !keep.contains(f.getName())) deleteTree(f);
  }
  static void deleteTree(File f) {
    File[] fs = f.listFiles();
    if (fs != null) for (File c : fs) deleteTree(c);
    f.delete();
  }
  static String hex(byte[] h) { StringBuilder s = new StringBuilder(); for (byte x : h) s.append(String.format("%02x", x)); return s.toString(); }
}
