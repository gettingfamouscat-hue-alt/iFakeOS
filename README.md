# iFakeOS

Explore an iPhone-style Home Screen, switch between apps with a swipe, and customize the interface with optional tweaks. The Windows and iPhone editions have separate app libraries and different package support.

| Platform | Download | Getting started |
| --- | --- | --- |
| Windows x64 | [Portable ZIP · 1.3.0](https://github.com/gettingfamouscat-hue-alt/iFakeOS/releases/download/v1.3.0/iFakeOS-Windows-x64.zip) | Extract the entire ZIP. Open the unsigned **iFakeOS.exe** inside the folder. |
| iPhone · iOS 16 or later | [Unsigned IPA · 1.3.0](https://github.com/gettingfamouscat-hue-alt/iFakeOS/releases/download/v1.3.0-ios/iFakeOS.ipa) | Sign and provision the app for your device. See the [iPhone build instructions](#build-and-run). |

[Release notes and checksums](https://github.com/gettingfamouscat-hue-alt/iFakeOS/releases/tag/v1.3.0-ios) · [Windows guide](Windows/README.md) · [iPhone guide](#iphone)

<p align="center">
  <img src="Windows/screenshots/home-screen.png" width="23%" alt="Home Screen on Windows">
  <img src="Windows/screenshots/app-store.png" width="23%" alt="App Store in iFakeOS">
  <img src="Windows/screenshots/rally.png" width="23%" alt="Rally running in iFakeOS">
  <img src="Windows/screenshots/settings.png" width="23%" alt="Settings in iFakeOS">
</p>

## Windows

Hold the left mouse button and drag to swipe. Swipe up from the bottom edge to go Home or pause halfway to open the app switcher.

- Try **App Store → Rally → Get → Install → Open** to run a bundled ARM64 iPhone app.
- Press **Ctrl+I** to import a trusted local package. Find installed apps in **App Store → My Apps**.
- Turn on **Settings → Tweaks** to show Sileo and Zebra and install customization packages. Tweaks start off and affect only iFakeOS.

The experimental ARM64 runtime supports a small set of Objective-C, UIKit and Foundation features. SwiftUI apps, protected App Store downloads and most commercial iOS apps cannot run here. See the [Windows source and compatibility guide](Windows/README.md) for examples, supported formats and build instructions.

## iPhone

An interactive iPhone interface simulator for iOS 16 and later. A SwiftUI app hosts a local React interface in WKWebView. It uses a separate Safari view for web pages. Swipe left for App Library, right for Today View and up from the lower bar for Home. Swipe up and pause in the middle for the app switcher.

### Try the bundled apps

Open **App Store** on the first Home Screen page. Tap **Get**, confirm **Install** and tap **Open** in **My Apps**. Tap the information button to manage an app.

- **Rally** keeps score for two players. Tap **+1 Home** or **+1 Away** until a player reaches seven.
- **Pebble** lets you collect stones. Your count survives closing and reopening the app.
- **Hue** is a self-contained web app for making color palettes.

Rally and Pebble run their bundled ARM64 instructions in a WebAssembly worker with a small UIKit implementation. Only one ARM64 example stays in memory at a time. The worker uses code packaged with iFakeOS. Selecting another IPA with the same name or bundle identifier cannot replace that code.

### Customization

Turn on **Settings → Tweaks** to add **Sileo** and **Zebra** to Home. Open either manager. Under **Customize iFakeOS**, tap **Get** and confirm **Install**. Tap **Settings** on the same row or open **Settings → Customize Tweaks**. You can use the five included packages offline without importing any other app.

| Tweak | What you can change |
| --- | --- |
| Home Studio | Columns, icon sizes, shapes, labels, individual app names and widgets |
| Dock Studio | Glass, color, height, app order and an optional center shortcut |
| Lock Studio | Clock font, seconds, date, personal message and both shortcuts |
| Control Studio | Colors, layout, slider percentages and four shortcuts |
| Color Studio | Gradients, wallpaper effects, accent, status bar and icon colors |

Settings save automatically. **Apply Visual Tweaks** pauses or restores the effects. The main **Tweaks** switch starts off. Turning it off hides both package managers and preserves your installed packages and preferences. **Manage Package** lets you remove a tweak and reset its settings. These packages only activate features of iFakeOS.

### Packages

Sileo and Zebra search the offline catalog and share the same local package library. Tap + to choose an IPA or DEB in Files. Imports up to 96 MiB are stored in the app. Imported native binaries, system tweaks and installer scripts do not execute. The simulator cannot install apps onto the system Home Screen.

- Import a compatible m0d1fy 1.0 or 1.1 archive to access the built-in port. Its simulated setup, icon changes, dock and Lock Screen settings affect only iFakeOS. The original IPA is not included.
- Remote listings are for reference. Other IPAs can be inspected. Supported Debian packages use plain, gzip or legacy LZMA archives with a 32 MiB payload limit.

### Build and run

The iPhone build reads the shared CPU worker, image parser and two sample IPAs from the Windows folder. Keep that folder in the checkout. Only the root npm dependencies are required.

The GitHub Actions workflow produces an **unsigned arm64 device IPA** and a separate simulator screenshot. The device archive needs a valid Apple signature and provisioning for your device. It will not install directly from Files.

To run from source on a Mac with Xcode, Node.js and [XcodeGen](https://github.com/yonaskolb/XcodeGen), run

```sh
npm ci --ignore-scripts
npm run build
npm run check
xcodegen generate
open iFakeOS.xcodeproj
```

Choose the iFakeOS target and a team in Signing & Capabilities. Use a unique bundle identifier if needed, then select your device and run the app. See [Apple’s guide to running an app](https://developer.apple.com/documentation/xcode/running-your-app-on-simulated-or-physical-devices).

### Privacy and data

The interface, wallpaper, nine sample archives and catalog are bundled. Package imports stay local. Weather requests use Open-Meteo with Cupertino as the initial city. Cert Hub displays public status from NexSideloading. Maps uses OpenStreetMap. Camera access is requested when enabled. Phone, Messages, lock and connectivity controls are simulated.

Catalog metadata comes from the [BigBoss archive](https://cydia.olsro.fr/bigboss/index.html), [Chariz](https://repo.chariz.com/), [Havoc](https://havoc.app/), [Sileo](https://repo.getsileo.app/), [Zebra](https://getzbra.com/repo/) and [AltStore](https://cdn.altstore.io/file/altstore/apps.json). Third-party software notices are included in the app bundle.
