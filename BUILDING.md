Building LaunchME Retro for Android
===================================

This repository holds the complete source of the LaunchME Retro APK published on the release page. The release
APK is built from this repository with the commands below.

What you need
-------------

- Node.js 22 and npm.
- JDK 21.
- The Android SDK (platform 36 and build-tools 36), with `ANDROID_HOME` set or `android/local.properties` holding
  `sdk.dir`.
- The Android NDK `30.0.15729638` (SDK Manager). Gradle uses it only to strip the native libraries' debug symbols.
- ffmpeg on the `PATH` (it makes the game covers' sizes).

The commands below are for Windows. On Linux or macOS, `npm run dist` also works; for `npm run apk`, run
`./gradlew assembleFreeDebug` in `android/` after `npm run sync`.

Build it
--------

    npm ci
    npm run pack
    npm run dist -- --unsigned

- `npm run pack` checks the four homebrew games in `homebrew/` against the SHA-256 values in
  `homebrew/homebrew.json`, copies them into the APK's assets and writes `build/public`: the library, the covers and
  the notices shown under Settings → Licenses.
- `npm run dist` builds the launcher (Vite), copies it into the Android project (Capacitor) and runs Gradle's
  `assembleFreeRelease`. The APK and its SHA-256 go to `release/`.
- `npm run apk` builds a debug APK (`app.launchme.retro.debug`), which installs next to the release app.

A release APK must be signed to install. Put the path to your own key in a properties file (`storeFile`,
`storePassword`, `keyAlias`, `keyPassword`) and name it in `LM_FREE_KEYSTORE_PROPERTIES`, or save it as
`android/keystore.properties`. Then run `npm run dist` without `--unsigned`. An APK signed with another key cannot
install over the published app: Android asks you to uninstall it first, and uninstalling deletes its saves.

Where things are
----------------

| Folder | What it holds |
|---|---|
| `src/renderer`, `src/i18n` | The launcher's screens and their English and Spanish text |
| `src/bridge.ts`, `src/free.ts`, `src/hwcheck.ts` | The Android bridge between the screens and the app, About and the Licenses panel |
| `android/app/src/main` | The Android app: Capacitor activity, game activity (LibretroDroid), pause menu, touch pad, controllers |
| `android/app/src/free` | The app's name and id, its manifest (no internet permission) and the bsnes core |
| `homebrew/` | The four games, their licenses and the cover screenshots |
| `licenses/`, `THIRD-PARTY-NOTICES.md` | Every license, and where each component's source is |

The bsnes core (`android/app/src/free/jniLibs/arm64-v8a/libbsnes_libretro_android.so`) is the libretro team's
Android build. `THIRD-PARTY-NOTICES.md` names the bsnes source version, and the release page carries that source.
