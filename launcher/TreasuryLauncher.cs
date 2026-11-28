using System;
using System.Diagnostics;
using System.IO;
using System.Text.RegularExpressions;
using System.Reflection;
using System.Security.Cryptography;
using System.Threading;
using System.Windows.Forms;
using Microsoft.Win32;

[assembly: AssemblyTitle("Treasury Launcher")]
[assembly: AssemblyProduct("Treasury")]
[assembly: AssemblyCompany("Suez Republic")]
[assembly: AssemblyVersion("0.7.8.0")]

internal static class TreasuryLauncher {
    private const string Key = @"Software\Classes\treasury";
    private const string Resource = "Treasury.SetupCenter.ps1";
    private const string ReopenEvent = @"Local\SuezTreasurySetupReopenV3";
    private static bool RequestReopen() {
        try { using (var signal = EventWaitHandle.OpenExisting(ReopenEvent)) { return signal.Set(); } }
        catch (WaitHandleCannotBeOpenedException) { return false; }
    }
    private static bool TestReopen() {
        using (var signal = new EventWaitHandle(false, EventResetMode.AutoReset, ReopenEvent)) {
            return RequestReopen() && signal.WaitOne(2000) && !signal.WaitOne(0);
        }
    }
    private static string Root { get { return Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "Suez", "TreasuryLauncher"); } }
    private static string Installed { get { return Path.Combine(Root, "TreasuryLauncher.exe"); } }
    private static string Command { get { return "\"" + Installed + "\" \"%1\""; } }
    private static bool Allowed(string uri) { return string.Equals(uri, "treasury://setup", StringComparison.OrdinalIgnoreCase) || string.Equals(uri, "treasury://setup/", StringComparison.OrdinalIgnoreCase) || Reconnect(uri) || MarketOnly(uri); }
    private static bool Reconnect(string uri) { return string.Equals(uri, "treasury://reconnect", StringComparison.OrdinalIgnoreCase) || string.Equals(uri, "treasury://reconnect/", StringComparison.OrdinalIgnoreCase); }
    private static bool MarketOnly(string uri) {
        return string.Equals(uri, "treasury://reconnect-market", StringComparison.OrdinalIgnoreCase)
            || string.Equals(uri, "treasury://reconnect-market/", StringComparison.OrdinalIgnoreCase);
    }
    private static void Alert(string message) { MessageBox.Show(message, "Treasury Setup", MessageBoxButtons.OK, MessageBoxIcon.Information); }
    private static byte[] Script() {
        using (Stream src = Assembly.GetExecutingAssembly().GetManifestResourceStream(Resource)) {
            if (src == null) throw new InvalidOperationException("Setup Center resource missing.");
            using (MemoryStream dest = new MemoryStream()) { src.CopyTo(dest); return dest.ToArray(); }
        }
    }
    private static string Hash(byte[] data) { using (var sha = SHA256.Create()) { return BitConverter.ToString(sha.ComputeHash(data)).Replace("-", "").ToLowerInvariant(); } }
    private static bool Registered() {
        using (var k = Registry.CurrentUser.OpenSubKey(Key + @"\shell\open\command")) {
            return k != null && string.Equals(k.GetValue(null) as string, Command, StringComparison.OrdinalIgnoreCase);
        }
    }
    private static Version InstalledVersion() {
        try { return AssemblyName.GetAssemblyName(Installed).Version; }
        catch (FileNotFoundException) { return null; }
        catch (DirectoryNotFoundException) { return null; }
        catch (BadImageFormatException) { return null; }
    }
    private static bool Confirm(string message) {
        return MessageBox.Show(message, "Treasury Setup", MessageBoxButtons.YesNo, MessageBoxIcon.Question) == DialogResult.Yes;
    }
    private static void TraceUpgrade(string stage) {
        try {
            Directory.CreateDirectory(Root);
            File.AppendAllText(Path.Combine(Root, "launcher-update.log"), DateTime.UtcNow.ToString("o") + " " + stage + Environment.NewLine);
        } catch (IOException) {} catch (UnauthorizedAccessException) {}
    }
    private static void CopyLauncher() {
        ReplaceLauncherFile(Assembly.GetExecutingAssembly().Location, Installed);
    }
    private static void ReplaceLauncherFile(string source, string destination) {
        if (string.Equals(source, destination, StringComparison.OrdinalIgnoreCase)) return;
        string directory = Path.GetDirectoryName(destination);
        Directory.CreateDirectory(directory);
        string tmp = Path.Combine(directory, Guid.NewGuid().ToString("N") + ".exe");
        try {
            File.Copy(source, tmp, false);
            for (int attempt = 0; ; attempt++) {
                try {
                    if (File.Exists(destination)) File.Replace(tmp, destination, null);
                    else File.Move(tmp, destination);
                    break;
                } catch (IOException) {
                    if (attempt >= 2) throw;
                    Thread.Sleep(250 * (attempt + 1));
                }
            }
        } finally { if (File.Exists(tmp)) File.Delete(tmp); }
    }
    private static void CheckProtocolOwnership() {
        // Preserve another application's handler and system-wide settings.
        using (var k = Registry.ClassesRoot.OpenSubKey(@"treasury\shell\open\command")) {
            if (k != null && !string.Equals(k.GetValue(null) as string, Command, StringComparison.OrdinalIgnoreCase)) throw new InvalidOperationException("Another application owns treasury://. No settings were changed.");
        }
    }
    private static void Register() {
        CheckProtocolOwnership();
        using (var k = Registry.CurrentUser.CreateSubKey(Key)) { k.SetValue(null, "URL:Treasury Setup"); k.SetValue("URL Protocol", ""); }
        using (var k = Registry.CurrentUser.CreateSubKey(Key + @"\DefaultIcon")) { k.SetValue(null, "\"" + Installed + "\",0"); }
        using (var k = Registry.CurrentUser.CreateSubKey(Key + @"\shell\open\command")) { k.SetValue(null, Command); }
        if (!Registered()) throw new InvalidOperationException("Protocol registration failed.");
    }
    private static int OpenSetup(bool reconnect, bool approved, bool marketOnly, bool registerOnApproval) {
        // The script is an embedded build resource, never supplied by a URI or remote command.
        byte[] payload = Script();
        Directory.CreateDirectory(Root);
        string path = Path.Combine(Root, "setup-" + Guid.NewGuid().ToString("N") + ".ps1");
        using (var f = new FileStream(path, FileMode.CreateNew, FileAccess.Write, FileShare.None)) { f.Write(payload, 0, payload.Length); }
        try {
            if (Hash(File.ReadAllBytes(path)) != Hash(payload)) throw new InvalidOperationException("Embedded script integrity check failed.");
            var info = new ProcessStartInfo {
                FileName = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.System), @"WindowsPowerShell\v1.0\powershell.exe"),
                Arguments = "-NoProfile -STA -NonInteractive -ExecutionPolicy Bypass -File \"" + path + "\" -LauncherManaged" + (reconnect ? " -Reconnect" : "") + (approved ? " -ApprovedReconnect" : "") + (marketOnly ? " -MarketOnly" : "") + (registerOnApproval ? " -RegisterOnApproval" : ""),
                UseShellExecute = false, CreateNoWindow = true, WindowStyle = ProcessWindowStyle.Hidden,
                WorkingDirectory = Root
            };
            using (var process = Process.Start(info)) {
                process.WaitForExit();
                if (registerOnApproval && process.ExitCode == 20) {
                    CopyLauncher();
                    Register();
                    return 0;
                }
                if (process.ExitCode != 0) Alert("Setup Center could not start or ended with an error. See %LOCALAPPDATA%\\TreasurySetupCenter\\setup-center.log for startup details.");
                return process.ExitCode;
            }
        } finally { try { File.Delete(path); } catch (IOException) {} }
    }
    private static bool IsStagedUpdater(string path) {
        return string.Equals(Path.GetDirectoryName(path), Root, StringComparison.OrdinalIgnoreCase)
            && Regex.IsMatch(Path.GetFileName(path), @"^update-[a-f0-9]{32}\.exe$");
    }
    private static bool WaitForPreviousLauncher(int pid) {
        try { using (var previous = Process.GetProcessById(pid)) { return previous.WaitForExit(12000); } }
        catch (ArgumentException) { return true; }
    }
    private static bool TestProtocolRoutes() {
        return Allowed("treasury://reconnect-market") && !Allowed("treasury://reconnect-market?x=1")
            && !Allowed("treasury://reconnect?apply-update=1")
            && IsStagedUpdater(Path.Combine(Root, "update-0123456789abcdef0123456789abcdef.exe"))
            && !IsStagedUpdater(Installed);
    }
    private static bool TestUpgradeReplacement() {
        string root = Path.Combine(Path.GetTempPath(), "TreasuryLauncher-test-" + Guid.NewGuid().ToString("N"));
        Directory.CreateDirectory(root);
        try {
            string source = Assembly.GetExecutingAssembly().Location;
            string destination = Path.Combine(root, "TreasuryLauncher.exe");
            string expectedHash = Hash(File.ReadAllBytes(source));
            File.WriteAllText(destination, "old launcher fixture");
            ReplaceLauncherFile(source, destination);
            if (Hash(File.ReadAllBytes(destination)) != expectedHash) return false;
            if (AssemblyName.GetAssemblyName(destination).Version != Assembly.GetExecutingAssembly().GetName().Version)
                return false;
            using (var child = Process.Start(new ProcessStartInfo {
                FileName = destination, Arguments = "treasury://reconnect?apply-update=1", UseShellExecute = false
            })) { return child != null && child.WaitForExit(10000) && child.ExitCode == 2; }
        } finally { Directory.Delete(root, true); }
    }
    [STAThread]
    private static int Main(string[] args) {
        if (args.Length == 1 && args[0] == "--self-test") return Allowed("treasury://setup") && Allowed("treasury://setup/") && Allowed("treasury://reconnect") && !Allowed("treasury://reconnect?cmd=x") && !Allowed("treasury://setup?cmd=x") && !Allowed("treasury://install") && !Allowed("treasury://setup/anything") && Script().Length > 1000 && TestReopen() && TestProtocolRoutes() && TestUpgradeReplacement() ? 0 : 1;
        bool applyingUpdate = (args.Length == 2 || (args.Length == 3 && args[2] == "market-only")) && args[0] == "--apply-update";
        bool marketOnly = applyingUpdate ? args.Length == 3 : args.Length == 1 && MarketOnly(args[0]);
        if (!applyingUpdate && (args.Length > 1 || (args.Length == 1 && !Allowed(args[0]) && args[0] != "--unregister"))) return 2;
        try {
            if (!Environment.Is64BitOperatingSystem || !Environment.Is64BitProcess) throw new InvalidOperationException("Windows x64 required.");
            if (applyingUpdate) {
                int previousPid;
                if (!IsStagedUpdater(Assembly.GetExecutingAssembly().Location) ||
                    !int.TryParse(args[1], out previousPid) || previousPid <= 0 || !WaitForPreviousLauncher(previousPid)) return 2;
            }
            using (var mutex = new Mutex(false, @"Local\SuezTreasuryLauncher")) {
                bool owned = false;
                try { try { owned = mutex.WaitOne(0); } catch (AbandonedMutexException) { owned = true; }
                    if (!owned) {
                        if (args.Length == 1 && args[0] == "--unregister") { Alert("Close Setup Center before unregistering."); return 0; }
                        if (args.Length == 0 && InstalledVersion() != Assembly.GetExecutingAssembly().GetName().Version) {
                            Alert("Close Setup Center before upgrading Treasury Launcher, then open the downloaded launcher again.");
                            return 0;
                        }
                        // The running wizard owns its private URL and token. Send only a local signal.
                        for (int i = 0; i < 10; i++) { if (RequestReopen()) return 0; Thread.Sleep(100); }
                        Alert("An older Setup Center is still active. Restore the closed browser tab with Ctrl+Shift+T and click Close. If no installation is running, the old setup exits after 30 minutes without activity. Then open the new launcher again.");
                        return 0;
                    }
                    if (args.Length == 1 && args[0] == "--unregister") {
                        if (Registered() && MessageBox.Show("Remove the Treasury browser protocol for this Windows user? Installed models and connectors are retained.", "Treasury Setup", MessageBoxButtons.YesNo, MessageBoxIcon.Question) == DialogResult.Yes) Registry.CurrentUser.DeleteSubKeyTree(Key, false);
                        return 0;
                    }
                    bool registerOnApproval = false;
                    bool reconnect = applyingUpdate || marketOnly || (args.Length == 1 && Reconnect(args[0]));
                    bool approved = applyingUpdate;
                    if (applyingUpdate) {
                        var installed = InstalledVersion();
                        if (!Registered() || installed == null || installed >= Assembly.GetExecutingAssembly().GetName().Version) return 3;
                        CopyLauncher();
                        TraceUpgrade("launcher replaced; starting saved plan");
                    }
                    if (args.Length == 0) {
                        var current = Assembly.GetExecutingAssembly();
                        Version version = current.GetName().Version;
                        Version installed = InstalledVersion();
                        bool registered = Registered();
                        if (installed != null && installed > version) {
                            Alert("Treasury Launcher " + installed.ToString(3) + " is already installed. Open it using the Treasury dashboard.");
                            return 0;
                        }
                        if (registered && installed != null && installed < version) {
                            if (!Confirm("Upgrade Treasury Launcher to " + version.ToString(3) + "?")) return 0;
                            CopyLauncher();
                            return 0;
                        }
                        registerOnApproval = !registered || installed == null;
                    } else if (!Registered()) { Alert("Download and open Treasury Launcher once to register it."); return 3; }
                    if (reconnect && !approved) {
                        string profile = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "TreasurySetupCenter", "workstation.json");
                        if (!File.Exists(profile)) reconnect = false;
                    }
                    if (reconnect && !approved) {
                        if (!Confirm(marketOnly ? "Start MetaTrader and Treasury market data on this PC?" : "Start MetaTrader and the Treasury services saved on this PC?")) return 0;
                        approved = true;
                    }
                    if (registerOnApproval) CheckProtocolOwnership();
                    using (var signal = new EventWaitHandle(false, EventResetMode.AutoReset, ReopenEvent)) { return OpenSetup(reconnect, approved, marketOnly, registerOnApproval); }
                } finally { if (owned) mutex.ReleaseMutex(); }
            }
        } catch (Exception e) { TraceUpgrade("launcher failed: " + e.GetType().Name); Alert("Treasury Launcher: " + e.Message); return 1; }
    }
}
