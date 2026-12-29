"""Build the native Rally example. No Apple SDK files or Python packages required."""

from pathlib import Path
import os
import plistlib
import shutil
import struct
import subprocess
import zlib
from zipfile import ZipFile, ZipInfo

ROOT = Path(__file__).resolve().parents[1]
WORK = ROOT / "tmp" / "arm64"
SOURCE = ROOT / "examples" / "arm64"
EXE = ".exe" if os.name == "nt" else ""
ZIG = ROOT / "tmp" / "ios-demo" / "llvm" / "ziglang" / ("zig" + EXE)


def linker():
    if "LD64_LLD" in os.environ:
        return Path(os.environ["LD64_LLD"]).resolve()
    path = shutil.which("ld64.lld")
    if path:
        return Path(path)
    rust = subprocess.check_output(["rustc", "--print", "sysroot"], text=True).strip()
    return next((Path(rust) / "lib/rustlib").glob("*/bin/gcc-ld/ld64.lld" + EXE))


def imports(name, path, symbols):
    # Link-time declarations only. No framework code is included in the app.
    (WORK / (name + ".tbd")).write_text(
        "--- !tapi-tbd\n"
        "tbd-version: 4\n"
        "targets: [ arm64-ios ]\n"
        f"install-name: '{path}'\n"
        "exports:\n"
        "  - targets: [ arm64-ios ]\n"
        "    symbols: [ " + ", ".join(symbols.split()) + " ]\n"
        "...\n", encoding="ascii", newline="\n")


def icon(size):
    def chunk(tag, data):
        return struct.pack(">I", len(data)) + tag + data + struct.pack(">I", zlib.crc32(tag + data))

    def pixel(x, y):
        ink = (15, 23, 41)
        # A white ball and a pair of diagonally opposing paddles.
        if (x - 50) ** 2 + (y - 50) ** 2 < 11 ** 2:
            return 252, 252, 247
        if (x - 25) ** 2 + (y - max(25, min(y, 54))) ** 2 < 8 ** 2:
            return 255, 181, 120
        if (x - 75) ** 2 + (y - max(46, min(y, 75))) ** 2 < 8 ** 2:
            return 92, 230, 201
        return ink

    rows = bytearray()
    for y in range(size):
        rows.append(0)
        for x in range(size):
            samples = [pixel((x + i) * 100 / size, (y + j) * 100 / size)
                       for i in (0.125, 0.375, 0.625, 0.875) for j in (0.125, 0.375, 0.625, 0.875)]
            rows.extend(sum(channel) // len(channel) for channel in zip(*samples))
    header = struct.pack(">IIBBBBB", size, size, 8, 2, 0, 0, 0)
    return (b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", header) +
            chunk(b"IDAT", zlib.compress(rows)) + chunk(b"IEND", b""))


def build():
    WORK.mkdir(parents=True, exist_ok=True)
    zig = os.environ.get("ZIG", ZIG if ZIG.exists() else "zig")
    env = dict(os.environ, ZIG_LOCAL_CACHE_DIR=str(WORK / "ziglocal"),
               ZIG_GLOBAL_CACHE_DIR=str(WORK / "zigcache"))
    subprocess.run([
        zig, "-cc1", "-triple", "arm64-apple-ios14.0.0", "-target-cpu", "apple-a8",
        "-target-abi", "darwinpcs", "-fobjc-runtime=ios-14.0.0", "-x", "objective-c",
        "-emit-obj", "-Os", "-o", "Rally.o", SOURCE / "Rally.m",
    ], cwd=WORK, env=env, check=True)
    imports("System", "/usr/lib/libSystem.B.dylib", "dyld_stub_binder")
    imports("ObjC", "/usr/lib/libobjc.A.dylib", """
        _objc_msgSend _objc_alloc _objc_alloc_init _objc_release
        _objc_autoreleasePoolPush _objc_autoreleasePoolPop __objc_empty_cache
    """)
    imports("Foundation", "/System/Library/Frameworks/Foundation.framework/Foundation",
            "_OBJC_CLASS_$_NSString _OBJC_METACLASS_$_NSObject")
    imports("UIKit", "/System/Library/Frameworks/UIKit.framework/UIKit", """
        _UIApplicationMain _OBJC_METACLASS_$_UIResponder _OBJC_CLASS_$_UIResponder
        _OBJC_CLASS_$_UIWindow _OBJC_CLASS_$_UIViewController _OBJC_CLASS_$_UIView
        _OBJC_CLASS_$_UILabel _OBJC_CLASS_$_UIButton _OBJC_CLASS_$_UIColor
        _OBJC_CLASS_$_UIFont _OBJC_CLASS_$_UIScreen
    """)
    subprocess.run([
        linker(), "-arch", "arm64", "-platform_version", "ios", "14.0", "14.0",
        "-no_uuid", "-no_fixup_chains", "-no_objc_relative_method_lists",
        "Rally.o", "System.tbd", "ObjC.tbd", "Foundation.tbd", "UIKit.tbd", "-o", "Rally",
    ], cwd=WORK, check=True)
    binary = (WORK / "Rally").read_bytes()
    if struct.unpack_from("<4I", binary) != (0xfeedfacf, 0x100000c, 0, 2):
        raise ValueError("Expected an ARM64 Mach-O executable")
    info = plistlib.dumps({
        "CFBundleDevelopmentRegion": "en",
        "CFBundleDisplayName": "Rally",
        "CFBundleExecutable": "Rally",
        "CFBundleIcons": {"CFBundlePrimaryIcon": {"CFBundleIconFiles": ["AppIcon60x60"]}},
        "CFBundleIdentifier": "app.ifakeos.rally",
        "CFBundleInfoDictionaryVersion": "6.0",
        "CFBundleName": "Rally",
        "CFBundlePackageType": "APPL",
        "CFBundleShortVersionString": "1.0",
        "CFBundleVersion": "1",
        "CFBundleSupportedPlatforms": ["iPhoneOS"],
        "LSRequiresIPhoneOS": True,
        "MinimumOSVersion": "14.0",
        "UIDeviceFamily": [1],
        "UIRequiredDeviceCapabilities": ["arm64"],
        "UISupportedInterfaceOrientations": ["UIInterfaceOrientationPortrait"],
        "UILaunchScreen": {},
        "UIStatusBarHidden": True,
    })
    with ZipFile(SOURCE / "Rally.ipa", "w") as out:
        for name, content in [("Rally", binary), ("Info.plist", info),
                              ("AppIcon60x60@2x.png", icon(120)), ("AppIcon60x60@3x.png", icon(180))]:
            entry = ZipInfo("Payload/Rally.app/" + name)
            entry.create_system = 3
            entry.external_attr = (0o100755 if name == "Rally" else 0o100644) << 16
            out.writestr(entry, content)
    print("Built examples/arm64/Rally.ipa")


if __name__ == "__main__":
    build()
