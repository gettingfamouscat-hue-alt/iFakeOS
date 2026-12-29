# iFakeOS for iPhone

An interactive iPhone interface simulator for iOS 16 and later. A SwiftUI app hosts a local React interface in WKWebView. It uses a separate Safari view for web pages. Swipe left for App Library, right for Today View and up from the lower bar for Home. Swipe up and pause in the middle for the app switcher.

## Customization

Open **Sileo** or **Zebra**. Under **Customize iFakeOS**, tap **Get** and confirm **Install**. Tap **Settings** on the same row or open **Settings → Tweaks**. You can use the five included packages offline without importing any other app.

| Tweak | What you can change |
| --- | --- |
| Home Studio | Columns, icon sizes, shapes, labels, individual app names and widgets |
| Dock Studio | Glass, color, height, app order and an optional center shortcut |
| Lock Studio | Clock font, seconds, date, personal message and both shortcuts |
| Control Studio | Colors, layout, slider percentages and four shortcuts |
| Color Studio | Gradients, wallpaper effects, accent, status bar and icon colors |

Settings save automatically. **Enable Tweaks** pauses or restores the effects. **Manage Package** lets you remove a tweak and reset its settings. These packages only activate features of iFakeOS.

## Packages

Sileo and Zebra search the offline catalog and share the same local package library. Tap + to choose an IPA or DEB in Files. Imports up to 96 MiB are stored in the app. Native binaries, system tweaks and installer scripts do not execute. The simulator cannot install apps onto the system Home Screen.

- Try the included Hue color palette. The example is a self-contained web page with no native binary.
- Import a compatible m0d1fy 1.0 or 1.1 archive to access the built-in port. Its simulated setup, icon changes, dock and Lock Screen settings affect only iFakeOS. The original IPA is not included.
- Remote listings are for reference. Other IPAs can be inspected. Supported Debian packages use plain, gzip or legacy LZMA archives with a 32 MiB payload limit.

## Build and run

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

## Privacy and data

The interface, wallpaper, seven sample archives and catalog are bundled. Package imports stay local. Weather requests use Open-Meteo with Cupertino as the initial city. Cert Hub displays public status from NexSideloading. Maps uses OpenStreetMap. Camera access is requested when enabled. Phone, Messages, lock and connectivity controls are simulated.

Catalog metadata comes from the [BigBoss archive](https://cydia.olsro.fr/bigboss/index.html), [Chariz](https://repo.chariz.com/), [Havoc](https://havoc.app/), [Sileo](https://repo.getsileo.app/), [Zebra](https://getzbra.com/repo/) and [AltStore](https://cdn.altstore.io/file/altstore/apps.json). Third-party software notices are included in the app bundle.
