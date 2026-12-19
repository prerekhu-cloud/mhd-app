package cz.mhdgo.app;

import android.appwidget.AppWidgetManager;
import android.content.Context;
import android.content.Intent;
import android.widget.RemoteViews;
import android.widget.RemoteViewsService;

import java.util.ArrayList;
import java.util.List;

/** posouvatelný seznam ve widgetu: řádky se počítají z dat od webové aplikace (odjeté spoje vynechá) */
public class WService extends RemoteViewsService {
    @Override public RemoteViewsFactory onGetViewFactory(Intent i) { return new F(getApplicationContext(), i.getIntExtra("kind", 0), i.getIntExtra(AppWidgetManager.EXTRA_APPWIDGET_ID, 0)); }

    static final class F implements RemoteViewsFactory {
        private final Context c; private final int kind, id; private List<RemoteViews> rows = new ArrayList<>();
        F(Context c, int kind, int id) { this.c = c; this.kind = kind; this.id = id; }
        @Override public void onCreate() {}
        @Override public void onDataSetChanged() { rows = W.items(c, kind, W.data(c), System.currentTimeMillis(), W.size(c, AppWidgetManager.getInstance(c), id)[0]); }
        @Override public void onDestroy() { rows.clear(); }
        @Override public int getCount() { return rows.size(); }
        @Override public RemoteViews getViewAt(int p) { return p < rows.size() ? rows.get(p) : null; }
        @Override public RemoteViews getLoadingView() { return null; }
        @Override public int getViewTypeCount() { return 3; }
        @Override public long getItemId(int p) { return p; }
        @Override public boolean hasStableIds() { return false; }
    }
}
