package com.vconnect.app;

import android.animation.ObjectAnimator;
import android.animation.ValueAnimator;
import android.annotation.SuppressLint;
import android.content.Intent;
import android.graphics.Bitmap;
import android.net.Uri;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.os.Message;
import android.util.Log;
import android.view.View;
import android.view.ViewGroup;
import android.webkit.ConsoleMessage;
import android.webkit.CookieManager;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.FrameLayout;
import android.widget.TextView;
import android.widget.Toast;

import androidx.appcompat.app.AppCompatActivity;
import androidx.core.splashscreen.SplashScreen;

import com.google.android.gms.ads.AdListener;
import com.google.android.gms.ads.AdRequest;
import com.google.android.gms.ads.AdView;
import com.google.android.gms.ads.FullScreenContentCallback;
import com.google.android.gms.ads.LoadAdError;
import com.google.android.gms.ads.MobileAds;
import com.google.android.gms.ads.interstitial.InterstitialAd;
import com.google.android.gms.ads.interstitial.InterstitialAdLoadCallback;
import com.google.android.gms.ads.rewarded.RewardedAd;
import com.google.android.gms.ads.rewarded.RewardedAdLoadCallback;
import android.webkit.JavascriptInterface;
import androidx.annotation.NonNull;

/**
 * ╔══════════════════════════════════════════════════════════════════════════╗
 * ║  v-connect — Multi-Game Lobby  (MainActivity v2.0)                       ║
 * ║  Games: FF · BGMI · COD Mobile · Minecraft                               ║
 * ║                                                                           ║
 * ║  Google Sign-In Fix Strategy:                                            ║
 * ║  ① Custom Chrome User-Agent → bypasses "disallowed_useragent" block     ║
 * ║  ② setSupportMultipleWindows → Firebase signInWithPopup() works         ║
 * ║  ③ onCreateWindow() → captures the Google OAuth popup WebView           ║
 * ║  ④ Auth callback URL detection → closes popup, relays to main           ║
 * ╚══════════════════════════════════════════════════════════════════════════╝
 */
public class MainActivity extends AppCompatActivity {

    private static final String TAG = "vConnect";

    // ── Web app URL — loads from bundled assets ──────────────────────────────
    // If you later host on Firebase Hosting, replace with:
    // private static final String APP_URL = "https://your-project.web.app/";
    private static final String APP_URL = "file:///android_asset/index.html";

    // ── Firebase auth domain (for popup relay detection) ─────────────────────
    // IMPORTANT: Change "ff-connect-77241" to your actual Firebase project ID!
    private static final String FIREBASE_AUTH_DOMAIN = "ff-connect-77241.firebaseapp.com";

    // ── Views ─────────────────────────────────────────────────────────────────
    private WebView      mainWebView;
    private View         loadingScreen;
    private WebView      popupWebView;
    private FrameLayout  popupContainer;
    private AdView       adView;
    private TextView     loadingText;

    // ── AdMob ─────────────────────────────────────────────────────────────────
    private InterstitialAd mInterstitialAd;
    private RewardedAd     mRewardedAd;

    // ── Loading text animation ────────────────────────────────────────────────
    private final Handler  uiHandler     = new Handler(Looper.getMainLooper());
    private final String[] loadingLabels = {
        "CONNECTING TO SERVERS…",
        "SPAWNING LOBBIES…",
        "LOADING GAME DATA…",
        "READY TO SQUAD UP! 🎮"
    };
    private int labelIndex = 0;

    // ── File chooser ─────────────────────────────────────────────────────────
    private ValueCallback<Uri[]> filePathCallback;
    private static final int FILE_CHOOSER_REQUEST = 1001;

    // ─────────────────────────────────────────────────────────────────────────
    @Override
    protected void onCreate(Bundle savedInstanceState) {
        // Install splash screen BEFORE super.onCreate
        SplashScreen splashScreen = SplashScreen.installSplashScreen(this);
        super.onCreate(savedInstanceState);
        setContentView(R.layout.activity_main);

        // Bind views
        mainWebView    = findViewById(R.id.webview);
        loadingScreen  = findViewById(R.id.loading_screen);
        popupContainer = findViewById(R.id.popup_container);
        adView         = findViewById(R.id.adView);
        loadingText    = findViewById(R.id.loading_text);

        // Start cycling loading labels
        startLoadingLabelCycle();

        // Initialise AdMob
        MobileAds.initialize(this, initStatus -> Log.d(TAG, "AdMob initialised"));

        // Enable cookies (critical for Firebase auth session persistence)
        CookieManager.getInstance().setAcceptCookie(true);
        CookieManager.getInstance().setAcceptThirdPartyCookies(mainWebView, true);

        // Configure and load main WebView
        configureWebView(mainWebView, false);
        mainWebView.loadUrl(APP_URL);

        // Load ads
        loadBannerAd();
        loadInterstitialAd();
        loadRewardedAd();

        // Animate loading dots
        animateLoadingDots();
    }

    // ─────────────────────────────────────────────────────────────────────────
    //  Loading animations
    // ─────────────────────────────────────────────────────────────────────────
    private void startLoadingLabelCycle() {
        if (loadingText == null) return;
        uiHandler.postDelayed(new Runnable() {
            @Override
            public void run() {
                if (loadingScreen != null && loadingScreen.getVisibility() == View.VISIBLE) {
                    labelIndex = (labelIndex + 1) % loadingLabels.length;
                    loadingText.setText(loadingLabels[labelIndex]);
                    uiHandler.postDelayed(this, 800);
                }
            }
        }, 800);
    }

    private void animateLoadingDots() {
        int[] dotIds = { R.id.dot1, R.id.dot2, R.id.dot3 };
        for (int i = 0; i < dotIds.length; i++) {
            View dot = findViewById(dotIds[i]);
            if (dot == null) continue;
            int delay = i * 200;
            ObjectAnimator anim = ObjectAnimator.ofFloat(dot, "alpha", 1f, 0.2f, 1f);
            anim.setDuration(1000);
            anim.setStartDelay(delay);
            anim.setRepeatCount(ValueAnimator.INFINITE);
            anim.start();
        }
    }

    // ─────────────────────────────────────────────────────────────────────────
    //  WebView Configuration  — GOOGLE LOGIN FIX applied here
    // ─────────────────────────────────────────────────────────────────────────
    @SuppressLint("SetJavaScriptEnabled")
    private void configureWebView(WebView wv, boolean isPopup) {
        WebSettings s = wv.getSettings();

        // Core JS + storage
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setDatabaseEnabled(true);

        // File access needed for ES modules from assets
        s.setAllowFileAccess(true);
        s.setAllowContentAccess(true);
        s.setAllowFileAccessFromFileURLs(true);
        s.setAllowUniversalAccessFromFileURLs(true);

        // Viewport
        s.setLoadWithOverviewMode(true);
        s.setUseWideViewPort(true);
        s.setSupportZoom(false);
        s.setBuiltInZoomControls(false);
        s.setDisplayZoomControls(false);

        // Media
        s.setMediaPlaybackRequiresUserGesture(false);

        // Cache
        s.setCacheMode(WebSettings.LOAD_DEFAULT);

        // Background colour (matches --bg-void CSS variable)
        wv.setBackgroundColor(0xFF03030A);

        // ── FIX ①: Spoof Chrome User-Agent ────────────────────────────────
        // Removes "; wv" suffix that causes Google's "disallowed_useragent"
        String chromeUA = "Mozilla/5.0 (Linux; Android 13; Pixel 7) "
                + "AppleWebKit/537.36 (KHTML, like Gecko) "
                + "Chrome/124.0.0.0 Mobile Safari/537.36";
        s.setUserAgentString(chromeUA);
        Log.d(TAG, "UA → " + chromeUA);
        // ──────────────────────────────────────────────────────────────────

        // ── FIX ②: Multi-window support (required for signInWithPopup) ────
        s.setSupportMultipleWindows(true);
        s.setJavaScriptCanOpenWindowsAutomatically(true);
        // ──────────────────────────────────────────────────────────────────

        // Third-party cookies needed for Google OAuth tokens
        CookieManager.getInstance().setAcceptThirdPartyCookies(wv, true);

        // Attach navigation + chrome clients
        wv.setWebViewClient(buildWebViewClient(isPopup));
        wv.setWebChromeClient(buildWebChromeClient());

        // Expose Android bridge to JS (main WebView only)
        if (!isPopup) {
            wv.addJavascriptInterface(new WebAppInterface(), "AndroidBridge");
        }

        // Hide scrollbars for clean look
        wv.setScrollBarStyle(View.SCROLLBARS_INSIDE_OVERLAY);
        wv.setHorizontalScrollBarEnabled(false);
    }

    // ─────────────────────────────────────────────────────────────────────────
    //  WebViewClient — navigation + auth callback handling
    // ─────────────────────────────────────────────────────────────────────────
    private WebViewClient buildWebViewClient(boolean isPopup) {
        return new WebViewClient() {

            @Override
            public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                String url = request.getUrl().toString();

                if (isPopup) {
                    // ── FIX ④: Detect Firebase auth callback URL ──────────
                    if (url.contains("/__/auth/handler")
                            || url.contains(FIREBASE_AUTH_DOMAIN + "/__/auth/")
                            || url.startsWith(APP_URL)) {
                        Log.d(TAG, "[popup] Auth callback → relaying to main: " + url);
                        mainWebView.loadUrl(url);
                        dismissPopup();
                        return true;
                    }
                    // ─────────────────────────────────────────────────────
                    return false;  // Let popup WebView handle Google OAuth pages
                }

                // Main WebView: open truly external links in the browser
                if (!url.startsWith(APP_URL)
                        && !url.contains("firebaseapp.com")
                        && !url.contains("firebasestorage.googleapis.com")
                        && !url.contains("googleapis.com")
                        && !url.contains("accounts.google.com")
                        && !url.contains("google.com")
                        && (url.startsWith("https://") || url.startsWith("http://"))) {
                    try {
                        startActivity(new Intent(Intent.ACTION_VIEW, Uri.parse(url)));
                    } catch (Exception e) {
                        Log.e(TAG, "Cannot open URL: " + url);
                    }
                    return true;
                }
                return false;
            }

            @Override
            public void onPageStarted(WebView view, String url, Bitmap favicon) {
                super.onPageStarted(view, url, favicon);
                Log.d(TAG, (isPopup ? "[popup]" : "[main]") + " → " + url);
            }

            @Override
            public void onPageFinished(WebView view, String url) {
                super.onPageFinished(view, url);
                CookieManager.getInstance().flush();
                Log.d(TAG, (isPopup ? "[popup]" : "[main]") + " ✓ loaded");

                // Fade out loading screen → fade in WebView
                if (!isPopup && loadingScreen != null
                        && loadingScreen.getVisibility() == View.VISIBLE) {
                    loadingScreen.animate()
                            .alpha(0f)
                            .setDuration(500)
                            .withEndAction(() -> {
                                loadingScreen.setVisibility(View.GONE);
                                mainWebView.setVisibility(View.VISIBLE);
                                mainWebView.setAlpha(0f);
                                mainWebView.animate().alpha(1f).setDuration(400).start();
                            })
                            .start();
                }
            }

            @Override
            public void onReceivedError(WebView view, int code, String desc, String url) {
                Log.e(TAG, "WebView error " + code + ": " + desc + " @ " + url);
            }
        };
    }

    // ─────────────────────────────────────────────────────────────────────────
    //  WebChromeClient — intercepts window.open() for Google popup
    // ─────────────────────────────────────────────────────────────────────────
    private WebChromeClient buildWebChromeClient() {
        return new WebChromeClient() {

            // ── FIX ③: Intercept window.open() fired by signInWithPopup() ──
            @Override
            public boolean onCreateWindow(WebView view, boolean isDialog,
                                          boolean isUserGesture, Message resultMsg) {
                Log.d(TAG, "onCreateWindow() — Google OAuth popup opening");

                // Create popup WebView
                popupWebView = new WebView(MainActivity.this);
                popupWebView.setLayoutParams(new ViewGroup.LayoutParams(
                        ViewGroup.LayoutParams.MATCH_PARENT,
                        ViewGroup.LayoutParams.MATCH_PARENT));
                configureWebView(popupWebView, true);

                popupContainer.addView(popupWebView);
                popupContainer.setVisibility(View.VISIBLE);

                // Hand the popup WebView to the JS engine
                WebView.WebViewTransport transport = (WebView.WebViewTransport) resultMsg.obj;
                transport.setWebView(popupWebView);
                resultMsg.sendToTarget();
                return true;
            }
            // ─────────────────────────────────────────────────────────────

            @Override
            public void onCloseWindow(WebView window) {
                Log.d(TAG, "onCloseWindow() — popup closed");
                dismissPopup();
            }

            @Override
            public boolean onConsoleMessage(ConsoleMessage cm) {
                String level = cm.messageLevel().name();
                Log.d(TAG + "/JS", "[" + level + "] " + cm.message()
                        + " (" + cm.sourceId() + ":" + cm.lineNumber() + ")");
                return true;
            }

            @Override
            public void onProgressChanged(WebView view, int newProgress) {
                super.onProgressChanged(view, newProgress);
                if (newProgress == 100) Log.d(TAG, "Page 100% loaded");
            }

            @Override
            public boolean onShowFileChooser(WebView webView,
                                             ValueCallback<Uri[]> callback,
                                             FileChooserParams params) {
                if (filePathCallback != null) filePathCallback.onReceiveValue(null);
                filePathCallback = callback;
                try {
                    startActivityForResult(params.createIntent(), FILE_CHOOSER_REQUEST);
                } catch (Exception e) {
                    filePathCallback = null;
                    Toast.makeText(MainActivity.this,
                            "Cannot open file chooser", Toast.LENGTH_SHORT).show();
                    return false;
                }
                return true;
            }
        };
    }

    // ─────────────────────────────────────────────────────────────────────────
    //  JavaScript Bridge — JS calls these via AndroidBridge.method()
    // ─────────────────────────────────────────────────────────────────────────
    public class WebAppInterface {

        /** JS: AndroidBridge.showInterstitial() */
        @JavascriptInterface
        public void showInterstitial() {
            runOnUiThread(() -> {
                if (mInterstitialAd != null) {
                    mInterstitialAd.show(MainActivity.this);
                    Log.d(TAG, "Interstitial shown");
                } else {
                    Log.d(TAG, "Interstitial not ready");
                    loadInterstitialAd(); // try loading again
                }
            });
        }

        /** JS: AndroidBridge.showVideoAd() */
        @JavascriptInterface
        public void showVideoAd() {
            runOnUiThread(() -> {
                if (mRewardedAd != null) {
                    mRewardedAd.show(MainActivity.this,
                            rewardItem -> Log.d(TAG, "Reward earned: " + rewardItem.getAmount()));
                } else {
                    Log.d(TAG, "Rewarded video not ready — showing interstitial as fallback");
                    showInterstitial();
                }
            });
        }

        /** JS: AndroidBridge.vibrate(100) */
        @JavascriptInterface
        public void vibrate(int ms) {
            runOnUiThread(() -> {
                try {
                    android.os.Vibrator v =
                            (android.os.Vibrator) getSystemService(VIBRATOR_SERVICE);
                    if (v != null && v.hasVibrator()) {
                        v.vibrate(Math.min(ms, 300));
                    }
                } catch (Exception e) {
                    Log.e(TAG, "Vibrate error: " + e.getMessage());
                }
            });
        }

        /** JS: AndroidBridge.toast("message") — shows a native Android toast */
        @JavascriptInterface
        public void toast(String message) {
            runOnUiThread(() ->
                    Toast.makeText(MainActivity.this, message, Toast.LENGTH_SHORT).show());
        }

        /** JS: AndroidBridge.share("text") — opens Android share sheet */
        @JavascriptInterface
        public void share(String text) {
            runOnUiThread(() -> {
                Intent shareIntent = new Intent(Intent.ACTION_SEND);
                shareIntent.setType("text/plain");
                shareIntent.putExtra(Intent.EXTRA_TEXT, text);
                startActivity(Intent.createChooser(shareIntent, "Share via"));
            });
        }

        /** JS: AndroidBridge.getVersion() — returns app version string */
        @JavascriptInterface
        public String getVersion() {
            try {
                return getPackageManager()
                        .getPackageInfo(getPackageName(), 0).versionName;
            } catch (Exception e) {
                return "2.0";
            }
        }
    }

    // ─────────────────────────────────────────────────────────────────────────
    //  AdMob
    // ─────────────────────────────────────────────────────────────────────────
    private void loadBannerAd() {
        AdRequest request = new AdRequest.Builder().build();
        adView.setAdListener(new AdListener() {
            @Override public void onAdLoaded()   { Log.d(TAG, "Banner ✅"); }
            @Override public void onAdFailedToLoad(@NonNull LoadAdError e) {
                Log.e(TAG, "Banner fail: " + e.getMessage());
            }
        });
        adView.loadAd(request);
    }

    private void loadInterstitialAd() {
        // ↓ Replace with your real Interstitial Ad Unit ID when going live
        InterstitialAd.load(this,
                "ca-app-pub-3940256099942544/1033173712",  // TEST ID
                new AdRequest.Builder().build(),
                new InterstitialAdLoadCallback() {
                    @Override
                    public void onAdLoaded(@NonNull InterstitialAd ad) {
                        Log.d(TAG, "Interstitial ✅");
                        mInterstitialAd = ad;
                        ad.setFullScreenContentCallback(new FullScreenContentCallback() {
                            @Override
                            public void onAdDismissedFullScreenContent() {
                                mInterstitialAd = null;
                                loadInterstitialAd(); // Pre-load next
                            }
                        });
                    }
                    @Override
                    public void onAdFailedToLoad(@NonNull LoadAdError e) {
                        Log.e(TAG, "Interstitial fail: " + e.getMessage());
                        mInterstitialAd = null;
                    }
                });
    }

    private void loadRewardedAd() {
        // ↓ Replace with your real Rewarded Ad Unit ID when going live
        RewardedAd.load(this,
                "ca-app-pub-3940256099942544/5224354917",  // TEST ID
                new AdRequest.Builder().build(),
                new RewardedAdLoadCallback() {
                    @Override
                    public void onAdLoaded(@NonNull RewardedAd ad) {
                        Log.d(TAG, "Rewarded ✅");
                        mRewardedAd = ad;
                        ad.setFullScreenContentCallback(new FullScreenContentCallback() {
                            @Override
                            public void onAdDismissedFullScreenContent() {
                                mRewardedAd = null;
                                loadRewardedAd(); // Pre-load next
                            }
                        });
                    }
                    @Override
                    public void onAdFailedToLoad(@NonNull LoadAdError e) {
                        Log.e(TAG, "Rewarded fail: " + e.getMessage());
                        mRewardedAd = null;
                    }
                });
    }

    // ─────────────────────────────────────────────────────────────────────────
    //  Popup dismiss helper
    // ─────────────────────────────────────────────────────────────────────────
    private void dismissPopup() {
        if (popupWebView != null) {
            popupContainer.removeAllViews();
            popupContainer.setVisibility(View.GONE);
            popupWebView.stopLoading();
            popupWebView.destroy();
            popupWebView = null;
            Log.d(TAG, "Popup dismissed");
        }
    }

    // ─────────────────────────────────────────────────────────────────────────
    //  Activity lifecycle
    // ─────────────────────────────────────────────────────────────────────────
    @Override
    public void onBackPressed() {
        // Close Google login popup if open
        if (popupWebView != null && popupContainer.getVisibility() == View.VISIBLE) {
            dismissPopup();
            return;
        }
        // Navigate back in WebView
        if (mainWebView != null && mainWebView.canGoBack()) {
            mainWebView.goBack();
        } else {
            super.onBackPressed();
        }
    }

    @Override
    protected void onActivityResult(int requestCode, int resultCode, Intent data) {
        super.onActivityResult(requestCode, resultCode, data);
        if (requestCode == FILE_CHOOSER_REQUEST) {
            Uri[] results = null;
            if (resultCode == RESULT_OK && data != null) {
                results = new Uri[]{ data.getData() };
            }
            if (filePathCallback != null) {
                filePathCallback.onReceiveValue(results);
                filePathCallback = null;
            }
        }
    }

    @Override protected void onResume()  { super.onResume();  if (adView != null) adView.resume(); }
    @Override protected void onPause()   { super.onPause();   if (adView != null) adView.pause(); }
    @Override protected void onDestroy() {
        uiHandler.removeCallbacksAndMessages(null);
        if (adView != null) adView.destroy();
        if (mainWebView != null) { mainWebView.stopLoading(); mainWebView.destroy(); }
        dismissPopup();
        super.onDestroy();
    }
}
