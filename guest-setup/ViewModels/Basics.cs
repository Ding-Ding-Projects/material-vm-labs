using static MaterialVmLabsSetup.Localization.SetupLanguage;
using System.ComponentModel;
using System.Runtime.CompilerServices;
using System.Windows.Input;
using System.Windows.Media;

namespace MaterialVmLabsSetup.ViewModels;

public abstract class ObservableBase : INotifyPropertyChanged
{
    public event PropertyChangedEventHandler? PropertyChanged;

    protected bool Set<T>(ref T field, T value, [CallerMemberName] string? name = null)
    {
        if (EqualityComparer<T>.Default.Equals(field, value)) return false;
        field = value;
        PropertyChanged?.Invoke(this, new PropertyChangedEventArgs(name));
        return true;
    }

    protected void Raise([CallerMemberName] string? name = null) =>
        PropertyChanged?.Invoke(this, new PropertyChangedEventArgs(name));
}

public sealed class RelayCommand : ICommand
{
    readonly Func<object?, Task>? _async;
    readonly Action<object?>? _sync;
    readonly Func<bool>? _can;
    bool _running;

    public RelayCommand(Action run, Func<bool>? can = null) { _sync = _ => run(); _can = can; }
    public RelayCommand(Func<Task> run, Func<bool>? can = null) { _async = _ => run(); _can = can; }

    public event EventHandler? CanExecuteChanged;
    public bool CanExecute(object? parameter) => !_running && (_can?.Invoke() ?? true);

    public async void Execute(object? parameter)
    {
        if (!CanExecute(parameter)) return;
        if (_sync != null) { _sync(parameter); return; }
        _running = true; CanExecuteChanged?.Invoke(this, EventArgs.Empty);
        try { await _async!(parameter); }
        finally { _running = false; CanExecuteChanged?.Invoke(this, EventArgs.Empty); }
    }

    public void Refresh() => CanExecuteChanged?.Invoke(this, EventArgs.Empty);
}

// Soft glass, dark, Lagoon cyan seed #0B7DA3 (design/canvases/10-soft-glass); mirrors the brushes in App.xaml.
public static class Palette
{
    static SolidColorBrush B(string hex)
    {
        var b = (SolidColorBrush)new BrushConverter().ConvertFromString(hex)!;
        b.Freeze();
        return b;
    }

    public static readonly SolidColorBrush Primary = B("#7FD0F4");
    public static readonly SolidColorBrush OnPrimary = B("#00344A");
    public static readonly SolidColorBrush PrimaryContainer = B("#0B7DA3");
    public static readonly SolidColorBrush OnPrimaryContainer = B("#FFFFFF");
    public static readonly SolidColorBrush SecondaryContainer = B("#0E3C57");
    public static readonly SolidColorBrush Success = B("#8FDCA9");
    public static readonly SolidColorBrush Warning = B("#F5C26B");
    public static readonly SolidColorBrush Error = B("#FFB4AB");
    public static readonly SolidColorBrush OnSurface = B("#EAF1F8");
    public static readonly SolidColorBrush OnSurfaceVariant = B("#B6C3D1");
    public static readonly SolidColorBrush Outline = B("#8696A8");
    public static readonly SolidColorBrush OutlineVariant = B("#2E3A4E");
    public static readonly SolidColorBrush SurfaceContainerHighest = B("#2A3850");
    public static readonly SolidColorBrush Clear = B("#00000000");
}

// One small line icon per state (24 x 24 path data), drawn in the state's colour, so a state never
// depends on colour alone.
public static class Icons
{
    static Geometry G(string d) { var g = Geometry.Parse(d); g.Freeze(); return g; }
    public static readonly Geometry Done = G("M5,12.5 L10,17.5 L19,7");
    public static readonly Geometry Failed = G("M12,5.5 L12,13.5 M12,18 L12,18.01");
    public static readonly Geometry Blocked = G("M6,12 L18,12");
    public static readonly Geometry Running = G("M12,4.5 L12,15.5 M7,10.5 L12,15.5 L17,10.5 M6,19.5 L18,19.5");
    public static readonly Geometry Network = G("M3.5,9.5 Q12,2 20.5,9.5 M7,13 Q12,8.5 17,13 M10.2,16.4 Q12,15 13.8,16.4 M12,19.5 L12,19.51");
    public static readonly Geometry Waiting = G("M12,7 L12,12 L15.5,14");
}

// Visible when the bound value is false (the dot shown for rows without a state icon).
public sealed class InverseBoolToVisibility : System.Windows.Data.IValueConverter
{
    public object Convert(object value, Type targetType, object parameter, System.Globalization.CultureInfo culture) =>
        value is true ? System.Windows.Visibility.Collapsed : System.Windows.Visibility.Visible;
    public object ConvertBack(object value, Type targetType, object parameter, System.Globalization.CultureInfo culture) =>
        throw new NotSupportedException();
}

// Reduced motion follows Windows: when client-area animation is off, nothing moves.
public static class Motion
{
    public static bool On => System.Windows.SystemParameters.ClientAreaAnimation;
}

public sealed class StepItem : ObservableBase
{
    public StepItem(int index, Action<int> pick) { Index = index; Pick = new RelayCommand(() => pick(index)); }
    public int Index { get; }
    public RelayCommand Pick { get; }

    string _title = "", _sub = "", _mark = "";
    Brush _subBrush = Palette.OnSurfaceVariant, _dotBg = Palette.SurfaceContainerHighest, _dotFg = Palette.OnSurfaceVariant,
          _titleBrush = Palette.OnSurfaceVariant, _rowBg = Palette.Clear, _bar = Palette.OutlineVariant;

    public string Title { get => _title; set { if (Set(ref _title, value)) Raise(nameof(AutomationName)); } }
    public string Sub { get => _sub; set { if (Set(ref _sub, value)) Raise(nameof(AutomationName)); } }
    public string Mark { get => _mark; set => Set(ref _mark, value); }
    public Brush SubBrush { get => _subBrush; set => Set(ref _subBrush, value); }
    public Brush DotBg { get => _dotBg; set => Set(ref _dotBg, value); }
    public Brush DotFg { get => _dotFg; set => Set(ref _dotFg, value); }
    public Brush TitleBrush { get => _titleBrush; set => Set(ref _titleBrush, value); }
    public Brush RowBg { get => _rowBg; set => Set(ref _rowBg, value); }
    public Brush BarBrush { get => _bar; set => Set(ref _bar, value); }
    public string AutomationName => Format("Step {0}, {1}, {2}", Index + 1, Title, Sub);
}

// One row of a step's list. Detail is the full reason (selectable, wrapped, never cut off).
public sealed record RowItem(string Label, string Value, Brush Dot, Brush ValueBrush, bool Pulse = false)
{
    public string Detail { get; init; } = "";
    public bool HasDetail => Detail.Length > 0;
    public Geometry? Icon { get; init; }
    public bool HasIcon => Icon != null;
}

public sealed class ActionItem
{
    public ActionItem(string label, bool primary, RelayCommand command) { Label = label; IsPrimary = primary; Command = command; }
    public string Label { get; }
    public bool IsPrimary { get; }
    public RelayCommand Command { get; }
}

// One tool in the side list: a small circular indicator with a state icon, and the state in words.
public sealed class ToolCell : ObservableBase
{
    public ToolCell(string key, string name) { Key = key; Name = name; }
    public string Key { get; }
    public string Name { get; }

    string _state = "waiting";
    double _fill;
    Brush _color = Palette.Outline, _stateBrush = Palette.OnSurfaceVariant, _rowBg = Palette.Clear;
    Geometry _icon = Icons.Waiting;
    bool _pulse;

    public string DisplayName => Words(Name);
    public string State { get => _state; private set { if (Set(ref _state, value)) Raise(nameof(AutomationName)); } }
    public double Fill { get => _fill; private set { if (Set(ref _fill, value)) Raise(nameof(Percent)); } }
    public double Percent => _fill * 100;
    public Brush Color { get => _color; private set => Set(ref _color, value); }
    public Brush StateBrush { get => _stateBrush; private set => Set(ref _stateBrush, value); }
    public Brush RowBg { get => _rowBg; private set => Set(ref _rowBg, value); }
    public Geometry Icon { get => _icon; private set => Set(ref _icon, value); }
    public bool Pulse { get => _pulse; private set => Set(ref _pulse, value); }
    public string AutomationName => $"{DisplayName}, {State}";

    // status: waiting (no state file yet) | network (waiting for the network) | pending | running | done | failed | blocked
    public void Apply(string status, string? version, string? blockedBy = null)
    {
        Raise(nameof(DisplayName));
        switch (status)
        {
            case "done":
                State = string.IsNullOrWhiteSpace(version) ? Text("installed") : version!;
                Fill = 1; Color = Palette.Success; StateBrush = Palette.Success; RowBg = Palette.Clear; Pulse = false; Icon = Icons.Done;
                break;
            case "running":
                State = Text("installing");
                Fill = 0.5; Color = Palette.Primary; StateBrush = Palette.Primary; RowBg = Palette.SecondaryContainer; Pulse = Motion.On; Icon = Icons.Running;
                break;
            case "failed":
                State = Text("failed");
                Fill = 1; Color = Palette.Error; StateBrush = Palette.Error; RowBg = Palette.Clear; Pulse = false; Icon = Icons.Failed;
                break;
            case "blocked":
                State = blockedBy == null ? Text("blocked") : Format("blocked: needs {0}", Words(blockedBy));
                Fill = 1; Color = Palette.Warning; StateBrush = Palette.Warning; RowBg = Palette.Clear; Pulse = false; Icon = Icons.Blocked;
                break;
            case "network":
                State = Text("waiting for the network");
                Fill = 0; Color = Palette.Primary; StateBrush = Palette.OnSurfaceVariant; RowBg = Palette.Clear; Pulse = Motion.On; Icon = Icons.Network;
                break;
            default:
                State = Text("waiting");
                Fill = 0; Color = Palette.Outline; StateBrush = Palette.OnSurfaceVariant; RowBg = Palette.Clear; Pulse = false; Icon = Icons.Waiting;
                break;
        }
    }
}

// A full-window takeover: install success or install failure.
public sealed class Takeover
{
    public Takeover(bool isSuccess, string key, string tool) { IsSuccess = isSuccess; Key = key; Tool = tool; }
    public bool IsSuccess { get; }
    public string Key { get; }
    public string Tool { get; }
    public string Headline { get; init; } = "";
    public string Version { get; init; } = "";
    public bool HasVersion => Version.Length > 0;
    public string Command { get; init; } = "";
    public string Summary { get; init; } = "";
    public string Detail { get; init; } = "";
    public string Log { get; init; } = "";
    public string ExitCode { get; init; } = "";
    public string Attempts { get; init; } = "";
    public string Time { get; init; } = "";
    public string Announcement { get; init; } = "";
}
