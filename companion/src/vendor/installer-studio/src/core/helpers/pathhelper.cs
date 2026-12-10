// Changes one environment variable for installers that have no safe built-in
// way to do it (NSIS strings stop at 1024 characters).
//   pathhelper add|remove "<part>" [machine] [--name=VAR] [--front]
//   pathhelper set "<value>" [machine] --name=VAR
//   pathhelper unset "<value>" [machine] --name=VAR
// add and remove treat the variable as a ;-separated list (PATH by default)
// and touch only the one entry. set writes the whole value; unset deletes the
// variable only while it still holds the value set by the installer.
// Reads the raw value so %VARIABLES% are kept, keeps the value's type, then
// tells running programs the environment changed (skipping any window that
// is not responding).
using System;
using System.Linq;
using System.Runtime.InteropServices;
using Microsoft.Win32;

static class PathHelper {
  [DllImport("user32.dll", CharSet = CharSet.Unicode)]
  static extern IntPtr SendMessageTimeout(IntPtr hWnd, uint msg, UIntPtr wParam, string lParam, uint flags, uint timeout, out UIntPtr result);

  static int Main(string[] args) {
    string[] modes = { "add", "remove", "set", "unset" };
    if (args.Length < 2 || !modes.Contains(args[0])) {
      Console.Error.WriteLine("usage: pathhelper add|remove|set|unset <value> [machine] [--name=VAR] [--front]");
      return 2;
    }
    string mode = args[0];
    bool machine = args.Skip(2).Contains("machine");
    bool front = args.Skip(2).Contains("--front");
    string nameArg = args.Skip(2).FirstOrDefault(a => a.StartsWith("--name="));
    string name = nameArg == null ? "Path" : nameArg.Substring(7);
    if (name.Length == 0 || name.Any(c => !(char.IsLetterOrDigit(c) || c == '_'))) {
      Console.Error.WriteLine("variable names use letters, digits and _ only");
      return 2;
    }
    RegistryKey key = machine
      ? Registry.LocalMachine.OpenSubKey(@"SYSTEM\CurrentControlSet\Control\Session Manager\Environment", true)
      : Registry.CurrentUser.CreateSubKey("Environment");
    bool changed = false;
    using (key) {
      string current = (string)key.GetValue(name, "", RegistryValueOptions.DoNotExpandEnvironmentNames);
      RegistryValueKind kind = current.Length == 0 ? RegistryValueKind.ExpandString : key.GetValueKind(name);
      if (mode == "set") {
        if (current != args[1]) { key.SetValue(name, args[1], RegistryValueKind.ExpandString); changed = true; }
      } else if (mode == "unset") {
        if (current.Length > 0 && string.Equals(current, args[1], StringComparison.OrdinalIgnoreCase)) { key.DeleteValue(name, false); changed = true; }
      } else {
        string dir = args[1].TrimEnd('\\');
        string[] parts = current.Split(';');
        Func<string, bool> same = s => string.Equals(s.TrimEnd('\\'), dir, StringComparison.OrdinalIgnoreCase);
        bool has = parts.Any(same);
        string next = null;
        if (mode == "add" && !has) {
          if (current.Length == 0) next = dir;
          else if (front) next = dir + ";" + current;
          else next = current.EndsWith(";") ? current + dir : current + ";" + dir;
        }
        if (mode == "remove" && has) next = string.Join(";", parts.Where(s => !same(s)).ToArray());
        if (next != null) {
          if (next.Length == 0 && !string.Equals(name, "Path", StringComparison.OrdinalIgnoreCase)) key.DeleteValue(name, false);
          else key.SetValue(name, next, kind);
          changed = true;
        }
      }
    }
    if (!changed) return 0;
    UIntPtr ignored;
    SendMessageTimeout((IntPtr)0xffff, 0x001A, UIntPtr.Zero, "Environment", 0x0002, 5000, out ignored);
    return 0;
  }
}
