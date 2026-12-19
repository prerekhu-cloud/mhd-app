package cz.mhdgo.wear;

import android.content.Context;
import android.net.Uri;

import com.google.android.gms.tasks.Tasks;
import com.google.android.gms.wearable.Asset;
import com.google.android.gms.wearable.DataClient;
import com.google.android.gms.wearable.DataItem;
import com.google.android.gms.wearable.DataItemBuffer;
import com.google.android.gms.wearable.DataMapItem;
import com.google.android.gms.wearable.PutDataMapRequest;
import com.google.android.gms.wearable.Wearable;

import org.json.JSONObject;

import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.util.zip.GZIPInputStream;

/** data od telefonu (oblíbené linky, trasy, nejbližší zastávky s odjezdy na ~30 h a zpožděním) uložená v hodinkách
 *  – fungují i bez spojení s telefonem (offline), jen bez nových zpoždění */
final class Store {
    static final String PATH = "/mhdgo/data", PAIR = "/mhdgo/pair", PAIRED = "/mhdgo/paired";
    private Store() {}

    /* ---------- připojení k telefonu kódem ----------
       hodinky vymyslí 6místný kód (bez záměnných znaků) a zveřejní ho (PAIR); telefon po zadání kódu potvrdí (PAIRED).
       Dokud nejsou připojené, data z telefonu se nezobrazují ani neukládají. */
    static final String ABC = "23456789ABCDEFGHJKLMNPQRSTUVWXYZ";

    static String code(Context c) {
        android.content.SharedPreferences p = c.getSharedPreferences("mhdgo-wear", 0);
        String k = p.getString("code", null);
        if (k == null) {
            java.security.SecureRandom r = new java.security.SecureRandom(); StringBuilder b = new StringBuilder();
            for (int i = 0; i < 6; i++) b.append(ABC.charAt(r.nextInt(ABC.length())));
            k = b.toString(); p.edit().putString("code", k).apply();
        }
        return k;
    }

    static boolean paired(Context c) { return c.getSharedPreferences("mhdgo-wear", 0).getBoolean("paired", false); }

    static void setPaired(Context c, boolean on) {
        android.content.SharedPreferences.Editor e = c.getSharedPreferences("mhdgo-wear", 0).edit().putBoolean("paired", on);
        if (!on) e.remove("data").remove("code");       /* odpojeno: smazat data a příště nový kód */
        e.apply();
    }

    /** zveřejnit kód (telefon ho najde, až ho uživatel zadá) – volat mimo hlavní vlákno */
    static void publishCode(Context c) {
        try {
            PutDataMapRequest r = PutDataMapRequest.create(PAIR);
            r.getDataMap().putString("code", code(c)); r.getDataMap().putLong("at", System.currentTimeMillis());
            Tasks.await(Wearable.getDataClient(c).putDataItem(r.asPutDataRequest().setUrgent()));
        } catch (Exception ignored) {}
    }

    /** potvrzení z telefonu: stejný kód = připojeno, prázdný = telefon hodinky odpojil */
    static void onPaired(Context c, DataItem it) {
        String k = DataMapItem.fromDataItem(it).getDataMap().getString("code", "");
        if (!k.isEmpty() && k.equals(c.getSharedPreferences("mhdgo-wear", 0).getString("code", ""))) setPaired(c, true);
        else if (k.isEmpty() && paired(c)) setPaired(c, false);
    }

    static void save(Context c, String json) { c.getSharedPreferences("mhdgo-wear", 0).edit().putString("data", json).putLong("got", System.currentTimeMillis()).apply(); }

    static JSONObject load(Context c) {
        String s = c.getSharedPreferences("mhdgo-wear", 0).getString("data", null);
        try { return s == null ? null : new JSONObject(s); } catch (Exception e) { return null; }
    }

    /** obsah datové položky z telefonu (JSON zabalený gzipem jako Asset) – volat mimo hlavní vlákno */
    static String read(Context c, DataItem item) throws Exception {
        Asset a = DataMapItem.fromDataItem(item).getDataMap().getAsset("json");
        if (a == null) return null;
        DataClient.GetFdForAssetResponse r = Tasks.await(Wearable.getDataClient(c).getFdForAsset(a));
        try (InputStream in = new GZIPInputStream(r.getInputStream())) {
            ByteArrayOutputStream o = new ByteArrayOutputStream(); byte[] b = new byte[16384]; int n;
            while ((n = in.read(b)) > 0) o.write(b, 0, n);
            return o.toString("UTF-8");
        }
    }

    /** po spuštění: poslední data, která telefon zveřejnil (i když hodinky byly mezitím vypnuté) */
    static boolean pull(Context c) {
        try {
            /* potvrzení připojení, které přišlo, když aplikace neběžela */
            DataItemBuffer pb = Tasks.await(Wearable.getDataClient(c).getDataItems(Uri.parse("wear://*" + PAIRED)));
            try { for (DataItem it : pb) onPaired(c, it); } finally { pb.release(); }
            if (!paired(c)) { publishCode(c); return true; }
            DataItemBuffer buf = Tasks.await(Wearable.getDataClient(c).getDataItems(Uri.parse("wear://*" + PATH)));
            try {
                long best = 0; String json = null;
                for (DataItem it : buf) {
                    long at = DataMapItem.fromDataItem(it).getDataMap().getLong("at", 0);
                    if (at >= best) { String s = read(c, it); if (s != null) { best = at; json = s; } }
                }
                if (json != null) { save(c, json); return true; }
            } finally { buf.release(); }
        } catch (Exception ignored) {}
        return false;
    }
}
