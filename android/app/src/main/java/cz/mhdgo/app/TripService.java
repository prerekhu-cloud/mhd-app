package cz.mhdgo.app;

import android.app.Notification;
import android.app.Service;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.IntentFilter;
import android.content.pm.ServiceInfo;
import android.os.Build;
import android.os.Handler;
import android.os.IBinder;
import android.os.Looper;
import android.os.PowerManager;

import java.util.List;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

/** služba v popředí: jen od prvního upozornění do příjezdu. Každou minutu obnoví oznámení a stáhne živé zpoždění.
 *  S přesnými budíky telefon nedrží vzhůru (probudí ho budík, text se obnoví po rozsvícení);
 *  bez nich hlídá čas sama, proto drží procesor vzhůru. */
public class TripService extends Service {
    static volatile boolean running = false;
    private final Handler h = new Handler(Looper.getMainLooper());
    private final ExecutorService net = Executors.newSingleThreadExecutor();
    private PowerManager.WakeLock wl;
    private int shown = 0;
    private volatile boolean busy = false;
    private final Runnable loop = this::step;
    private final BroadcastReceiver screen = new BroadcastReceiver() { @Override public void onReceive(Context c, Intent i) { step(); } };

    static void poke(Context c) { try { c.startService(new Intent(c, TripService.class)); } catch (Exception ignored) {} }

    @Override public IBinder onBind(Intent i) { return null; }

    @Override public void onCreate() {
        super.onCreate();
        running = true;
        registerReceiver(screen, new IntentFilter(Intent.ACTION_SCREEN_ON));
    }

    @Override public int onStartCommand(Intent i, int flags, int id) { step(); return START_STICKY; }

    private void step() {
        h.removeCallbacks(loop);
        long now = Trips.now();
        for (Trip t : Trips.all(this)) if (t.end() <= now) Trips.tick(this, t.id, 0);   /* dojeté cesty uklidit hned */
        List<Trip> l = Trips.inWindow(this, now);
        if (l.isEmpty()) {
            if (shown == 0) front(1, Alerts.builder(this, getString(R.string.app_name), "", false, 0, 0).build());   /* systém startForeground vyžaduje vždy */
            stopFront(); stopSelf(); return;
        }
        for (int k = 0; k < l.size(); k++) {
            Trip t = l.get(k); int nid = Trips.nid(t.id);
            Notification n = Trips.tick(this, t.id, 0);
            if (k == 0 && n != null && nid != shown) front(nid, n);
        }
        if (shown == 0) front(1, Alerts.builder(this, getString(R.string.app_name), "", false, 0, 0).build());
        boolean hold = !Alerts.exactOk(this);
        if (hold && wl == null) {
            wl = ((PowerManager) getSystemService(POWER_SERVICE)).newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "mhdgo:cesta");
            wl.setReferenceCounted(false);
        }
        if (hold) wl.acquire(3 * 60000L); else if (wl != null && wl.isHeld()) wl.release();
        if (!busy) {
            busy = true;
            net.execute(() -> { try { Trips.refresh(this, l); } finally { busy = false; } h.post(() -> { if (running) for (Trip t : Trips.inWindow(this, Trips.now())) Trips.tick(this, t.id, 0); }); });
        }
        h.postDelayed(loop, 60000 - Trips.now() % 60000 + 500);
    }

    private void front(int nid, Notification n) {
        try {
            if (Build.VERSION.SDK_INT >= 34) startForeground(nid, n, ServiceInfo.FOREGROUND_SERVICE_TYPE_SPECIAL_USE); else startForeground(nid, n);
            shown = nid;
        } catch (Exception e) { stopSelf(); }
    }
    @SuppressWarnings("deprecation")
    private void stopFront() { stopForeground(true); shown = 0; }

    @Override public void onDestroy() {
        running = false;
        h.removeCallbacks(loop); net.shutdown();
        if (wl != null && wl.isHeld()) wl.release();
        try { unregisterReceiver(screen); } catch (Exception ignored) {}
        super.onDestroy();
    }
}
