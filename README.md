LaunchME Retro for Android v1.0.1
=================================

*Español: ver LEEME.md.*

LaunchME Retro is a free retro game launcher for Android phones and tablets. It shows your games as a library you
browse by touch or with a controller, and plays Super Nintendo games with the bsnes emulator: on-screen gamepad,
controller support, a pause menu, a saved point you can come back to, and play time.

LaunchME is free and will never be sold.

Website: https://launchme-retro.vercel.app

> LaunchME is an independent game library organizer and launcher. No commercial games, copyrighted ROMs, or
> proprietary console BIOS files are included with this software.

It comes with four free homebrew SNES games, so there is something to play right away: Castle Platformer, Pipes,
Bat Cave and Pink Wall. They were made by their authors and are shared under their own licenses (see below).


What you need
-------------

- Android 7.0 or newer, on a 64-bit ARM device (arm64-v8a: almost every phone and tablet from the last several years).
- About 30 MB of free space.
- A controller is optional: there is an on-screen gamepad. Bluetooth and USB controllers work too.


Install it
----------

LaunchME Retro is not on Google Play. You install the APK file from the official release page:
https://github.com/K-ROSS-777/launchme-retro-android/releases

1. On your phone or tablet, open the release page and download `LaunchME-Retro-Android-1.0.1.apk`.
2. Open the downloaded file. Android asks whether the app you downloaded it with (your browser or Files) may
   install unknown apps. Allow it for that app, go back, and tap **Install**.
3. Google Play Protect may say the app is unknown to it. LaunchME Retro is signed by its author but not published on
   Google Play. Install it anyway only if you downloaded it from the official release page above.

To check the file before you install it, compare its SHA-256 with `LaunchME-Retro-Android-1.0.1.apk.sha256` on the
release page.

To update, install a newer APK from the release page over this one: your saved games and play time stay. Uninstalling
the app deletes them.


Using it
--------

- Tap a game (or press **A** on a controller) to play it. **Y** marks a favorite.
- In a game, the pause button at the top left, the device's **Back** button, or the controller's **Guide** button (or
  **Select + Start**) opens the menu: Resume, Save here, Load saved point, Restart game, Save and quit.
- Games you quit with **Save and quit** appear in the **Continue** row with a picture of where you stopped.
- The gear button at the top right (or **Select** on a controller) opens Settings: language, picture, sounds,
  controllers, play stats, About and Licenses.
- The language follows your device (English or Spanish). Change it in Settings → Language.

LaunchME Retro does not use the internet: it does not even ask for internet access. It has no ads and no tracking, and
everything it keeps stays on your device.


Licenses
--------

LaunchME Retro for Android is free software: you can share it and change it under the terms of the GNU General
Public License v3.0 (`licenses/GPL-3.0.txt`). Its complete source is in this repository:
https://github.com/K-ROSS-777/launchme-retro-android (how to build it: `BUILDING.md`)

It is built with the bsnes core, LibretroDroid and RadialGamePad (GPL), Capacitor (MIT), Android Jetpack and Kotlin
(Apache 2.0), and includes the four homebrew games. `THIRD-PARTY-NOTICES.md` lists every component, its license and
where to get its source; the license texts are in the `licenses` folder, and in the app under Settings → Licenses.

Nintendo, Super Nintendo and SNES are trademarks of Nintendo. Android is a trademark of Google LLC. LaunchME is not
made, endorsed or sponsored by Nintendo or Google.
