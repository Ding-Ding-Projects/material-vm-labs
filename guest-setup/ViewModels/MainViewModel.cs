using static MaterialVmLabsSetup.Localization.SetupLanguage;
using System.Collections.ObjectModel;
using System.Globalization;
using System.Net.NetworkInformation;
using System.Net.Sockets;
using System.Windows.Media;
using System.Windows.Threading;
using MaterialVmLabsSetup.Models;
using MaterialVmLabsSetup.Services;

namespace MaterialVmLabsSetup.ViewModels;

enum Kind { Waiting, Network, Pending, Running, Done, Failed, Blocked }

public sealed class MainViewModel : ObservableBase
{
    const int StepCount = 6;

    static readonly string[] Titles = { "Tools", "Codex desktop", "Codex CLI", "Sign in", "Shared folder", "Ready" };
    static readonly string[] Bodies =
    {
        "Setup puts the dependencies every lab machine needs on this machine: Git, Chocolatey, Node.js and the GitHub CLI. They install in their own task, so closing Setup does not stop them. If Chocolatey cannot install one, Setup tries winget and then the maker's own signed installer.",
        "The desktop app comes from the Microsoft Store through winget, the route OpenAI documents. Setup checks it is installed and starts.",
        "The command-line Codex installs with npm as @openai/codex, with Node.js as its dependency. It runs in its own task, so closing Setup does not stop it.",
        "Sign in with your own accounts, one for Codex and one for GitHub. Each opens its official sign-in; you type your password there. Setup never sees, stores, copies or sends a password or a token.",
        "One folder is shared with the PC hosting this machine. Drop files in on either side.",
        "Close Setup, or open Codex and start working. Anything still waiting is listed here.",
    };

    readonly StateService _state = new();
    readonly SignInService _sign = new();
    readonly DispatcherTimer _signTimer = new() { Interval = TimeSpan.FromSeconds(5) };
    readonly UiProgress _ui;
    readonly Queue<Takeover> _queue = new();
    readonly DispatcherTimer _auto = new() { Interval = TimeSpan.FromSeconds(6) };
    Dictionary<string, string>? _prev;
    Takeover? _takeover;
    readonly Dictionary<string, int> _failuresSeen = new(StringComparer.OrdinalIgnoreCase);

    sealed record ToolDef(string Key, string Name, string Command, string[] Tokens);

    // Order is the order of the side tool list. Commands are the fixed ones guest-tools.ps1 runs.
    static readonly ToolDef[] ToolDefs =
    {
        new("git", "Git", "choco install git · winget Git.Git · Git for Windows installer", new[] { "git" }),
        new("choco", "Chocolatey", "Chocolatey install script", new[] { "choco" }),
        new("node", "Node.js", "choco install nodejs-lts · winget OpenJS.NodeJS.LTS · nodejs.org installer", new[] { "node" }),
        new("gh", "GitHub CLI", "choco install gh · winget GitHub.cli · GitHub CLI installer", new[] { "gh ", "gh:", "github", "choco install gh" }),
        new("cli", "Codex CLI", "npm install -g @openai/codex", new[] { "codex", "npm" }),
        new("desktop", "Codex desktop", "winget install --id 9PLM9XGG6VKS -s msstore", new[] { "desktop", "9PLM9XGG6VKS", "winget", "store" }),
    };

    // The same prerequisites as guest-tools.ps1: the Codex CLI installs with npm, which comes with Node.js.
    static readonly Dictionary<string, string> Needs = new(StringComparer.OrdinalIgnoreCase) { ["cli"] = "Node.js" };

    SignInStatus _codex = SignInStatus.Checking, _gh = SignInStatus.Checking;
    bool _checkingSign, _completed;
    int _index;
    string _signature = "";

    readonly bool _checkAccounts;

    public MainViewModel(bool checkAccounts = true)
    {
        _checkAccounts = checkAccounts;
        _ui = StateService.LoadUi();
        Select(_ui.Language);
        _completed = _ui.Completed;
        _index = Math.Clamp(_ui.Step - 1, 0, StepCount - 1);

        Steps = new ObservableCollection<StepItem>(Enumerable.Range(0, StepCount).Select(i => new StepItem(i, GoTo)));
        Tools = new ObservableCollection<ToolCell>(ToolDefs.Select(d => new ToolCell(d.Key, d.Name)));
        BackCommand = new RelayCommand(() => GoTo(_index - 1), () => _index > 0);
        NextCommand = new RelayCommand(Next);
        SkipCommand = new RelayCommand(() => GoTo(_index + 1));
        DismissCommand = new RelayCommand(() => BannerVisible = false);
        DismissTakeoverCommand = new RelayCommand(DismissTakeover);
        OpenLogCommand = new RelayCommand(OpenLog);
        RetryTakeoverCommand = new RelayCommand(async () =>
        {
            DismissTakeover();
            await RunToolsTaskAsync(retry: true);
        });
        _auto.Tick += (_, _) => { if (_takeover?.IsSuccess == true) DismissTakeover(); };

        var first = _state.ReadNow();
        _prev = Snapshot(first);   // transitions are only judged against states seen while Setup is open
        MaybeShowBanner(first);
        if (_ui.ClosedWhileRunning) { _ui.ClosedWhileRunning = false; SaveUi(); }

        RefreshAll();
        _state.Changed += () => { DetectTransitions(); RefreshAll(); };
        _state.Start();
        _signTimer.Tick += async (_, _) => { if (_index == 3) await RefreshSignInAsync(); };
        _signTimer.Start();
        _ = RefreshSignInAsync();
    }

    public void SetLanguage(string mode)
    {
        Select(mode);
        _ui.Language = Mode;
        SaveUi();
        Raise(nameof(StepLabel));
        Raise(nameof(NextLabel));
        Raise(nameof(OverallLabel));
        Raise(nameof(Message));
        if (BannerVisible) MaybeShowBanner(_state.Current, refresh: true);
        RefreshAll(force: true);
    }

    public event Action? CloseRequested;

    public ObservableCollection<StepItem> Steps { get; }
    public RelayCommand BackCommand { get; }
    public RelayCommand NextCommand { get; }
    public RelayCommand SkipCommand { get; }
    public RelayCommand DismissCommand { get; }
    public RelayCommand DismissTakeoverCommand { get; }
    public RelayCommand OpenLogCommand { get; }
    public RelayCommand RetryTakeoverCommand { get; }
    public ObservableCollection<ToolCell> Tools { get; }

    int _overall;
    public int Overall { get => _overall; private set { if (Set(ref _overall, value)) Raise(nameof(OverallLabel)); } }
    public string OverallLabel => Format("Overall {0} percent complete", _overall);
    public int StepNumber => _index + 1;

    public Takeover? Takeover
    {
        get => _takeover;
        private set
        {
            if (!Set(ref _takeover, value)) return;
            Raise(nameof(TakeoverVisible)); Raise(nameof(IsTakeoverSuccess)); Raise(nameof(IsTakeoverFailure));
        }
    }
    public bool TakeoverVisible => _takeover != null;
    public bool IsTakeoverSuccess => _takeover?.IsSuccess == true;
    public bool IsTakeoverFailure => _takeover != null && !_takeover.IsSuccess;

    public int CurrentIndex => _index;
    public string StepLabel => Format("Step {0} of {1}", _index + 1, StepCount);
    public string NextLabel => Text(_index == StepCount - 1 ? "Finish" : "Next");
    public bool CanSkip => _index < StepCount - 1;

    string _machineName = "Lab machine", _created = "", _title = "", _body = "", _note = "", _message = "", _bannerText = "";
    bool _bannerVisible, _showProgress;
    double _progress;
    IReadOnlyList<RowItem> _rows = Array.Empty<RowItem>();
    IReadOnlyList<ActionItem> _actions = Array.Empty<ActionItem>();

    public string MachineName { get => _machineName; private set => Set(ref _machineName, value); }
    public string Created { get => _created; private set => Set(ref _created, value); }
    public string PageTitle { get => _title; private set => Set(ref _title, value); }
    public string PageBody { get => _body; private set => Set(ref _body, value); }
    public string Note { get => _note; private set { if (Set(ref _note, value)) Raise(nameof(HasNote)); } }
    public bool HasNote => _note.Length > 0;
    public string Message { get => Text(_message); private set { if (Set(ref _message, value)) Raise(nameof(HasMessage)); } }
    public bool HasMessage => _message.Length > 0;
    public bool ShowProgress { get => _showProgress; private set => Set(ref _showProgress, value); }
    bool _sweep;
    public bool Sweep { get => _sweep; private set => Set(ref _sweep, value); }
    public double Progress { get => _progress; private set => Set(ref _progress, value); }
    public IReadOnlyList<RowItem> Rows { get => _rows; private set => Set(ref _rows, value); }
    public IReadOnlyList<ActionItem> Actions { get => _actions; private set => Set(ref _actions, value); }
    public bool BannerVisible { get => _bannerVisible; set => Set(ref _bannerVisible, value); }
    public string BannerText { get => _bannerText; private set => Set(ref _bannerText, value); }

    // ---- navigation ----

    void GoTo(int i)
    {
        i = Math.Clamp(i, 0, StepCount - 1);
        if (i == _index) return;
        _index = i;
        Message = "";
        Raise(nameof(CurrentIndex)); Raise(nameof(StepNumber)); Raise(nameof(StepLabel)); Raise(nameof(NextLabel)); Raise(nameof(CanSkip));
        BackCommand.Refresh();
        SaveUi();
        RefreshAll(force: true);
        if (i == 3) _ = RefreshSignInAsync();
    }

    void Next()
    {
        if (_index < StepCount - 1) { GoTo(_index + 1); return; }
        _completed = true;
        SaveUi();
        CloseRequested?.Invoke();
    }

    void SaveUi()
    {
        _ui.Step = _index + 1;
        _ui.Completed = _completed;
        StateService.SaveUi(_ui);
    }

    // Called when the window closes. Closing is always allowed; installs keep running in their own task.
    public void OnClosing()
    {
        _ui.Step = _index + 1;
        _ui.Completed = _completed;
        _ui.ClosedWhileRunning = !_completed && _state.Current?.Running == true;
        StateService.SaveUi(_ui);
        _state.Dispose();
        _signTimer.Stop();
        _auto.Stop();
    }

    public async void OnActivated() => await RefreshSignInAsync();

    // ---- resume banner ----

    void MaybeShowBanner(SetupState? s, bool refresh = false)
    {
        if ((!refresh && !_ui.ClosedWhileRunning) || s == null) return;
        var items = s.Items?.Values.ToList() ?? new List<ItemState>();
        int done = items.Count(x => Is(x, "done")), failed = items.Count(x => Is(x, "failed"));
        if (!s.Running && done == 0 && failed == 0) return;
        var at = s.UpdatedLocal?.ToString("HH:mm") ?? DateTime.Now.ToString("HH:mm");
        BannerText = s.Running
            ? Format("Setup was closed while installs were running. They are still running. Resumed at {0}.", at)
            : Format("Finished: {0}. Need attention: {1}. Resumed at {2}.", done, failed, at);
        BannerVisible = true;
    }

    static bool Is(ItemState? i, string status) => string.Equals(i?.Status, status, StringComparison.OrdinalIgnoreCase);

    // ---- install takeovers ----

    static Dictionary<string, string>? Snapshot(SetupState? s)
    {
        if (s?.Items == null) return null;
        var d = new Dictionary<string, string>(StringComparer.OrdinalIgnoreCase);
        foreach (var kv in s.Items) d[kv.Key] = kv.Value?.Status?.ToLowerInvariant() ?? "pending";
        return d;
    }

    // Only a real change while Setup is open counts: pending/running -> done is a success,
    // pending/running -> failed is a problem. What was already done or failed at start never fires.
    void DetectTransitions()
    {
        var snap = Snapshot(_state.Current);
        if (snap == null) return;
        var was = _prev;
        _prev = snap;
        if (was == null) return;
        foreach (var d in ToolDefs)
        {
            var before = was.TryGetValue(d.Key, out var b) ? b : "pending";
            var now = snap.TryGetValue(d.Key, out var n) ? n : "pending";
            if (before is not ("pending" or "running")) continue;
            if (now == "done") Enqueue(BuildSuccess(d, _state.Current?.Item(d.Key), snap));
            else if (now == "failed") Enqueue(BuildFailure(d, _state.Current?.Item(d.Key)));
        }
    }

    static bool DoneIn(Dictionary<string, string> snap, string key) => snap.TryGetValue(key, out var v) && v == "done";

    Takeover BuildSuccess(ToolDef d, ItemState? it, Dictionary<string, string> snap)
    {
        int installed = ToolDefs.Count(x => DoneIn(snap, x.Key));
        var next = ToolDefs.FirstOrDefault(x => x.Key != d.Key && !DoneIn(snap, x.Key));
        var summary = Format("{0} of {1} installed. Next: {2}.", installed, ToolDefs.Length, next?.Name ?? Text("Sign in"));
        return new Takeover(true, d.Key, d.Name)
        {
            Headline = Words(d.Name),
            Version = it?.Version?.Trim() ?? "",
            Command = d.Command,
            ExitCode = (it?.ExitCode ?? 0).ToString(CultureInfo.InvariantCulture),
            Time = DateTime.Now.ToString("HH:mm:ss", CultureInfo.InvariantCulture),
            Summary = summary,
            Announcement = Format("Installed. {0}. {1}", d.Name, summary),
        };
    }

    Takeover BuildFailure(ToolDef d, ItemState? it)
    {
        var detail = string.IsNullOrWhiteSpace(it?.Detail) ? Text("Setup recorded no detail for this step.") : Words(it!.Detail!.Trim());
        // The script records the last meaningful lines of the failed install; older state files do not,
        // so the log is the fallback.
        var log = string.IsNullOrWhiteSpace(it?.Output) ? LogTail.Relevant(_state.Current?.Log, d.Tokens, 6) : it!.Output!.Trim();
        // Failures of this tool seen while Setup is open; the state file can also record the real attempt count.
        int seen = _failuresSeen.TryGetValue(d.Key, out var f) ? f + 1 : 1;
        _failuresSeen[d.Key] = seen;
        var exit = it?.ExitCode is int code ? code.ToString(CultureInfo.InvariantCulture) : Text("not recorded");
        var attempts = it?.Attempts is int a && a > 0
            ? a.ToString(CultureInfo.InvariantCulture)
            : Format("{0} while Setup was open", seen);
        return new Takeover(false, d.Key, d.Name)
        {
            Headline = Format("{0} did not install", Words(d.Name)),
            Command = d.Command,
            Detail = detail,
            Log = log,
            ExitCode = exit,
            Attempts = attempts,
            Time = DateTime.Now.ToString("HH:mm:ss", CultureInfo.InvariantCulture),
            Announcement = Format("Problem. Install stopped. {0} did not install. Exit code {1}. {2}", Words(d.Name), exit, detail),
        };
    }

    void Enqueue(Takeover t)
    {
        if (_takeover == null) Present(t); else _queue.Enqueue(t);
    }

    void Present(Takeover t)
    {
        _auto.Stop();
        Takeover = t;
        if (t.IsSuccess) _auto.Start();   // the failure stays until the person chooses
    }

    void DismissTakeover()
    {
        _auto.Stop();
        if (_queue.Count > 0) Present(_queue.Dequeue()); else Takeover = null;
    }

    void OpenLog()
    {
        var path = _state.Current?.Log;
        if (string.IsNullOrWhiteSpace(path)) path = LogTail.DefaultPath;
        if (File.Exists(path)) ProcessRunner.Launch("notepad.exe", "\"" + path + "\"");
        else Message = "No install log yet.";
    }

    // ---- sign-in ----

    async Task RefreshSignInAsync()
    {
        if (!_checkAccounts || _checkingSign) return;
        _checkingSign = true;
        try
        {
            var c = _sign.CheckCodexAsync();
            var g = _sign.CheckGhAsync();
            var codex = await c; var gh = await g;
            if (codex != _codex || gh != _gh) { _codex = codex; _gh = gh; RefreshAll(); }
        }
        finally { _checkingSign = false; }
    }

    // ---- model ----

    (Kind kind, int pct) Eval(params string[] keys)
    {
        var s = _state.Current;
        if (s == null) return (Kind.Waiting, 0);
        var sts = keys.Select(k => s.Item(k)?.Status?.ToLowerInvariant() ?? "pending").ToList();
        double pts = sts.Sum(x => x == "done" ? 1.0 : x == "running" ? 0.5 : 0);
        int pct = (int)Math.Round(pts / keys.Length * 100);
        if (sts.Any(x => x == "failed")) return (Kind.Failed, pct);
        if (sts.Any(x => x == "running")) return (Kind.Running, pct);
        if (sts.Any(x => x == "blocked")) return (Kind.Blocked, pct);
        if (sts.All(x => x == "done")) return (Kind.Done, 100);
        if (s.WaitingForNetwork) return (Kind.Network, pct);
        return (Kind.Pending, pct);
    }

    static readonly string[][] StepKeys =
    {
        new[] { "git", "choco", "node", "gh" },
        new[] { "desktop" },
        new[] { "node", "cli" },
    };

    (string sub, Brush brush, bool done, int pct) StepSummary(int i)
    {
        var s = _state.Current;
        switch (i)
        {
            case 0: case 1: case 2:
            {
                var (k, pct) = Eval(StepKeys[i]);
                return k switch
                {
                    Kind.Done => ("Installed", Palette.Success, true, 100),
                    Kind.Running => (Format("Installing · {0}%", pct), Palette.Primary, false, pct),
                    Kind.Failed => ("Needs attention", Palette.Error, false, pct),
                    Kind.Blocked => ("Blocked", Palette.Warning, false, pct),
                    Kind.Network => ("Waiting for the network", Palette.Primary, false, pct),
                    Kind.Pending => (s?.Running == true ? "Queued" : "Waiting to start", Palette.OnSurfaceVariant, false, pct),
                    _ => ("Waiting for the tools task", Palette.OnSurfaceVariant, false, 0),
                };
            }
            case 3:
                if (_codex == SignInStatus.SignedIn && _gh == SignInStatus.SignedIn) return ("Signed in", Palette.Success, true, 0);
                if (_codex == SignInStatus.Checking || _gh == SignInStatus.Checking) return ("Checking", Palette.OnSurfaceVariant, false, 0);
                return ("Waiting for you", Palette.OnSurfaceVariant, false, 0);
            case 4:
                if (s == null) return ("Waiting for the tools task", Palette.OnSurfaceVariant, false, 0);
                return s.Shared != null ? ("Connected", Palette.Success, true, 0) : ("None on this machine", Palette.OnSurfaceVariant, false, 0);
            default:
                var allDone = Enumerable.Range(0, 4).All(n => StepSummary(n).done);
                return _completed ? ("Finished", Palette.Success, true, 0) : (allDone ? ("Ready", Palette.Success, false, 0) : ("Almost", Palette.OnSurfaceVariant, false, 0));
        }
    }

    RowItem ItemRow(string label, string key, bool showVersion = true)
    {
        var s = _state.Current;
        var it = s?.Item(key);
        var st = it?.Status?.ToLowerInvariant() ?? "pending";
        if (s == null) return new RowItem(label, Text("waiting"), Palette.Outline, Palette.OnSurfaceVariant) { Icon = Icons.Waiting };
        return st switch
        {
            "done" => new RowItem(label, showVersion && !string.IsNullOrWhiteSpace(it?.Version) ? it!.Version! : Text("installed"), Palette.Success, Palette.Success)
            {
                Icon = Icons.Done,
                Detail = string.IsNullOrWhiteSpace(it?.Route) ? "" : Format("Installed with {0}.", Words(it!.Route!)),
            },
            "running" => new RowItem(label, Text("running"), Palette.Primary, Palette.Primary, Motion.On)
            {
                Icon = Icons.Running,
                Detail = string.IsNullOrWhiteSpace(it?.Detail) ? "" : Words(it!.Detail!),
            },
            "failed" => new RowItem(label, Text("failed"), Palette.Error, Palette.Error) { Icon = Icons.Failed, Detail = FailureText(it) },
            "blocked" => new RowItem(label, Text("blocked"), Palette.Warning, Palette.Warning)
            {
                Icon = Icons.Blocked,
                Detail = Format("Blocked: needs {0}, which did not install. Retry installs it first.", Words(Needs.TryGetValue(key, out var n) ? n : "a prerequisite")),
            },
            _ when s.WaitingForNetwork => new RowItem(label, Text("waiting for the network"), Palette.Primary, Palette.OnSurfaceVariant, Motion.On) { Icon = Icons.Network },
            _ => new RowItem(label, Text("waiting"), Palette.Outline, Palette.OnSurfaceVariant)
            {
                Icon = Icons.Waiting,
                Detail = string.IsNullOrWhiteSpace(it?.Detail) ? "" : Words(it!.Detail!),
            },
        };
    }

    // The whole recorded reason, never cut short: what each install route did, the exit code, and the
    // last lines of the install's own output (shown as written).
    string FailureText(ItemState? it)
    {
        var parts = new List<string>();
        parts.Add(string.IsNullOrWhiteSpace(it?.Detail) ? Text("Setup recorded no detail for this step.") : Words(it!.Detail!.Trim()));
        if (it?.ExitCode is int code) parts.Add(Format("Exit code {0}.", code.ToString(CultureInfo.InvariantCulture)));
        if (!string.IsNullOrWhiteSpace(it?.Output)) parts.Add(Text("Last lines of its output:") + Environment.NewLine + it!.Output!.Trim());
        return string.Join(Environment.NewLine, parts);
    }

    static RowItem SignRow(string label, SignInStatus st) => st switch
    {
        SignInStatus.SignedIn => new RowItem(label, Text("Signed in"), Palette.Success, Palette.Success),
        SignInStatus.Checking => new RowItem(label, Text("Checking"), Palette.Primary, Palette.Primary),
        SignInStatus.NotInstalled => new RowItem(label, Text("not installed yet"), Palette.Outline, Palette.OnSurfaceVariant),
        _ => new RowItem(label, Text("Not signed in"), Palette.Outline, Palette.OnSurfaceVariant),
    };

    ActionItem Act(string label, bool primary, Func<Task> run) => new(label, primary, new RelayCommand(run));
    ActionItem Act(string label, bool primary, Action run) => new(label, primary, new RelayCommand(run));

    ActionItem InstallAction(Kind k) => Act(
        k is Kind.Failed or Kind.Blocked ? Text("Retry what did not install") : Text("Start the install"), k != Kind.Done,
        () => RunToolsTaskAsync(retry: k is Kind.Failed or Kind.Blocked));

    // Runs the tools task. It checks every tool first, so a retry skips what is installed and only
    // works on what failed or was blocked.
    async Task RunToolsTaskAsync(bool retry)
    {
        Message = "Starting the tools task...";
        var ok = await _sign.RunGuestToolsTaskAsync();
        Message = !ok ? "Could not start the tools task. See the install log."
            : retry ? "Retrying what did not install. Tools that are already installed are skipped. Progress shows here."
            : "The tools task is running. Progress shows here.";
    }

    ActionItem LogAction() => Act(Text("Show the install log"), false, OpenLog);

    ActionItem OpenDesktopAction(bool primary, string label = "Open Codex") => Act(Text(label), primary, async () =>
    {
        Message = "Starting Codex...";
        Message = await _sign.LaunchDesktopAppAsync() ? "Codex is starting." : "Could not find the Codex desktop app yet.";
    });

    void RefreshAll(bool force = false)
    {
        var s = _state.Current;
        string name = string.IsNullOrWhiteSpace(s?.Name) ? Text("Lab machine") : Words(s!.Name!.Trim());
        string hv = (s?.Hypervisor ?? "").ToLowerInvariant() switch
        {
            "vmware" => "VMware", "virtualbox" => "VirtualBox", "" => "", var o => o,
        };
        var ip = LocalIp();
        var parts = new List<string> { Format("Created by {0}", string.IsNullOrWhiteSpace(s?.Owner) ? Text("you") : s!.Owner!) };
        if (hv.Length > 0) parts.Add(hv);
        if (ip != null) parts.Add(ip);
        MachineName = name;
        Created = string.Join(" · ", parts);

        for (int n = 0; n < StepCount; n++)
        {
            var st = Steps[n];
            var (sub, brush, done, _) = StepSummary(n);
            bool cur = n == _index;
            st.Title = Text(Titles[n]);
            st.Sub = Text(sub);
            st.Mark = done ? "✓" : (n + 1).ToString();
            // Material 3 stepper: current = primary marker, done = primary-container marker with a check,
            // future = neutral marker; the track is primary up to and including the current step.
            st.RowBg = cur ? Palette.SecondaryContainer : Palette.Clear;
            st.DotBg = cur ? Palette.Primary : (done ? Palette.PrimaryContainer : Palette.SurfaceContainerHighest);
            st.DotFg = cur ? Palette.OnPrimary : (done ? Palette.OnPrimaryContainer : Palette.OnSurfaceVariant);
            st.TitleBrush = cur ? Palette.OnSurface : Palette.OnSurfaceVariant;
            st.BarBrush = cur || done ? Palette.Primary : Palette.OutlineVariant;
            st.SubBrush = done ? Palette.Success : (brush == Palette.Primary ? Palette.Primary : (cur ? Palette.OnSurface : Palette.OnSurfaceVariant));
        }

        double pts = 0;
        foreach (var cell in Tools)
        {
            var it = s?.Item(cell.Key);
            var status = s == null ? "waiting" : (it?.Status?.ToLowerInvariant() ?? "pending");
            if (status == "pending" && s!.WaitingForNetwork) status = "network";
            cell.Apply(status, it?.Version, Needs.TryGetValue(cell.Key, out var need) ? need : null);
            pts += status == "done" ? 1.0 : status == "running" ? 0.5 : 0;
        }
        Overall = (int)Math.Round(pts / Tools.Count * 100);

        var (rows, actions, note, progress) = BuildPage(s);
        var sig = _index + "|" + string.Join(";", rows.Select(r => r.Label + "=" + r.Value)) + "|"
                  + string.Join(";", actions.Select(a => a.Label + a.IsPrimary)) + "|" + note + "|" + (progress ?? -1);
        if (!force && sig == _signature) return;
        _signature = sig;
        PageTitle = Text(Titles[_index]);
        PageBody = Text(Bodies[_index]);
        Rows = rows;
        Actions = actions;
        Note = Text(note);
        ShowProgress = progress != null;
        Sweep = progress != null && Motion.On;
        Progress = progress ?? 0;
    }

    (List<RowItem>, List<ActionItem>, string, double?) BuildPage(SetupState? s)
    {
        var rows = new List<RowItem>();
        var actions = new List<ActionItem>();
        string note = "";
        double? progress = null;

        switch (_index)
        {
            case 0:
            case 1:
            case 2:
            {
                var (k, pct) = Eval(StepKeys[_index]);
                if (_index == 0)
                {
                    rows.Add(ItemRow(Words("Git (Git for Windows)"), "git"));
                    rows.Add(ItemRow(Words("Chocolatey"), "choco"));
                    rows.Add(ItemRow(Words("Node.js"), "node"));
                    rows.Add(ItemRow(Words("GitHub CLI (gh)"), "gh"));
                }
                else if (_index == 1)
                {
                    rows.Add(ItemRow(Text("Store package 9PLM9XGG6VKS"), "desktop", false));
                    rows.Add(ItemRow(Text("Git for the review panel"), "git"));
                }
                else
                {
                    rows.Add(ItemRow(Words("Node.js"), "node"));
                    rows.Add(ItemRow(Words("npm install -g @openai/codex"), "cli", false));
                    var cli = s?.Item("cli");
                    rows.Add(Is(cli, "done")
                        ? new RowItem("codex --version", string.IsNullOrWhiteSpace(cli?.Version) ? Text("checked") : cli!.Version!, Palette.Success, Palette.Success)
                        : new RowItem("codex --version", Text("waiting"), Palette.Outline, Palette.OnSurfaceVariant));
                }
                if (s == null) note = "Waiting for the tools task. It writes its progress to C:\\ProgramData\\MaterialVmLabs\\setup-state.json.";
                else if (s.WaitingForNetwork)
                {
                    note = "Waiting for the network. Setup checks community.chocolatey.org, github.com and registry.npmjs.org, and starts the installs by itself as soon as they answer.";
                    rows.Insert(0, new RowItem(Text("Network"), Text("waiting for the network"), Palette.Primary, Palette.Primary, Motion.On)
                    {
                        Icon = Icons.Network,
                        Detail = string.IsNullOrWhiteSpace(s.Network?.Detail) ? "" : s.Network!.Detail!,
                    });
                }
                else if (string.Equals(s.Network?.Status, "unreachable", StringComparison.OrdinalIgnoreCase))
                {
                    rows.Insert(0, new RowItem(Text("Network"), Text("not reachable"), Palette.Error, Palette.Error)
                    {
                        Icon = Icons.Failed,
                        Detail = string.IsNullOrWhiteSpace(s.Network?.Detail) ? "" : s.Network!.Detail!,
                    });
                }
                if (k == Kind.Running) progress = pct;
                if (k is not (Kind.Running or Kind.Network)) actions.Add(InstallAction(k));
                if (_index == 1 && Is(s?.Item("desktop"), "done")) actions.Add(OpenDesktopAction(false));
                // The Store can still be finishing, or refuse an unattended install: one click finishes it.
                if (_index == 1 && !Is(s?.Item("desktop"), "done") && k != Kind.Running)
                    actions.Add(Act(Text("Open in the Microsoft Store"), true, () =>
                    {
                        System.Diagnostics.Process.Start(new System.Diagnostics.ProcessStartInfo("ms-windows-store://pdp/?ProductId=9PLM9XGG6VKS") { UseShellExecute = true })?.Dispose();
                        Message = "The Microsoft Store is opening on Codex. Press Get or Install there; Setup notices when it is installed.";
                    }));
                actions.Add(LogAction());
                break;
            }
            case 3:
                rows.Add(SignRow(Words("Codex (codex login status)"), _codex));
                rows.Add(SignRow(Words("GitHub (gh auth status)"), _gh));
                actions.Add(Act(Text("Sign in to the desktop app"), _codex != SignInStatus.SignedIn, async () =>
                {
                    Message = "Starting the Codex desktop app. Sign in inside it.";
                    if (!await _sign.LaunchDesktopAppAsync()) Message = "Could not find the Codex desktop app yet.";
                }));
                actions.Add(Act(Text("Sign in to the CLI"), false, () =>
                {
                    Message = _sign.StartCodexLogin() ? "A sign-in console opened. Finish in the browser." : "Could not open the console.";
                }));
                actions.Add(Act(Text("Sign in to GitHub"), _gh != SignInStatus.SignedIn, () =>
                {
                    Message = _sign.StartGhLogin() ? "A console opened with a one-time code. Finish in the browser." : "Could not open the console.";
                }));
                note = "Only on machines you create. A lab machine that Claude sets up for its own runs skips this whole Setup and never gets a sign-in.";
                break;
            case 4:
            {
                var sh = s?.Shared;
                if (sh != null)
                {
                    rows.Add(new RowItem(Text("In this machine"), sh.GuestPath ?? Text("unknown"), Palette.Success, Palette.OnSurface));
                    rows.Add(new RowItem(Text("On the host PC"), sh.HostPath ?? Text("unknown"), Palette.Success, Palette.OnSurface));
                    rows.Add(new RowItem(Text("Desktop shortcut"), sh.Shortcut ? Text("Shared with host") : Text("not created"), sh.Shortcut ? Palette.Success : Palette.Outline, Palette.OnSurface));
                    if (!string.IsNullOrWhiteSpace(sh.GuestPath))
                        actions.Add(Act(Text("Open the shared folder"), true, () =>
                        {
                            if (!ProcessRunner.Launch("explorer.exe", "\"" + sh.GuestPath + "\"")) Message = "Could not open the shared folder.";
                        }));
                }
                else
                {
                    rows.Add(new RowItem(Text("Shared folder"), s == null ? Text("waiting for the tools task") : Text("No shared folder on this machine"), Palette.Outline, Palette.OnSurfaceVariant));
                }
                break;
            }
            default:
            {
                var tools = Eval("git", "choco", "node", "gh").kind;
                var desk = Eval("desktop").kind;
                var cli = Eval("cli").kind;
                RowItem Sum(string label, Kind k, string runWord) => k switch
                {
                    Kind.Done => new RowItem(label, Text("installed"), Palette.Success, Palette.Success),
                    Kind.Running => new RowItem(label, runWord, Palette.Primary, Palette.Primary, Motion.On),
                    Kind.Failed => new RowItem(label, Text("needs attention"), Palette.Error, Palette.Error) { Icon = Icons.Failed },
                    Kind.Blocked => new RowItem(label, Text("blocked"), Palette.Warning, Palette.Warning) { Icon = Icons.Blocked },
                    Kind.Network => new RowItem(label, Text("waiting for the network"), Palette.Primary, Palette.OnSurfaceVariant) { Icon = Icons.Network },
                    _ => new RowItem(label, Text("waiting"), Palette.Outline, Palette.OnSurfaceVariant),
                };
                rows.Add(Sum(Text("Tools (Git, Chocolatey, Node.js, gh)"), tools, Text("still installing")));
                rows.Add(Sum(Text("Codex desktop"), desk, Text("still installing")));
                rows.Add(Sum(Words("Codex CLI"), cli, Text("still installing")));
                bool both = _codex == SignInStatus.SignedIn && _gh == SignInStatus.SignedIn;
                rows.Add(both ? new RowItem(Text("Sign in"), Text("Codex and GitHub"), Palette.Success, Palette.Success)
                              : new RowItem(Text("Sign in"), _codex == SignInStatus.SignedIn ? Text("GitHub waiting for you") : _gh == SignInStatus.SignedIn ? Text("Codex waiting for you") : Text("waiting for you"), Palette.Outline, Palette.OnSurfaceVariant));
                rows.Add(s?.Shared != null ? new RowItem(Text("Shared folder"), Text("connected"), Palette.Success, Palette.Success)
                                           : new RowItem(Text("Shared folder"), s == null ? Text("waiting") : Text("none on this machine"), Palette.Outline, Palette.OnSurfaceVariant));
                actions.Add(OpenDesktopAction(true));
                actions.Add(Act(Text("Close Setup"), false, () => CloseRequested?.Invoke()));
                break;
            }
        }
        return (rows, actions, note, progress);
    }

    static string? LocalIp()
    {
        try
        {
            foreach (var ni in NetworkInterface.GetAllNetworkInterfaces())
            {
                if (ni.OperationalStatus != OperationalStatus.Up || ni.NetworkInterfaceType == NetworkInterfaceType.Loopback) continue;
                foreach (var ua in ni.GetIPProperties().UnicastAddresses)
                    if (ua.Address.AddressFamily == AddressFamily.InterNetwork && !ua.Address.ToString().StartsWith("169.254"))
                        return ua.Address.ToString();
            }
        }
        catch { /* the address is optional */ }
        return null;
    }
}
