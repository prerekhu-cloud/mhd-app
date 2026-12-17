package cz.mhdgo.app;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;

public class AlertReceiver extends BroadcastReceiver {
    @Override public void onReceive(Context c, Intent i) {
        Alerts.show(c, i.getStringExtra("id"), i.getStringExtra("title"), i.getStringExtra("body"), i.getBooleanExtra("loud", true),
                i.getLongExtra("when", 0), i.getLongExtra("until", 0));
    }
}
