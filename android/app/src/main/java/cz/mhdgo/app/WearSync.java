package cz.mhdgo.app;

import android.content.Context;
import android.net.Uri;

import com.google.android.gms.tasks.Tasks;
import com.google.android.gms.wearable.DataItem;
import com.google.android.gms.wearable.DataItemBuffer;
import com.google.android.gms.wearable.DataMap;
import com.google.android.gms.wearable.DataMapItem;

import com.google.android.gms.wearable.Asset;
import com.google.android.gms.wearable.PutDataMapRequest;
import com.google.android.gms.wearable.Wearable;

import java.io.ByteArrayOutputStream;
import java.nio.charset.StandardCharsets;
import java.util.zip.GZIPOutputStream;

/** předání dat do aplikace mhdGO v hodinkách (Wear OS Data Layer): oblíbené linky a trasy a nejbližší zastávky
 *  s odjezdy na ~30 h a aktuálním zpožděním. Hodinky si je uloží, takže fungují i bez spojení (offline).
 *  Data se posílají jen do hodinek připojených kódem: hodinky ukážou 6místný kód (/mhdgo/pair), uživatel ho zadá
 *  v telefonu (Nastavení → Připojit zařízení) a telefon potvrdí (/mhdgo/paired).
 *  Bez služeb Google Play (nebo bez spárovaných hodinek) se tiše nic nestane. */
final class WearSync {
    private WearSync() {}
    private static long last = 0; private static int lastHash = 0;

    static final String PREFS = "mhdgo-wear";

    static String paired(Context c) { return c.getSharedPreferences(PREFS, 0).getString("code", ""); }

    static String norm(String s) { return s == null ? "" : s.toUpperCase(java.util.Locale.ROOT).replaceAll("[^A-Z0-9]", ""); }

    /** připojit hodinky podle kódu z jejich displeje; vrací "" (hotovo) nebo důvod. Volat mimo hlavní vlákno. */
    static String pair(Context c, String code) {
        String want = norm(code);
        if (want.length() < 4) return "Zadejte kód z hodinek.";
        try {
            DataItemBuffer buf = Tasks.await(Wearable.getDataClient(c.getApplicationContext()).getDataItems(Uri.parse("wear://*/mhdgo/pair")));
            boolean any = false; String node = null;
            try {
                for (DataItem it : buf) {
                    any = true;
                    String k = norm(DataMapItem.fromDataItem(it).getDataMap().getString("code", ""));
                    if (k.equals(want)) { node = it.getUri().getHost(); break; }
                }
            } finally { buf.release(); }
            if (node == null) return any ? "Kód nesouhlasí – zkontrolujte ho na hodinkách." : "Hodinky nenalezeny – otevřete na nich mhdGO a zkontrolujte, že jsou spárované s telefonem.";
            c.getSharedPreferences(PREFS, 0).edit().putString("code", want).putString("node", node).apply();
            PutDataMapRequest r = PutDataMapRequest.create("/mhdgo/paired");
            r.getDataMap().putString("code", want); r.getDataMap().putLong("at", System.currentTimeMillis());
            Tasks.await(Wearable.getDataClient(c.getApplicationContext()).putDataItem(r.asPutDataRequest().setUrgent()));
            last = 0; lastHash = 0;
            String json = c.getSharedPreferences(W.PREFS, 0).getString("widget", null);
            if (json != null) send(c, json);
            return "";
        } catch (Throwable e) {
            return "Hodinky teď nejdou připojit (chybí služby Google Play nebo spojení s hodinkami).";
        }
    }

    static void unpair(Context c) {
        c.getSharedPreferences(PREFS, 0).edit().clear().apply();
        try {
            PutDataMapRequest r = PutDataMapRequest.create("/mhdgo/paired");
            r.getDataMap().putString("code", ""); r.getDataMap().putLong("at", System.currentTimeMillis());
            Wearable.getDataClient(c.getApplicationContext()).putDataItem(r.asPutDataRequest().setUrgent());
        } catch (Throwable ignored) {}
    }

    static void send(Context c, String json) {
        if (json == null || paired(c).isEmpty()) return;      /* jen do hodinek připojených kódem */
        long now = System.currentTimeMillis(); int h = json.hashCode();
        if (h == lastHash && now - last < 120000) return;
        last = now; lastHash = h;
        try {
            ByteArrayOutputStream o = new ByteArrayOutputStream();
            try (GZIPOutputStream z = new GZIPOutputStream(o)) { z.write(json.getBytes(StandardCharsets.UTF_8)); }
            PutDataMapRequest r = PutDataMapRequest.create("/mhdgo/data");
            r.getDataMap().putAsset("json", Asset.createFromBytes(o.toByteArray()));
            r.getDataMap().putLong("at", now);
            Wearable.getDataClient(c.getApplicationContext()).putDataItem(r.asPutDataRequest().setUrgent());
        } catch (Throwable ignored) {}
    }
}
