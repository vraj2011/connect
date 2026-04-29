# v-connect ProGuard rules
-keepattributes *Annotation*
-keep public class com.vconnect.app.MainActivity$WebAppInterface { public *; }
-keep class com.google.firebase.** { *; }
-keep class com.google.android.gms.ads.** { *; }
