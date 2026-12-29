package cz.mhdgo.app;

import android.app.AlarmManager;
import android.app.Notification;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.os.Build;

import androidx.work.ExistingPeriodicWorkPolicy;
import androidx.work.ExistingWorkPolicy;
import androidx.work.OneTimeWorkRequest;
import androidx.work.PeriodicWorkRequest;
import androidx.work.WorkManager;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.Collections;
import java.util.HashSet;
import java.util.List;
import java.util.Set;
import java.util.concurrent.TimeUnit;

/** upozornění na spojení. Několik cest, které se navzájem jistí a všechny volají tick():
 *   1. AlarmManager: probuzení přesně v čase upozornění (AlertReceiver),
 *   2. TripService (služba v popředí): od prvního upozornění do příjezdu obnovuje text a zpoždění,
 *   3. WorkManager (GuardWorker): každých 15 min obnoví ztracené budíky a dožene, co nezaznělo,
 *   4. Firebase (Push): zpráva ze serveru probudí telefon a přinese živé zpoždění.
 *  Co už zaznělo, je uložené, takže se nic neohlásí dvakrát. */
final class Trips {
    static final long EARLY_FGS = 90 * 60000L;   /* bez přesných budíků: služba hlídá čas už takhle dlouho předem */
    static final int EARLY_MIN = 10;             /* bez přesných budíků: o tolik minut smí systém budík opozdit */
    static final String TRIP = "cz.mhdgo.TRIP.", MUTE = "cz.mhdgo.MUTE", CANCEL = "cz.mhdgo.CANCEL";
    static long shift = 0;                       /* posun hodin jen pro testy */
    static int rang = 0;                         /* kolikrát oznámení zaznělo (pro testy) */
    static long now() { return System.currentTimeMillis() + shift; }
    private Trips() {}

    static SharedPreferences sp(Context c) { return c.getSharedPreferences("mhdgo-trips", 0); }
    private static Set<String> strings(Context c, String k) { return new HashSet<>(sp(c).getStringSet(k, new HashSet<>())); }
    static boolean known(Context c, String id) { return sp(c).contains("t:" + id); }
    static int nid(String id) { return ("mhdgo-" + id).hashCode(); }
    private static NotificationManager nm(Context c) { return (NotificationManager) c.getSystemService(Context.NOTIFICATION_SERVICE); }

    static Trip get(Context c, String id) {
        try { Trip t = new Trip(id, new JSONObject(sp(c).getString("t:" + id, "{}"))); return t.valid() ? t : null; } catch (Exception e) { return null; }
    }
    /** všechna upozornění podle času odjezdu */
    static List<Trip> all(Context c) {
        List<Trip> l = new ArrayList<>();
        for (String id : strings(c, "ids")) { Trip t = get(c, id); if (t != null) l.add(t); }
        Collections.sort(l, (a, b) -> Long.compare(a.start(), b.start()));
        return l;
    }

    /* ---------- nastavení ---------- */
    static synchronized void set(Context c, String id, String json) {
        try {
            JSONObject o = new JSONObject(json);
            Trip old = get(c, id), t = new Trip(id, o);
            if (!t.valid()) return;
            Alerts.forget(c, id);                 /* stejné upozornění z doby před aktualizací */
            JSONArray dl = new JSONArray();        /* zpoždění, které aplikace zrovna nezná, nemaže to známé ze serveru */
            for (int i = 0; i < t.legs.length(); i++) { Integer d = t.delay(i); if (d == null && old != null && i < old.legs.length()) d = old.delay(i); dl.put(d == null ? JSONObject.NULL : d); }
            o.put("dl", dl);
            Set<String> ids = strings(c, "ids"); ids.add(id);
            SharedPreferences.Editor e = sp(c).edit().putStringSet("ids", ids).putString("t:" + id, o.toString());
            if (old != null) unschedule(c, old);
            if (old != null && old.lead != t.lead) { Set<String> f = strings(c, "f:" + id); f.remove("lead"); f.remove("j0"); e.putStringSet("f:" + id, f); }
            e.apply();
            schedule(c, new Trip(id, o));
            tick(c, id, 0);                       /* zapnuto později než předstih: ohlásit hned */
            guard(c);
            ensure(c);
        } catch (Exception ignored) {}
    }

    static synchronized void remove(Context c, String id) {
        Trip t = get(c, id);
        if (t != null) unschedule(c, t);
        Set<String> ids = strings(c, "ids"); ids.remove(id);
        sp(c).edit().putStringSet("ids", ids).remove("t:" + id).remove("f:" + id).remove("m:" + id).remove("s:" + id).apply();
        try { WorkManager.getInstance(c).cancelUniqueWork("mhdgo-" + id); } catch (Throwable ignored) {}
        guard(c);
    }
    static void cancel(Context c, String id) {
        remove(c, id);
        nm(c).cancel(nid(id));
        if (TripService.running) TripService.poke(c);
    }
    /** zrušeno tlačítkem v oznámení: web si to při otevření vyzvedne (dropped) */
    static synchronized void cancelByUser(Context c, String id) {
        Set<String> x = strings(c, "dropped"); x.add(id);
        sp(c).edit().putStringSet("dropped", x).apply();
        cancel(c, id);
    }
    static synchronized String dropped(Context c) {
        Set<String> x = strings(c, "dropped");
        if (!x.isEmpty()) sp(c).edit().remove("dropped").apply();
        return new JSONArray(x).toString();
    }
    static void mute(Context c, String id) { sp(c).edit().putBoolean("m:" + id, true).apply(); }
    static boolean muted(Context c, String id) { return sp(c).getBoolean("m:" + id, false); }

    /** nové zpoždění ze serveru (null = beze změny) */
    static synchronized void delays(Context c, String id, JSONArray dl) {
        Trip t = get(c, id);
        if (t == null || dl == null) return;
        try {
            JSONArray n = new JSONArray(); boolean ch = false;
            for (int i = 0; i < t.legs.length(); i++) {
                Integer a = t.delay(i), b = i < dl.length() && !dl.isNull(i) ? Integer.valueOf((int) Math.round(dl.getDouble(i))) : a;
                n.put(b == null ? JSONObject.NULL : b);
                if (b != null && !b.equals(a)) ch = true;
            }
            if (!ch) return;
            unschedule(c, t);
            t.o.put("dl", n);
            sp(c).edit().putString("t:" + id, t.o.toString()).apply();
            schedule(c, new Trip(id, t.o));
        } catch (Exception ignored) {}
    }

    /* ---------- 1. AlarmManager ---------- */
    private static PendingIntent alarm(Context c, String id, int i, int flag) {
        Intent it = new Intent(c, AlertReceiver.class).setAction(TRIP + id + "." + i).putExtra("trip", id);
        return PendingIntent.getBroadcast(c, 0, it, flag | PendingIntent.FLAG_IMMUTABLE);
    }
    private static void unschedule(Context c, Trip t) {
        AlarmManager am = (AlarmManager) c.getSystemService(Context.ALARM_SERVICE);
        for (int i = 0; i < t.points().size(); i++) { PendingIntent pi = alarm(c, t.id, i, PendingIntent.FLAG_NO_CREATE); if (pi != null) { am.cancel(pi); pi.cancel(); } }
    }
    static void schedule(Context c, Trip t) {
        AlarmManager am = (AlarmManager) c.getSystemService(Context.ALARM_SERVICE);
        long now = now(); boolean exact = Alerts.exactOk(c);
        List<Long> p = t.points();
        for (int i = 0; i < p.size(); i++) {
            long at = p.get(i) - (!exact && i == 0 ? EARLY_MIN * 60000L : 0);
            if (at <= now) { if (p.get(i) <= now) continue; at = now + 1000; }
            PendingIntent pi = alarm(c, t.id, i, PendingIntent.FLAG_UPDATE_CURRENT);
            try {
                if (exact) am.setExactAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, at, pi);
                else am.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, at, pi);
            } catch (SecurityException e) { am.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, at, pi); }
        }
        /* pojistka přes WorkManager u prvního upozornění */
        long wait = p.get(0) - now;
        if (wait > 0) try {
            WorkManager.getInstance(c).enqueueUniqueWork("mhdgo-" + t.id, ExistingWorkPolicy.REPLACE,
                    new OneTimeWorkRequest.Builder(GuardWorker.class).setInitialDelay(wait, TimeUnit.MILLISECONDS).build());
        } catch (Throwable ignored) {}
    }

    /* ---------- 3. WorkManager ---------- */
    static void guard(Context c) {
        try {
            WorkManager w = WorkManager.getInstance(c);
            if (strings(c, "ids").isEmpty()) w.cancelUniqueWork("mhdgo-guard");
            else w.enqueueUniquePeriodicWork("mhdgo-guard", ExistingPeriodicWorkPolicy.KEEP, new PeriodicWorkRequest.Builder(GuardWorker.class, 15, TimeUnit.MINUTES).build());
        } catch (Throwable ignored) {}
    }

    /** po restartu, aktualizaci, změně času nebo oprávnění a z WorkManageru: všechno znovu naplánovat a dohnat */
    static void restore(Context c) {
        for (Trip t : all(c)) {
            if (t.end() <= now()) { remove(c, t.id); continue; }
            synchronized (Trips.class) { unschedule(c, t); schedule(c, t); }
            tick(c, t.id, 0);
        }
        ensure(c);
    }

    /* ---------- 2. služba v popředí ---------- */
    static List<Trip> inWindow(Context c, long now) {
        long early = Alerts.exactOk(c) ? 0 : EARLY_FGS;
        List<Trip> l = new ArrayList<>();
        for (Trip t : all(c)) if (now >= t.points().get(0) - early && now < t.end()) l.add(t);
        return l;
    }
    /** spustí službu, když je co hlídat (z pozadí to systém dovolí jen po přesném budíku nebo zprávě FCM) */
    static void ensure(Context c) {
        if (TripService.running) { TripService.poke(c); return; }
        if (inWindow(c, now()).isEmpty()) return;
        Intent i = new Intent(c, TripService.class);
        try { if (Build.VERSION.SDK_INT >= 26) c.startForegroundService(i); else c.startService(i); } catch (Exception ignored) {}
    }

    /* ---------- NotificationManager ---------- */
    /** ukáže nebo obnoví oznámení podle toho, co platí právě teď; early viz Trip.due */
    static synchronized Notification tick(Context c, String id, int early) {
        Trip t = get(c, id); long now = now();
        if (t == null) return null;
        if (now >= t.end()) { remove(c, id); nm(c).cancel(nid(id)); return null; }
        Set<String> f = strings(c, "f:" + id);
        Trip.State s = t.state(now);
        String k = t.due(s, f, early);
        boolean loud = k != null;
        if (loud) {
            rang++;
            f.add(k);
            if ("lead".equals(k) && s.min <= 1) f.add("j0");
            sp(c).edit().putStringSet("f:" + id, f).remove("m:" + id).apply();
        }
        /* služba bez přesných budíků běží už před prvním upozorněním; mimo ni se do té doby nic neukazuje */
        if (!loud && f.isEmpty() && s.phase.equals("odjezd") && s.min > t.lead && !TripService.running) return null;
        boolean started = !f.isEmpty();
        if (loud || !muted(c, id)) try { nm(c).notify(nid(id), build(c, t, s, loud, started, now)); } catch (SecurityException ignored) {}
        return build(c, t, s, false, started, now);   /* pro startForeground vždy tichá podoba, ať nezazvoní dvakrát */
    }
    static Notification build(Context c, Trip t, Trip.State s, boolean loud, boolean started, long now) {
        boolean live = TripService.running;       /* text se každou minutu obnovuje, jinak radši pevný čas */
        long until = live ? t.end() : s.phase.equals("cil") ? now + 3 * 60000L : s.when + 90000L;
        Notification.Builder b = Alerts.builder(c, live ? s.title : s.fixed, s.body, loud || started, s.when, until);
        b.setOnlyAlertOnce(!loud);                 /* tichá obnova zůstává ve stejném kanálu a neutne zvuk předchozího upozornění */
        b.addAction(new Notification.Action.Builder(null, t.label("Vypnout upozornění"), act(c, CANCEL, t.id)).build());
        b.setDeleteIntent(act(c, MUTE, t.id));
        if (Build.VERSION.SDK_INT >= 31) b.setForegroundServiceBehavior(Notification.FOREGROUND_SERVICE_IMMEDIATE);
        return b.build();
    }
    private static PendingIntent act(Context c, String a, String id) {
        return PendingIntent.getBroadcast(c, 0, new Intent(c, AlertReceiver.class).setAction(a + "." + id).putExtra("id", id), PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
    }

    /* ---------- živé zpoždění ze serveru (i bez Firebase); volat mimo hlavní vlákno ---------- */
    static void refresh(Context c, List<Trip> l) {
        long now = now();
        for (Trip t : l) {
            String srv = t.o.optString("srv");
            if (!srv.startsWith("https://") || now - sp(c).getLong("s:" + t.id, 0) < 90000) continue;   /* právě přišlo přes FCM */
            HttpURLConnection h = null;
            try {
                h = (HttpURLConnection) new URL(srv + "push/zpozdeni").openConnection();
                h.setConnectTimeout(8000); h.setReadTimeout(12000); h.setRequestMethod("POST"); h.setDoOutput(true);
                h.setRequestProperty("content-type", "application/json");
                h.getOutputStream().write(new JSONObject().put("legs", t.legs).put("dl", t.dl).toString().getBytes(StandardCharsets.UTF_8));
                if (h.getResponseCode() != 200) continue;
                ByteArrayOutputStream o = new ByteArrayOutputStream(); byte[] buf = new byte[2048]; int n;
                try (InputStream in = h.getInputStream()) { while ((n = in.read(buf)) > 0 && o.size() < 20000) o.write(buf, 0, n); }
                delays(c, t.id, new JSONObject(o.toString("UTF-8")).optJSONArray("dl"));
            } catch (Exception ignored) {} finally { if (h != null) h.disconnect(); }
        }
    }
}
