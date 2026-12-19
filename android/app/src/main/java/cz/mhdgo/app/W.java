package cz.mhdgo.app;

import android.app.AlarmManager;
import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.content.res.Configuration;
import android.graphics.Color;
import android.os.Bundle;
import android.os.SystemClock;
import android.view.View;
import android.widget.RemoteViews;
import android.net.Uri;

import org.json.JSONArray;
import org.json.JSONObject;

import java.util.ArrayList;
import java.util.Calendar;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/** Widgety mhdGO: data připraví webová aplikace (odjezdy na ~30 h dopředu podle jízdního řádu),
 *  widget z nich každou minutu (když je telefon vzhůru) vybere, co ještě neodjelo. */
final class W {
    static final String PREFS = "mhdgo";
    static final int LINES = 0, STOPS = 1, TRIPS = 2;
    static final Class<?>[] CLS = {LinesWidget.class, StopsWidget.class, TripsWidget.class};

    private W() {}

    static void save(Context c, String json) {
        c.getSharedPreferences(PREFS, 0).edit().putString("widget", json).apply();
    }

    static JSONObject data(Context c) {
        String s = c.getSharedPreferences(PREFS, 0).getString("widget", null);
        if (s == null) return null;
        try { return new JSONObject(s); } catch (Exception e) { return null; }
    }

    /** překreslí všechny widgety a zajistí minutový tik (jen dokud nějaký widget existuje) */
    static void updateAll(Context c) {
        AppWidgetManager m = AppWidgetManager.getInstance(c);
        JSONObject d = data(c);
        int total = 0;
        for (int k = 0; k < CLS.length; k++) {
            int[] ids = m.getAppWidgetIds(new ComponentName(c, CLS[k]));
            total += ids.length;
            for (int id : ids) render(c, m, id, k, d);
        }
        tick(c, total > 0);
    }

    static void tick(Context c, boolean on) {
        AlarmManager am = (AlarmManager) c.getSystemService(Context.ALARM_SERVICE);
        Intent it = new Intent(c, TickReceiver.class).setAction("cz.mhdgo.TICK");
        PendingIntent pi = PendingIntent.getBroadcast(c, 1, it, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
        if (on) {
            /* ELAPSED_REALTIME (bez probouzení): když telefon spí, tik počká na rozsvícení – šetří baterii */
            long first = SystemClock.elapsedRealtime() + 60000 - System.currentTimeMillis() % 60000 + 500;
            am.setRepeating(AlarmManager.ELAPSED_REALTIME, first, 60000, pi);
        } else am.cancel(pi);
    }

    static PendingIntent open(Context c, String go, String id) {
        Intent it = new Intent(c, MainActivity.class)
                .setAction("cz.mhdgo.GO." + go + "." + (id == null ? "" : id))
                .putExtra("go", go).putExtra("id", id == null ? "" : id)
                .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TOP);
        return PendingIntent.getActivity(c, (go + id).hashCode(), it, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
    }

    /* ---------- texty ---------- */
    static String hm(long t) {
        Calendar k = Calendar.getInstance(); k.setTimeInMillis(t);
        int m = k.get(Calendar.MINUTE);
        return k.get(Calendar.HOUR_OF_DAY) + ":" + (m < 10 ? "0" : "") + m;
    }

    static String until(long t, long now) {
        long m = (long) Math.floor((t - now) / 60000.0);
        if (m <= 0) return "teď";
        if (m < 60) return m + " min";
        return hm(t);
    }

    static int color(String s, int def) {
        try { return s != null && s.startsWith("#") ? Color.parseColor(s) : def; } catch (Exception e) { return def; }
    }

    static void badge(RemoteViews r, JSONObject b) {
        String n = b.optString("n", "?");
        r.setTextViewText(R.id.badge_tx, n);
        int bg = color(b.optString("bg"), 0xFF3A3A3A);
        r.setInt(R.id.badge_bg, "setColorFilter", bg);
        r.setTextColor(R.id.badge_tx, color(b.optString("fg"), 0xFFFFFFFF));
    }

    /** velikost widgetu v dp: [šířka, výška] */
    static int[] size(Context c, AppWidgetManager m, int id) {
        Bundle o = m.getAppWidgetOptions(id);
        boolean land = c.getResources().getConfiguration().orientation == Configuration.ORIENTATION_LANDSCAPE;
        int w = o == null ? 0 : o.getInt(land ? AppWidgetManager.OPTION_APPWIDGET_MAX_WIDTH : AppWidgetManager.OPTION_APPWIDGET_MIN_WIDTH, 0);
        int h = o == null ? 0 : o.getInt(land ? AppWidgetManager.OPTION_APPWIDGET_MIN_HEIGHT : AppWidgetManager.OPTION_APPWIDGET_MAX_HEIGHT, 0);
        return new int[]{w <= 0 ? 250 : w, h <= 0 ? 110 : h};
    }

    static final String[] TITLES = {"Oblíbené linky", "Odjezdy z okolí", "Oblíbené trasy"}, GOS = {"linky", "okoli", "trasy"};

    /* ---------- vykreslení ----------
       velký widget: posouvatelný seznam (RemoteViewsService), při výšce jednoho řádku bez záhlaví;
       úzký (1×1, 1×2): jen nejbližší odjezd – linka, za kolik minut, směr */
    static void render(Context c, AppWidgetManager m, int id, int kind, JSONObject d) {
        int[] sz = size(c, m, id);
        long now = System.currentTimeMillis();
        if (sz[0] < 150) { m.updateAppWidget(id, tiny(c, kind, d, now)); return; }
        RemoteViews root = new RemoteViews(c.getPackageName(), R.layout.widget_root);
        root.setTextViewText(R.id.w_title, TITLES[kind]);
        root.setViewVisibility(R.id.w_headrow, sz[1] < 100 ? View.GONE : View.VISIBLE);
        root.setOnClickPendingIntent(R.id.w_root, open(c, GOS[kind], null));
        Intent svc = new Intent(c, WService.class).putExtra(AppWidgetManager.EXTRA_APPWIDGET_ID, id).putExtra("kind", kind);
        svc.setData(Uri.parse("mhdgo://widget/" + id + "/" + kind));
        root.setRemoteAdapter(R.id.list, svc);
        root.setEmptyView(R.id.list, R.id.w_empty);
        root.setTextViewText(R.id.w_empty, emptyText(kind, d, now));
        Intent tpl = new Intent(c, MainActivity.class).setAction("cz.mhdgo.GO.widget").addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TOP);
        root.setPendingIntentTemplate(R.id.list, PendingIntent.getActivity(c, 100 + kind, tpl,
                PendingIntent.FLAG_UPDATE_CURRENT | (android.os.Build.VERSION.SDK_INT >= 31 ? PendingIntent.FLAG_MUTABLE : 0)));
        m.updateAppWidget(id, root);
        m.notifyAppWidgetViewDataChanged(id, R.id.list);
    }

    static String emptyText(int kind, JSONObject d, long now) {
        if (d == null) return "Otevřete mhdGO – widget se naplní odjezdy.";
        JSONArray a = d.optJSONArray(kind == LINES ? "lines" : kind == STOPS ? "stops" : "trips");
        return a == null || a.length() == 0
                ? (kind == LINES ? "Přidejte si v mhdGO oblíbenou linku (Oblíbené → Přidat linku)."
                   : kind == STOPS ? "Povolte v mhdGO polohu – ukážou se nejbližší zastávky."
                   : "Uložte si v mhdGO Domů, Práci nebo spojení (hvězdička u výsledků).")
                : "Otevřete mhdGO pro obnovení odjezdů.";
    }

    /** položky seznamu (řádky a nadpisy zastávek) */
    static List<RemoteViews> items(Context c, int kind, JSONObject d, long now, int widthDp) {
        List<RemoteViews> out = new ArrayList<>();
        if (d == null) return out;
        try {
            if (kind == LINES) lines(c, out, d.optJSONArray("lines"), now);
            else if (kind == STOPS) stops(c, out, d.optJSONArray("stops"), now, widthDp);
            else trips(c, out, d.optJSONArray("trips"), now);
        } catch (Exception ignored) {}
        return out;
    }

    static Intent fill(String go, String id) { return new Intent().putExtra("go", go).putExtra("id", id == null ? "" : id); }

    /** 1×1: jen to nejbližší */
    static RemoteViews tiny(Context c, int kind, JSONObject d, long now) {
        RemoteViews r = new RemoteViews(c.getPackageName(), R.layout.widget_tiny);
        r.setOnClickPendingIntent(R.id.w_root, open(c, GOS[kind], null));
        JSONObject b = null; String min = "–", sub = kind == LINES ? "Oblíbené linky" : kind == STOPS ? "Z okolí" : "Trasy";
        try {
            if (d != null) {
                if (kind == TRIPS) {
                    JSONArray a = d.optJSONArray("trips");
                    for (int i = 0; a != null && i < a.length() && b == null && "–".equals(min); i++) {
                        JSONObject t = a.getJSONObject(i); JSONArray cs = t.optJSONArray("conns");
                        for (int j = 0; cs != null && j < cs.length(); j++) {
                            JSONObject q = cs.getJSONObject(j); if (q.optLong("board") < now - 30000) continue;
                            JSONArray ls = q.optJSONArray("lines"); b = ls != null && ls.length() > 0 ? ls.getJSONObject(0) : null;
                            min = until(q.optLong("board"), now); sub = t.optString("name"); break;
                        }
                    }
                } else {
                    JSONArray a = d.optJSONArray(kind == LINES ? "lines" : "stops");
                    long best = Long.MAX_VALUE;
                    for (int i = 0; a != null && i < a.length(); i++) {
                        JSONObject L = a.getJSONObject(i);
                        JSONArray groups = kind == LINES ? L.optJSONArray("rows") : new JSONArray().put(L);
                        for (int k = 0; groups != null && k < groups.length(); k++) {
                            JSONArray ds = groups.getJSONObject(k).optJSONArray("deps");
                            for (int j = 0; ds != null && j < ds.length(); j++) {
                                JSONObject q = ds.getJSONObject(j); long t = q.optLong("t");
                                if (t < now - 30000) continue;
                                if (t < best) { best = t; b = kind == LINES ? L : q; min = until(t, now); sub = q.optString("h"); }
                                break;
                            }
                        }
                        if (kind == STOPS && b != null) break;   /* nejbližší zastávka */
                    }
                }
            }
        } catch (Exception ignored) {}
        if (b != null) badge(r, b); else r.setViewVisibility(R.id.badge, View.GONE);
        r.setTextViewText(R.id.min, min);
        r.setTextViewText(R.id.sub, sub);
        return r;
    }

    static RemoteViews row(Context c, JSONObject b, String head, String sub, String min, String next) {
        RemoteViews r = new RemoteViews(c.getPackageName(), R.layout.w_row);
        if (b != null) badge(r, b); else r.setViewVisibility(R.id.badge, View.GONE);
        r.setTextViewText(R.id.head, head);
        r.setTextViewText(R.id.sub, sub == null ? "" : sub);
        r.setViewVisibility(R.id.sub, sub == null || sub.isEmpty() ? View.GONE : View.VISIBLE);
        r.setTextViewText(R.id.min, min == null ? "" : min);
        r.setTextViewText(R.id.next, next == null ? "" : next);
        r.setViewVisibility(R.id.next, next == null || next.isEmpty() ? View.GONE : View.VISIBLE);
        return r;
    }

    /** oblíbené linky: řádek na každý směr – nejbližší odjezd a další (oba v minutách, po hodině čas) */
    static void lines(Context c, List<RemoteViews> out, JSONArray a, long now) throws Exception {
        if (a == null) return;
        for (int i = 0; i < a.length(); i++) {
            JSONObject L = a.getJSONObject(i);
            JSONArray rs = L.optJSONArray("rows");
            if (rs == null) continue;
            for (int k = 0; k < rs.length(); k++) {
                JSONObject r = rs.getJSONObject(k);
                JSONArray ds = r.optJSONArray("deps");
                JSONObject x = null, y = null;
                for (int j = 0; ds != null && j < ds.length(); j++) {
                    JSONObject q = ds.getJSONObject(j);
                    if (q.optLong("t") < now - 30000) continue;
                    if (x == null) x = q; else { y = q; break; }
                }
                if (x == null) continue;
                RemoteViews v = row(c, L, "→ " + x.optString("h"), "ze zastávky " + r.optString("stop"), until(x.optLong("t"), now), y != null ? until(y.optLong("t"), now) : "");
                v.setOnClickFillInIntent(R.id.row, fill("linky", null));
                out.add(v);
            }
        }
    }

    static final int[][] CHIP = {
        {R.id.c1, R.id.c1b, R.id.c1t, R.id.c1m}, {R.id.c2, R.id.c2b, R.id.c2t, R.id.c2m}, {R.id.c3, R.id.c3b, R.id.c3t, R.id.c3m}, {R.id.c4, R.id.c4b, R.id.c4t, R.id.c4m},
        {R.id.c5, R.id.c5b, R.id.c5t, R.id.c5m}, {R.id.c6, R.id.c6b, R.id.c6t, R.id.c6m}, {R.id.c7, R.id.c7b, R.id.c7t, R.id.c7m}, {R.id.c8, R.id.c8b, R.id.c8t, R.id.c8m}};

    static String fmtDist(int d) { return d < 1000 ? d + " m" : String.format(java.util.Locale.US, "%.1f km", d / 1000.0).replace('.', ','); }

    /** nejbližší zastávky: karta jako v aplikaci – špendlík, název, nejbližší odjezdy (linka + minuty), vpravo pěšky */
    static void stops(Context c, List<RemoteViews> out, JSONArray a, long now, int widthDp) throws Exception {
        if (a == null) return;
        /* kolik štítků se vejde na řádek: šířka widgetu bez okrajů, ikony a sloupce s chůzí; nejvýš 4 odjezdy jako v aplikaci */
        int per = Math.max(1, Math.min(4, (widthDp - 150) / 74)), max = Math.min(4, per * 2);
        for (int i = 0; i < a.length(); i++) {
            JSONObject s = a.getJSONObject(i);
            JSONArray ds = s.optJSONArray("deps");
            List<JSONObject> l = new ArrayList<>();
            for (int j = 0; ds != null && j < ds.length() && l.size() < max; j++) {
                JSONObject q = ds.getJSONObject(j); long t = q.optLong("t");
                if (t < now - 30000 || t > now + 75 * 60000L) continue;
                l.add(q);
            }
            RemoteViews v = new RemoteViews(c.getPackageName(), R.layout.w_stop);
            v.setTextViewText(R.id.sname, s.optString("name"));
            for (int k = 0; k < CHIP.length; k++) {
                int slot = k < 4 ? k : k - 4, row = k < 4 ? 0 : 1, idx = row * per + slot;
                boolean on = slot < per && idx < l.size();
                v.setViewVisibility(CHIP[k][0], on ? View.VISIBLE : View.GONE);
                if (!on) continue;
                JSONObject q = l.get(idx);
                v.setTextViewText(CHIP[k][2], q.optString("n", "?"));
                v.setInt(CHIP[k][1], "setColorFilter", color(q.optString("bg"), 0xFF3A3A3A));
                v.setTextColor(CHIP[k][2], color(q.optString("fg"), 0xFFFFFFFF));
                v.setTextViewText(CHIP[k][3], until(q.optLong("t"), now));
            }
            v.setViewVisibility(R.id.chB, l.size() > per ? View.VISIBLE : View.GONE);
            v.setViewVisibility(R.id.chA, l.isEmpty() ? View.GONE : View.VISIBLE);
            v.setViewVisibility(R.id.snone, l.isEmpty() ? View.VISIBLE : View.GONE);
            int dist = s.optInt("dist", -1);
            if (dist >= 0) {
                v.setTextViewText(R.id.wmin, Math.max(1, (int) Math.ceil(dist * 1.3 / 66)) + " min");
                v.setTextViewText(R.id.wdist, fmtDist(dist));
            } else v.setViewVisibility(R.id.swalk, View.GONE);
            v.setOnClickFillInIntent(R.id.srow, fill("okoli", null));
            out.add(v);
        }
    }

    /** oblíbené trasy: nejbližší spojení (odjezd, odkud, linky, příjezd); klepnutí otevře hledání */
    static void trips(Context c, List<RemoteViews> out, JSONArray a, long now) throws Exception {
        if (a == null) return;
        for (int i = 0; i < a.length(); i++) {
            JSONObject t = a.getJSONObject(i);
            JSONArray cs = t.optJSONArray("conns");
            JSONObject x = null, y = null;
            for (int j = 0; cs != null && j < cs.length(); j++) {
                JSONObject q = cs.getJSONObject(j);
                if (q.optLong("board") < now - 30000) continue;
                if (x == null) x = q; else { y = q; break; }
            }
            RemoteViews v;
            if (x != null) {
                JSONArray ls = x.optJSONArray("lines");
                StringBuilder lt = new StringBuilder();
                for (int k = 0; ls != null && k < ls.length(); k++) { if (k > 0) lt.append(" → "); lt.append(ls.getJSONObject(k).optString("n")); }
                JSONObject b0 = ls != null && ls.length() > 0 ? ls.getJSONObject(0) : null;
                String sub = hm(x.optLong("board")) + " z " + x.optString("from") + (ls != null && ls.length() > 1 ? " · " + lt : "") + " · příjezd " + hm(x.optLong("arr"));
                v = row(c, b0, t.optString("name"), sub, until(x.optLong("board"), now), y != null ? until(y.optLong("board"), now) : "");
            } else {
                v = row(c, null, t.optString("name"), "klepněte pro nejbližší spojení", "", "");
            }
            v.setOnClickFillInIntent(R.id.row, fill(t.optString("go", "trasy"), t.optString("id", "")));
            out.add(v);
        }
    }
}
