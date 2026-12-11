# R8 rules for the MYVE Portál Android shell (minify on since 1.5.2, 11. 12. 2026).
#
# Capacitor and its plugins ship their own consumer rules (@CapacitorPlugin
# classes, @PluginMethod methods, permission/activity callbacks), and so does
# Firebase. These lines cover only what is ours or reached by reflection.

# Readable crash stack traces in Play Console (the mapping file rides in the AAB).
-keepattributes SourceFile,LineNumberTable,*Annotation*,Signature,InnerClasses,EnclosingMethod
-renamesourcefileattribute SourceFile

# Our own Android code (MainActivity and anything added later).
-keep class media.myve.portal.** { *; }

# Methods the WebView calls from JavaScript.
-keepclassmembers class * {
    @android.webkit.JavascriptInterface <methods>;
}

# Plugin classes are looked up by name when the bridge starts.
-keep public class * extends com.getcapacitor.Plugin

# Capacitor's core reads its own annotations at run time (@CapacitorPlugin
# permissions → aliases → Android permission strings). Capacitor's consumer
# rules keep the plugin classes but not the annotation types, so R8 renamed
# them and PushNotifications.checkPermissions() crashed the app with an NPE in
# Plugin.getPermissionStates (emulator, 11. 12. 2026, CHYBY #12). Keep the
# core and the annotations whole; they are small.
-keep class com.getcapacitor.** { *; }
-keep @interface com.getcapacitor.** { *; }
-keep @com.getcapacitor.annotation.CapacitorPlugin class * { *; }
-keepattributes RuntimeVisibleAnnotations,RuntimeVisibleParameterAnnotations,AnnotationDefault
