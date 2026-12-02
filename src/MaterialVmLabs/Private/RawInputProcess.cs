using System;
using System.ComponentModel;
using System.IO;
using System.IO.Pipes;
using System.Runtime.InteropServices;
using System.Text;
using Microsoft.Win32.SafeHandles;

namespace MaterialVmLabs
{
    // .NET Framework's Process sets AutoFlush on StandardInput before returning it. If its
    // encoding has a preamble, that writes bytes before the caller can access BaseStream.
    // Launch with raw anonymous pipes instead. Only the three explicit child handles inherit.
    public sealed class RawInputProcess : IDisposable
    {
        private const uint ExtendedStartupInfo = 0x00080000;
        private const uint CreateNoWindow = 0x08000000;
        private const uint UseStdHandles = 0x00000100;
        private const int HandleList = 0x00020002;
        private const uint WaitTimeout = 258;

        private readonly SafeWaitHandle process;
        public Stream StandardInputStream { get; private set; }
        public StreamReader StandardOutput { get; private set; }
        public StreamReader StandardError { get; private set; }

        private RawInputProcess(SafeWaitHandle process, Stream input, StreamReader output, StreamReader error)
        {
            this.process = process;
            StandardInputStream = input;
            StandardOutput = output;
            StandardError = error;
        }

        public static RawInputProcess Start(string path, string arguments)
        {
            var stdin = new AnonymousPipeServerStream(PipeDirection.Out, HandleInheritability.Inheritable);
            AnonymousPipeServerStream stdout = null;
            AnonymousPipeServerStream stderr = null;
            StreamReader output = null;
            StreamReader error = null;
            SafeWaitHandle childHandle = null;
            IntPtr attributes = IntPtr.Zero;
            IntPtr handles = IntPtr.Zero;
            bool initialized = false;
            try
            {
                stdout = new AnonymousPipeServerStream(PipeDirection.In, HandleInheritability.Inheritable);
                stderr = new AnonymousPipeServerStream(PipeDirection.In, HandleInheritability.Inheritable);
                output = new StreamReader(stdout, Console.OutputEncoding, true);
                error = new StreamReader(stderr, Console.OutputEncoding, true);

                var info = new StartupInfoEx();
                info.Startup.Size = Marshal.SizeOf(typeof(StartupInfoEx));
                info.Startup.Flags = UseStdHandles;
                info.Startup.Input = stdin.ClientSafePipeHandle.DangerousGetHandle();
                info.Startup.Output = stdout.ClientSafePipeHandle.DangerousGetHandle();
                info.Startup.Error = stderr.ClientSafePipeHandle.DangerousGetHandle();
                handles = Marshal.AllocHGlobal(3 * IntPtr.Size);
                Marshal.WriteIntPtr(handles, 0, info.Startup.Input);
                Marshal.WriteIntPtr(handles, IntPtr.Size, info.Startup.Output);
                Marshal.WriteIntPtr(handles, 2 * IntPtr.Size, info.Startup.Error);

                IntPtr size = IntPtr.Zero;
                InitializeProcThreadAttributeList(IntPtr.Zero, 1, 0, ref size);
                if (size == IntPtr.Zero) throw new Win32Exception();
                attributes = Marshal.AllocHGlobal(size);
                if (!InitializeProcThreadAttributeList(attributes, 1, 0, ref size)) throw new Win32Exception();
                initialized = true;
                if (!UpdateProcThreadAttribute(attributes, 0, new IntPtr(HandleList), handles,
                    new IntPtr(3 * IntPtr.Size), IntPtr.Zero, IntPtr.Zero)) throw new Win32Exception();
                info.Attributes = attributes;

                var command = new StringBuilder("\"" + path + "\" " + arguments);
                ProcessInformation child;
                if (!CreateProcess(null, command, IntPtr.Zero, IntPtr.Zero, true,
                    ExtendedStartupInfo | CreateNoWindow, IntPtr.Zero, null, ref info, out child)) throw new Win32Exception();
                childHandle = new SafeWaitHandle(child.Process, true);
                CloseHandle(child.Thread);
                stdin.DisposeLocalCopyOfClientHandle();
                stdout.DisposeLocalCopyOfClientHandle();
                stderr.DisposeLocalCopyOfClientHandle();
                return new RawInputProcess(childHandle, stdin, output, error);
            }
            catch
            {
                if (childHandle != null)
                {
                    TerminateProcess(childHandle, 1);
                    childHandle.Dispose();
                }
                if (error != null) error.Dispose(); else if (stderr != null) stderr.Dispose();
                if (output != null) output.Dispose(); else if (stdout != null) stdout.Dispose();
                stdin.Dispose();
                throw;
            }
            finally
            {
                if (initialized) DeleteProcThreadAttributeList(attributes);
                if (attributes != IntPtr.Zero) Marshal.FreeHGlobal(attributes);
                if (handles != IntPtr.Zero) Marshal.FreeHGlobal(handles);
            }
        }

        public bool WaitForExit(int milliseconds)
        {
            uint result = WaitForSingleObject(process, unchecked((uint)milliseconds));
            if (result == 0) return true;
            if (result == WaitTimeout) return false;
            throw new Win32Exception();
        }

        public void WaitForExit() { WaitForExit(-1); }

        public int ExitCode
        {
            get
            {
                uint code;
                if (!GetExitCodeProcess(process, out code)) throw new Win32Exception();
                return unchecked((int)code);
            }
        }

        public void Kill()
        {
            if (!TerminateProcess(process, 1)) throw new Win32Exception();
        }

        public void Dispose()
        {
            StandardInputStream.Dispose();
            StandardOutput.Dispose();
            StandardError.Dispose();
            process.Dispose();
        }

        [StructLayout(LayoutKind.Sequential)]
        private struct StartupInfo
        {
            public int Size;
            public IntPtr Reserved, Desktop, Title;
            public uint X, Y, Width, Height, Columns, Rows, Fill, Flags;
            public ushort Show, ReservedBytes;
            public IntPtr ReservedBuffer, Input, Output, Error;
        }

        [StructLayout(LayoutKind.Sequential)]
        private struct StartupInfoEx
        {
            public StartupInfo Startup;
            public IntPtr Attributes;
        }

        [StructLayout(LayoutKind.Sequential)]
        private struct ProcessInformation
        {
            public IntPtr Process, Thread;
            public uint ProcessId, ThreadId;
        }

        [DllImport("kernel32.dll", SetLastError = true)]
        private static extern bool InitializeProcThreadAttributeList(IntPtr list, int count, int flags, ref IntPtr size);
        [DllImport("kernel32.dll", SetLastError = true)]
        private static extern bool UpdateProcThreadAttribute(IntPtr list, uint flags, IntPtr attribute,
            IntPtr value, IntPtr size, IntPtr previous, IntPtr returnedSize);
        [DllImport("kernel32.dll")]
        private static extern void DeleteProcThreadAttributeList(IntPtr list);
        [DllImport("kernel32.dll", EntryPoint = "CreateProcessW", CharSet = CharSet.Unicode, ExactSpelling = true, SetLastError = true)]
        private static extern bool CreateProcess(string application, StringBuilder command, IntPtr processAttributes,
            IntPtr threadAttributes, bool inheritHandles, uint flags, IntPtr environment, string directory,
            ref StartupInfoEx startup, out ProcessInformation child);
        [DllImport("kernel32.dll", SetLastError = true)]
        private static extern bool CloseHandle(IntPtr handle);
        [DllImport("kernel32.dll", SetLastError = true)]
        private static extern uint WaitForSingleObject(SafeWaitHandle handle, uint milliseconds);
        [DllImport("kernel32.dll", SetLastError = true)]
        private static extern bool GetExitCodeProcess(SafeWaitHandle handle, out uint code);
        [DllImport("kernel32.dll", SetLastError = true)]
        private static extern bool TerminateProcess(SafeWaitHandle handle, uint code);
    }
}
