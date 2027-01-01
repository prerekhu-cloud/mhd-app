package cz.mhdgo.wear;

import android.Manifest;
import android.app.Activity;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.IntentFilter;
import android.content.pm.PackageManager;
import android.graphics.Color;
import android.graphics.Typeface;
import android.graphics.drawable.GradientDrawable;
import android.location.Location;
import android.location.LocationManager;
import android.os.Build;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.util.TypedValue;
import android.view.Gravity;
import android.view.InputDevice;
import android.view.MotionEvent;
import android.view.View;
import android.view.ViewConfiguration;
import android.widget.LinearLayout;
import android.widget.ScrollView;
import android.widget.TextView;
import android.window.OnBackInvokedCallback;
import android.window.OnBackInvokedDispatcher;

import org.json.JSONArray;
import org.json.JSONObject;

import java.util.ArrayList;
import java.util.Calendar;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/** mhdGO na hodinkách: 1) odjezdy z okolí (nejbližší zastávky podle polohy hodinek, za kolik minut, se zpožděním),
 *  2) oblíbené linky a trasy – stejně jako v telefonu. Data posílá aplikace mhdGO v telefonu; uložená fungují i offline.
 *  Kulaté i hranaté displeje (okraje podle tvaru), otáčení korunkou posouvá seznam. */
public class MainActivity extends Activity {
    static final int HOME = 0, NEAR = 1, FAV = 2;
    static final int TX = 0xFFF2F2F2, MUT = 0xFF9A9A9A, WARM = 0xFFF2A15C, CARD = 0xFF1E1E20, LATE = 0xFFFF6B5E, OK = 0xFF5CCB8A;
    int screen = HOME;
    /* Zpět (Wear OS 4+): gesto se zachytí jen mimo úvodní obrazovku, na ní ho dostane systém (zavře aplikaci) */
    private Object backCb;
    private boolean backOn;
    ScrollView sv; LinearLayout box; boolean round;
    Location here;
    final Handler h = new Handler(Looper.getMainLooper());
    final Runnable tick = new Runnable() { @Override public void run() { render(); h.postDelayed(this, 30000); } };
    final BroadcastReceiver rx = new BroadcastReceiver() { @Override public void onReceive(Context c, Intent i) { render(); } };

    /** trvale tmavé pozadí jako v aplikaci mhdGO: černá s modrou stuhou a jemnou oranžovou září */
    android.graphics.drawable.Drawable appBackground() {
        GradientDrawable base = new GradientDrawable(); base.setColor(0xFF000000);
        GradientDrawable blue = new GradientDrawable(GradientDrawable.Orientation.BL_TR, new int[]{0x00000000, 0x5A1C4E8C, 0x2E2A6FC0, 0x00000000});
        GradientDrawable warm = new GradientDrawable(); warm.setGradientType(GradientDrawable.RADIAL_GRADIENT);
        warm.setColors(new int[]{0x33F2A15C, 0x00000000}); warm.setGradientRadius(getResources().getDisplayMetrics().widthPixels * .55f); warm.setGradientCenter(.85f, .08f);
        return new android.graphics.drawable.LayerDrawable(new android.graphics.drawable.Drawable[]{base, blue, warm});
    }

    int dp(float v) { return Math.round(TypedValue.applyDimension(TypedValue.COMPLEX_UNIT_DIP, v, getResources().getDisplayMetrics())); }

    @Override protected void onCreate(Bundle b) {
        super.onCreate(b);
        round = getResources().getConfiguration().isScreenRound();
        int w = getResources().getDisplayMetrics().widthPixels;
        sv = new ScrollView(this); sv.setFillViewport(true); sv.setVerticalScrollBarEnabled(false); sv.setBackground(appBackground());
        box = new LinearLayout(this); box.setOrientation(LinearLayout.VERTICAL);
        int side = round ? Math.round(w * .12f) : dp(8);
        box.setPadding(side, dp(round ? 26 : 10), side, dp(round ? 46 : 14));
        sv.addView(box); setContentView(sv);
        sv.setFocusableInTouchMode(true); sv.requestFocus();
        new Thread(() -> { Store.pull(this); runOnUiThread(this::render); }).start();
        locate();
        render();
    }

    @Override protected void onResume() {
        super.onResume();
        IntentFilter f = new IntentFilter("cz.mhdgo.wear.DATA");
        if (Build.VERSION.SDK_INT >= 33) registerReceiver(rx, f, Context.RECEIVER_NOT_EXPORTED); else registerReceiver(rx, f);
        h.removeCallbacks(tick); h.post(tick); locate();
    }

    @Override protected void onPause() { super.onPause(); try { unregisterReceiver(rx); } catch (Exception ignored) {} h.removeCallbacks(tick); }

    @SuppressWarnings("deprecation")
    void syncBack() {
        if (Build.VERSION.SDK_INT < 33) return;
        if (backCb == null) backCb = (OnBackInvokedCallback) () -> { screen = HOME; render(); sv.scrollTo(0, 0); };
        boolean want = screen != HOME;
        if (want == backOn) return;
        OnBackInvokedDispatcher d = getOnBackInvokedDispatcher();
        if (want) d.registerOnBackInvokedCallback(OnBackInvokedDispatcher.PRIORITY_DEFAULT, (OnBackInvokedCallback) backCb);
        else d.unregisterOnBackInvokedCallback((OnBackInvokedCallback) backCb);
        backOn = want;
    }

    @SuppressWarnings("deprecation")
    @Override public void onBackPressed() { if (screen != HOME) { screen = HOME; render(); sv.scrollTo(0, 0); } else super.onBackPressed(); }

    /* otočná korunka */
    @Override public boolean onGenericMotionEvent(MotionEvent ev) {
        if (ev.getAction() == MotionEvent.ACTION_SCROLL && ev.isFromSource(InputDevice.SOURCE_ROTARY_ENCODER)) {
            float d = -ev.getAxisValue(MotionEvent.AXIS_SCROLL) * ViewConfiguration.get(this).getScaledVerticalScrollFactor();
            sv.scrollBy(0, Math.round(d)); return true;
        }
        return super.onGenericMotionEvent(ev);
    }

    /* ---------- poloha hodinek ---------- */
    void locate() {
        if (checkSelfPermission(Manifest.permission.ACCESS_FINE_LOCATION) != PackageManager.PERMISSION_GRANTED
                && checkSelfPermission(Manifest.permission.ACCESS_COARSE_LOCATION) != PackageManager.PERMISSION_GRANTED) {
            requestPermissions(new String[]{Manifest.permission.ACCESS_FINE_LOCATION, Manifest.permission.ACCESS_COARSE_LOCATION}, 1);
            return;
        }
        try {
            LocationManager lm = getSystemService(LocationManager.class);
            for (String p : lm.getProviders(true)) {
                Location l = lm.getLastKnownLocation(p);
                if (l != null && (here == null || l.getTime() > here.getTime())) here = l;
            }
            List<String> all = lm.getAllProviders();
            String p = all.contains("fused") ? "fused" : lm.isProviderEnabled(LocationManager.NETWORK_PROVIDER) ? LocationManager.NETWORK_PROVIDER : LocationManager.GPS_PROVIDER;
            lm.getCurrentLocation(p, null, getMainExecutor(), l -> { if (l != null) { here = l; render(); } });
        } catch (Exception ignored) {}
    }

    @Override public void onRequestPermissionsResult(int rc, String[] p, int[] g) { super.onRequestPermissionsResult(rc, p, g); locate(); }

    /* ---------- texty ---------- */
    static String hm(long t) { Calendar k = Calendar.getInstance(); k.setTimeInMillis(t); int m = k.get(Calendar.MINUTE); return k.get(Calendar.HOUR_OF_DAY) + ":" + (m < 10 ? "0" : "") + m; }
    static String until(long t, long now) { long m = (long) Math.floor((t - now) / 60000.0); return m <= 0 ? "teď" : m < 60 ? m + " min" : hm(t); }
    static int color(String s, int def) { try { return s != null && s.startsWith("#") ? Color.parseColor(s) : def; } catch (Exception e) { return def; } }
    static long at(JSONObject q) { return q.optLong("t") + Math.max(0, q.optInt("dl", 0)) * 60000L; }

    TextView tv(CharSequence s, float sp, int col, boolean bold) { return tv(s, sp, col, bold, 1); }

    /** text na nejvýš `lines` řádků (delší se zkrátí třemi tečkami) – cíle linek a názvy zastávek se na úzkém displeji zalomí */
    TextView tv(CharSequence s, float sp, int col, boolean bold, int lines) {
        TextView t = new TextView(this); t.setText(s); t.setTextSize(sp); t.setTextColor(col);
        if (lines <= 1) t.setSingleLine(true); else t.setMaxLines(lines);
        t.setEllipsize(android.text.TextUtils.TruncateAt.END); if (bold) t.setTypeface(Typeface.DEFAULT_BOLD); return t;
    }

    View badge(JSONObject b) {
        TextView t = tv(b.optString("n", "?"), 13, color(b.optString("fg"), Color.WHITE), true);
        GradientDrawable g = new GradientDrawable(); g.setCornerRadius(dp(7)); g.setColor(color(b.optString("bg"), 0xFF3A3A3A));
        t.setBackground(g); t.setGravity(Gravity.CENTER); t.setMinWidth(dp(34)); t.setPadding(dp(6), dp(1), dp(6), dp(1));
        return t;
    }

    /** stav živého zpoždění pod cílem: včas (zeleně), zpoždění 1–2 min (šedě), 3 a víc (červeně); bez živých dat nic */
    static CharSequence live(int dl) {
        if (dl < 0) return null;
        String a = dl == 0 ? "včas" : "zpoždění " + dl + " min";
        android.text.SpannableString s = new android.text.SpannableString(a);
        s.setSpan(new android.text.style.ForegroundColorSpan(dl >= 3 ? LATE : dl == 0 ? OK : MUT), 0, a.length(), 0);
        return s;
    }

    /** řádek: značka linky | cíl (až 2 řádky) + podtext | za kolik minut + pod tím další odjezd */
    void row(JSONObject b, String head, CharSequence sub, String min, String next) {
        LinearLayout r = new LinearLayout(this); r.setOrientation(LinearLayout.HORIZONTAL); r.setGravity(Gravity.CENTER_VERTICAL);
        r.setPadding(0, dp(5), 0, dp(5));
        if (b != null) r.addView(badge(b));
        LinearLayout t = new LinearLayout(this); t.setOrientation(LinearLayout.VERTICAL);
        LinearLayout.LayoutParams lp = new LinearLayout.LayoutParams(0, LinearLayout.LayoutParams.WRAP_CONTENT, 1); lp.leftMargin = dp(b != null ? 7 : 0);
        t.addView(tv(head, 13, TX, true, 2));
        if (sub != null && sub.length() > 0) t.addView(tv(sub, 10.5f, MUT, false, 2));
        r.addView(t, lp);
        LinearLayout m = new LinearLayout(this); m.setOrientation(LinearLayout.VERTICAL); m.setGravity(Gravity.END);
        m.addView(tv(min, 14, TX, true));
        if (!next.isEmpty()) { TextView x = tv(next, 10.5f, MUT, false); x.setGravity(Gravity.END); m.addView(x); }
        LinearLayout.LayoutParams mp = new LinearLayout.LayoutParams(LinearLayout.LayoutParams.WRAP_CONTENT, LinearLayout.LayoutParams.WRAP_CONTENT); mp.leftMargin = dp(6);
        r.addView(m, mp);
        box.addView(r);
    }

    void head(String s) { TextView t = tv(s, 11.5f, WARM, true, 2); t.setPadding(0, dp(9), 0, dp(1)); if (round) t.setGravity(Gravity.CENTER_HORIZONTAL); box.addView(t); }

    void title(String s) { TextView t = tv(s, 15, TX, true); t.setGravity(Gravity.CENTER_HORIZONTAL); t.setPadding(0, 0, 0, dp(4)); box.addView(t); }

    void note(String s) { TextView t = new TextView(this); t.setText(s); t.setTextSize(11); t.setTextColor(MUT); t.setGravity(Gravity.CENTER_HORIZONTAL); t.setPadding(0, dp(8), 0, 0); box.addView(t); }

    void bigButton(String label, String sub, Runnable go) {
        LinearLayout b = new LinearLayout(this); b.setOrientation(LinearLayout.VERTICAL); b.setGravity(Gravity.CENTER);
        GradientDrawable g = new GradientDrawable(); g.setCornerRadius(dp(26)); g.setColor(CARD); b.setBackground(g);
        b.setPadding(dp(12), dp(10), dp(12), dp(10));
        TextView a = tv(label, 15, TX, true); a.setGravity(Gravity.CENTER); b.addView(a);
        if (sub != null && !sub.isEmpty()) { TextView c = tv(sub, 11, MUT, false); c.setGravity(Gravity.CENTER); b.addView(c); }
        b.setOnClickListener(v -> go.run());
        LinearLayout.LayoutParams lp = new LinearLayout.LayoutParams(LinearLayout.LayoutParams.MATCH_PARENT, LinearLayout.LayoutParams.WRAP_CONTENT); lp.topMargin = dp(8);
        box.addView(b, lp);
    }

    /* ---------- obrazovky ---------- */
    /* připojení k telefonu: kód, který uživatel zadá v mhdGO v telefonu (Nastavení → Připojit zařízení) */
    void pairScreen() {
        title(getString(R.string.app_name));
        TextView t = new TextView(this); t.setText("Propojte hodinky s telefonem"); t.setTextSize(13); t.setTextColor(TX); t.setTypeface(Typeface.DEFAULT_BOLD); t.setGravity(Gravity.CENTER_HORIZONTAL);
        box.addView(t);
        note(("V telefonu otevřete " + getString(R.string.app_name) + " → Nastavení → Připojit zařízení a zadejte kód:"));
        String k = Store.code(this);
        TextView c = new TextView(this); c.setText(k.substring(0, 3) + " " + k.substring(3)); c.setTextSize(26); c.setTextColor(TX);
        c.setTypeface(Typeface.create(Typeface.MONOSPACE, Typeface.BOLD)); c.setLetterSpacing(.12f); c.setGravity(Gravity.CENTER);
        GradientDrawable g = new GradientDrawable(); g.setCornerRadius(dp(22)); g.setColor(CARD); g.setStroke(dp(1.5f), 0x55F2A15C);
        c.setBackground(g); c.setPadding(dp(10), dp(10), dp(10), dp(10));
        LinearLayout.LayoutParams lp = new LinearLayout.LayoutParams(LinearLayout.LayoutParams.MATCH_PARENT, LinearLayout.LayoutParams.WRAP_CONTENT); lp.topMargin = dp(10);
        box.addView(c, lp);
        note("Hodinky musí být spárované s tímto telefonem v aplikaci Wear OS.");
    }

    void render() {
        syncBack();
        box.removeAllViews();
        if (!Store.paired(this)) { pairScreen(); return; }
        JSONObject d = Store.load(this);
        long now = System.currentTimeMillis();
        if (screen == NEAR) near(d, now); else if (screen == FAV) fav(d, now); else home(d, now);
        long got = getSharedPreferences("mhdgo-wear", 0).getLong("got", 0);
        if (d == null) note(("Otevřete " + getString(R.string.app_name) + " v telefonu – data se sem přenesou sama."));
        else note("data z telefonu " + hm(d.optLong("at", got)) + (now - d.optLong("at", got) > 3600000 ? " · offline, bez nových zpoždění" : ""));
    }

    List<JSONObject> nearStops(JSONObject d) {
        List<JSONObject> out = new ArrayList<>();
        JSONArray a = d == null ? null : d.optJSONArray("stops");
        for (int i = 0; a != null && i < a.length(); i++) {
            JSONObject s = a.optJSONObject(i); if (s == null) continue;
            if (here != null && s.has("lat")) {
                float[] r = new float[1]; Location.distanceBetween(here.getLatitude(), here.getLongitude(), s.optDouble("lat"), s.optDouble("lon"), r);
                try { s.put("dist", Math.round(r[0])); } catch (Exception ignored) {}
            }
            out.add(s);
        }
        out.sort((x, y) -> Integer.compare(x.optInt("dist", 99999), y.optInt("dist", 99999)));
        return out;
    }

    void home(JSONObject d, long now) {
        title(getString(R.string.app_name));
        List<JSONObject> st = nearStops(d);
        bigButton("Odjezdy z okolí", st.isEmpty() ? "" : st.get(0).optString("name"), () -> { screen = NEAR; render(); sv.scrollTo(0, 0); });
        int nl = d != null && d.optJSONArray("lines") != null ? d.optJSONArray("lines").length() : 0, nt = d != null && d.optJSONArray("trips") != null ? d.optJSONArray("trips").length() : 0;
        bigButton("Oblíbené", nl + nt > 0 ? (nl > 0 ? nl + (nl == 1 ? " linka" : nl < 5 ? " linky" : " linek") : "") + (nl > 0 && nt > 0 ? " · " : "") + (nt > 0 ? nt + (nt == 1 ? " trasa" : nt < 5 ? " trasy" : " tras") : "") : "",
                () -> { screen = FAV; render(); sv.scrollTo(0, 0); });
        TextView u = tv("Odpojit od telefonu", 11, MUT, false); u.setGravity(Gravity.CENTER_HORIZONTAL); u.setPadding(0, dp(12), 0, dp(2));
        u.setOnClickListener(v -> { Store.setPaired(this, false); new Thread(() -> { Store.publishCode(this); }).start(); render(); });
        box.addView(u);
    }

    void near(JSONObject d, long now) {
        title("Z okolí");
        List<JSONObject> st = nearStops(d);
        int shown = 0;
        for (JSONObject s : st) {
            if (shown >= 4) break;
            JSONArray ds = s.optJSONArray("deps");
            Map<String, List<JSONObject>> g = new LinkedHashMap<>();
            for (int j = 0; ds != null && j < ds.length(); j++) {
                JSONObject q = ds.optJSONObject(j); if (q == null || at(q) < now - 30000) continue;
                String k = q.optString("n") + "|" + q.optString("h");
                List<JSONObject> l = g.get(k);
                if (l == null) { if (g.size() >= 4) continue; l = new ArrayList<>(); g.put(k, l); }
                if (l.size() < 2) l.add(q);
            }
            if (g.isEmpty()) continue;
            int dist = s.optInt("dist", -1);
            head(s.optString("name") + (dist >= 0 ? " · " + (dist < 1000 ? dist + " m" : String.format(java.util.Locale.US, "%.1f km", dist / 1000.0).replace('.', ',')) : ""));
            for (List<JSONObject> l : g.values()) {
                JSONObject x = l.get(0), y = l.size() > 1 ? l.get(1) : null;
                row(x, x.optString("h"), live(x.has("dl") ? x.optInt("dl") : -1), until(at(x), now), y != null ? until(at(y), now) : "");
            }
            shown++;
        }
        if (shown == 0 && d != null) note(here == null ? "Zjišťuji polohu hodinek…" : "V okolí teď nic nejede.");
    }

    void fav(JSONObject d, long now) {
        title("Oblíbené");
        JSONArray a = d == null ? null : d.optJSONArray("lines");
        for (int i = 0; a != null && i < a.length(); i++) {
            JSONObject L = a.optJSONObject(i); if (L == null) continue;
            JSONArray rs = L.optJSONArray("rows");
            head(L.optString("title", "Linka " + L.optString("n")));
            for (int k = 0; rs != null && k < rs.length(); k++) {
                JSONObject r = rs.optJSONObject(k); JSONArray ds = r == null ? null : r.optJSONArray("deps");
                JSONObject x = null, y = null;
                for (int j = 0; ds != null && j < ds.length(); j++) { JSONObject q = ds.optJSONObject(j); if (q == null || q.optLong("t") < now - 30000) continue; if (x == null) x = q; else { y = q; break; } }
                if (x != null) row(L, "→ " + x.optString("h"), "ze zastávky " + r.optString("stop"), until(x.optLong("t"), now), y != null ? until(y.optLong("t"), now) : "");
            }
        }
        JSONArray t = d == null ? null : d.optJSONArray("trips");
        if (t != null && t.length() > 0) head("Trasy");
        for (int i = 0; t != null && i < t.length(); i++) {
            JSONObject tr = t.optJSONObject(i); if (tr == null) continue;
            JSONArray cs = tr.optJSONArray("conns"); JSONObject x = null, y = null;
            for (int j = 0; cs != null && j < cs.length(); j++) { JSONObject q = cs.optJSONObject(j); if (q == null || q.optLong("board") < now - 30000) continue; if (x == null) x = q; else { y = q; break; } }
            if (x == null) { row(null, tr.optString("name"), ("otevřete " + getString(R.string.app_name) + " v telefonu"), "", ""); continue; }
            JSONArray ls = x.optJSONArray("lines"); JSONObject b0 = ls != null && ls.length() > 0 ? ls.optJSONObject(0) : null;
            row(b0, tr.optString("name"), hm(x.optLong("board")) + " z " + x.optString("from") + " · cíl " + hm(x.optLong("arr")), until(x.optLong("board"), now), y != null ? until(y.optLong("board"), now) : "");
        }
        if ((a == null || a.length() == 0) && (t == null || t.length() == 0)) note(("Oblíbené linky a trasy si přidáte v " + getString(R.string.app_name) + " v telefonu."));
    }
}
