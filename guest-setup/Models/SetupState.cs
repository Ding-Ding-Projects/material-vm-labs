namespace MaterialVmLabsSetup.Models;

// Mirrors C:\ProgramData\MaterialVmLabs\setup-state.json (schema 1), written by guest-tools.ps1.
public sealed class SetupState
{
    public int Schema { get; set; }
    public string? Name { get; set; }
    public string? Hypervisor { get; set; }
    public string? Owner { get; set; }
    public string? UpdatedUtc { get; set; }
    public bool Running { get; set; }
    public Dictionary<string, ItemState>? Items { get; set; }
    public SharedInfo? Shared { get; set; }
    public string? Log { get; set; }
    // Optional: the wait for the download hosts before installing. Older state files leave it out.
    public NetworkInfo? Network { get; set; }

    public bool WaitingForNetwork => string.Equals(Network?.Status, "waiting", StringComparison.OrdinalIgnoreCase)
                                     || string.Equals(Network?.Status, "checking", StringComparison.OrdinalIgnoreCase);

    public ItemState? Item(string key)
    {
        if (Items == null) return null;
        foreach (var kv in Items)
            if (string.Equals(kv.Key, key, StringComparison.OrdinalIgnoreCase)) return kv.Value;
        return null;
    }

    public DateTime? UpdatedLocal =>
        DateTimeOffset.TryParse(UpdatedUtc, System.Globalization.CultureInfo.InvariantCulture,
            System.Globalization.DateTimeStyles.AssumeUniversal, out var t) ? t.LocalDateTime : null;
}

public sealed class ItemState
{
    public string? Status { get; set; }   // pending | running | done | failed | blocked
    // The real reason in plain words (what each install route did), or the current phase while running.
    public string? Detail { get; set; }
    public string? Version { get; set; }
    // Which route installed it (Chocolatey, winget or the vendor's installer), and the last meaningful
    // lines of a failed install's output, one per line, already shortened and redacted by the script.
    public string? Route { get; set; }
    public string? Output { get; set; }
    // Optional: older state files leave these out, and Setup then says so instead of guessing.
    public int? ExitCode { get; set; }
    public int? Attempts { get; set; }
}

public sealed class NetworkInfo
{
    public string? Status { get; set; }   // checking | waiting | ready | unreachable
    public string? Detail { get; set; }
    public string? CheckedUtc { get; set; }
}

public sealed class SharedInfo
{
    public string? GuestPath { get; set; }
    public string? HostPath { get; set; }
    public bool Shortcut { get; set; }
}

// Setup's own progress file: C:\ProgramData\MaterialVmLabs\setup-ui.json
public sealed class UiProgress
{
    public string Language { get; set; } = "en";
    public int Step { get; set; } = 1;
    public bool Completed { get; set; }
    public bool ClosedWhileRunning { get; set; }
}
