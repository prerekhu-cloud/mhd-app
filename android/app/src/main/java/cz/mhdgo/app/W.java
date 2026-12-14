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

    /** kolik řádků (po 40 dp) se do widgetu vejde */
    static int rows(Context c, AppWidgetManager m, int id) {
        Bundle o = m.getAppWidgetOptions(id);
        boolean land = c.getResources().getConfiguration().orientation == Configuration.ORIENTATION_LANDSCAPE;
        int h = o == null ? 0 : o.getInt(land ? AppWidgetManager.OPTION_APPWIDGET_MIN_HEIGHT : AppWidgetManager.OPTION_APPWIDGET_MAX_HEIGHT, 0);
        if (h <= 0) h = 110;
        return Math.max(1, (h - 44) / 40);
    }

    /* ---------- vykreslení ---------- */
    static void render(Context c, AppWidgetManager m, int id, int kind, JSONObject d) {
        RemoteViews root = new RemoteViews(c.getPackageName(), R.layout.widget_root);
        root.removeAllViews(R.id.rows);
        String[] titles = {"Oblíbené linky", "Odjezdy z okolí", "Oblíbené trasy"};
        String[] gos = {"linky", "okoli", "trasy"};
        root.setTextViewText(R.id.w_title, titles[kind]);
        root.setOnClickPendingIntent(R.id.w_root, open(c, gos[kind], null));
        long now = System.currentTimeMillis();
        int budget = rows(c, m, id), used = 0;
        String empty = null;
        try {
            if (d == null) empty = "Otevřete mhdGO – widget se naplní odjezdy.";
            else {
                if (kind == LINES) used = lines(c, root, d.optJSONArray("lines"), now, budget);
                else if (kind == STOPS) used = stops(c, root, d.optJSONArray("stops"), now, budget);
                else used = trips(c, root, d.optJSONArray("trips"), now, budget);
                if (used == 0) {
                    JSONArray a = d.optJSONArray(kind == LINES ? "lines" : kind == STOPS ? "stops" : "trips");
                    empty = a == null || a.length() == 0
                            ? (kind == LINES ? "Přidejte si v mhdGO oblíbenou linku (Oblíbené → Přidat linku)."
                               : kind == STOPS ? "Povolte v mhdGO polohu – ukážou se nejbližší zastávky."
                               : "Uložte si v mhdGO Domů, Práci nebo spojení (hvězdička u výsledků).")
                            : "Otevřete mhdGO pro obnovení odjezdů.";
                }
                long at = d.optLong("at", 0);
                root.setTextViewText(R.id.w_time, at > 0 ? "jízdní řád · " + hm(at) : "");
            }
        } catch (Exception e) {
            empty = "Otevřete mhdGO pro obnovení odjezdů.";
        }
        root.setViewVisibility(R.id.w_empty, empty != null ? View.VISIBLE : View.GONE);
        if (empty != null) root.setTextViewText(R.id.w_empty, empty);
        m.updateAppWidget(id, root);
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

    /** oblíbené linky: řádek na každý směr – nejbližší odjezd (za kolik minut) a čas dalšího */
    static int lines(Context c, RemoteViews root, JSONArray a, long now, int budget) throws Exception {
        if (a == null) return 0;
        int n = 0;
        for (int i = 0; i < a.length() && n < budget; i++) {
            JSONObject L = a.getJSONObject(i);
            JSONArray rs = L.optJSONArray("rows");
            if (rs == null) continue;
            for (int k = 0; k < rs.length() && n < budget; k++) {
                JSONObject r = rs.getJSONObject(k);
                JSONArray ds = r.optJSONArray("deps");
                JSONObject x = null, y = null;
                for (int j = 0; ds != null && j < ds.length(); j++) {
                    JSONObject q = ds.getJSONObject(j);
                    if (q.optLong("t") < now - 30000) continue;
                    if (x == null) x = q; else { y = q; break; }
                }
                if (x == null) continue;
                RemoteViews v = row(c, L, "→ " + x.optString("h"), "ze zastávky " + r.optString("stop"), until(x.optLong("t"), now), y != null ? hm(y.optLong("t")) : "");
                v.setOnClickPendingIntent(R.id.row, open(c, "linky", null));
                root.addView(R.id.rows, v);
                n++;
            }
        }
        return n;
    }

    /** nejbližší zastávky: název zastávky a pod ním odjezdy po lince a směru (nejbližší + další) */
    static int stops(Context c, RemoteViews root, JSONArray a, long now, int budget) throws Exception {
        if (a == null || a.length() == 0) return 0;
        int ns = a.length(), n = 0, shown = 0;
        /* řádky rozdělit mezi zastávky (každá má nadpis), aspoň 2 odjezdy na zastávku */
        int per = Math.max(2, (budget - ns) / ns);
        for (int i = 0; i < ns && n < budget; i++) {
            JSONObject s = a.getJSONObject(i);
            JSONArray ds = s.optJSONArray("deps");
            Map<String, List<JSONObject>> g = new LinkedHashMap<>();
            for (int j = 0; ds != null && j < ds.length(); j++) {
                JSONObject q = ds.getJSONObject(j);
                if (q.optLong("t") < now - 30000) continue;
                String key = q.optString("n") + "|" + q.optString("h");
                List<JSONObject> l = g.get(key);
                if (l == null) { if (g.size() >= per) continue; l = new ArrayList<>(); g.put(key, l); }
                if (l.size() < 2) l.add(q);
            }
            if (g.isEmpty()) continue;
            if (n + 2 > budget && shown > 0) break;
            RemoteViews h = new RemoteViews(c.getPackageName(), R.layout.w_head);
            int dist = s.optInt("dist", -1);
            h.setTextViewText(R.id.h, s.optString("name") + (dist >= 0 ? "  ·  " + (dist < 1000 ? dist + " m" : String.format(java.util.Locale.US, "%.1f km", dist / 1000.0).replace('.', ',')) : ""));
            root.addView(R.id.rows, h);
            n++;
            for (List<JSONObject> l : g.values()) {
                if (n >= budget) break;
                JSONObject x = l.get(0), y = l.size() > 1 ? l.get(1) : null;
                RemoteViews v = row(c, x, x.optString("h"), null, until(x.optLong("t"), now), y != null ? hm(y.optLong("t")) : "");
                v.setOnClickPendingIntent(R.id.row, open(c, "okoli", null));
                root.addView(R.id.rows, v);
                n++;
            }
            shown++;
        }
        return shown == 0 ? 0 : n;
    }

    /** oblíbené trasy: nejbližší spojení (odjezd, odkud, linky, příjezd); klepnutí otevře hledání */
    static int trips(Context c, RemoteViews root, JSONArray a, long now, int budget) throws Exception {
        if (a == null) return 0;
        int n = 0;
        for (int i = 0; i < a.length() && n < budget; i++) {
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
                v = row(c, b0, t.optString("name"), sub, until(x.optLong("board"), now), y != null ? hm(y.optLong("board")) : "");
            } else {
                v = row(c, null, t.optString("name"), "klepněte pro nejbližší spojení", "", "");
            }
            v.setOnClickPendingIntent(R.id.row, open(c, t.optString("go", "trasy"), t.optString("id", "")));
            root.addView(R.id.rows, v);
            n++;
        }
        return n;
    }
}
