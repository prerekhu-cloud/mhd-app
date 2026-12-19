package cz.mhdgo.wear;

import com.google.android.gms.wearable.DataEvent;
import com.google.android.gms.wearable.DataEventBuffer;
import com.google.android.gms.wearable.WearableListenerService;

/** telefon poslal nová data → uložit (aplikace v hodinkách si je při dalším překreslení přečte) */
public class DataListener extends WearableListenerService {
    @Override public void onDataChanged(DataEventBuffer events) {
        for (DataEvent e : events) {
            if (e.getType() != DataEvent.TYPE_CHANGED) continue;
            String path = e.getDataItem().getUri().getPath();
            if (Store.PAIRED.equals(path)) { Store.onPaired(this, e.getDataItem()); continue; }
            if (!Store.PATH.equals(path) || !Store.paired(this)) continue;     /* data jen po připojení kódem */
            try { String s = Store.read(this, e.getDataItem()); if (s != null) Store.save(this, s); } catch (Exception ignored) {}
        }
        sendBroadcast(new android.content.Intent("cz.mhdgo.wear.DATA").setPackage(getPackageName()));
    }
}
