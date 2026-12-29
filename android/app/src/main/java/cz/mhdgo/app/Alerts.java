package cz.mhdgo.app;

import android.app.AlarmManager;
import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.os.Build;

import org.json.JSONArray;
import org.json.JSONObject;

import java.util.HashSet;
import java.util.Set;

/** vzhled a kanály oznámení + starší způsob upozornění (hotové texty v daných časech): používá ho zkušební oznámení
 *  a starší verze webu. Upozornění na spojení řeší Trips. */
final class Alerts {
    static final String CH_LOUD = "odjezdy", CH_QUIET = "prubeh";
    private Alerts() {}

    private static SharedPreferences sp(Context c) { return c.getSharedPreferences("mhdgo-alerts", 0); }

    static void set(Context c, String id, String json) {
        unschedule(c, id);          /* přeplánování (např. změna zpoždění) – zobrazené oznámení zůstává */
        SharedPreferences.Editor e = sp(c).edit();
        Set<String> ids = new HashSet<>(sp(c).getStringSet("ids", new HashSet<>()));
        ids.add(id);
        e.putStringSet("ids", ids).putString("a:" + id, json).apply();
        schedule(c, id, json);
    }

    /** uživatel upozornění zrušil: budíky pryč, zobrazené oznámení taky */
    static void cancel(Context c, String id) {
        unschedule(c, id);
        try { ((NotificationManager) c.getSystemService(Context.NOTIFICATION_SERVICE)).cancel(("mhdgo-" + id).hashCode()); } catch (Exception ignored) {}
        Set<String> ids = new HashSet<>(sp(c).getStringSet("ids", new HashSet<>()));
        ids.remove(id);
        sp(c).edit().putStringSet("ids", ids).remove("a:" + id).remove("loud:" + id).apply();
    }

    /** smaže starší záznam bez zavření zobrazeného oznámení */
    static void forget(Context c, String id) {
        if (!known(c, id)) return;
        unschedule(c, id);
        Set<String> ids = new HashSet<>(sp(c).getStringSet("ids", new HashSet<>()));
        ids.remove(id);
        sp(c).edit().putStringSet("ids", ids).remove("a:" + id).remove("loud:" + id).apply();
    }

    private static void unschedule(Context c, String id) {
        String json = sp(c).getString("a:" + id, null);
        AlarmManager am = (AlarmManager) c.getSystemService(Context.ALARM_SERVICE);
        if (json != null) {
            try {
                JSONArray a = new JSONArray(json);
                for (int i = 0; i < a.length(); i++) {
                    PendingIntent pi = PendingIntent.getBroadcast(c, 0, intent(c, id, i), PendingIntent.FLAG_NO_CREATE | PendingIntent.FLAG_IMMUTABLE);
                    if (pi != null) { am.cancel(pi); pi.cancel(); }
                }
            } catch (Exception ignored) {}
        }
    }

    /** je upozornění v aplikaci zapnuté? (zprávy ze serveru ke zrušeným upozorněním se zahodí) */
    static boolean known(Context c, String id) { return sp(c).getStringSet("ids", new HashSet<>()).contains(id); }

    static void rescheduleAll(Context c) {
        for (String id : new HashSet<>(sp(c).getStringSet("ids", new HashSet<>()))) {
            String json = sp(c).getString("a:" + id, null);
            if (json != null) schedule(c, id, json);
        }
    }

    private static Intent intent(Context c, String id, int i) {
        return new Intent(c, AlertReceiver.class).setAction("cz.mhdgo.ALERT." + id + "." + i);
    }

    private static void schedule(Context c, String id, String json) {
        AlarmManager am = (AlarmManager) c.getSystemService(Context.ALARM_SERVICE);
        long now = System.currentTimeMillis();
        try {
            JSONArray a = new JSONArray(json);
            for (int i = 0; i < a.length(); i++) {
                JSONObject o = a.getJSONObject(i);
                long at = o.optLong("at"), until = o.optLong("until", 0);
                if (at < now - 60000 || (until > 0 && until < now)) continue;
                Intent it = intent(c, id, i).putExtra("id", id).putExtra("title", o.optString("title"))
                        .putExtra("body", o.optString("body")).putExtra("loud", o.optBoolean("loud", true))
                        .putExtra("when", o.optLong("when", 0)).putExtra("until", until);
                PendingIntent pi = PendingIntent.getBroadcast(c, 0, it, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
                boolean exact = exactOk(c);
                try {
                    if (exact) am.setExactAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, at, pi);
                    else am.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, at, pi);
                } catch (SecurityException se) {
                    am.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, at, pi);
                }
            }
        } catch (Exception ignored) {}
    }

    /** smí aplikace přesné budíky? (Android 12+; bez nich systém oznámení odkládá i o desítky minut) */
    static boolean exactOk(Context c) {
        if (Build.VERSION.SDK_INT < 31) return true;
        AlarmManager am = (AlarmManager) c.getSystemService(Context.ALARM_SERVICE);
        return am.canScheduleExactAlarms();
    }

    static void channels(Context c) {
        if (Build.VERSION.SDK_INT < 26) return;
        NotificationManager nm = c.getSystemService(NotificationManager.class);
        NotificationChannel a = new NotificationChannel(CH_LOUD, "Odjezdy a výstupy", NotificationManager.IMPORTANCE_HIGH);
        a.setDescription("Upozornění před odjezdem spoje a před výstupem");
        NotificationChannel b = new NotificationChannel(CH_QUIET, "Průběh cesty", NotificationManager.IMPORTANCE_LOW);
        nm.createNotificationChannel(a);
        nm.createNotificationChannel(b);
    }

    @SuppressWarnings("deprecation")
    static void show(Context c, String id, String title, String body, boolean loud) { show(c, id, title, body, loud, 0, 0); }

    /** when = čas odjezdu / výstupu (odpočet v oznámení), until = kdy oznámení samo zmizí */
    static void show(Context c, String id, String title, String body, boolean loud, long when, long until) {
        long now = System.currentTimeMillis();
        if (until > 0 && until < now) return;          /* spoj už odjel */
        /* budík z aplikace a zpráva ze serveru můžou přijít skoro zároveň – zvuk jen jednou */
        if (loud && id != null) {
            long last = sp(c).getLong("loud:" + id, 0);
            if (now - last < 70000) loud = false; else sp(c).edit().putLong("loud:" + id, now).apply();
        }
        NotificationManager nm = (NotificationManager) c.getSystemService(Context.NOTIFICATION_SERVICE);
        try { nm.notify(("mhdgo-" + id).hashCode(), builder(c, title, body, loud, when, until).build()); } catch (SecurityException ignored) {}
    }

    @SuppressWarnings("deprecation")
    static Notification.Builder builder(Context c, String title, String body, boolean loud, long when, long until) {
        long now = System.currentTimeMillis();
        channels(c);
        Intent open = new Intent(c, MainActivity.class).setAction("cz.mhdgo.GO.alerts").putExtra("go", "upozorneni")
                .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TOP);
        PendingIntent pi = PendingIntent.getActivity(c, 7, open, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
        String b = body == null ? "" : body;
        String first = b.contains("\n") ? b.substring(0, b.indexOf('\n')) : b;
        Notification.Builder nb = Build.VERSION.SDK_INT >= 26 ? new Notification.Builder(c, loud ? CH_LOUD : CH_QUIET) : new Notification.Builder(c);
        nb.setSmallIcon(R.drawable.ic_notif)
                .setContentTitle(title)
                .setContentText(first)
                .setStyle(new Notification.BigTextStyle().bigText(b))
                .setContentIntent(pi)
                .setAutoCancel(true)
                .setShowWhen(true)
                .setWhen(when > now ? when : now)
                .setCategory(Notification.CATEGORY_REMINDER);
        if (when > now + 15000 && Build.VERSION.SDK_INT >= 24) nb.setUsesChronometer(true).setChronometerCountDown(true);
        if (until > now && Build.VERSION.SDK_INT >= 26) nb.setTimeoutAfter(until - now);
        if (Build.VERSION.SDK_INT < 26) { nb.setPriority(loud ? Notification.PRIORITY_HIGH : Notification.PRIORITY_LOW); if (loud) nb.setDefaults(Notification.DEFAULT_ALL); }
        return nb;
    }

    /** jsou oznámení povolená? (oprávnění i kanál odjezdů) */
    static boolean allowed(Context c) {
        NotificationManager nm = (NotificationManager) c.getSystemService(Context.NOTIFICATION_SERVICE);
        if (Build.VERSION.SDK_INT >= 24 && !nm.areNotificationsEnabled()) return false;
        if (Build.VERSION.SDK_INT < 26) return true;
        NotificationChannel ch = nm.getNotificationChannel(CH_LOUD);
        return ch == null || ch.getImportance() != NotificationManager.IMPORTANCE_NONE;
    }
}
