// Windows x64 companion to iFakeOS. Only the SDL window of the sibling
// touchHLE process launched by this instance of iFakeOS can be modified.
using System;
using System.Diagnostics;
using System.Globalization;
using System.IO;
using System.Runtime.InteropServices;
using System.Text;
using System.Threading;

internal static class EmulatorFrame
{
    [StructLayout(LayoutKind.Sequential)]
    struct Rect { public int Left, Top, Right, Bottom; }
    [StructLayout(LayoutKind.Sequential)]
    struct Point { public int X, Y; }
    [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)]
    struct ProcessEntry
    {
        public int Size, Usage, Id;
        public UIntPtr Heap;
        public int Module, Threads, Parent, Priority, Flags;
        [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 260)] public string Name;
    }

    delegate bool WindowVisitor(IntPtr window, IntPtr data);
    [DllImport("kernel32.dll")] static extern IntPtr CreateToolhelp32Snapshot(uint flags, uint pid);
    [DllImport("kernel32.dll", CharSet = CharSet.Unicode)] static extern bool Process32FirstW(IntPtr snapshot, ref ProcessEntry entry);
    [DllImport("kernel32.dll", CharSet = CharSet.Unicode)] static extern bool Process32NextW(IntPtr snapshot, ref ProcessEntry entry);
    [DllImport("kernel32.dll")] static extern bool CloseHandle(IntPtr handle);
    [DllImport("user32.dll")] static extern IntPtr SetThreadDpiAwarenessContext(IntPtr context);
    [DllImport("user32.dll")] static extern bool EnumWindows(WindowVisitor visit, IntPtr data);
    [DllImport("user32.dll")] static extern uint GetWindowThreadProcessId(IntPtr window, out int pid);
    [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern int GetClassNameW(IntPtr window, StringBuilder name, int size);
    [DllImport("user32.dll")] static extern bool GetClientRect(IntPtr window, out Rect rect);
    [DllImport("user32.dll")] static extern bool GetWindowRect(IntPtr window, out Rect rect);
    [DllImport("user32.dll")] static extern bool ClientToScreen(IntPtr window, ref Point point);
    [DllImport("user32.dll")] static extern bool IsIconic(IntPtr window);
    [DllImport("user32.dll")] static extern bool IsWindowVisible(IntPtr window);
    [DllImport("user32.dll")] static extern IntPtr GetWindowLongPtrW(IntPtr window, int field);
    [DllImport("user32.dll")] static extern IntPtr SetWindowLongPtrW(IntPtr window, int field, IntPtr value);
    [DllImport("user32.dll")] static extern bool SetWindowPos(IntPtr window, IntPtr after, int x, int y, int w, int h, uint flags);
    [DllImport("user32.dll")] static extern bool PostMessageW(IntPtr window, uint message, IntPtr wParam, IntPtr lParam);

    const int Owner = -8, Style = -16, Extended = -20;
    const uint Child = 0x40000000, Popup = 0x80000000, Frame = 0x00CF0000;
    const uint ToolWindow = 0x80, TopMost = 0x08, ExtraFrame = 0x00060301;
    const uint NoSize = 1, NoMove = 2, NoOrder = 4, NoActivate = 16, FrameChanged = 32;
    const uint Show = 64, Hide = 128, NoOwnerOrder = 512;
    const uint Quiet = NoOrder | NoActivate | NoOwnerOrder;
    static readonly IntPtr Zero = IntPtr.Zero;
    static readonly AutoResetEvent Changed = new AutoResetEvent(false);
    static volatile bool closing;
    static volatile int[] requested;
    static Process host, emulator;
    static IntPtr owner, guest;
    static int sourceWidth, sourceHeight;

    static bool IsSiblingPair(int parent, int helper, int player)
    {
        IntPtr snapshot = CreateToolhelp32Snapshot(2, 0);
        if (snapshot == new IntPtr(-1)) return false;
        try
        {
            bool foundHelper = false, foundPlayer = false;
            var entry = new ProcessEntry { Size = Marshal.SizeOf(typeof(ProcessEntry)) };
            if (!Process32FirstW(snapshot, ref entry)) return false;
            do
            {
                if (entry.Parent != parent) continue;
                if (entry.Id == helper) foundHelper = true;
                if (entry.Id == player) foundPlayer = true;
            } while (Process32NextW(snapshot, ref entry));
            return foundHelper && foundPlayer;
        }
        finally { CloseHandle(snapshot); }
    }

    static bool Same(string a, string b) { return String.Equals(a, b, StringComparison.OrdinalIgnoreCase); }
    static uint Bits(IntPtr hwnd, int field) { return unchecked((uint)GetWindowLongPtrW(hwnd, field).ToInt64()); }
    static bool Belongs(IntPtr hwnd, Process process, string prefix)
    {
        int pid;
        if (hwnd == Zero || process.HasExited || GetWindowThreadProcessId(hwnd, out pid) == 0 ||
            pid != process.Id || (Bits(hwnd, Style) & Child) != 0) return false;
        var name = new StringBuilder(128);
        return GetClassNameW(hwnd, name, name.Capacity) > 0 &&
            name.ToString().StartsWith(prefix, StringComparison.OrdinalIgnoreCase);
    }

    static bool Validate(string[] args)
    {
        int hostId, emulatorId;
        long handle;
        if (args.Length != 3 || !Int32.TryParse(args[0], out hostId) || !Int64.TryParse(args[1], out handle) ||
            !Int32.TryParse(args[2], out emulatorId) || hostId <= 0 || emulatorId <= 0 ||
            hostId == emulatorId || handle <= 0) return false;
        using (Process self = Process.GetCurrentProcess())
        {
            if (self.Id == emulatorId || !IsSiblingPair(hostId, self.Id, emulatorId)) return false;
            host = Process.GetProcessById(hostId);
            emulator = Process.GetProcessById(emulatorId);
            owner = new IntPtr(handle);
            var exe = new FileInfo(host.MainModule.FileName);
            var helper = new FileInfo(self.MainModule.FileName);
            var player = new FileInfo(emulator.MainModule.FileName);
            var run = player.Directory;
            if (!Same(exe.Name, "iFakeOS.exe") && !Same(exe.Name, "electron.exe")) return false;
            if (!Same(helper.Name, "EmulatorFrame.exe") ||
                (!Same(helper.DirectoryName, Path.Combine(exe.DirectoryName, "resources")) &&
                 !Same(helper.Directory.Name, "tmp"))) return false;
            return Same(player.Name, "touchHLE.exe") && run.Parent != null &&
                Same(run.Parent.Name, "Emulators") && run.Name.StartsWith("run-", StringComparison.Ordinal) &&
                run.Name.Length > 4 && self.SessionId == host.SessionId && self.SessionId == emulator.SessionId &&
                host.StartTime <= emulator.StartTime && Belongs(owner, host, "Chrome_WidgetWin_");
        }
    }

    static IntPtr FindWindow()
    {
        IntPtr candidate = Zero;
        EnumWindows(delegate(IntPtr window, IntPtr data) {
            int pid;
            Rect size;
            // The console executable starts with SW_HIDE. That startup flag
            // can also hide SDL's first window until we explicitly place it.
            if (GetWindowThreadProcessId(window, out pid) != 0 && pid == emulator.Id &&
                Belongs(window, emulator, "SDL") &&
                GetWindowLongPtrW(window, Owner) == Zero && (Bits(window, Extended) & TopMost) == 0 &&
                GetClientRect(window, out size) && size.Right >= 64 && size.Bottom >= 64)
            {
                candidate = window;
                return false;
            }
            return true;
        }, Zero);
        return candidate;
    }

    static bool Attach()
    {
        Rect size;
        if (!Belongs(guest, emulator, "SDL") || !GetClientRect(guest, out size) ||
            size.Right < 64 || size.Bottom < 64 || GetWindowLongPtrW(guest, Owner) != Zero) return false;
        sourceWidth = size.Right;
        sourceHeight = size.Bottom;
        uint style = Bits(guest, Style), extended = Bits(guest, Extended);
        // GWLP_HWNDPARENT on a top-level window assigns its owner. SDL retains
        // its own native popup, OpenGL surface, event loop and keyboard focus.
        SetWindowLongPtrW(guest, Owner, owner);
        if (GetWindowLongPtrW(guest, Owner) != owner) return false;
        SetWindowLongPtrW(guest, Style, new IntPtr((style & ~Frame) | Popup));
        SetWindowLongPtrW(guest, Extended, new IntPtr((extended & ~ExtraFrame) | ToolWindow));
        if ((Bits(guest, Style) & (Frame | Popup)) == Popup &&
            (Bits(guest, Extended) & (ExtraFrame | ToolWindow)) == ToolWindow &&
            SetWindowPos(guest, Zero, 0, 0, 0, 0, Quiet | NoMove | NoSize | FrameChanged | Hide)) return true;
        if (Belongs(guest, emulator, "SDL") && GetWindowLongPtrW(guest, Owner) == owner)
        {
            SetWindowLongPtrW(guest, Owner, Zero);
            SetWindowLongPtrW(guest, Style, new IntPtr(style));
            SetWindowLongPtrW(guest, Extended, new IntPtr(extended));
            SetWindowPos(guest, Zero, 0, 0, 0, 0, Quiet | NoMove | NoSize | FrameChanged | Show);
        }
        return false;
    }

    static void ReadCommands()
    {
        try
        {
            string line;
            while ((line = Console.ReadLine()) != null && line != "close")
            {
                if (line == "hide") requested = null;
                else
                {
                    var parts = line.Split(new[] { ' ' }, StringSplitOptions.RemoveEmptyEntries);
                    if (parts.Length != 5 || parts[0] != "place") continue;
                    var bounds = new int[4];
                    bool valid = true;
                    for (int i = 0; i < 4; i++)
                        if (!Int32.TryParse(parts[i + 1], out bounds[i]) || bounds[i] < 0 || bounds[i] > 65535) valid = false;
                    if (!valid || bounds[2] == 0 || bounds[3] == 0) continue;
                    requested = bounds;
                }
                Changed.Set();
            }
        }
        catch (IOException) { }
        finally { closing = true; Changed.Set(); }
    }

    static bool Place(int[] box, bool refresh)
    {
        Rect area, actual, size;
        var point = new Point();
        if (box == null || IsIconic(owner) || !IsWindowVisible(owner) ||
            !GetClientRect(owner, out area) || !ClientToScreen(owner, ref point) ||
            box[0] >= area.Right || box[1] >= area.Bottom)
        {
            if (IsWindowVisible(guest)) SetWindowPos(guest, Zero, 0, 0, 0, 0, Quiet | NoSize | NoMove | Hide);
            return true;
        }
        int w = Math.Min(box[2], area.Right - box[0]), h = Math.Min(box[3], area.Bottom - box[1]);
        // Some apps rotate SDL during startup. Preserve the original aspect
        // ratio across subsequent pixel rounding and host monitor changes.
        if (GetClientRect(guest, out size) && size.Right > 1 && size.Bottom > 1 &&
            size.Right != size.Bottom && (size.Right > size.Bottom) != (sourceWidth > sourceHeight))
        {
            int previous = sourceHeight;
            sourceHeight = sourceWidth;
            sourceWidth = previous;
            refresh = true;
        }
        // Preserve SDL's native drawable. Enlarging just the window on scaled
        // displays can leave the GL viewport and the input grid misaligned.
        double scale = Math.Min(1.0, Math.Min((double)w / sourceWidth, (double)h / sourceHeight));
        int width = Math.Max(1, (int)Math.Round(sourceWidth * scale));
        int height = Math.Max(1, (int)Math.Round(sourceHeight * scale));
        int x = point.X + box[0] + (w - width) / 2;
        int y = point.Y + box[1] + (h - height) / 2;
        if (!refresh && IsWindowVisible(guest) && GetWindowRect(guest, out actual) &&
            actual.Left == x && actual.Top == y && actual.Right == x + width && actual.Bottom == y + height)
            return true;
        if (!SetWindowPos(guest, Zero, x, y, width, height, Quiet | Show) || !GetWindowRect(guest, out actual))
            return false;
        Console.WriteLine("placed {0} {1} {2} {3}", actual.Left, actual.Top, actual.Right - actual.Left, actual.Bottom - actual.Top);
        return true;
    }

    static bool Run(string[] args)
    {
        // All coordinates, including ClientToScreen and GetWindowRect, must be
        // in the host's physical screen pixels, even with mixed DPI monitors.
        if (SetThreadDpiAwarenessContext(new IntPtr(-4)) == Zero &&
            SetThreadDpiAwarenessContext(new IntPtr(-3)) == Zero) return false;
        if (!Validate(args)) return false;
        new Thread(ReadCommands) { IsBackground = true }.Start();
        var wait = Stopwatch.StartNew();
        while (wait.ElapsedMilliseconds < 12000 && !emulator.HasExited && Belongs(owner, host, "Chrome_WidgetWin_"))
        {
            guest = FindWindow();
            if (guest != Zero) break;
            Changed.WaitOne(35);
        }
        if (guest == Zero || !Attach()) return false;
        try
        {
            Console.WriteLine("ready");
            int[] previous = null;
            while (!closing && Belongs(owner, host, "Chrome_WidgetWin_") &&
                Belongs(guest, emulator, "SDL") && GetWindowLongPtrW(guest, Owner) == owner)
            {
                var current = requested;
                if (!Place(current, previous != current)) break;
                previous = current;
                Changed.WaitOne(45);
            }
        }
        finally
        {
            if (Belongs(guest, emulator, "SDL") && GetWindowLongPtrW(guest, Owner) == owner)
                PostMessageW(guest, 0x0010, Zero, Zero); // WM_CLOSE
        }
        return true;
    }

    static void Main(string[] args)
    {
        Thread.CurrentThread.CurrentCulture = CultureInfo.InvariantCulture;
        try { if (Run(args)) return; }
        catch (Exception) { }
        finally
        {
            if (host != null) host.Dispose();
            if (emulator != null) emulator.Dispose();
        }
        try { Console.WriteLine("fallback"); } catch (IOException) { }
    }
}
