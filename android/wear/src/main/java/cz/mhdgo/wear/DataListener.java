package cz.mhdgo.wear;

import com.google.android.gms.wearable.DataEvent;
import com.google.android.gms.wearable.DataEventBuffer;
import com.google.android.gms.wearable.WearableListenerService;

/** telefon poslal nová data → uložit (aplikace v hodinkách si je při dalším překreslení přečte) */
public class DataListener extends WearableListenerService {
    @Override public void onDataChanged(DataEventBuffer events) {
        for (DataEvent e : events) {
            if (e.getType() != DataEvent.TYPE_CHANGED || !Store.PATH.equals(e.getDataItem().getUri().getPath())) continue;
            try { String s = Store.read(this, e.getDataItem()); if (s != null) Store.save(this, s); } catch (Exception ignored) {}
        }
        sendBroadcast(new android.content.Intent("cz.mhdgo.wear.DATA").setPackage(getPackageName()));
    }
}
