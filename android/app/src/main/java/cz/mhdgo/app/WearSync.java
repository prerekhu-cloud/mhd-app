package cz.mhdgo.app;

import android.content.Context;

import com.google.android.gms.wearable.Asset;
import com.google.android.gms.wearable.PutDataMapRequest;
import com.google.android.gms.wearable.Wearable;

import java.io.ByteArrayOutputStream;
import java.nio.charset.StandardCharsets;
import java.util.zip.GZIPOutputStream;

/** předání dat do aplikace mhdGO v hodinkách (Wear OS Data Layer): oblíbené linky a trasy a nejbližší zastávky
 *  s odjezdy na ~30 h a aktuálním zpožděním. Hodinky si je uloží, takže fungují i bez spojení (offline).
 *  Bez služeb Google Play (nebo bez spárovaných hodinek) se tiše nic nestane. */
final class WearSync {
    private WearSync() {}
    private static long last = 0; private static int lastHash = 0;

    static void send(Context c, String json) {
        if (json == null) return;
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
