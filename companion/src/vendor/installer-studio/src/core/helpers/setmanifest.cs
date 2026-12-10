// Writes an application manifest into an exe's resources.
//   setmanifest <exe> <manifest.xml>
// Used on a copy of the 7-Zip self-extractor stub: without a manifest,
// Windows' installer detection asks for administrator rights before it
// starts, so a per-user portable exe would fail to launch.
using System;
using System.IO;
using System.Runtime.InteropServices;

static class SetManifest {
  [DllImport("kernel32.dll", SetLastError = true, CharSet = CharSet.Unicode)]
  static extern IntPtr BeginUpdateResource(string file, bool deleteExisting);
  [DllImport("kernel32.dll", SetLastError = true)]
  static extern bool UpdateResource(IntPtr h, IntPtr type, IntPtr name, ushort lang, byte[] data, uint size);
  [DllImport("kernel32.dll", SetLastError = true)]
  static extern bool EndUpdateResource(IntPtr h, bool discard);

  static int Main(string[] args) {
    if (args.Length != 2) { Console.Error.WriteLine("usage: setmanifest <exe> <manifest.xml>"); return 2; }
    byte[] data = File.ReadAllBytes(args[1]);
    IntPtr h = BeginUpdateResource(args[0], false);
    if (h == IntPtr.Zero) { Console.Error.WriteLine("BeginUpdateResource failed: " + Marshal.GetLastWin32Error()); return 1; }
    // RT_MANIFEST = 24, resource id 1 = the process manifest, language neutral.
    if (!UpdateResource(h, (IntPtr)24, (IntPtr)1, 0, data, (uint)data.Length)) {
      Console.Error.WriteLine("UpdateResource failed: " + Marshal.GetLastWin32Error());
      EndUpdateResource(h, true);
      return 1;
    }
    if (!EndUpdateResource(h, false)) { Console.Error.WriteLine("EndUpdateResource failed: " + Marshal.GetLastWin32Error()); return 1; }
    return 0;
  }
}
