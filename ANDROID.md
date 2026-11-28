# Android app

The APK contains the messenger interface and connects to the existing HTTPS
server at `https://arkadyyyy.ddns.net`. The browser website is not needed on
the phone. The server must be running and the phone needs an internet
connection; accounts, messages, and voice files continue to use the server's
existing data directory.

## Build a debug APK on Windows

The build needs JDK 17 and the Android SDK. On this PC they are installed at:

- JDK 17: `C:\Users\Admin\AppData\Local\Temp\opencode\niti-build\jdk\jdk-17.0.21.1+2`
- Android SDK: `C:\Users\Admin\AppData\Local\Android\Sdk`
  (`platform-tools`, `platforms;android-34`, `build-tools;34.0.0`)

`android/local.properties` points Gradle at the SDK. For a normal terminal:

```powershell
$env:JAVA_HOME = "C:\Users\Admin\AppData\Local\Temp\opencode\niti-build\jdk\jdk-17.0.21.1+2"
$env:ANDROID_HOME = "C:\Users\Admin\AppData\Local\Android\Sdk"
$env:ANDROID_SDK_ROOT = $env:ANDROID_HOME
$env:Path = "$env:JAVA_HOME\bin;$env:Path"
npm run android:apk
```

The debug APK is written to
`android/app/build/outputs/apk/debug/app-debug.apk`.

## Publish the APK on the website

```powershell
npm run release:android
```

This builds the APK and copies it to `site/downloads/niti-<version>.apk`
using the current version from `version.json`. The `/download` page reads the
file size and availability from `GET /api/version` automatically.

## Versioning

`version.json` is the source of truth. Bump it with:

```powershell
npm run version:bump -- patch --note "Что изменилось"
```

The script updates `version.json`, `package.json`, Android
`versionCode`/`versionName`, and `windows/package.json`. Rebuild the APK after
every site change so the bundled interface stays current.

The API address for the APK is set in `.env.android`. The backend must allow
the app's `https://localhost` origin and be reachable at that HTTPS address.
