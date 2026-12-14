package cz.mhdgo.app;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;

/** minutový tik: překreslí widgety (odjeté spoje zmizí, „za X min“ se posune) */
public class TickReceiver extends BroadcastReceiver {
    @Override public void onReceive(Context c, Intent i) { W.updateAll(c); }
}
