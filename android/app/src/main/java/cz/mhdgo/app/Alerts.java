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

/** upozornění na spojení: web předá časy oznámení, aplikace je naplánuje v systému
 *  (přijdou i při zavřené aplikaci; WebView neumí web push) */
final class Alerts {
    static final String CH_LOUD = "odjezdy", CH_QUIET = "prubeh";
    private Alerts() {}

    private static SharedPreferences sp(Context c) { return c.getSharedPreferences("mhdgo-alerts", 0); }

    static void set(Context c, String id, String json) {
        cancel(c, id);
        SharedPreferences.Editor e = sp(c).edit();
        Set<String> ids = new HashSet<>(sp(c).getStringSet("ids", new HashSet<>()));
        ids.add(id);
        e.putStringSet("ids", ids).putString("a:" + id, json).apply();
        schedule(c, id, json);
    }

    static void cancel(Context c, String id) {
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
        Set<String> ids = new HashSet<>(sp(c).getStringSet("ids", new HashSet<>()));
        ids.remove(id);
        sp(c).edit().putStringSet("ids", ids).remove("a:" + id).apply();
    }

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
                long at = o.optLong("at");
                if (at < now - 60000) continue;
                Intent it = intent(c, id, i).putExtra("id", id).putExtra("title", o.optString("title"))
                        .putExtra("body", o.optString("body")).putExtra("loud", o.optBoolean("loud", true));
                PendingIntent pi = PendingIntent.getBroadcast(c, 0, it, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
                boolean exact = Build.VERSION.SDK_INT < 31 || am.canScheduleExactAlarms();
                try {
                    if (exact) am.setExactAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, at, pi);
                    else am.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, at, pi);
                } catch (SecurityException se) {
                    am.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, at, pi);
                }
            }
        } catch (Exception ignored) {}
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
    static void show(Context c, String id, String title, String body, boolean loud) {
        channels(c);
        NotificationManager nm = (NotificationManager) c.getSystemService(Context.NOTIFICATION_SERVICE);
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
                .setWhen(System.currentTimeMillis())
                .setCategory(Notification.CATEGORY_REMINDER);
        if (Build.VERSION.SDK_INT < 26) { nb.setPriority(loud ? Notification.PRIORITY_HIGH : Notification.PRIORITY_LOW); if (loud) nb.setDefaults(Notification.DEFAULT_ALL); }
        try { nm.notify(("mhdgo-" + id).hashCode(), nb.build()); } catch (SecurityException ignored) {}
    }
}
