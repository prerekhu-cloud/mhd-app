package cz.mhdgo.app;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;

/** po restartu telefonu, aktualizaci aplikace nebo změně času: znovu naplánovat upozornění a tik widgetů */
public class BootReceiver extends BroadcastReceiver {
    @Override public void onReceive(Context c, Intent i) {
        Alerts.rescheduleAll(c);
        Trips.restore(c);
        W.updateAll(c);
    }
}
