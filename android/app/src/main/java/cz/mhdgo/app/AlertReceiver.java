package cz.mhdgo.app;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;

/** budík (AlarmManager) a tlačítka v oznámení */
public class AlertReceiver extends BroadcastReceiver {
    @Override public void onReceive(Context c, Intent i) {
        String a = i.getAction() == null ? "" : i.getAction(), id = i.getStringExtra("id"), trip = i.getStringExtra("trip");
        if (trip != null) {
            Trips.ensure(c);                      /* napřed služba (po přesném budíku ji systém dovolí spustit), pak oznámení */
            Trips.tick(c, trip, Alerts.exactOk(c) ? 0 : Trips.EARLY_MIN);
        } else if (a.startsWith(Trips.MUTE)) Trips.mute(c, id);
        else if (a.startsWith(Trips.CANCEL)) Trips.cancelByUser(c, id);
        else Alerts.show(c, id, i.getStringExtra("title"), i.getStringExtra("body"), i.getBooleanExtra("loud", true), i.getLongExtra("when", 0), i.getLongExtra("until", 0));
    }
}
