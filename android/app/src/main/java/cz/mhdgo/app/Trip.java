package cz.mhdgo.app;

import org.json.JSONArray;
import org.json.JSONObject;

import java.text.SimpleDateFormat;
import java.util.ArrayList;
import java.util.Date;
import java.util.List;
import java.util.Locale;
import java.util.Set;
import java.util.TimeZone;

/** jedno upozornění na spojení: z jízd, předstihu a zpoždění spočítá, co má být právě teď v oznámení
 *  (stejné texty jako web/src/alerts.js a worker). Bez závislosti na Androidu, aby šlo testovat. */
final class Trip {
    static final int KEEP_MIN = 3;               /* kolik minut po příjezdu oznámení zůstane */
    final String id;
    final JSONObject o;
    final JSONArray legs, dl;
    final int lead;
    final boolean exit;

    Trip(String id, JSONObject o) {
        this.id = id; this.o = o;
        legs = o.optJSONArray("legs") == null ? new JSONArray() : o.optJSONArray("legs");
        dl = o.optJSONArray("dl") == null ? new JSONArray() : o.optJSONArray("dl");
        lead = o.optInt("lead", 10);
        exit = o.optBoolean("exit", false);
    }

    static final class State {
        String phase, title, fixed, body;       /* title = „za 8 min odjezd“, fixed = „Odjezd 9:20“ (nezestárne, když text nikdo neobnovuje) */
        int leg; long min, when;
    }

    boolean valid() { return legs.length() > 0; }
    JSONObject leg(int i) { return legs.optJSONObject(i); }
    Integer delay(int i) { return dl.isNull(i) ? null : (int) Math.round(dl.optDouble(i, 0)); }
    private long pos(int i) { Integer d = delay(i); return d == null ? 0 : Math.max(0, d); }
    private static long minOf(long ms) { return Math.floorDiv(ms, 60000L); }
    long depM(int i) { return minOf(leg(i).optLong("dep")) + pos(i); }
    long arrM(int i) { return minOf(leg(i).optLong("arr")) + pos(i); }
    private boolean cont(int i) { return leg(i).optInt("cont", 0) == 1; }
    long start() { return depM(0) * 60000L; }
    long end() { return (arrM(legs.length() - 1) + KEEP_MIN) * 60000L; }

    private String tx(String k, Object... a) {
        JSONObject t = o.optJSONObject("tx");
        String s = t == null ? k : t.optString(k, k);
        for (int i = 0; i < a.length; i++) s = s.replace("{" + i + "}", String.valueOf(a[i]));
        return s;
    }
    String label(String k) { return tx(k); }
    private String kind(String k) { return k.isEmpty() ? "" : tx(k); }
    private String za(long m, String ph, String x) { return tx((m <= 0 ? "teď " : "za {0} min ") + ph, m, x); }
    private String stav(Integer d) { return d == null ? "" : d <= 0 ? tx("včas") : tx("zpoždění {0} min", d); }
    private static String hm(long ms, String tz) {
        SimpleDateFormat f = new SimpleDateFormat("H:mm", Locale.ROOT);
        f.setTimeZone(TimeZone.getTimeZone(tz == null || tz.isEmpty() ? "Europe/Prague" : tz));
        return f.format(new Date(ms));
    }
    private String tm(JSONObject g, String k, long d) { return hm(g.optLong(k), g.optString("tz")) + (d > 0 ? " (+" + d + ")" : ""); }
    private String line(JSONObject g, long d) { return tm(g, "dep", d) + " " + g.optString("from") + " → " + tm(g, "arr", d) + " " + g.optString("to"); }
    private String nextLab(JSONObject g, JSONObject n) {
        String k = n.optString("kind"), v = kind(k);
        return (!k.equals(g.optString("kind")) ? (v.equals(k) ? v.toLowerCase(Locale.ROOT) : v) + " " : "") + n.optString("line");
    }
    private String trip(int i) {
        JSONObject g = leg(i), n = i + 1 < legs.length() ? leg(i + 1) : null;
        return kind(g.optString("kind")) + " " + g.optString("line") + "\n" + line(g, pos(i))
                + (n == null ? "" : "\n" + tx("pak {0}", nextLab(g, n)) + "\n" + line(n, pos(i + 1)));
    }
    private State mk(String phase, int i, long m, long whenM, String title, String fixed, String body) {
        State s = new State(); s.phase = phase; s.leg = i; s.min = m; s.when = whenM * 60000L;
        String st = "cil".equals(phase) ? "" : stav(delay(i));
        s.title = title + (st.isEmpty() ? "" : " " + st);
        s.fixed = fixed + (st.isEmpty() ? "" : " · " + st);
        s.body = body; return s;
    }

    State state(long now) {
        long n = minOf(now); int c = legs.length(); boolean multi = c > 1;
        for (int i = 0; i < c; i++) {
            JSONObject g = leg(i); long dep = depM(i), arr = arrM(i), d = pos(i);
            String at = hm(dep * 60000L, g.optString("tz")), to = hm(arr * 60000L, g.optString("tz"));
            if (n <= dep && !cont(i))
                return mk(i > 0 ? "prestup-odjezd" : "odjezd", i, dep - n, dep, za(dep - n, "odjezd", ""), tx(i > 0 ? "Přestup – odjezd {0}" : "Odjezd {0}", at),
                        multi ? trip(i) : kind(g.optString("kind")) + " " + g.optString("line") + "\n" + tm(g, "dep", d) + " " + g.optString("from") + "\n" + tm(g, "arr", d) + " " + g.optString("to"));
            if (n < arr) {
                JSONObject x = i + 1 < c ? leg(i + 1) : null; long m = arr - n;
                String t = x == null ? za(m, "příjezd", "") : cont(i + 1) ? za(m, "pokračuje jako {1}", nextLab(g, x)) : za(m, "přestup", "");
                return mk(x == null ? "jizda" : "jizda-prestup", i, m, arr, t, tx(x == null ? "Výstup {0}" : "Přestup {0}", to), multi ? trip(i) : "→ " + tm(g, "arr", d) + " " + g.optString("to"));
            }
        }
        JSONObject g = leg(c - 1);
        String t = tx("příjezd do cíle");
        return mk("cil", c - 1, 0, arrM(c - 1), t, t, g.optString("to"));
    }

    /** klíč hlasitého upozornění, které má teď zaznít (null = jen tichá obnova); done = co už zaznělo.
     *  early = o kolik minut dřív smí zaznít první upozornění (bez přesných budíků radši dřív než pozdě) */
    String due(State s, Set<String> done, int early) {
        if ("odjezd".equals(s.phase)) {
            if (s.min <= lead + early && !done.contains("lead")) return "lead";
            if (s.min <= 1 && lead > 2 && !done.contains("j0")) return "j0";
        } else if ("prestup-odjezd".equals(s.phase)) {
            if (s.min <= 1 && !done.contains("j" + s.leg)) return "j" + s.leg;
        } else if (s.phase.startsWith("jizda")) {
            if (exit && s.min <= 2 && !done.contains("v" + s.leg)) return "v" + s.leg;
        } else if (exit && !done.contains("cil")) return "cil";
        return null;
    }

    /** okamžiky (ms), kdy se má telefon probudit */
    List<Long> points() {
        List<Long> p = new ArrayList<>();
        int c = legs.length();
        add(p, depM(0) - lead);
        for (int i = 0; i < c; i++) {
            if (!cont(i) && (i > 0 || lead > 2)) add(p, depM(i) - 1);
            if (exit) add(p, arrM(i) - 2);
        }
        add(p, arrM(c - 1));
        return p;
    }
    private static void add(List<Long> p, long m) { long t = m * 60000L; if (!p.contains(t)) p.add(t); }
}
