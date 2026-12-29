package cz.mhdgo.app;

import android.content.Context;

import androidx.annotation.NonNull;
import androidx.work.Worker;
import androidx.work.WorkerParameters;

/** WorkManager: pojistka, kdyby telefon budíky aplikace zahodil. Stáhne zpoždění, obnoví budíky a dožene upozornění. */
public class GuardWorker extends Worker {
    public GuardWorker(@NonNull Context c, @NonNull WorkerParameters p) { super(c, p); }

    @NonNull @Override public Result doWork() {
        Context c = getApplicationContext(); long now = System.currentTimeMillis();
        java.util.List<Trip> soon = new java.util.ArrayList<>();
        for (Trip t : Trips.all(c)) if (t.points().get(0) - now < 30 * 60000L) soon.add(t);
        Trips.refresh(c, soon);
        Trips.restore(c);
        if (!Alerts.exactOk(c)) for (Trip t : soon) Trips.tick(c, t.id, Trips.EARLY_MIN);
        return Result.success();
    }
}
