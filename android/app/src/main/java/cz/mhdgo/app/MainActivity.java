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
import android.speech.RecognizerIntent;
import android.speech.tts.TextToSpeech;
import android.speech.tts.UtteranceProgressListener;
import android.speech.tts.Voice;
import android.webkit.GeolocationPermissions;
import android.webkit.JavascriptInterface;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.view.ViewGroup;
import android.view.WindowInsets;
import android.widget.FrameLayout;
import android.window.OnBackInvokedCallback;
import android.window.OnBackInvokedDispatcher;

import org.json.JSONObject;

import java.util.ArrayList;
import java.util.Locale;

/** mhdGO pro Android: celá webová aplikace (mhdgo.vercel.app) ve WebView + most pro widgety a upozornění */
public class MainActivity extends Activity {
    static final String HOST = "mhdgo.vercel.app";
    static final String BASE = "https://" + HOST + "/";

    private WebView web;
    private boolean loaded;
    private GeolocationPermissions.Callback geoCb;
    private String geoOrigin;
    private TextToSpeech tts;
    private boolean ttsReady;
    private String ttsPendText, ttsPendLang;
    static final int REQ_VOICE = 7;
    /* Zpět (Android 13+): systémové gesto se zachytí jen tehdy, když má web kam se vrátit;
       jinak Android ukáže svou animaci návratu na plochu */
    private Object backCb;
    private boolean backOn;

    @SuppressLint({"SetJavaScriptEnabled", "AddJavascriptInterface"})
    @Override
    protected void onCreate(Bundle state) {
        super.onCreate(state);
        web = new WebView(this);
        /* Android 15+ kreslí aplikaci pod stavový a navigační řádek (edge-to-edge): web se odsadí o jejich výšku
           i o klávesnici, prostor pod lištami má barvu pozadí aplikace (windowBackground) */
        FrameLayout root = new FrameLayout(this);
        root.addView(web, new FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));
        if (Build.VERSION.SDK_INT >= 35) {
            root.setOnApplyWindowInsetsListener((v, in) -> {
                android.graphics.Insets b = in.getInsets(WindowInsets.Type.systemBars() | WindowInsets.Type.displayCutout());
                android.graphics.Insets k = in.getInsets(WindowInsets.Type.ime());
                v.setPadding(b.left, b.top, b.right, Math.max(b.bottom, k.bottom));
                return WindowInsets.CONSUMED;
            });
        }
        setContentView(root);
        if (Build.VERSION.SDK_INT >= 33) backCb = (OnBackInvokedCallback) () -> { if (web.canGoBack()) web.goBack(); syncBack(); };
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
            public void doUpdateVisitedHistory(WebView v, String url, boolean reload) { syncBack(); }

            @Override
            public void onPageFinished(WebView v, String url) {
                loaded = true;
                syncBack();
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
    protected void onDestroy() {
        if (tts != null) try { tts.shutdown(); } catch (Exception ignored) {}
        super.onDestroy();
    }

    void js(String code) { runOnUiThread(() -> { if (web != null) web.evaluateJavascript(code, null); }); }

    /* ---- hlas pana Linky: diktování přes systémové rozpoznávání řeči (bez oprávnění k mikrofonu v aplikaci) ---- */
    void voiceStart(String lang) {
        Intent it = new Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH)
                .putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM)
                .putExtra(RecognizerIntent.EXTRA_LANGUAGE, lang == null || lang.isEmpty() ? "cs-CZ" : lang)
                .putExtra(RecognizerIntent.EXTRA_PROMPT, "Zeptejte se pana Linky")
                .putExtra(RecognizerIntent.EXTRA_MAX_RESULTS, 1);
        runOnUiThread(() -> {
            try { startActivityForResult(it, REQ_VOICE); }
            catch (ActivityNotFoundException e) { js("window.mhdgoVoice&&mhdgoVoice('', " + JSONObject.quote("Rozpoznávání řeči není v zařízení dostupné.") + ")"); }
        });
    }

    @SuppressWarnings("deprecation")
    @Override
    protected void onActivityResult(int code, int res, Intent data) {
        super.onActivityResult(code, res, data);
        if (code != REQ_VOICE) return;
        String t = "";
        if (res == RESULT_OK && data != null) {
            ArrayList<String> r = data.getStringArrayListExtra(RecognizerIntent.EXTRA_RESULTS);
            if (r != null && !r.isEmpty()) t = r.get(0);
        }
        js("window.mhdgoVoice&&mhdgoVoice(" + JSONObject.quote(t) + ")");
    }

    /* ---- odpovědi nahlas: TextToSpeech s nejkvalitnějším hlasem daného jazyka ---- */
    void speak(String text, String lang) {
        if (tts == null) {
            ttsPendText = text; ttsPendLang = lang;
            tts = new TextToSpeech(getApplicationContext(), st -> {
                ttsReady = st == TextToSpeech.SUCCESS;
                if (!ttsReady) { js("window.mhdgoSpoke&&mhdgoSpoke()"); return; }
                tts.setOnUtteranceProgressListener(new UtteranceProgressListener() {
                    @Override public void onStart(String id) {}
                    @Override public void onDone(String id) { js("window.mhdgoSpoke&&mhdgoSpoke()"); }
                    @SuppressWarnings("deprecation") @Override public void onError(String id) { js("window.mhdgoSpoke&&mhdgoSpoke()"); }
                });
                if (ttsPendText != null) { String t = ttsPendText, l = ttsPendLang; ttsPendText = null; say(t, l); }
            });
            return;
        }
        if (!ttsReady) { ttsPendText = text; ttsPendLang = lang; return; }
        say(text, lang);
    }

    private void say(String text, String lang) {
        Locale loc = Locale.forLanguageTag(lang == null || lang.isEmpty() ? "cs-CZ" : lang);
        try {
            tts.setLanguage(loc);
            Voice best = null; int bs = Integer.MIN_VALUE;
            if (tts.getVoices() != null) for (Voice v : tts.getVoices()) {
                if (v.getLocale() == null || !loc.getLanguage().equals(v.getLocale().getLanguage())) continue;
                if (v.getFeatures() != null && v.getFeatures().contains(TextToSpeech.Engine.KEY_FEATURE_NOT_INSTALLED)) continue;
                int sc = v.getQuality() - v.getLatency() / 4 + (loc.getCountry().equals(v.getLocale().getCountry()) ? 50 : 0) + (v.isNetworkConnectionRequired() ? 5 : 20);
                if (sc > bs) { bs = sc; best = v; }
            }
            if (best != null) tts.setVoice(best);
            tts.setSpeechRate(1.02f);
            String t = text.length() > TextToSpeech.getMaxSpeechInputLength() - 1 ? text.substring(0, TextToSpeech.getMaxSpeechInputLength() - 1) : text;
            tts.speak(t, TextToSpeech.QUEUE_FLUSH, null, "linka");
        } catch (Exception e) { js("window.mhdgoSpoke&&mhdgoSpoke()"); }
    }

    void speakStop() { if (tts != null) try { tts.stop(); } catch (Exception ignored) {} }

    @Override
    protected void onSaveInstanceState(Bundle out) {
        super.onSaveInstanceState(out);
        web.saveState(out);
    }

    void syncBack() {
        if (Build.VERSION.SDK_INT < 33 || backCb == null) return;
        boolean want = web.canGoBack();
        if (want == backOn) return;
        OnBackInvokedDispatcher d = getOnBackInvokedDispatcher();
        if (want) d.registerOnBackInvokedCallback(OnBackInvokedDispatcher.PRIORITY_DEFAULT, (OnBackInvokedCallback) backCb);
        else d.unregisterOnBackInvokedCallback((OnBackInvokedCallback) backCb);
        backOn = want;
    }

    /* Android 12 a starší */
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

        /* hodinky: připojení kódem z displeje hodinek (Nastavení → Připojit zařízení) */
        @JavascriptInterface public String watchPaired() { return WearSync.paired(a.getApplicationContext()); }
        @JavascriptInterface public void watchPair(String code) {
            Context c = a.getApplicationContext();
            new Thread(() -> { String why = WearSync.pair(c, code); a.js("window.mhdgoPaired&&mhdgoPaired(" + (why.isEmpty() ? "true" : "false") + "," + JSONObject.quote(why) + ")"); }).start();
        }
        @JavascriptInterface public void watchUnpair() { WearSync.unpair(a.getApplicationContext()); }

        @JavascriptInterface public void voiceStart(String lang) { a.voiceStart(lang); }
        @JavascriptInterface public void voiceStop() {}
        @JavascriptInterface public void speak(String text, String lang) { a.runOnUiThread(() -> a.speak(text, lang)); }
        @JavascriptInterface public void speakStop() { a.runOnUiThread(a::speakStop); }

        @JavascriptInterface public void share(String title, String text, String url) {
            String t = (text == null ? "" : text) + (url != null && !url.isEmpty() ? (text == null || text.isEmpty() ? "" : "\n") + url : "");
            Intent it = new Intent(Intent.ACTION_SEND).setType("text/plain").putExtra(Intent.EXTRA_TEXT, t);
            if (title != null && !title.isEmpty()) it.putExtra(Intent.EXTRA_SUBJECT, title);
            a.runOnUiThread(() -> a.startActivity(Intent.createChooser(it, "Sdílet")));
        }
    }
}
