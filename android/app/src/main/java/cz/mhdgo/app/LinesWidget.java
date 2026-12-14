package cz.mhdgo.app;

import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.Context;
import android.os.Bundle;

public class LinesWidget extends AppWidgetProvider {
    @Override public void onUpdate(Context c, AppWidgetManager m, int[] ids) { W.updateAll(c); }
    @Override public void onAppWidgetOptionsChanged(Context c, AppWidgetManager m, int id, Bundle o) { W.updateAll(c); }
    @Override public void onEnabled(Context c) { W.updateAll(c); }
    @Override public void onDisabled(Context c) { W.updateAll(c); }
}
