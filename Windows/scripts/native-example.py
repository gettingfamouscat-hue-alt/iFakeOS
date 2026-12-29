"""Compile and package the original Counter demo for touchHLE."""

import os
from pathlib import Path
import plistlib
import struct
import subprocess
from zipfile import ZIP_STORED, ZipFile, ZipInfo
import zlib

ROOT = Path(__file__).resolve().parents[1]
WORK = ROOT / "tmp" / "ios-demo"
SOURCE = ROOT / "examples" / "native"
SDK = WORK / "common-3.0.sdk"
EXE = ".exe" if os.name == "nt" else ""
ZIG = WORK / "llvm" / "ziglang" / ("zig" + EXE)
LD = SDK / "usr" / "bin" / ("ld" + EXE)


def icon():
    """A 57-point tally mark icon, with no external artwork."""
    def chunk(name, body):
        return struct.pack(">I", len(body)) + name + body + struct.pack(">I", zlib.crc32(name + body))

    def pixel(x, y):
        ink = (20, 30 + int(y / 4), 61 + int(y / 5))
        if any((x - k)**2 + (y - max(15, min(42, y)))**2 < 2.1**2 for k in [14, 24, 34, 44]):
            ink = (125, 245, 207)
        if 8 < x < 50 and abs(0.45 * (x - 29) + y - 29) < 2.4:
            ink = (250, 251, 255)
        return ink

    rows = bytearray()
    for y in range(57):
        rows.append(0)
        for x in range(57):
            samples = [pixel(x + i / 4, y + j / 4) for i in range(4) for j in range(4)]
            rows.extend(sum(channel) // len(channel) for channel in zip(*samples))
    header = struct.pack(">IIBBBBB", 57, 57, 8, 2, 0, 0, 0)
    return b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", header) + chunk(b"IDAT", zlib.compress(rows)) + chunk(b"IEND", b"")


def build():
    WORK.mkdir(parents=True, exist_ok=True)
    env = dict(os.environ, ZIG_LOCAL_CACHE_DIR=str(WORK / "ziglocal"),
               ZIG_GLOBAL_CACHE_DIR=str(WORK / "zigcache"))
    subprocess.run([
        ZIG, "-cc1", "-triple", "armv6-apple-ios3.0.0", "-target-cpu", "arm1176jzf-s",
        "-target-abi", "apcs-gnu", "-mfloat-abi", "soft", "-fobjc-runtime=ios-3.0.0",
        "-x", "objective-c", "-emit-obj", "-Os", "-o", "Counter.o", SOURCE / "Counter.m",
    ], cwd=WORK, env=env, check=True)
    subprocess.run([
        LD, "-arch", "armv6", "-ios_version_min", "3.0", "-syslibroot", SDK,
        "-no_uuid", SDK / "usr/lib/crt1.o", "Counter.o", "-lSystem", "-lobjc",
        "-framework", "UIKit", "-framework", "Foundation", "-o", "Counter",
    ], cwd=WORK, check=True)
    binary = (WORK / "Counter").read_bytes()
    if struct.unpack_from("<4I", binary) != (0xfeedface, 12, 6, 2):
        raise ValueError("Expected an ARMv6 Mach-O executable")
    info = plistlib.dumps({
        "CFBundleDevelopmentRegion": "en",
        "CFBundleDisplayName": "Counter",
        "CFBundleExecutable": "Counter",
        "CFBundleIconFile": "Icon.png",
        "CFBundleIdentifier": "app.ifakeos.counter",
        "CFBundleInfoDictionaryVersion": "6.0",
        "CFBundleName": "Counter",
        "CFBundlePackageType": "APPL",
        "CFBundleShortVersionString": "1.0",
        "CFBundleVersion": "1",
        "CFBundleSupportedPlatforms": ["iPhoneOS"],
        "LSRequiresIPhoneOS": True,
        "MinimumOSVersion": "3.0",
        "UIDeviceFamily": [1],
        "UIPrerenderedIcon": True,
        "UIStatusBarHidden": True,
    })
    with ZipFile(SOURCE / "Counter.ipa", "w", compression=ZIP_STORED) as out:
        for filename, data, mode in [
            ("Counter", binary, 0o100755), ("Info.plist", info, 0o100644), ("Icon.png", icon(), 0o100644)
        ]:
            entry = ZipInfo("Payload/Counter.app/" + filename)
            entry.create_system = 3
            entry.external_attr = mode << 16
            out.writestr(entry, data)
    print("Built examples/native/Counter.ipa")


if __name__ == "__main__":
    build()
