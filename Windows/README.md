# iFakeOS

A Windows x64 simulator with a 393 × 852 layout, a local app library, experimental ARM64 support and touchHLE support for early 32-bit iPhone apps. It starts with **Settings → Tweaks** turned off. The iPhone 11 Pro and iOS 26.0.1 labels describe the simulated profile. Windows does not boot iOS or perform a jailbreak.

Download the [portable Windows x64 ZIP](https://github.com/gettingfamouscat-hue-alt/iFakeOS/releases/download/v1.3.0/iFakeOS-Windows-x64.zip), extract the entire folder and open **iFakeOS.exe**. The executable is unsigned. See [Quick Start](Quick%20Start.txt) for controls and sample packages.

## Customization

Turn on **Settings → Tweaks** to add Sileo and Zebra to the first Home Screen page. Open either manager, find **Customize iFakeOS**, choose **Get** and confirm **Install**. Use the **Settings** button on the same row or go to **Settings → Customize Tweaks**. Turning off the main switch hides both managers, disables Debian package installation and pauses customizations. Your preferences and installed packages stay on the PC.

| Tweak | Controls |
| --- | --- |
| Home Studio | Four to six columns, icon sizes and shapes, individual app names and artwork, labels, widgets and motion |
| Dock Studio | Glass, color, size, corners, four app slots and an optional fifth shortcut |
| Lock Studio | Clock font, size, glow, date, message, alignment and lock shortcuts |
| Control Studio | Tile layouts, tint, opacity, spacing, slider position and shortcut assignments |
| Color Studio | Accents, status bar, gradients, wallpaper effects and icon filters |

Turn off **Apply Visual Tweaks** to pause effects while keeping the package managers. Each tweak also has its own switch and reset button. **Manage Package** removes the selected tweak and clears its preferences. Removing an active Studio restores the previous settings for that area.

For existing m0d1fy users, **Settings → Customize Tweaks → Quick Tweaks** contains the previous switches. An enabled Studio overrides the corresponding switches. The m0d1fy panel manages the visual effects, preferred package manager and restart logo.

## Opening sideloaded apps on Windows

Open **App Store → My Apps** on the first page, or find App Store with Home Screen Search. With Tweaks enabled it appears beside your installed apps. Tap **Open** to launch a compatible app. The information icon opens package details.

- **Rally** runs locally from its [64-bit iPhone IPA](examples/arm64/Rally.ipa). Tap **Get → Install → Open**. Its Objective-C executable implements the scoring, victory condition and reset.
- **Pebble** shows a PNG and persists a count across restarts. Press **Ctrl+I** and choose [Pebble.ipa](examples/arm64/Pebble.ipa), install it, and tap **Collect**. Preferences are isolated by file hash. Removing or replacing a package clears them.
- **Counter** is an original [native UIKit app](examples/native/README.md) compiled for ARMv6. Choose **Get → Install**, open Counter on Home and tap **Run App**. Use **Stop** or go Home to end the session.
- **touchHLE** runs the actual ARM code of [some early 32-bit iPhone apps](https://touchhle.org/faq.html). Compatibility depends on the app and the supported APIs. The iFakeOS launcher checks the main executable and its minimum OS version. It excludes protected binaries and modern ARM64 apps. It never converts SwiftUI apps to Windows code.
- Only open IPAs you trust. **Download & Run** fetches the [official Windows release](https://github.com/touchHLE/touchHLE/releases/tag/v0.3.0) once on a new PC. Its SHA-256 is verified before each extraction. The emulator receives a local copy of the verified IPA and runs without guest network access. Its saves live in the app profile under `Emulators/Saves`, separated by archive hash. Removing an app retains its saves.

- **m0d1fy** version 1.0 or 1.1 with bundle ID `app.m0d1fy.ios` opens a built-in port. Existing installations work without reimporting the IPA. The setup, restart, Home Screen and Lock Screen changes are simulated. Removing the package resets those settings.
- **Web apps** can run a supported bundled interface. Try the included Hue example.
- **Requires iOS** means the archive has no supported interface. If the publisher offers a website, choose **Link Web Version** from the Home Screen launch prompt and enter its official HTTPS address. **Save & Open** creates a Safari shortcut on that icon. Right-click the icon and select **Manage Package** to change or unlink it. This opens a separate website and cannot run the native app or transfer its data.

### ARM64 compatibility on Windows

The installer checks the executable, linked frameworks and imported functions. A launch candidate can still fail if it uses an unsupported Objective-C selector or lifecycle. The host verifies the installed archive digest again before launch. [Unicorn.js](https://github.com/AlexAltea/unicorn.js) emulates AArch64 instructions in a dedicated Web Worker. A small Objective-C bridge dispatches guest methods and implements a subset of UIKit and Foundation. App code receives no native Windows handles, Electron bridge or network services.

The supported format is a single unprotected ARM64 iPhoneOS executable up to 32 MiB in an IPA up to 128 MiB. The loader accepts classic dynamic bindings and a subset of chained fixups. The runtime supports programmatic app delegates, simple view controllers, windows, labels, buttons, basic colors and fonts, some scalar defaults and standalone PNGs in the main bundle. Up to two recently opened ARM64 guests remain in memory. A watchdog stops apps that stop responding.

The emulator has no general Swift runtime, SwiftUI, storyboard loader, Metal, App Store account services or support for protected apps. Most commercial iOS apps need APIs outside this subset. Use only trusted apps. The sample IPAs are unsigned development examples for iFakeOS.

## iPhone build

The [SwiftUI project](https://github.com/gettingfamouscat-hue-alt/iFakeOS) builds a separate [unsigned device IPA](https://github.com/gettingfamouscat-hue-alt/iFakeOS/releases/download/v1.3.0-ios/iFakeOS.ipa) for iOS 16 and later. Follow the [iPhone build guide](../README.md#iphone) to sign and provision for your device. The iPhone app has its own offline catalog and local library. It runs the bundled Rally, Pebble and Hue examples and includes the built-in m0d1fy simulation. It cannot install other apps on the system Home Screen.

## How packages work

In Sileo and Zebra, Search combines installed packages, Safari downloads and a saved catalog. You can select a repository under Sources and use Refresh to update the index. The catalog contains public package metadata from the [BigBoss archive](https://cydia.olsro.fr/bigboss/index.html), [Chariz](https://repo.chariz.com/), [Havoc](https://havoc.app/), [Sileo](https://repo.getsileo.app/), [Zebra](https://getzbra.com/repo/) and [AltStore](https://cdn.altstore.io/file/altstore/apps.json). Search queries stay on this PC.

Choose **Get** or right-click a result and select **Install** to review it. A catalog download must match an allowed source path, size up to 128 MiB and the published SHA-256. Some entries only offer **Info**. The checks establish that the file matches the index and cannot establish trust in a publisher. Review packages from sources you trust. Use **Ctrl+I** or right-click the wallpaper or an app icon in iFakeOS to import a local file. Right-click a saved package inside Safari Downloads to install it directly.

The installer reads each archive, displays a preview and verifies its SHA-256 again on install. It stores an inert copy and a manifest in the app's per-user Packages directory. The two package managers and Files share this index. Replacing the same identifier updates the stored copy. Removing it does not remove the original Windows file.

- **Debian archives** support plain, gzip, xz, LZMA and zstd tar members. IconBundles themes can replace built-in icons. Arkrome offers the simulator's Battery Percentage setting, which can also be changed in Settings after removal. These features use the simulator's own code.
- **IPA files** support XML and binary Info.plist and standalone PNG icons. Tap a compatible app on Home, in App Library or in the installed list to launch its web interface. Right-click a Home Screen icon for **Manage Package**. The reader looks for a main-bundle `index.html` in www, public, the bundle root, Web, dist or selected Flutter web asset folders with a matching main.dart.js. A separate sandboxed Chromium session serves only matching local resources. It has no Node or shell bridge. Apps that need native APIs or external services may fail. Older installations with more than 1,000 files may need reimporting to detect their web assets.
- The archive limit is 2 GiB, the expanded limit is 4 GiB and at most 100,000 entries are accepted. The file list displays up to 1,000 paths.
- This project does not include iOS, Apple's runtime, Apple ID services, carrier connectivity, device installation, signing or arbitrary package script execution. [Apple's deployment documentation](https://developer.apple.com/documentation/xcode/distributing-apps-to-your-development-devices) covers native app distribution.

## Data and online features

- Settings, notes, messages and schedules use local storage. Photos and imported music use IndexedDB. Lock Screen is visual only. Timers need the Clock app to remain open in the simulator.
- Weather uses [Open-Meteo](https://open-meteo.com/en/docs) for Cupertino by default. You can search for a different city in Weather. Maps opens [OpenStreetMap](https://www.openstreetmap.org/copyright).
- Safari uses an [Electron WebContentsView](https://www.electronjs.org/docs/latest/api/web-contents-view) and a separate persistent Chromium session with website permissions disabled. Searches go to DuckDuckGo. The download list shows the current session. Saved downloads remain on the PC.
- Cert Hub requests only the public list in the [NexSideloading API](https://sideloading.net/api/). Results come from the provider and may be out of date. The app does not upload package archives, request signing passwords or import certificates.

## Development on Windows

Use Node.js 24 and npm on Windows x64 with the .NET Framework 4.x compiler. The native window companion builds automatically. Run these commands in PowerShell from the repository root.

```powershell
cd Windows
npm.cmd ci
npm.cmd start
npm.cmd test
npm.cmd run dist
npm.cmd run smoke
npm.cmd run gestures
node tests/modify.cjs
node tests/store.cjs
node tests/studios.cjs
node tests/stock.cjs
node tests/legacy.cjs
node tests/arm64.cjs
node tests/arm64-defaults.cjs
```

The distribution script assembles the standalone folder using Electron, ASAR and resedit. Rebuild while the packaged app is closed or set `$env:IFAKE_STAGE='1'` to build and test in `release/next`. The smoke test launches the packaged executable with a fresh temporary profile. It tests search, installation, a local web download, restart, removal, theming and app launch. Screenshots go to `tmp`. For an optional live test, `node tests/catalog-live.cjs` downloads Arkrome into a disposable profile and tests the review, battery setting and removal.

The optional m0d1fy integration test uses a locally supplied `../M0D1FY/dist/m0d1fy-1.1.0.ipa` and skips if absent. The IPA is not included.

The gestures follow Apple's guides to [Quick Actions](https://support.apple.com/guide/iphone/perform-quick-actions-iphcc8f419db/ios), [App Library](https://support.apple.com/guide/iphone/find-and-use-your-apps-in-app-library-iph87abad19a/ios) and [switching apps](https://support.apple.com/en-tm/118408). Swipe from the bottom and hold in the middle for the switcher. In Settings, Display & Brightness includes Reduce Motion.

The original [wallpaper](public/wallpaper.png) was created with the built-in image generator. The app icons are SVG and the shell uses Inter. Third-party notices ship in the application folder.
