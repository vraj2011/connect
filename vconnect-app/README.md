# v-connect — Multi-Game Squad Lobby App
### FF · BGMI · COD Mobile · Minecraft

---

## 📁 Project Structure

```
vconnect-app/
├── build.gradle                        ← Project-level Gradle
├── settings.gradle                     ← Project settings
├── gradle.properties                   ← Gradle properties
├── gradle/wrapper/
│   └── gradle-wrapper.properties       ← Gradle version
└── app/
    ├── build.gradle                    ← App-level Gradle (dependencies here)
    ├── proguard-rules.pro
    └── src/main/
        ├── AndroidManifest.xml         ← Permissions + Activity
        ├── assets/
        │   ├── index.html              ← Main web app
        │   ├── app.js                  ← Firebase + Game logic
        │   ├── styles.css              ← All CSS styles
        │   └── terms.html              ← Terms & Conditions
        ├── java/com/vconnect/app/
        │   └── MainActivity.java       ← WebView + Google Login + Ads
        └── res/
            ├── layout/
            │   └── activity_main.xml   ← WebView + Loading + Ad layout
            ├── drawable/
            │   ├── dot_cyan.xml
            │   ├── dot_red.xml
            │   └── dot_green.xml
            ├── values/
            │   ├── strings.xml
            │   ├── colors.xml
            │   └── themes.xml
            └── xml/
                └── network_security_config.xml
```

---

## 🚀 Setup Steps in Android Studio

### Step 1 — Open Project
- Open Android Studio → **Open** → select the `vconnect-app` folder

### Step 2 — Add google-services.json ⚠️ REQUIRED
- Go to **Firebase Console** → your project → Project Settings → Your apps
- Download `google-services.json`
- Place it at: `app/google-services.json` (same folder as app/build.gradle)
- Without this file, the build WILL FAIL

### Step 3 — Add your App Icon
- Right-click `res` → New → Image Asset
- Set your icon for all mipmap folders
- OR replace the mipmap folders with your own icon files

### Step 4 — Replace Test Ad IDs (before publishing)
In `app/build.gradle`:
```
admobAppId: "YOUR_REAL_ADMOB_APP_ID"
```
In `res/layout/activity_main.xml`:
```
ads:adUnitId="YOUR_REAL_BANNER_ID"
```
In `MainActivity.java`:
```java
"YOUR_REAL_INTERSTITIAL_ID"   // line ~270
"YOUR_REAL_REWARDED_ID"       // line ~290
```

### Step 5 — Fix Firebase Project ID
In `MainActivity.java` line ~65:
```java
private static final String FIREBASE_AUTH_DOMAIN = "ff-connect-77241.firebaseapp.com";
```
Change `ff-connect-77241` to your actual Firebase project ID if different.

### Step 6 — Build & Run
- Connect your phone / use emulator
- Click ▶ Run in Android Studio
- First build may take 3-5 minutes (downloading Gradle)

---

## 🔐 Google Login Setup

### In Firebase Console:
1. Go to **Authentication → Sign-in method**
2. Enable **Google** provider
3. Go to **Authentication → Settings → Authorized Domains**
4. Make sure your domain is listed (localhost is there by default for local testing)

### In Google Cloud Console:
1. Go to [console.cloud.google.com](https://console.cloud.google.com)
2. Select your Firebase project
3. **APIs & Services → OAuth Consent Screen**
4. If status is **Testing** → click **Publish App**
5. This allows ANY Google account to sign in (not just test users)

---

## 📱 JavaScript Bridge (call from your web app)

```javascript
// Show interstitial ad
if (window.AndroidBridge) AndroidBridge.showInterstitial();

// Show rewarded video ad
if (window.AndroidBridge) AndroidBridge.showVideoAd();

// Vibrate phone (ms)
if (window.AndroidBridge) AndroidBridge.vibrate(100);

// Show native Android toast
if (window.AndroidBridge) AndroidBridge.toast("Room created!");

// Share text
if (window.AndroidBridge) AndroidBridge.share("Join my v-connect room!");

// Get app version
if (window.AndroidBridge) {
  const ver = AndroidBridge.getVersion();
}
```

---

## ✅ Google Login — How It Works in This App

The app uses the **popup WebView trick** to make Firebase `signInWithPopup()` work:

1. **Chrome UA spoofing** — removes `; wv` from user agent that Google blocks
2. **Multi-window enabled** — allows `window.open()` which Firebase uses
3. **Popup captured** — `onCreateWindow()` catches it in a new WebView
4. **Auth relay** — detects `/__/auth/handler` URL and sends back to main WebView

This means your existing Firebase Auth code in `app.js` works WITHOUT any changes!

---

## 🎮 Games Supported
| Game | Modes |
|------|-------|
| 🔥 Free Fire | Clash Squad, Battle Royale, Lone Wolf, Craftland, Custom |
| 🪖 BGMI | Classic, TDM, Arcade, Custom |
| 💀 COD Mobile | Multiplayer, Battle Royale, Zombies, Custom |
| ⛏ Minecraft | Survival, Creative, Bedwars, SkyWars, Servers, Minigames, Custom |

---

## 🔧 Troubleshooting

**Build fails with "google-services.json not found"**
→ Download it from Firebase Console and place in `app/` folder

**Google login shows blank/error page**
→ Check OAuth Consent Screen is Published in Google Cloud Console

**Google login popup doesn't appear**
→ Make sure `setSupportMultipleWindows(true)` is in your WebView settings (already done)

**App crashes on startup**
→ Check Logcat in Android Studio for the error. Usually missing google-services.json

**Ads not showing**
→ Test ads show automatically. Real ads need real Ad Unit IDs from AdMob

---

Made with ❤️ — v-connect: FF · BGMI · CODM · MC
