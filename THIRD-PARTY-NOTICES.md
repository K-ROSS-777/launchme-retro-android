LaunchME Retro for Android v1.0.0: third-party notices
=====================================================

LaunchME Retro for Android is free software, licensed under the GNU General Public License v3.0
(`licenses/GPL-3.0.txt`). It is built with the components below, and it includes four homebrew games. Each component
and game keeps its own license. The license texts are in the `licenses` folder of the source repository and in the
app (Settings → Licenses). Where a license and this summary differ, the license wins.

No commercial games, copyrighted ROMs or console BIOS files are included.

**Source code.** The complete source of this app is at https://github.com/K-ROSS-777/launchme-retro-android. The
release page (https://github.com/K-ROSS-777/launchme-retro-android/releases/tag/v1.0.0) also carries the source of
the bsnes core at the version shipped. Each link below points to the version used.


Emulation
---------

**bsnes** libretro core 115 (`libbsnes_libretro_android.so`), by byuu (Near) and contributors, built by the libretro
team for Android (arm64-v8a, 2026-12-15).
- License: GNU General Public License v3.0 or later. Its libraries libco and nall are under the ISC license
  (`licenses/bsnes-LICENSE.txt`).
- Source: https://github.com/libretro/bsnes-libretro/tree/f9344df74b3a6de49996cd4841038443ef595502

**LibretroDroid** 0.14.0, by Filippo Scognamiglio (Swordfish90): runs the core on Android.
- License: GNU General Public License v3.0 (`licenses/GPL-3.0.txt`).
- Source: https://github.com/Swordfish90/LibretroDroid/tree/8835c3098514390a271e36983957f7bb5f40abf1
- It includes Oboe (Google, Apache License 2.0, `licenses/Apache-2.0.txt`) for sound and the libretro API header
  (the libretro team, MIT license).

**RadialGamePad** 2.0.0, by Filippo Scognamiglio (Swordfish90): the on-screen gamepad.
- License: GNU General Public License v3.0 (`licenses/GPL-3.0.txt`).
- Source: https://github.com/Swordfish90/RadialGamePad/tree/aed3bc77661ce400f580013571840332ca5f4a22


Application
-----------

**Capacitor** 8.5.2 (`@capacitor/android`, `@capacitor/core`) and **@capacitor/app** 8.1.2, by Ionic (Drifty Co.):
MIT license (`licenses/Capacitor-MIT.txt`). Source: https://github.com/ionic-team/capacitor and
https://github.com/ionic-team/capacitor-plugins

**Android Jetpack (AndroidX)** libraries (appcompat, core, core-splashscreen, coordinatorlayout, lifecycle and the
libraries they use), by Google: Apache License 2.0 (`licenses/Apache-2.0.txt`). Source:
https://android.googlesource.com/platform/frameworks/support

**Kotlin** standard library 2.2.20, **kotlinx.coroutines** 1.8.1 and **kotlinx.serialization** 1.7.3, by JetBrains,
and Guava's **listenablefuture** 1.0, by Google: Apache License 2.0 (`licenses/Apache-2.0.txt`). Source:
https://github.com/JetBrains/kotlin, https://github.com/Kotlin/kotlinx.coroutines,
https://github.com/Kotlin/kotlinx.serialization, https://github.com/google/guava

**LaunchME's own parts** (the launcher, its pictures, the logo, the interface sounds and the music, which are made by
code in the LaunchME source): GNU General Public License v3.0, as part of this app.


Bundled homebrew games
----------------------

All are free games made for the SNES by their authors, included unmodified as their licenses allow. Each game's
license is in `licenses/homebrew/<Title> - license.txt`.

| Game | Author | License | Source |
|---|---|---|---|
| Castle Platformer | undisbeliever | MIT; graphics CC0 (OpenGameArt: Jetrel, qubodup, Jason-Em) | https://github.com/undisbeliever/castle_platformer (v1.04) |
| Pipes | undisbeliever | MIT | https://github.com/undisbeliever/pipes (v1.02) |
| Bat Cave | undisbeliever | MIT; bat sprite CC0 (OpenGameArt: MoikMellah) | https://github.com/undisbeliever/bat-cave (v1.02) |
| Pink Wall | Luciano C. Siqueira | GPL-3.0; music is the PVSnesLib example module (MIT) | https://github.com/LucianoCSiqueira/pinkwall (v1.0.1) |

The covers of these games are screenshots taken by LaunchME.


Trademarks
----------

Nintendo, Super Nintendo and SNES are trademarks of Nintendo. Android is a trademark of Google LLC. LaunchME is an
independent project, not made, endorsed or sponsored by Nintendo, Google or any author listed above. Names are used
only to say which games, consoles and systems it works with.
