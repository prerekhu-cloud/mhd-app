package cz.mhdgo.wear;

import android.content.Context;
import android.net.Uri;

import com.google.android.gms.tasks.Tasks;
import com.google.android.gms.wearable.Asset;
import com.google.android.gms.wearable.DataClient;
import com.google.android.gms.wearable.DataItem;
import com.google.android.gms.wearable.DataItemBuffer;
import com.google.android.gms.wearable.DataMapItem;
import com.google.android.gms.wearable.Wearable;

import org.json.JSONObject;

import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.util.zip.GZIPInputStream;

/** data od telefonu (oblíbené linky, trasy, nejbližší zastávky s odjezdy na ~30 h a zpožděním) uložená v hodinkách
 *  – fungují i bez spojení s telefonem (offline), jen bez nových zpoždění */
final class Store {
    static final String PATH = "/mhdgo/data";
    private Store() {}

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
