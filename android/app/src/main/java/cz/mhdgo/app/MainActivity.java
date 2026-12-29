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
import android.speech.RecognitionListener;
import android.speech.RecognizerIntent;
import android.speech.SpeechRecognizer;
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
import java.util.HashMap;
import java.util.Locale;
import java.util.regex.Pattern;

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
    private final ArrayList<String[]> ttsPend = new ArrayList<>();
    private final HashMap<String, Voice> ttsVoice = new HashMap<>();
    private final HashMap<String, Boolean> ttsMale = new HashMap<>();
    private SpeechRecognizer sr;
    private String liveLang;
    private boolean liveSent;
    static final int REQ_VOICE = 7, REQ_MIC = 3;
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
        if (code == REQ_MIC && liveLang != null) {
            String l = liveLang; liveLang = null;
            if (res.length > 0 && res[0] == PackageManager.PERMISSION_GRANTED) liveGo(l);
            else voiceStart(l);   /* bez mikrofonu v aplikaci: systémové okno rozpoznávání (oprávnění nepotřebuje) */
        }
    }

    /** povolit oznámení: dotaz systému; když ho už uživatel odmítl (nebo vypnul kanál), otevře nastavení oznámení */
    void openNotifications() {
        boolean ask = Build.VERSION.SDK_INT >= 33 && checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED;
        android.content.SharedPreferences sp = Trips.sp(this);
        if (ask && (!sp.getBoolean("asked", false) || shouldShowRequestPermissionRationale(Manifest.permission.POST_NOTIFICATIONS))) { askNotifications(); return; }
        try {
            Intent i = Build.VERSION.SDK_INT >= 26 ? new Intent(android.provider.Settings.ACTION_APP_NOTIFICATION_SETTINGS).putExtra(android.provider.Settings.EXTRA_APP_PACKAGE, getPackageName())
                    : new Intent(android.provider.Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.parse("package:" + getPackageName()));
            startActivity(i);
        } catch (Exception ignored) {}
    }

    void askNotifications() {
        Trips.sp(this).edit().putBoolean("asked", true).apply();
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
        Trips.ensure(getApplicationContext());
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
        if (sr != null) try { sr.destroy(); } catch (Exception ignored) {}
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

    /* ---- živý rozhovor: SpeechRecognizer přímo v aplikaci (bez okna), průběžný přepis do webu ---- */
    void liveStart(String lang) {
        runOnUiThread(() -> {
            if (checkSelfPermission(Manifest.permission.RECORD_AUDIO) != PackageManager.PERMISSION_GRANTED) {
                liveLang = lang;
                requestPermissions(new String[]{Manifest.permission.RECORD_AUDIO}, REQ_MIC);
                return;
            }
            liveGo(lang);
        });
    }

    private void liveEnd(String text, String err) {
        if (liveSent) return;
        liveSent = true;
        js("window.mhdgoVoice&&mhdgoVoice(" + JSONObject.quote(text == null ? "" : text) + (err == null ? "" : "," + JSONObject.quote(err)) + ")");
    }

    private static String first(Bundle b) {
        if (b == null) return "";
        ArrayList<String> r = b.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION);
        return r != null && !r.isEmpty() && r.get(0) != null ? r.get(0) : "";
    }

    private void liveGo(String lang) {
        if (!SpeechRecognizer.isRecognitionAvailable(this)) { voiceStart(lang); return; }
        try {
            if (sr == null) sr = SpeechRecognizer.createSpeechRecognizer(this);
            else sr.cancel();
        } catch (Exception e) { voiceStart(lang); return; }
        liveSent = false;
        final String[] part = {""};
        sr.setRecognitionListener(new RecognitionListener() {
            @Override public void onReadyForSpeech(Bundle p) {}
            @Override public void onBeginningOfSpeech() {}
            @Override public void onRmsChanged(float v) {}
            @Override public void onBufferReceived(byte[] b) {}
            @Override public void onEndOfSpeech() {}
            @Override public void onEvent(int t, Bundle p) {}
            @Override public void onPartialResults(Bundle b) {
                String t = first(b);
                if (!t.isEmpty()) { part[0] = t; js("window.mhdgoVoicePart&&mhdgoVoicePart(" + JSONObject.quote(t) + ")"); }
            }
            @Override public void onResults(Bundle b) { String t = first(b); liveEnd(t.isEmpty() ? part[0] : t, null); }
            @Override public void onError(int e) {
                switch (e) {
                    case SpeechRecognizer.ERROR_NO_MATCH: case SpeechRecognizer.ERROR_SPEECH_TIMEOUT: case SpeechRecognizer.ERROR_CLIENT:
                        liveEnd(part[0], null); break;
                    case SpeechRecognizer.ERROR_INSUFFICIENT_PERMISSIONS: liveEnd("", "#mic"); break;
                    case SpeechRecognizer.ERROR_AUDIO: liveEnd("", "#audio"); break;
                    case SpeechRecognizer.ERROR_RECOGNIZER_BUSY: liveEnd("", "#busy"); break;
                    case SpeechRecognizer.ERROR_NETWORK: case SpeechRecognizer.ERROR_NETWORK_TIMEOUT: case SpeechRecognizer.ERROR_SERVER: liveEnd("", "#net"); break;
                    default: liveEnd("", "#err");
                }
            }
        });
        Intent it = new Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH)
                .putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM)
                .putExtra(RecognizerIntent.EXTRA_LANGUAGE, lang == null || lang.isEmpty() ? "cs-CZ" : lang)
                .putExtra(RecognizerIntent.EXTRA_PARTIAL_RESULTS, true)
                .putExtra(RecognizerIntent.EXTRA_MAX_RESULTS, 1)
                .putExtra(RecognizerIntent.EXTRA_SPEECH_INPUT_COMPLETE_SILENCE_LENGTH_MILLIS, 1100L)
                .putExtra(RecognizerIntent.EXTRA_SPEECH_INPUT_POSSIBLY_COMPLETE_SILENCE_LENGTH_MILLIS, 900L)
                .putExtra(RecognizerIntent.EXTRA_CALLING_PACKAGE, getPackageName());
        try { sr.startListening(it); } catch (Exception e) { liveEnd("", "#err"); }
    }

    /* „Domluvil jsem“: dokončí rozpoznávání s tím, co už zaznělo */
    void liveStop() { runOnUiThread(() -> { if (sr != null) try { sr.stopListening(); } catch (Exception ignored) {} }); }
    void liveAbort() { runOnUiThread(() -> { liveSent = true; if (sr != null) try { sr.cancel(); } catch (Exception ignored) {} }); }

    /* ---- odpovědi nahlas: TextToSpeech, pan Linka je pán → mužský hlas daného jazyka, jinak nižší hlas ---- */
    void speak(String text, String lang) { tts(text, lang, null); }
    /* živý rozhovor: věty se řadí za sebe, po každé přijde mhdgoSpokeId(id) */
    void speakAdd(String text, String lang, String id) { tts(text, lang, id == null ? "" : id); }

    private void tts(String text, String lang, String id) {
        if (tts == null) {
            ttsPend.add(new String[]{text, lang, id});
            tts = new TextToSpeech(getApplicationContext(), st -> {
                ttsReady = st == TextToSpeech.SUCCESS;
                if (!ttsReady) {
                    for (String[] q : ttsPend) done(q[2] == null ? "linka" : "q:" + q[2]);
                    ttsPend.clear(); return;
                }
                tts.setOnUtteranceProgressListener(new UtteranceProgressListener() {
                    @Override public void onStart(String id) {}
                    @Override public void onDone(String id) { done(id); }
                    @SuppressWarnings("deprecation") @Override public void onError(String id) { done(id); }
                    @Override public void onStop(String id, boolean interrupted) { if (id != null && id.startsWith("q:")) done(id); }
                });
                for (String[] q : ttsPend) say(q[0], q[1], q[2]);
                ttsPend.clear();
            });
            return;
        }
        if (!ttsReady) { ttsPend.add(new String[]{text, lang, id}); return; }
        say(text, lang, id);
    }

    private void done(String id) {
        if (id != null && id.startsWith("q:")) js("window.mhdgoSpokeId&&mhdgoSpokeId(" + JSONObject.quote(id.substring(2)) + ")");
        else js("window.mhdgoSpoke&&mhdgoSpoke()");
    }

    /* mužské hlasy podle názvu: obecně „male“, Samsung …SMTm…, známé mužské hlasy Google TTS */
    private static final Pattern MALE = Pattern.compile("(^|[^e])male|smtm\\d|-x-(iol|iom|tpd|gbb|gbd|rjs|frb|frd|eed|eef|itc|itd|bmg|jmk|zfg)(-|$)");
    private static final Pattern FEMALE = Pattern.compile("female|smtf\\d");

    private Voice pick(Locale loc) {
        String k = loc.toLanguageTag();
        if (ttsVoice.containsKey(k)) return ttsVoice.get(k);
        Voice best = null; int bs = Integer.MIN_VALUE; boolean male = false;
        try {
            if (tts.getVoices() != null) for (Voice v : tts.getVoices()) {
                if (v.getLocale() == null || !loc.getLanguage().equals(v.getLocale().getLanguage())) continue;
                if (v.getFeatures() != null && v.getFeatures().contains(TextToSpeech.Engine.KEY_FEATURE_NOT_INSTALLED)) continue;
                String n = v.getName() == null ? "" : v.getName().toLowerCase(Locale.ROOT);
                boolean m = MALE.matcher(n).find() && !FEMALE.matcher(n).find();
                int sc = v.getQuality() - v.getLatency() / 4 + (loc.getCountry().equals(v.getLocale().getCountry()) ? 50 : 0) + (v.isNetworkConnectionRequired() ? 5 : 20) + (m ? 150 : 0);
                if (sc > bs) { bs = sc; best = v; male = m; }
            }
        } catch (Exception ignored) {}
        ttsVoice.put(k, best); ttsMale.put(k, male);
        return best;
    }

    private void say(String text, String lang, String id) {
        Locale loc = Locale.forLanguageTag(lang == null || lang.isEmpty() ? "cs-CZ" : lang);
        String uid = id == null ? "linka" : "q:" + id;
        try {
            tts.setLanguage(loc);
            Voice best = pick(loc);
            if (best != null) tts.setVoice(best);
            Boolean m = ttsMale.get(loc.toLanguageTag());
            tts.setPitch(m != null && m ? 1.0f : 0.86f);
            tts.setSpeechRate(1.02f);
            int max = TextToSpeech.getMaxSpeechInputLength() - 1;
            String t = text == null ? "" : text.length() > max ? text.substring(0, max) : text;
            if (tts.speak(t, id == null ? TextToSpeech.QUEUE_FLUSH : TextToSpeech.QUEUE_ADD, null, uid) != TextToSpeech.SUCCESS) done(uid);
        } catch (Exception e) { done(uid); }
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

        /** upozornění na spojení: {legs, lead, exit, dl, tx, srv} – vše ostatní řeší aplikace (Trips) */
        @JavascriptInterface public void alertTrip(String id, String json) {
            Trips.set(a.getApplicationContext(), id, json);
            if (!Alerts.allowed(a)) a.askNotifications();
        }
        /** upozornění zrušená tlačítkem v oznámení (JSON pole id); po přečtení se zapomenou */
        @JavascriptInterface public String alertDropped() { return Trips.dropped(a.getApplicationContext()); }
        /** "ok" / "no" – jsou oznámení aplikace povolená */
        @JavascriptInterface public String notifOk() { return Alerts.allowed(a) ? "ok" : "no"; }
        @JavascriptInterface public void notifAsk() { a.runOnUiThread(a::openNotifications); }

        /** token Firebase Cloud Messaging pro server oznámení ("" = vypnuté) */
        @JavascriptInterface public String fcmToken() { return Push.token(a.getApplicationContext()); }

        @JavascriptInterface public void alertCancel(String id) { Alerts.cancel(a.getApplicationContext(), id); Trips.cancel(a.getApplicationContext(), id); }

        /** "ok" / "no" – přesné budíky (bez nich chodí oznámení pozdě) */
        @JavascriptInterface public String exactAlarms() { return Alerts.exactOk(a.getApplicationContext()) ? "ok" : "no"; }

        @JavascriptInterface public void exactAlarmsAsk() {
            if (android.os.Build.VERSION.SDK_INT < 31 || Alerts.exactOk(a)) return;
            try { a.startActivity(new Intent(android.provider.Settings.ACTION_REQUEST_SCHEDULE_EXACT_ALARM, android.net.Uri.parse("package:" + a.getPackageName()))); } catch (Exception ignored) {}
        }

        /** "ok" / "no" – úspora baterie (bez výjimky některé telefony budíky odkládají nebo ruší) */
        @JavascriptInterface public String batteryOk() {
            try {
                android.os.PowerManager pm = (android.os.PowerManager) a.getSystemService(Context.POWER_SERVICE);
                return pm == null || pm.isIgnoringBatteryOptimizations(a.getPackageName()) ? "ok" : "no";
            } catch (Exception e) { return "ok"; }
        }
        /* nastavení aplikace (Baterie → Bez omezení); kde nejde, seznam optimalizace baterie */
        @JavascriptInterface public void batteryAsk() {
            a.runOnUiThread(() -> {
                try { a.startActivity(new Intent(android.provider.Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.parse("package:" + a.getPackageName()))); }
                catch (Exception e) { try { a.startActivity(new Intent(android.provider.Settings.ACTION_IGNORE_BATTERY_OPTIMIZATION_SETTINGS)); } catch (Exception ignored) {} }
            });
        }

        @JavascriptInterface public void alertTest(String title, String body) {
            a.askNotifications();
            Alerts.show(a.getApplicationContext(), "test", title, body, true);
        }
        /** zkouška budíku: druhé oznámení za minutu, i po zavření aplikace */
        @JavascriptInterface public void alertTestLater(String title, String body) {
            try {
                Alerts.set(a.getApplicationContext(), "test2", new org.json.JSONArray().put(new org.json.JSONObject().put("at", System.currentTimeMillis() + 60000)
                        .put("title", title).put("body", body).put("loud", true)).toString());
            } catch (Exception ignored) {}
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
        @JavascriptInterface public void liveStart(String lang) { a.liveStart(lang); }
        @JavascriptInterface public void liveStop() { a.liveStop(); }
        @JavascriptInterface public void liveAbort() { a.liveAbort(); }
        @JavascriptInterface public void speak(String text, String lang) { a.runOnUiThread(() -> a.speak(text, lang)); }
        @JavascriptInterface public void speakAdd(String text, String lang, String id) { a.runOnUiThread(() -> a.speakAdd(text, lang, id)); }
        @JavascriptInterface public void speakStop() { a.runOnUiThread(a::speakStop); }

        @JavascriptInterface public void share(String title, String text, String url) {
            String t = (text == null ? "" : text) + (url != null && !url.isEmpty() ? (text == null || text.isEmpty() ? "" : "\n") + url : "");
            Intent it = new Intent(Intent.ACTION_SEND).setType("text/plain").putExtra(Intent.EXTRA_TEXT, t);
            if (title != null && !title.isEmpty()) it.putExtra(Intent.EXTRA_SUBJECT, title);
            a.runOnUiThread(() -> a.startActivity(Intent.createChooser(it, "Sdílet")));
        }
    }
}
