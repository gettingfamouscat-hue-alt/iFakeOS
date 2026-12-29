# Counter

Counter is a 320 × 480 portrait UIKit sample for touchHLE. Its unsigned IPA contains a 32-bit ARMv6 Mach-O executable, Info.plist and a 57-pixel icon. The app targets iPhone OS 3.0 and uses bundle ID `app.ifakeos.counter`.

Tap **Add one** to increase the count and fill a segment. **Undo** subtracts one and stops at zero. **Reset** clears the display. The count starts at zero each time you launch the app.

## Run a self-check

From the folder containing touchHLE and its resources, run the following in PowerShell with the path to your IPA.

```powershell
.\touchHLE.exe "C:\path\to\Counter.ipa" --headless --args --check
```

The check launches the ARM application, creates the UIKit views and exercises the three button handlers. Expect the output `Counter: native UIKit self-check passed` and exit code 0. Launch normally to test pointer input and rendering.

## Rebuild on Windows x64

Use Python 3.12 and run the following from the Windows project folder. This puts an isolated copy of [Zig 0.13.0](https://pypi.org/project/ziglang/0.13.0/) and [touchHLE's open-source common-3.0 tools](https://github.com/touchHLE/common-3.0-sdk/releases/tag/v0.3.7) under `tmp/ios-demo`. No global installation, Apple device SDK or signing credentials are required.

```powershell
$work = 'tmp/ios-demo'
New-Item -ItemType Directory -Force -Path $work | Out-Null
python -m pip install --target "$work/llvm" --only-binary=:all: --no-deps ziglang==0.13.0
$url = 'https://github.com/touchHLE/common-3.0-sdk/releases/download/v0.3.7/common-3.0.sdk-windows-x86_64.tar.gz'
Invoke-WebRequest -Uri $url -OutFile "$work/oss-sdk.tar.gz"
$digest = (Get-FileHash -Algorithm SHA256 -LiteralPath "$work/oss-sdk.tar.gz").Hash
if ($digest -ne 'c616f77aa309cca34813f5f5a3207fc27e830d235dd3d45f352fe0db01fafc8e') {
    throw 'Unexpected SDK checksum'
}
tar -xzf "$work/oss-sdk.tar.gz" -C $work
python scripts/native-example.py
```

The script invokes Zig's Clang frontend and the common-3.0 linker. It generates the icon, writes the property list and packages the files in a fixed order with fixed timestamps. It replaces `examples/native/Counter.ipa`.

## Startup component

The executable links the unmodified startup object supplied by common-3.0 v0.3.7. Its [Csu sources](https://github.com/apple-oss-distributions/Csu/tree/ece0e9db9c1280f3e89671deec77b3562294c45e) are copyright Apple Inc. and Apple Computer, Inc. See the [build recipe](https://github.com/touchHLE/common-3.0-sdk/blob/v0.3.7/sources/csu/CMakeLists.txt) and the [Apple Public Source License](https://github.com/touchHLE/common-3.0-sdk/blob/v0.3.7/licenses/APSL). UIKit and Foundation are supplied at run time by touchHLE.
