"""Generate and check a PhoneBox v0.11.3 USB Agent source tree for PB WV 66.

python apply-agent66.py             # generate agent66; never run dotnet, adb or servers
python apply-agent66.py --check     # verify the generated files and USB fixtures
python apply-agent66.py --out agent66-demo
"""
import argparse
from hashlib import sha256
from pathlib import Path
import re

BASE = Path(__file__).resolve().parent
SRC = BASE / "upstream"
PROJECT = Path("agent/PhoneBox.Agent")
WWW = Path("android/app/src/main/assets/www")
OLD = "net.oxog.phonebox.deskpanel"  # Kotlin class namespace stays unchanged
PKG = "net.oxog.phonebox.panelwv66"
# v0.11.3, commit 3eb494d8381157b0e345d47cf3fdf9c9046b1742. Normalize line endings
# before applying source line ranges. Refuse to patch changed or shifted code.
SHA256 = {
    "AdbReverse.cs": "96a0a2d422bdd9050bebb7375aa480c18ce65a5722297e41b20b128f551effd2",
    "AdbReverse.WindowsSession.cs": "41e32621568f16e99f665c26b415106d7b38be4788e998596744393efc33eae2",
    "UsbLink.cs": "e0b6c8df5f55e8ff120b5ca94321cd15e8053b0c52f84a6891b98bfc24b32fcb",
    "UpdateService.cs": "92e971389bd7d375b45b0ce5bd3992931c355d9d13d9d3189878a9edafc6d2d3",
    "Program.cs": "4601c692c0261393fcd22c3d2c4ae9d09e29ebf9fc735226054f67fdedf817ca",
    "Config.cs": "cd3c2f3cb4ea4a8d7d873aed0d3961ee461b04b414238b34554e89f6ad45529e",
    "AppPaths.cs": "3c5c875c09a2f5e8a7feaf90d3e8713d72b8373d14cbb575ab0ec23dae03a937",
    "settings.html": "d73c750097e38271574bc69930ef8f491eb9a9121d95b92b62f3845ae06449a7",
}


def require(ok, message):
    if not ok:
        raise ValueError(message)


def splice(source, changes):
    lines = source.splitlines(keepends=True)
    last = len(lines) + 1
    for start, end, replacement in sorted(changes, reverse=True):
        require(1 <= start <= end < last, "overlapping or invalid patch")
        lines[start - 1:end] = [replacement + "\n"] if replacement else []
        last = start
    return "".join(lines)


def transform():
    t = {}
    for name, expected in SHA256.items():
        raw = (SRC / PROJECT / name).read_text(encoding="utf-8")
        require(sha256(raw.encode()).hexdigest() == expected, "wrong v0.11.3 input: " + name)
        t[name] = raw

    # Verify the package, authority AND original fully qualified provider class.
    # AOSP ComponentName cannot abbreviate this class against the new package.
    owner = (r"^\s*\[" + re.escape(PKG) + r"\.usb\]:\s*\r?\n\s*Provider\{[0-9a-f]+ "
             + re.escape(PKG) + "/" + re.escape(OLD) + r"\.UsbKeyProvider\}")
    t["UsbLink.cs"] = splice(t["UsbLink.cs"].replace(OLD, PKG), [
        (297, 297, '    [GeneratedRegex(@"' + owner + '", RegexOptions.Multiline)]'),
    ])
    t["AdbReverse.cs"] = splice(t["AdbReverse.cs"], [
        (12, 13, '/// <see cref="UsbLink"/>). PB WV 66 only opens the panel on request.'),
        (18, 31, f'    public const string PanelActivity = "{PKG}/{OLD}.MainActivity";'),
        (49, 51, ""),
        (372, 374, "                    if (emptySnapshot || (Environment.TickCount64 >= validateTrackerAt && !Connected))"),
        # No adb watchdog process termination in this experimental build.
        (647, 714, '''    internal Task RestartAdbServerAsync(string adb, CancellationToken ct)
    {
        log.LogWarning("PB WV 66: adb did not answer. Automatic server restart is disabled.");
        return Task.CompletedTask;
    }
'''),
        (888, 888, ""),  # manual OpenPanelAsync: only am start, no wake key
        (893, 1163, '''    // The speaker keeps its own home, display and lock settings.
    public Task<bool> SyncSessionAsync(CancellationToken ct, bool force = false) => Task.FromResult(false);
    public Task ResetSessionAsync(CancellationToken ct) => Task.CompletedTask;
    public Task SleepPhonesAsync(CancellationToken ct = default) => Task.CompletedTask;
'''),
        (1204, 1204, ""),
        (1211, 1214, ""),
        (1219, 1221, ""),
        (1234, 1234, ""),
        (1237, 1241, ""),
        (1244, 1246, ""),
        (1251, 1252, ""),
        (1270, 1270, ""),
        (1285, 1285, ""),
        (1310, 1318, '''            if (ruled && keyed && !_missingApp.Contains(d)) continue;
            var installed = (await Adb(adb, ["-s", d, "shell", "pm", "path", UsbLink.Package], ct, anyExit: true)).Contains("package:");'''),
        (1320, 1324, '''            if (!installed) { Report($"{d}: PB WV 66 is not installed"); continue; }
            if (!ruled && HasAnyRule(list))
            {
                Report($"{d}: tcp:8765 already forwarded. PB WV 66 leaves the existing rule untouched.");
                continue;
            }
            if (!keyed) await ReadKeyAsync(adb, d, ct);
            if (ruled || (usb is not null && !usb.HasKey(d))) continue;'''),
        (1335, 1440, '''            if (_quiet.Remove(d) && Environment.TickCount64 < _quietUntil)
                log.LogInformation("{Device}: restored USB tunnel", d);
        }'''),
        (1467, 1469, '        log.LogWarning("{Device}: PB WV 66 USB provider or key unavailable", d);'),
        (1475, 1502, ""),
        (1518, 1518, ""),
    ])
    t["AdbReverse.WindowsSession.cs"] = """namespace PhoneBox.Agent;

public sealed partial class AdbReverse
{
    internal IChosenPhones ChosenPhoneControl { get; } = new NoPhonePowerControl();

    private sealed class NoPhonePowerControl : IChosenPhones
    {
        public Task<string[]> SleepAsync(IReadOnlyCollection<string>? only, CancellationToken ct) => Task.FromResult(Array.Empty<string>());
        public Task<string[]> WakeAsync(IReadOnlyCollection<string> serials, CancellationToken ct) => Task.FromResult(Array.Empty<string>());
    }
}
"""
    # Keep the shared GitHub widget helpers and the ordinary restart API.
    t["UpdateService.cs"] = splice(t["UpdateService.cs"], [
        (13, 822, '''// PB WV 66: official binaries target a different package. Updates and installs are disabled.
public sealed class UpdateService : BackgroundService
{
    public static volatile string? AppVersion;
    public static bool CanUpdateAgent => false;
    public static bool RunningInBundle => false;
    internal static string? BundleDir(string baseDirectory) => null;
    public bool WifiApk => false;
    public UpdateStatus Status(bool includeAndroid = true) =>
        new(AppPaths.Version, includeAndroid ? AppVersion : null, null, null, false, false, null, "idle", null);
    protected override Task ExecuteAsync(CancellationToken ct) => Task.CompletedTask;
    public Task CheckAsync(CancellationToken ct = default) => Task.CompletedTask;
    public Task ApplyAsync(CancellationToken ct = default, bool automatic = false) => Task.CompletedTask;
'''),
        (839, 1258, ""),
    ])
    blocked = '() => Results.Json(new { error = "Disabled in PB WV 66" }, statusCode: 403)'
    t["Program.cs"] = splice(t["Program.cs"], [
        (435, 435, ""),
        (448, 449, ""),
        (513, 515, f'app.MapPost("/api/phone/install", {blocked});'),
        (519, 527, "\n".join(f'app.Map{method}("/api/{suffix}", {blocked});' for method, suffix in
                             [("Post", "update/check"), ("Get", "update/changelog"),
                              ("Post", "update/apply"), ("Get", "app/apk")])),
    ])
    t["settings.html"] = splice(t["settings.html"], [
        (3631, 3634, "      h('b', {}, 'PB WV 66'),"),
    ])
    t["Config.cs"] = splice(t["Config.cs"], [
        (598, 598, "    public bool KeepAwake { get; set; }"),
        (601, 601, "    public bool OpenOnConnect { get; set; }"),
        (663, 663, "    public bool Auto { get; set; }"),
        (1916, 1916, '''        c.Updates ??= new();
        c.Updates.Auto = c.WindowsSession.Follow = false;
        c.Display.KeepAwake = c.Display.HomeScreen = c.Display.OpenOnConnect = false;
        c.Display.FollowComputerLock = c.Display.WakeOnUnlock = c.Display.LockPhoneWithShortcut = false;
        c.Display.Standby = "off";'''),
    ])
    t["AppPaths.cs"] = t["AppPaths.cs"].replace('AppName = "PhoneBox";', 'AppName = "PhoneBox-WV66";')
    return t


def verify(t):
    usb = t["UsbLink.cs"]
    adb = t["AdbReverse.cs"] + t["AdbReverse.WindowsSession.cs"]
    require(f'Package = "{PKG}"' in usb, "wrong application ID")
    for path in ("key", "pin"):
        require(f'"content://{PKG}.usb/{path}"' in usb, "wrong authority")
    require(f'"{PKG}/{OLD}.MainActivity"' in adb, "wrong component")
    require(OLD not in adb.replace(OLD + ".MainActivity", ""), "original package referenced")
    require(adb.count('"am", "start"') == 1 and "OpenPanelAsync()" in adb, "unexpected activity launch")
    for s in ('"settings"', '"input"', '"wm"', '"kill-server"', "set-home-activity", "RestoreStayOn",
              "OriginalKey(", "LightPanel(", "LightIfNew(", "KEYCODE_", "dismiss-keyguard", "agentWake"):
        require(s not in adb, "unexpected adb action: " + s)
    for s in ('"path", UsbLink.Package', "UsbLink.OwnsKeyProvider(dump)", "UsbLink.KeyUri",
              "UsbLink.PinUri", "usb.SetKey(d, key)", '"reverse", Rule, TargetRule', "HasAnyRule(list)"):
        require(s in adb, "missing USB step: " + s)
    for s in ("InstallAsync(", "UpdatePhoneAsync(", "CheckCoreAsync(", "PhoneApkResult(", '"install"'):
        require(s not in t["UpdateService.cs"] + t["Program.cs"], "unexpected update operation: " + s)
    require(t["Program.cs"].count("Disabled in PB WV 66") == 5, "unblocked endpoint")
    require('AppName = "PhoneBox-WV66"' in t["AppPaths.cs"], "shared config")
    patterns = re.findall(r'GeneratedRegex\(@"([^"]+)"', usb)
    ownership, keyrow = re.compile(patterns[0], re.M), re.compile(patterns[-1], re.M)
    def dump(authority, package, cls):
        return f"  [{authority}.usb]:\r\n    Provider{{3ec2f24 {package}/{cls}}}\r\n"
    provider = OLD + ".UsbKeyProvider"
    require(ownership.search(dump(PKG, PKG, provider)), "valid owner rejected")
    for invalid in [(OLD, OLD, ".UsbKeyProvider"), (PKG, OLD, provider), (OLD, PKG, provider),
                    (PKG, PKG, ".UsbKeyProvider"), (PKG, PKG, provider + "Bad")]:
        require(not ownership.search(dump(*invalid)), "bad provider accepted")
    require(keyrow.search("Row: 0 key=" + "a" * 43) and not keyrow.search("Row: 0 key=bad"), "key parser")


def main():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("--out", default="agent66")
    p.add_argument("--check", action="store_true")
    args = p.parse_args()
    dest = BASE / args.out
    require(re.fullmatch(r"agent66(?:-[\w-]+)?", args.out) and dest.resolve().parent == BASE, "unsafe output path")
    modified = transform()
    verify(modified)
    files = [Path("LICENSE")]
    for root in (PROJECT, WWW):
        files += [f.relative_to(SRC) for f in (SRC / root).rglob("*") if f.is_file()
                  and not {"bin", "obj"}.intersection(f.relative_to(SRC).parts)]
    create = not args.check and not dest.exists()
    if create:
        dest.mkdir()
    for path in files:
        expected = modified[path.name].encode() if path.parent == PROJECT and path.name in modified else (SRC / path).read_bytes()
        target = dest / path
        if create:
            target.parent.mkdir(exist_ok=True, parents=True)
            with target.open("xb") as f:
                f.write(expected)
        require(target.read_bytes() == expected, f"{path} differs; choose a fresh --out agent66-N")
    verify({n: (dest / PROJECT / n).read_text(encoding="utf8") for n in modified})
    print(f"PASS source checks: {len(files)} files, {len(modified)} patches; synthetic provider and key fixtures")
    print(dest / PROJECT / "PhoneBox.Agent.csproj")


if __name__ == "__main__":
    main()
