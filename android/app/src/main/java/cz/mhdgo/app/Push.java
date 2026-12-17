package cz.mhdgo.app;

import android.content.Context;

import com.google.firebase.FirebaseApp;
import com.google.firebase.FirebaseOptions;
import com.google.firebase.messaging.FirebaseMessaging;
import com.google.firebase.messaging.FirebaseMessagingService;
import com.google.firebase.messaging.RemoteMessage;

import java.util.Map;

/** upozornění ze serveru přes Firebase Cloud Messaging: server (worker mhdgo-linka) každou minutu pošle
 *  aktuální text oznámení se živým zpožděním („za 4 min odjezd, zpoždění 2 min“). Každá zpráva nese čas,
 *  kdy má oznámení samo zmizet – když další zprávy nepřijdou, nezůstane viset. Zprávy k upozornění,
 *  které uživatel v aplikaci zrušil, se zahodí. Bez google-services.json v sestavení je FCM vypnuté. */
public class Push extends FirebaseMessagingService {
    private static boolean on = false;

    static void init(Context c) {
        if (BuildConfig.FCM_APP.isEmpty() || BuildConfig.FCM_SENDER.isEmpty()) return;
        try {
            if (FirebaseApp.getApps(c).isEmpty()) {
                FirebaseApp.initializeApp(c, new FirebaseOptions.Builder()
                        .setApplicationId(BuildConfig.FCM_APP).setApiKey(BuildConfig.FCM_KEY)
                        .setProjectId(BuildConfig.FCM_PROJECT).setGcmSenderId(BuildConfig.FCM_SENDER).build());
            }
            on = true;
            FirebaseMessaging.getInstance().getToken().addOnSuccessListener(t -> save(c, t));
        } catch (Throwable ignored) { on = false; }
    }

    private static void save(Context c, String t) { if (t != null) c.getSharedPreferences("mhdgo-alerts", 0).edit().putString("fcm", t).apply(); }

    /** token zařízení pro server ("" = FCM není k dispozici) */
    static String token(Context c) { return on ? c.getSharedPreferences("mhdgo-alerts", 0).getString("fcm", "") : ""; }

    @Override public void onNewToken(String t) { save(this, t); }

    @Override public void onMessageReceived(RemoteMessage m) {
        Map<String, String> d = m.getData();
        String tag = d.get("tag");
        if (tag == null) return;
        String id = tag.startsWith("mhdgo-") ? tag.substring(6) : tag;
        if (!"test".equals(id) && !Alerts.known(this, id)) return;
        long until = 0;
        try { until = Long.parseLong(d.containsKey("until") ? d.get("until") : "0"); } catch (Exception ignored) {}
        Alerts.show(this, id, d.get("title"), d.get("body"), "1".equals(d.get("loud")), 0, until);
    }
}
