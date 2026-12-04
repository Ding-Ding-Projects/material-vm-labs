using MaterialVmLabsSetup.Localization;
using System.Windows;
using System.Windows.Automation.Peers;
using System.Windows.Controls;
using System.Runtime.InteropServices;
using System.Windows.Input;
using System.Windows.Interop;
using System.Windows.Media;
using System.Windows.Media.Animation;
using MaterialVmLabsSetup.ViewModels;

namespace MaterialVmLabsSetup;

public partial class MainWindow : Window
{
    readonly MainViewModel _vm;
    bool _compact;
    bool _overlayOpen;
    IInputElement? _restoreFocus;

    const string MaxGlyph = "M8,5 L16,5 Q19,5 19,8 L19,16 Q19,19 16,19 L8,19 Q5,19 5,16 L5,8 Q5,5 8,5 Z";
    const string RestoreGlyph = "M9,9 L9,7 Q9,5 11,5 L17,5 Q19,5 19,7 L19,13 Q19,15 17,15 L15,15 M5,11 Q5,9 7,9 L13,9 Q15,9 15,11 L15,17 Q15,19 13,19 L7,19 Q5,19 5,17 Z";

    public MainWindow() : this(new MainViewModel()) { }

    internal MainWindow(MainViewModel viewModel)
    {
        _vm = viewModel;
        InitializeComponent();
        RefreshLanguage();
        LanguagePicker.SelectedIndex = SetupLanguage.Mode switch { "yue" => 1, "bi" => 2, _ => 0 };
        // Fit small guest screens (a fresh VM is often 1024x768): never start larger than the work area.
        var wa = SystemParameters.WorkArea;
        Width = Math.Min(Width, Math.Max(MinWidth, wa.Width - 16));
        Height = Math.Min(Height, Math.Max(MinHeight, wa.Height - 16));
        DataContext = _vm;
        _vm.CloseRequested += () => Close();
        _vm.PropertyChanged += (_, e) =>
        {
            if (e.PropertyName == nameof(MainViewModel.CurrentIndex)) PlayStepTransition();
            else if (e.PropertyName == nameof(MainViewModel.Takeover)) OnTakeoverChanged();
        };
        SizeChanged += (_, _) => ApplyLayout();
        StateChanged += (_, _) => OnStateChanged();
        Activated += (_, _) => _vm.OnActivated();
        Closing += (_, _) => _vm.OnClosing();
        PreviewKeyDown += OnPreviewKeyDown;
        Loaded += (_, _) => { ApplyLayout(); StartFieldDrift(); };
        SourceInitialized += (_, _) => TryApplyBackdrop();
    }

    // ---- soft glass: Windows 11 backdrop and the drifting colour field ----

    [DllImport("dwmapi.dll")]
    static extern int DwmSetWindowAttribute(IntPtr hwnd, int attribute, ref int value, int size);
    [DllImport("dwmapi.dll")]
    static extern int DwmExtendFrameIntoClientArea(IntPtr hwnd, ref Margins margins);
    [StructLayout(LayoutKind.Sequential)]
    struct Margins { public int Left, Right, Top, Bottom; }

    const int DwmaUseImmersiveDarkMode = 20;
    const int DwmaSystemBackdropType = 38;
    const int BackdropTransientWindow = 3; // acrylic

    // On Windows 11 22H2 and later the system draws an acrylic backdrop behind the window and the colour
    // field becomes translucent over it. Anywhere else (older builds, high contrast, the call refused)
    // the colour field stays opaque, so the window looks the same without the backdrop.
    void TryApplyBackdrop()
    {
        try
        {
            if (SystemParameters.HighContrast || Environment.OSVersion.Version.Build < 22621) return;
            var hwnd = new WindowInteropHelper(this).Handle;
            int dark = 1;
            DwmSetWindowAttribute(hwnd, DwmaUseImmersiveDarkMode, ref dark, sizeof(int));
            int kind = BackdropTransientWindow;
            if (DwmSetWindowAttribute(hwnd, DwmaSystemBackdropType, ref kind, sizeof(int)) != 0) return;
            // WindowChrome re-extends the frame on every resize, so it is told too.
            if (System.Windows.Shell.WindowChrome.GetWindowChrome(this) is { } chrome) chrome.GlassFrameThickness = new Thickness(-1);
            var margins = new Margins { Left = -1, Right = -1, Top = -1, Bottom = -1 };
            if (DwmExtendFrameIntoClientArea(hwnd, ref margins) != 0) return;
            if (HwndSource.FromHwnd(hwnd)?.CompositionTarget is { } target) target.BackgroundColor = Colors.Transparent;
            Background = new SolidColorBrush(Color.FromArgb(0xB8, 0x06, 0x0B, 0x14));
        }
        catch { /* the opaque colour field stays */ }
    }

    // The colour shapes drift on 26 to 41 second cycles, only while Windows animations are on.
    void StartFieldDrift()
    {
        if (!Motion.On) return;
        void Drift(TranslateTransform t, double x, double y, double seconds)
        {
            var d = new Duration(TimeSpan.FromSeconds(seconds));
            var ease = new SineEase { EasingMode = EasingMode.EaseInOut };
            t.BeginAnimation(TranslateTransform.XProperty, new DoubleAnimation(0, x, d) { AutoReverse = true, RepeatBehavior = RepeatBehavior.Forever, EasingFunction = ease });
            t.BeginAnimation(TranslateTransform.YProperty, new DoubleAnimation(0, y, d) { AutoReverse = true, RepeatBehavior = RepeatBehavior.Forever, EasingFunction = ease });
        }
        Drift(DriftA, 120, 80, 26);
        Drift(DriftB, -100, 120, 33);
        Drift(DriftC, -140, -90, 41);
        Drift(DriftD, 110, -70, 29);
    }

    void RefreshLanguage()
    {
        SetupLanguage.UpdateWindowResources(Resources);
        Language = System.Windows.Markup.XmlLanguage.GetLanguage(SetupLanguage.Mode == "yue" ? "zh-HK" : "en");
        Title = SetupLanguage.Words("Material VM Labs Setup");
    }

    void OnLanguageChanged(object sender, SelectionChangedEventArgs e)
    {
        if (LanguagePicker.SelectedItem is not ComboBoxItem { Tag: string mode } || mode == SetupLanguage.Mode) return;
        _vm.SetLanguage(mode);
        RefreshLanguage();
        OnStateChanged();
    }

    // ---- window chrome ----

    void OnMinimize(object sender, RoutedEventArgs e) => SystemCommands.MinimizeWindow(this);

    void OnMaximize(object sender, RoutedEventArgs e)
    {
        if (WindowState == WindowState.Maximized) SystemCommands.RestoreWindow(this);
        else SystemCommands.MaximizeWindow(this);
    }

    void OnCloseWindow(object sender, RoutedEventArgs e) => SystemCommands.CloseWindow(this);

    // A window with no system frame overshoots the work area by its resize border when maximized.
    void OnStateChanged()
    {
        bool max = WindowState == WindowState.Maximized;
        RootGrid.Margin = max ? SystemParameters.WindowResizeBorderThickness : new Thickness(0);
        MaxIcon.Data = Geometry.Parse(max ? RestoreGlyph : MaxGlyph);
        System.Windows.Automation.AutomationProperties.SetName(MaxButton, SetupLanguage.Text(max ? "Restore" : "Maximize"));
    }

    // Under 900 px the side panel folds into a compact top app bar above the content.
    void ApplyLayout()
    {
        bool compact = ActualWidth < 900;
        if (compact == _compact && IsLoaded && SideCol.Width.Value == (compact ? 0 : 300)) return;
        _compact = compact;
        SideCol.Width = new GridLength(compact ? 0 : 300);
        SidePanel.Visibility = compact ? Visibility.Collapsed : Visibility.Visible;
        CompactBar.Visibility = compact ? Visibility.Visible : Visibility.Collapsed;
        ContentPanel.Margin = compact ? new Thickness(12, 12, 12, 12) : new Thickness(0, 12, 12, 12);
        ContentHost.Margin = compact ? new Thickness(32, 28, 32, 28) : new Thickness(36, 44, 48, 32);
    }

    void OnPreviewKeyDown(object sender, KeyEventArgs e)
    {
        if (e.Key == Key.Escape && _vm.Takeover != null)
        {
            _vm.DismissTakeoverCommand.Execute(null);
            e.Handled = true;
        }
    }

    // ---- step change: Material 3 shared-axis motion (fade in, up 16 px, emphasized decelerate, 350 ms) ----

    // Material 3 emphasized decelerate easing, cubic-bezier(0.05, 0.7, 0.1, 1.0).
    static DoubleAnimationUsingKeyFrames Emphasized(double from, double to, double ms)
    {
        var a = new DoubleAnimationUsingKeyFrames();
        a.KeyFrames.Add(new DiscreteDoubleKeyFrame(from, KeyTime.FromTimeSpan(TimeSpan.Zero)));
        a.KeyFrames.Add(new SplineDoubleKeyFrame(to, KeyTime.FromTimeSpan(TimeSpan.FromMilliseconds(ms)),
            new KeySpline(0.05, 0.7, 0.1, 1.0)));
        return a;
    }

    void PlayStepTransition()
    {
        if (!Motion.On) return;
        PageShift.BeginAnimation(TranslateTransform.YProperty, Emphasized(16, 0, 350));
        PageHost.BeginAnimation(OpacityProperty, Emphasized(0, 1, 350));
    }

    // ---- takeovers ----

    void OnTakeoverChanged()
    {
        var t = _vm.Takeover;
        if (t == null)
        {
            _overlayOpen = false;
            StopTakeoverMotion();
            MainGrid.IsEnabled = true;
            var back = _restoreFocus;
            _restoreFocus = null;
            Dispatcher.BeginInvoke(new Action(() =>
            {
                if (back is UIElement ui && ui.IsVisible && ui.IsEnabled && ui.Focusable) ui.Focus();
                else ContentHost.Focus();
            }), System.Windows.Threading.DispatcherPriority.Input);
            return;
        }

        if (!_overlayOpen)
        {
            _overlayOpen = true;
            _restoreFocus = Keyboard.FocusedElement;   // where focus goes back to when the takeover closes
        }
        MainGrid.IsEnabled = false;
        StopTakeoverMotion();
        bool success = t.IsSuccess;
        Dispatcher.BeginInvoke(new Action(() =>
        {
            if (_vm.Takeover != t) return;
            (success ? KeepGoingButton : RetryButton).Focus();
            PlayTakeoverMotion(success);
            // Tell screen readers right away (assertive live region).
            var peer = UIElementAutomationPeer.FromElement(OverlayLayer) ?? UIElementAutomationPeer.CreatePeerForElement(OverlayLayer);
            peer?.RaiseAutomationEvent(AutomationEvents.LiveRegionChanged);
        }), System.Windows.Threading.DispatcherPriority.Loaded);
    }

    static void Reset(UIElement card, ScaleTransform scale)
    {
        card.BeginAnimation(OpacityProperty, null); card.Opacity = 1;
        scale.BeginAnimation(ScaleTransform.ScaleXProperty, null);
        scale.BeginAnimation(ScaleTransform.ScaleYProperty, null);
        scale.ScaleX = scale.ScaleY = 1;
    }

    void StopTakeoverMotion()
    {
        Reset(SuccessCard, SuccessCardScale);
        Reset(FailureCard, FailureCardScale);
    }

    // The surface fades in and grows from 92 % with emphasized decelerate easing.
    // With reduced motion the takeover appears exactly the same but nothing moves.
    void PlayTakeoverMotion(bool success)
    {
        if (!Motion.On) return;
        UIElement card = success ? SuccessCard : FailureCard;
        var scale = success ? SuccessCardScale : FailureCardScale;
        card.BeginAnimation(OpacityProperty, Emphasized(0, 1, 300));
        scale.BeginAnimation(ScaleTransform.ScaleXProperty, Emphasized(0.92, 1, 400));
        scale.BeginAnimation(ScaleTransform.ScaleYProperty, Emphasized(0.92, 1, 400));
    }
}
