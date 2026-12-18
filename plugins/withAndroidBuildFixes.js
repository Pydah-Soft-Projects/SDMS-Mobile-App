const fs = require('fs');
const path = require('path');
const {
  withGradleProperties,
  withAppBuildGradle,
  withAndroidStyles,
  withDangerousMod,
} = require('@expo/config-plugins');

/**
 * Expo Config Plugin to:
 * 1. Enable R8 minification, resource shrinking, and proguard-android-optimize.txt
 *    so Google Play DEX obfuscation exceeds the 25% threshold.
 * 2. Enable Android edge-to-edge and strip deprecated statusBarColor / navigationBarColor
 *    theme items from styles.xml for Android 15 compatibility.
 */
const withAndroidBuildFixes = (config) => {
  // 1. Set R8 & edge-to-edge flags in android/gradle.properties
  config = withGradleProperties(config, (modConfig) => {
    const props = modConfig.modResults;
    const desired = {
      'android.enableMinifyInReleaseBuilds': 'true',
      'android.enableShrinkResourcesInReleaseBuilds': 'true',
      edgeToEdgeEnabled: 'true',
    };

    for (const [key, value] of Object.entries(desired)) {
      const existing = props.find((item) => item.type === 'property' && item.key === key);
      if (existing) {
        existing.value = value;
      } else {
        props.push({ type: 'property', key, value });
      }
    }

    return modConfig;
  });

  // 2. Use proguard-android-optimize.txt in android/app/build.gradle for full R8 obfuscation
  config = withAppBuildGradle(config, (modConfig) => {
    if (modConfig.modResults.language === 'groovy') {
      modConfig.modResults.contents = modConfig.modResults.contents.replace(
        /getDefaultProguardFile\((['"])proguard-android\.txt\1\)/g,
        'getDefaultProguardFile("proguard-android-optimize.txt")'
      );
    }
    return modConfig;
  });

  // 3. Remove deprecated statusBarColor / navigationBarColor items from AppTheme in styles.xml
  config = withAndroidStyles(config, (modConfig) => {
    const styles = modConfig.modResults?.resources?.style;
    if (Array.isArray(styles)) {
      const appTheme = styles.find((s) => s.$ && s.$.name === 'AppTheme');
      if (appTheme && Array.isArray(appTheme.item)) {
        appTheme.item = appTheme.item.filter(
          (item) =>
            item.$?.name !== 'android:statusBarColor' &&
            item.$?.name !== 'android:navigationBarColor'
        );
      }
    }
    return modConfig;
  });

  // 4. Write R8-friendly proguard-rules.pro (no blanket -keep rules that block obfuscation)
  config = withDangerousMod(config, [
    'android',
    async (modConfig) => {
      const proguardPath = path.join(
        modConfig.modRequest.platformProjectRoot,
        'app',
        'proguard-rules.pro'
      );

      const proguardRules = `# Project-specific R8 / ProGuard rules
# React Native and Expo AARs provide their own consumer-proguard-rules.pro for JNI/@DoNotStrip/@ReactProp.
# Avoid blanket "-keep class com.facebook.react.**" or "-keep class expo.modules.**" rules so R8 can
# properly optimize and obfuscate DEX classes (>25% for Google Play DEX optimization).

-keepclassmembers class * {
    @com.facebook.proguard.annotations.DoNotStrip *;
    @com.facebook.react.uimanager.annotations.ReactProp *;
    @com.facebook.react.uimanager.annotations.ReactPropGroup *;
}

# Preserve Expo module entrypoints while allowing internal obfuscation
-keep class * extends expo.modules.kotlin.modules.Module {
    public <init>(...);
}

# Preserve Kotlin metadata, annotations, and Expo Record/Field reflection (needed by expo-local-authentication AuthOptions)
-keepattributes *Annotation*,Signature,InnerClasses,EnclosingMethod
-keep class kotlin.Metadata { *; }
-keep @interface expo.modules.kotlin.records.Field { *; }
-keep @interface expo.modules.kotlin.records.Required { *; }
-keep class * implements expo.modules.kotlin.records.Record { *; }
-keepclassmembers class * implements expo.modules.kotlin.records.Record {
    <fields>;
    <methods>;
}
-keepclassmembers class * {
    @expo.modules.kotlin.records.Field *;
}
-keep enum * implements expo.modules.kotlin.types.Enumerable { *; }
-keep class expo.modules.localauthentication.** { *; }
-keep class expo.modules.kotlin.records.** { *; }

# Preserve Google Play In-App Updates native module & Play Core callbacks under R8
-keep class com.sudoplz.rninappupdates.** { *; }
-keep class com.google.android.play.core.appupdate.** { *; }

# Suppress harmless missing-class warnings from OkHttp/Okio/Conscrypt
-dontwarn okhttp3.**
-dontwarn okio.**
-dontwarn javax.annotation.**
-dontwarn org.conscrypt.**
-dontwarn org.bouncycastle.**
-dontwarn org.openjsse.**
`;

      fs.writeFileSync(proguardPath, proguardRules, 'utf8');
      return modConfig;
    },
  ]);

  return config;
};

module.exports = withAndroidBuildFixes;
