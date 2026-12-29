package cz.mhdgo.app;

import android.app.Application;

/** start aplikace: Firebase (když je v sestavení nastavené) a kanály oznámení */
public class App extends Application {
    @Override public void onCreate() {
        super.onCreate();
        Alerts.channels(this);
        Push.init(this);
        Trips.guard(this);
    }
}
