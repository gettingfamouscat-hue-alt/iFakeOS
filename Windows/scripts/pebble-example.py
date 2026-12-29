import os
from pathlib import Path
import plistlib
import runpy
import struct
import subprocess
import zlib
from zipfile import ZipInfo, ZipFile

root = Path(__file__).resolve().parents[1]
work = root / "tmp" / "arm64"
work.mkdir(parents=True,exist_ok=True)
source = root / "examples" / "arm64"
tools = runpy.run_path(str(root / "scripts" / "arm64-example.py"))
env = dict(os.environ, ZIG_LOCAL_CACHE_DIR=str(work / "ziglocal"), ZIG_GLOBAL_CACHE_DIR=str(work / "zigcache"))
imports = tools["imports"]
imports("PebbleSystem", "/usr/lib/libSystem.B.dylib", "dyld_stub_binder _snprintf")
imports("PebbleObjC", "/usr/lib/libobjc.A.dylib", """
    _objc_msgSend _objc_alloc _objc_alloc_init _objc_release _objc_opt_class _objc_storeStrong
    _objc_autoreleasePoolPush _objc_autoreleasePoolPop __objc_empty_cache
    _objc_retainAutoreleasedReturnValue _objc_retain _objc_autoreleaseReturnValue
    _objc_retainAutoreleaseReturnValue _objc_unsafeClaimAutoreleasedReturnValue
""")
imports("PebbleFoundation", "/System/Library/Frameworks/Foundation.framework/Foundation", """
    _NSStringFromClass _OBJC_METACLASS_$_NSObject ___CFConstantStringClassReference
    _OBJC_CLASS_$_NSUserDefaults _OBJC_CLASS_$_NSString
""")
imports("PebbleUIKit", "/System/Library/Frameworks/UIKit.framework/UIKit", """
    _UIApplicationMain _OBJC_METACLASS_$_UIResponder _OBJC_CLASS_$_UIResponder
    _OBJC_CLASS_$_UIWindow _OBJC_CLASS_$_UIViewController _OBJC_CLASS_$_UILabel
    _OBJC_CLASS_$_UIButton _OBJC_CLASS_$_UIColor _OBJC_CLASS_$_UIFont _OBJC_CLASS_$_UIScreen
    _OBJC_CLASS_$_UIImage _OBJC_CLASS_$_UIImageView
""")
for flag, extension in [("-emit-obj", "o"), ("-S", "s")]:
    subprocess.run([tools["ZIG"], "-cc1", "-triple", "arm64-apple-ios14.0.0", "-target-cpu", "apple-a8",
                    "-target-abi", "darwinpcs", "-fobjc-runtime=ios-14.0.0", "-fobjc-arc",
                    "-x", "objective-c", flag, "-Os", "-o", "Pebble." + extension, str(source / "Pebble.m")],
                   cwd=work,env=env, check=True)
subprocess.run([tools["linker"](), "-arch", "arm64", "-platform_version", "ios", "14.0", "14.0",
                "-no_uuid", "-no_fixup_chains", "-no_objc_relative_method_lists", "Pebble.o", "PebbleSystem.tbd",
                "PebbleObjC.tbd", "PebbleFoundation.tbd", "PebbleUIKit.tbd", "-o", "Pebble"], cwd=work,check=True)
info = plistlib.dumps({
    "CFBundleDisplayName": "Pebble",
    "CFBundleExecutable": "Pebble",
    "CFBundleIdentifier": "com.oakcreek.pebble",
    "CFBundleInfoDictionaryVersion": "6.0",
    "CFBundleName": "Pebble",
    "CFBundlePackageType": "APPL",
    "CFBundleShortVersionString": "1.0",
    "CFBundleVersion": "1",
    "CFBundleSupportedPlatforms": ["iPhoneOS"],
    "LSRequiresIPhoneOS": True,
    "MinimumOSVersion": "14.0",
    "CFBundleIconFile":"AppIcon.png",
    "UIDeviceFamily": [1],
    "UIRequiredDeviceCapabilities": ["arm64"],
    "UISupportedInterfaceOrientations": ["UIInterfaceOrientationPortrait"],
    "UILaunchScreen": {},
})
def stone():
    def chunk(tag, data):
        return struct.pack(">I",len(data))+tag+data+struct.pack(">I",zlib.crc32(tag+data))
    def pixel(x,y):
        for cx,cy,w,h,slope,color in [(90,46,28,19,-0.2,(103,208,222)),
                                     (94,90,47,23,0.08,(50,138,238)),
                                     (90,135,66,24,-0.025,(28,60,121))]:
            v=(y-cy-(x-cx)*slope)/h
            if ((x-cx)/w)**2+v**2<1:
                return tuple(min(255, int(k*(1-v*0.15))) for k in color)
        return (229,244,255) if (x-90)**2+(y-90)**2<88**2 else (255,255,255)
    pixels = bytearray()
    for y in range(180):
        pixels.append(0)
        for x in range(180):
            samples=[pixel(x+dx,y+dy) for dx in (0.25,0.75) for dy in (0.25,0.75)]
            pixels.extend(sum(ch)//4 for ch in zip(*samples))
    return (b"\x89PNG\r\n\x1a\n"+chunk(b"IHDR",struct.pack(">IIBBBBB",180,180,8,2,0,0,0))+
            chunk(b"IDAT",zlib.compress(pixels))+chunk(b"IEND",b""))

png=stone()
(work / "Stone.png").write_bytes(png)
with ZipFile(source / "Pebble.ipa", "w") as out:
    for filename, content in [("Pebble", (work / "Pebble").read_bytes()), ("Info.plist",info),("Stone.png",png), ("AppIcon.png",png)]:
        entry = ZipInfo("Payload/Pebble.app/" + filename)
        entry.create_system = 3
        entry.external_attr = (0o100755 if filename == "Pebble" else 0o100644) << 16
        out.writestr(entry, content)
