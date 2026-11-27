using System;
using System.Diagnostics;
using System.IO;
using System.Reflection;
using System.Security.Cryptography;
using System.Threading;
using System.Windows.Forms;
using Microsoft.Win32;

[assembly: AssemblyTitle("Treasury Launcher")]
[assembly: AssemblyProduct("Treasury")]
[assembly: AssemblyCompany("Suez Republic")]
[assembly: AssemblyVersion("0.7.5.0")]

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
    private static bool Allowed(string uri) { return string.Equals(uri, "treasury://setup", StringComparison.OrdinalIgnoreCase) || string.Equals(uri, "treasury://setup/", StringComparison.OrdinalIgnoreCase) || Reconnect(uri); }
    private static bool Reconnect(string uri) { return string.Equals(uri, "treasury://reconnect", StringComparison.OrdinalIgnoreCase) || string.Equals(uri, "treasury://reconnect/", StringComparison.OrdinalIgnoreCase); }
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
    private static void CopyLauncher() {
        string current = Assembly.GetExecutingAssembly().Location;
        if (string.Equals(current, Installed, StringComparison.OrdinalIgnoreCase)) return;
        Directory.CreateDirectory(Root);
        string tmp = Path.Combine(Root, Guid.NewGuid().ToString("N") + ".exe");
        try {
            File.Copy(current, tmp, false);
            if (File.Exists(Installed)) File.Replace(tmp, Installed, null);
            else File.Move(tmp, Installed);
        } finally { if (File.Exists(tmp)) File.Delete(tmp); }
    }
    private static void Register() {
        // Preserve another application's handler and system-wide settings.
        using (var k = Registry.ClassesRoot.OpenSubKey(@"treasury\shell\open\command")) {
            if (k != null && !string.Equals(k.GetValue(null) as string, Command, StringComparison.OrdinalIgnoreCase)) throw new InvalidOperationException("Another application owns treasury://. No settings were changed.");
        }
        using (var k = Registry.CurrentUser.CreateSubKey(Key)) { k.SetValue(null, "URL:Treasury Setup"); k.SetValue("URL Protocol", ""); }
        using (var k = Registry.CurrentUser.CreateSubKey(Key + @"\DefaultIcon")) { k.SetValue(null, "\"" + Installed + "\",0"); }
        using (var k = Registry.CurrentUser.CreateSubKey(Key + @"\shell\open\command")) { k.SetValue(null, Command); }
        if (!Registered()) throw new InvalidOperationException("Protocol registration failed.");
    }
    private static int OpenSetup(bool reconnect, bool approved) {
        // The script is an embedded build resource, never supplied by a URI or remote command.
        byte[] payload = Script();
        Directory.CreateDirectory(Root);
        string path = Path.Combine(Root, "setup-" + Guid.NewGuid().ToString("N") + ".ps1");
        using (var f = new FileStream(path, FileMode.CreateNew, FileAccess.Write, FileShare.None)) { f.Write(payload, 0, payload.Length); }
        try {
            if (Hash(File.ReadAllBytes(path)) != Hash(payload)) throw new InvalidOperationException("Embedded script integrity check failed.");
            var info = new ProcessStartInfo {
                FileName = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.System), @"WindowsPowerShell\v1.0\powershell.exe"),
                Arguments = "-NoProfile -NonInteractive -ExecutionPolicy Bypass -File \"" + path + "\" -LauncherManaged" + (reconnect ? " -Reconnect" : "") + (approved ? " -ApprovedReconnect" : ""),
                UseShellExecute = false, CreateNoWindow = true, WindowStyle = ProcessWindowStyle.Hidden,
                WorkingDirectory = Root
            };
            using (var process = Process.Start(info)) {
                process.WaitForExit();
                if (process.ExitCode != 0) Alert("Setup Center could not start or ended with an error. Open Install & Use for the manual fallback and support.");
                return process.ExitCode;
            }
        } finally { try { File.Delete(path); } catch (IOException) {} }
    }
    [STAThread]
    private static int Main(string[] args) {
        if (args.Length == 1 && args[0] == "--self-test") return Allowed("treasury://setup") && Allowed("treasury://setup/") && Allowed("treasury://reconnect") && !Allowed("treasury://reconnect?cmd=x") && !Allowed("treasury://setup?cmd=x") && !Allowed("treasury://install") && !Allowed("treasury://setup/anything") && Script().Length > 1000 && TestReopen() ? 0 : 1;
        if (args.Length > 1 || (args.Length == 1 && !Allowed(args[0]) && args[0] != "--unregister")) return 2;
        try {
            if (!Environment.Is64BitOperatingSystem || !Environment.Is64BitProcess) throw new InvalidOperationException("Windows x64 required.");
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
                    bool reconnect = args.Length == 1 && Reconnect(args[0]);
                    bool approved = false;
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
                            if (!Confirm("Upgrade launcher from " + installed.ToString(3) + " to " + version.ToString(3) + " and start your saved Treasury setup?")) return 0;
                            CopyLauncher();
                            reconnect = true;
                            approved = true;
                        }
                        if (!registered || installed == null) {
                            string action = registered || installed != null || File.Exists(Installed) ? "Repair launcher registration" : "Install launcher";
                            if (!Confirm(action + " for this Windows account and open Setup Center?")) return 0;
                            Register();
                            if (installed != version) CopyLauncher();
                        }
                    } else if (!Registered()) { Alert("Download and open Treasury Launcher once to register it."); return 3; }
                    if (reconnect && !approved) {
                        if (!Confirm("Start MetaTrader and the Treasury services saved on this PC?")) return 0;
                        approved = true;
                    }
                    using (var signal = new EventWaitHandle(false, EventResetMode.AutoReset, ReopenEvent)) { return OpenSetup(reconnect, approved); }
                } finally { if (owned) mutex.ReleaseMutex(); }
            }
        } catch (Exception e) { Alert("Treasury Launcher: " + e.Message); return 1; }
    }
}
