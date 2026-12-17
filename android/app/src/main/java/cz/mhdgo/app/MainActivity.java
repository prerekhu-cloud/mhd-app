package cz.mhdgo.app;

import android.Manifest;
import android.annotation.SuppressLint;
import android.app.Activity;
import android.content.ActivityNotFoundException;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.webkit.GeolocationPermissions;
import android.webkit.JavascriptInterface;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;

import org.json.JSONObject;

/** mhdGO pro Android: celá webová aplikace (mhdgo.vercel.app) ve WebView + most pro widgety a upozornění */
public class MainActivity extends Activity {
    static final String HOST = "mhdgo.vercel.app";
    static final String BASE = "https://" + HOST + "/";

    private WebView web;
    private boolean loaded;
    private GeolocationPermissions.Callback geoCb;
    private String geoOrigin;

    @SuppressLint({"SetJavaScriptEnabled", "AddJavascriptInterface"})
    @Override
    protected void onCreate(Bundle state) {
        super.onCreate(state);
        web = new WebView(this);
        setContentView(web);
        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setDatabaseEnabled(true);
        s.setGeolocationEnabled(true);
        s.setMediaPlaybackRequiresUserGesture(false);
        s.setUserAgentString(s.getUserAgentString() + " mhdGOAndroid/" + BuildConfigLite.VERSION);
        web.addJavascriptInterface(new Bridge(this), "MhdGoAndroid");
        web.setWebViewClient(new WebViewClient() {
            @Override
            public boolean shouldOverrideUrlLoading(WebView v, WebResourceRequest req) {
                Uri u = req.getUrl();
                if (HOST.equals(u.getHost())) return false;
                openExternal(u.toString());
                return true;
            }

            @Override
            public void onPageFinished(WebView v, String url) {
                loaded = true;
                /* sdílení: WebView neumí navigator.share → systémové „Sdílet“ */
                v.evaluateJavascript("if(!navigator.share){navigator.share=function(d){d=d||{};MhdGoAndroid.share(d.title||'',d.text||'',d.url||'');return Promise.resolve();};}", null);
            }
        });
        web.setWebChromeClient(new WebChromeClient() {
            @Override
            public void onGeolocationPermissionsShowPrompt(String origin, GeolocationPermissions.Callback cb) {
                if (hasLocation()) { cb.invoke(origin, true, false); return; }
                geoCb = cb; geoOrigin = origin;
                requestPermissions(new String[]{Manifest.permission.ACCESS_FINE_LOCATION, Manifest.permission.ACCESS_COARSE_LOCATION}, 1);
            }
        });
        if (state != null) web.restoreState(state);
        if (state == null || web.getUrl() == null) web.loadUrl(urlFor(getIntent()));
    }

    private boolean hasLocation() {
        return checkSelfPermission(Manifest.permission.ACCESS_FINE_LOCATION) == PackageManager.PERMISSION_GRANTED
                || checkSelfPermission(Manifest.permission.ACCESS_COARSE_LOCATION) == PackageManager.PERMISSION_GRANTED;
    }

    @Override
    public void onRequestPermissionsResult(int code, String[] perms, int[] res) {
        super.onRequestPermissionsResult(code, perms, res);
        if (code == 1 && geoCb != null) { geoCb.invoke(geoOrigin, hasLocation(), false); geoCb = null; }
    }

    void askNotifications() {
        if (Build.VERSION.SDK_INT >= 33 && checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED)
            runOnUiThread(() -> requestPermissions(new String[]{Manifest.permission.POST_NOTIFICATIONS}, 2));
    }

    private static String enc(String s) { return Uri.encode(s == null ? "" : s); }

    private String urlFor(Intent i) {
        if (i != null) {
            Uri d = i.getData();
            if (d != null && HOST.equals(d.getHost())) return d.toString();
            String go = i.getStringExtra("go");
            if (go != null && !go.isEmpty()) {
                String id = i.getStringExtra("id");
                return BASE + "?go=" + enc(go) + (id != null && !id.isEmpty() ? "&id=" + enc(id) : "");
            }
        }
        return BASE;
    }

    @Override
    protected void onNewIntent(Intent i) {
        super.onNewIntent(i);
        setIntent(i);
        String go = i.getStringExtra("go");
        Uri d = i.getData();
        if (go != null && !go.isEmpty() && loaded) {
            String id = i.getStringExtra("id");
            web.evaluateJavascript("window.mhdgoGo&&mhdgoGo(" + JSONObject.quote(go) + "," + JSONObject.quote(id == null ? "" : id) + ")", null);
        } else if ((d != null && HOST.equals(d.getHost())) || (go != null && !go.isEmpty())) {
            web.loadUrl(urlFor(i));
        }
    }

    @Override
    protected void onResume() {
        super.onResume();
        web.onResume();
        if (loaded) web.evaluateJavascript("window.mhdgoWidgetSync&&mhdgoWidgetSync()", null);
    }

    @Override
    protected void onPause() {
        web.onPause();
        super.onPause();
    }

    @Override
    protected void onSaveInstanceState(Bundle out) {
        super.onSaveInstanceState(out);
        web.saveState(out);
    }

    @SuppressWarnings("deprecation")
    @Override
    public void onBackPressed() {
        if (web.canGoBack()) web.goBack();
        else moveTaskToBack(true);
    }

    void openExternal(String url) {
        try {
            Intent it = url.startsWith("intent:") ? Intent.parseUri(url, Intent.URI_INTENT_SCHEME) : new Intent(Intent.ACTION_VIEW, Uri.parse(url));
            it.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            startActivity(it);
        } catch (ActivityNotFoundException | java.net.URISyntaxException ignored) {
        }
    }

    /** most pro webovou aplikaci (window.MhdGoAndroid) */
    static final class Bridge {
        private final MainActivity a;
        Bridge(MainActivity a) { this.a = a; }

        @JavascriptInterface public String version() { return BuildConfigLite.VERSION; }

        @JavascriptInterface public void setWidgetData(String json) {
            Context c = a.getApplicationContext();
            W.save(c, json);
            W.updateAll(c);
            WearSync.send(c, json);
        }

        @JavascriptInterface public void alertSet(String id, String json) {
            Alerts.set(a.getApplicationContext(), id, json);
            a.askNotifications();
        }

        /** token Firebase Cloud Messaging pro server oznámení ("" = vypnuté) */
        @JavascriptInterface public String fcmToken() { return Push.token(a.getApplicationContext()); }

        @JavascriptInterface public void alertCancel(String id) { Alerts.cancel(a.getApplicationContext(), id); }

        /** "ok" / "no" – přesné budíky (bez nich chodí oznámení pozdě) */
        @JavascriptInterface public String exactAlarms() { return Alerts.exactOk(a.getApplicationContext()) ? "ok" : "no"; }

        @JavascriptInterface public void exactAlarmsAsk() {
            if (android.os.Build.VERSION.SDK_INT < 31 || Alerts.exactOk(a)) return;
            try { a.startActivity(new Intent(android.provider.Settings.ACTION_REQUEST_SCHEDULE_EXACT_ALARM, android.net.Uri.parse("package:" + a.getPackageName()))); } catch (Exception ignored) {}
        }

        @JavascriptInterface public void alertTest(String title, String body) {
            a.askNotifications();
            Alerts.show(a.getApplicationContext(), "test", title, body, true);
        }

        @JavascriptInterface public void share(String title, String text, String url) {
            String t = (text == null ? "" : text) + (url != null && !url.isEmpty() ? (text == null || text.isEmpty() ? "" : "\n") + url : "");
            Intent it = new Intent(Intent.ACTION_SEND).setType("text/plain").putExtra(Intent.EXTRA_TEXT, t);
            if (title != null && !title.isEmpty()) it.putExtra(Intent.EXTRA_SUBJECT, title);
            a.runOnUiThread(() -> a.startActivity(Intent.createChooser(it, "Sdílet")));
        }
    }
}
