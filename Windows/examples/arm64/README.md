# Rally

Rally is an original two-player scoreboard for iPhone. Tap **+1 Home** or **+1 Away**. At six points the heading changes to **Match point**. The first team to reach seven wins. Tap **New match** to start over.

The included IPA contains a 64-bit ARM iPhoneOS executable, an Info.plist and two icon sizes. The app uses Objective-C with UIKit and Foundation. Its score, win conditions and reset logic live in the executable. The app keeps no data between launches.

The accompanying Pebble sample uses Objective-C ARC, UIImageView and NSUserDefaults. Use **Collect** to increase the count. Restart iFakeOS to check the saved value. Build it with `python scripts/pebble-example.py` using the same toolchain. Both IPAs are unsigned examples for the Windows emulator.

## Build

Run `python scripts/arm64-example.py` from the Windows project folder with Python 3.10 or newer. The build was tested with Zig 0.13.0 and ld64.lld 22.1.6 from Rust 1.97.0. Set `ZIG` and `LD64_LLD` to absolute tool paths to override discovery.

The script compiles Rally.m for arm64 iPhoneOS 14.0. It generates minimal text declarations for linking, then packages the result as `examples/arm64/Rally.ipa`. No Apple framework binaries or SDK files are included. The IPA is unsigned. A physical device build requires normal iOS signing and provisioning.

## Runtime requirements

The executable uses LC_MAIN and classic dyld bindings. It loads libSystem, libobjc, Foundation and UIKit. The app delegate constructs a UIWindow and UIViewController, then adds UIView, UILabel and UIButton instances programmatically. It uses CGRect and CGFloat values with the 64-bit Apple ARM calling convention. It requires no network access, other apps or web content.
