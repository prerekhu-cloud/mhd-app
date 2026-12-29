package cz.mhdgo.app;

import static org.junit.Assert.*;
import static org.robolectric.Shadows.shadowOf;

import android.app.AlarmManager;
import android.app.Application;
import android.app.Notification;
import android.app.NotificationManager;
import android.content.Context;
import android.content.Intent;

import androidx.work.WorkManager;
import androidx.work.testing.WorkManagerTestInitHelper;

import org.json.JSONArray;
import org.json.JSONObject;
import org.junit.*;
import org.junit.runner.RunWith;
import org.robolectric.Robolectric;
import org.robolectric.RobolectricTestRunner;
import org.robolectric.RuntimeEnvironment;
import org.robolectric.android.controller.ServiceController;
import org.robolectric.annotation.Config;
import org.robolectric.shadows.ShadowAlarmManager;
import org.robolectric.shadows.ShadowSystemClock;

import java.io.InputStream;
import java.time.Duration;
import java.util.*;

@RunWith(RobolectricTestRunner.class)
@Config(sdk = 34, application = Application.class)
public class TripsTest {
    static final long M = 60000;
    Context c; NotificationManager nm; AlarmManager am; long t0;
    ServiceController<TripService> svc;

    @Before public void init() {
        c = RuntimeEnvironment.getApplication();
        nm = c.getSystemService(NotificationManager.class); am = c.getSystemService(AlarmManager.class);
        WorkManagerTestInitHelper.initializeTestWorkManager(c);
        ShadowAlarmManager.setCanScheduleExactAlarms(true);
        t0 = System.currentTimeMillis() / M * M + M;
        ShadowSystemClock.advanceBy(Duration.ofMillis(t0 - System.currentTimeMillis()));
        TripService.running = false;
    }
    @After public void done() { if (svc != null) svc.destroy(); svc = null; }

    String trip(int dep, int arr, int lead, boolean exit, Integer dl) throws Exception {
        return new JSONObject().put("lead", lead).put("exit", exit).put("dl", new JSONArray().put(dl == null ? JSONObject.NULL : dl))
                .put("legs", new JSONArray().put(new JSONObject().put("kind", "Bus").put("line", "201").put("from", "A").put("to", "B").put("dep", t0 + dep * M).put("arr", t0 + arr * M))).toString();
    }
    Notification n(String id) { return shadowOf(nm).getNotification(Trips.nid(id)); }
    String title(String id) { Notification n = n(id); return n == null ? null : n.extras.getString("android.title"); }
    void go(double min) { ShadowSystemClock.advanceBy(Duration.ofMillis((long) (min * M))); }
    TreeSet<Long> alarms() { TreeSet<Long> s = new TreeSet<>(); for (ShadowAlarmManager.ScheduledAlarm a : shadowOf(am).getScheduledAlarms()) s.add((a.triggerAtTime - t0) / M); return s; }
    void fire(String id, int i) { new AlertReceiver().onReceive(c, new Intent(c, AlertReceiver.class).setAction(Trips.TRIP + id + "." + i).putExtra("trip", id)); }
    boolean started() { Intent i = shadowOf((Application) c).getNextStartedService(); return i != null && i.getComponent().getClassName().endsWith("TripService"); }
    boolean loud(String id) { return (n(id).flags & Notification.FLAG_ONLY_ALERT_ONCE) == 0; }

    @Test public void textyJakoNaServeru() throws Exception {
        String s; try (InputStream in = getClass().getResourceAsStream("/texty.json")) { s = new String(in.readAllBytes(), "UTF-8"); }
        JSONObject j = new JSONObject(s); JSONArray o = j.getJSONArray("out");
        for (int i = 0; i < o.length(); i++) {
            JSONObject x = o.getJSONObject(i); Trip.State st = new Trip("x", j.getJSONArray("C").getJSONObject(x.getInt("c"))).state(x.getLong("n"));
            assertEquals("" + x, x.getString("phase"), st.phase); assertEquals(x.getString("title"), st.title); assertEquals(x.getLong("m"), st.min);
            if (!x.isNull("body")) assertEquals(x.getString("body"), st.body);
        }
        assertTrue(o.length() > 300);
    }
    @Test public void presneBudiky() throws Exception {
        Trips.set(c, "a", trip(60, 80, 10, true, null));
        assertEquals(new TreeSet<>(Arrays.asList(50L, 59L, 78L, 80L)), alarms());
        assertNull(n("a")); assertFalse(started());
        go(50); fire("a", 0);
        assertTrue(started()); assertTrue(loud("a")); assertTrue(title("a"), title("a").startsWith("Odjezd "));
        assertEquals(Alerts.CH_LOUD, n("a").getChannelId());
    }
    @Test public void zpozdenyBudikNezahodi() throws Exception {
        Trips.set(c, "a", trip(60, 80, 10, false, null));
        go(62); fire("a", 0);
        assertNotNull(n("a")); assertTrue(title("a").startsWith("Výstup"));
    }
    @Test public void zapnutoPozdejiNezPredstih() throws Exception {
        Trips.set(c, "a", trip(6, 30, 10, false, null));
        assertNotNull(n("a")); assertTrue(loud("a")); assertTrue(started());
        Trips.set(c, "a", trip(6, 30, 10, false, 2));      /* nové zpoždění: obnova, ale už ne hlasitě */
        assertFalse(loud("a")); assertTrue(title("a").contains("zpoždění 2 min"));
    }
    @Test public void sluzbaObnovujeKazdouMinutuAZvoniJednou() throws Exception {
        Trips.set(c, "a", trip(6, 20, 10, true, 0));
        svc = Robolectric.buildService(TripService.class).create().startCommand(0, 1);
        assertEquals("za 6 min odjezd včas", title("a"));
        assertEquals(Trips.nid("a"), shadowOf(svc.get()).getLastForegroundNotificationId());
        assertFalse((shadowOf(svc.get()).getLastForegroundNotification().flags & Notification.FLAG_ONLY_ALERT_ONCE) == 0);
        int hlas = 0; List<String> t = new ArrayList<>();
        for (int i = 1; i <= 20; i++) { shadowOf(android.os.Looper.getMainLooper()).idleFor(Duration.ofMinutes(1)); t.add(title("a")); if (n("a") != null && loud("a")) hlas++; }
        assertTrue("" + t, t.contains("za 3 min odjezd včas")); assertTrue("" + t, t.contains("za 2 min příjezd včas")); assertTrue("" + t, t.contains("příjezd do cíle"));
        assertTrue("hlasitě " + hlas, hlas >= 2 && hlas <= 6);
        assertEquals("[cil, j0, lead, v0]", new TreeSet<>(Trips.sp(c).getStringSet("f:a", new HashSet<>())).toString());
        for (int i = 0; i < 5; i++) shadowOf(android.os.Looper.getMainLooper()).idleFor(Duration.ofMinutes(1));
        assertFalse(Trips.known(c, "a")); assertNull(n("a")); assertTrue(shadowOf(svc.get()).isStoppedBySelf());
    }
    @Test public void bezPresnychBudiku() throws Exception {
        ShadowAlarmManager.setCanScheduleExactAlarms(false);
        Trips.set(c, "a", trip(200, 230, 10, false, null));
        assertEquals(Long.valueOf(180), alarms().first()); assertFalse(started());   /* o 10 min dřív, daleko: služba neběží */
        go(180); fire("a", 0);
        assertNotNull("radši dřív než pozdě", n("a")); assertTrue(loud("a"));
        Trips.set(c, "b", trip(180 + 60, 180 + 90, 10, false, null));
        assertNull(n("b"));
        svc = Robolectric.buildService(TripService.class).create().startCommand(0, 1);
        assertEquals("za 60 min odjezd", title("b")); assertEquals(Alerts.CH_QUIET, n("b").getChannelId());   /* služba hlídá čas sama, tiše */
        assertTrue(org.robolectric.shadows.ShadowPowerManager.getLatestWakeLock().isHeld());
        shadowOf(android.os.Looper.getMainLooper()).idleFor(Duration.ofMinutes(50));
        assertEquals("za 10 min odjezd", title("b")); assertEquals(Alerts.CH_LOUD, n("b").getChannelId());
        assertTrue(Trips.sp(c).getStringSet("f:b", new HashSet<>()).contains("lead"));
    }
    @Test public void zpozdeniPosuneBudiky() throws Exception {
        Trips.set(c, "a", trip(60, 80, 10, false, null));
        Trips.delays(c, "a", new JSONArray("[7]"));
        assertEquals(new TreeSet<>(Arrays.asList(57L, 66L, 87L)), alarms());
        Trips.set(c, "a", trip(60, 80, 10, false, null));  /* aplikace zpoždění nezná: nemazat */
        assertEquals(Long.valueOf(57), alarms().first());
    }
    @Test public void restartAZtraceneBudiky() throws Exception {
        Trips.set(c, "a", trip(60, 80, 10, false, null));
        for (ShadowAlarmManager.ScheduledAlarm a : new ArrayList<>(shadowOf(am).getScheduledAlarms())) if (a.operation != null) am.cancel(a.operation);
        assertTrue(alarms().isEmpty());
        new BootReceiver().onReceive(c, new Intent(Intent.ACTION_BOOT_COMPLETED));
        assertEquals(Long.valueOf(50), alarms().first());
        go(52); Trips.restore(c);                          /* budík se ztratil: WorkManager dožene */
        assertNotNull(n("a")); assertTrue(loud("a"));
    }
    @Test public void vypnutiAZahozeni() throws Exception {
        Trips.set(c, "a", trip(6, 30, 10, false, null));
        Trips.mute(c, "a"); nm.cancel(Trips.nid("a")); go(2); Trips.tick(c, "a", 0);
        assertNull("smazané se tiše nevrací", n("a"));
        go(3); Trips.tick(c, "a", 0); assertNotNull("minutu před odjezdem ano", n("a"));
        new AlertReceiver().onReceive(c, new Intent(Trips.CANCEL + ".a").putExtra("id", "a"));
        assertNull(n("a")); assertFalse(Trips.known(c, "a")); assertTrue(alarms().isEmpty());
        assertEquals("[\"a\"]", Trips.dropped(c)); assertEquals("[]", Trips.dropped(c));
    }
    @Test public void workManagerHlida() throws Exception {
        Trips.set(c, "a", trip(60, 80, 10, false, null));
        WorkManager w = WorkManager.getInstance(c);
        assertEquals(1, w.getWorkInfosForUniqueWork("mhdgo-guard").get().size());
        assertEquals("ENQUEUED", w.getWorkInfosForUniqueWork("mhdgo-a").get().get(0).getState().name());
        Trips.cancel(c, "a");
        assertEquals("CANCELLED", w.getWorkInfosForUniqueWork("mhdgo-guard").get().get(0).getState().name());
    }
}
