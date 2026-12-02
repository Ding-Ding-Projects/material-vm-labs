using System.IO;
using System.Windows.Automation;
using System.Windows.Controls;
using MaterialVmLabsSetup;
using MaterialVmLabsSetup.Services;
using MaterialVmLabsSetup.ViewModels;

internal static class Program
{
    private static void Require(bool ok, string message)
    {
        if (!ok) throw new InvalidOperationException(message);
    }

    [STAThread]
    private static void Main()
    {
        // No window is shown and no host-account queries or installers are run.
        var fixture = Directory.CreateTempSubdirectory("guest-setup-language-");
        Environment.SetEnvironmentVariable("MVL_SETUP_STATE_DIR", fixture.FullName);
        var app = new App();
        app.InitializeComponent();
        try
        {
            var vm = new MainViewModel(checkAccounts: false);
            var window = new MainWindow(vm);
            var picker = (ComboBox)window.FindName("LanguagePicker");
            Require(vm.PageTitle == "Tools", "An older profile must start in English.");
            picker.SelectedIndex = 1;
            Require(vm.PageTitle == "工具" && vm.NextLabel == "下一步", "Navigation must change live.");
            Require(AutomationProperties.GetName(picker) == "語言", "The selector needs its localized accessible name.");
            Require(vm.Rows.Any(r => r.Label == "GitHub CLI (gh)" && r.Value == "等候中"),
                "A technical label must remain literal beside its translated status.");
            vm.OpenLogCommand.Execute(null);
            Require(vm.Message == "暫時未有安裝記錄。", "The missing-log action must be localized.");
            Require(string.Equals(window.Language.IetfLanguageTag, "zh-HK", StringComparison.OrdinalIgnoreCase), "Assistive technology must receive the Cantonese language.");
            vm.NextCommand.Execute(null);
            Require(vm.PageTitle == "Codex 桌面版" && vm.Actions.Any(a => a.Label.Contains("Microsoft Store")),
                "Advancing must keep the chosen language on the next step and its actions.");
            vm.BackCommand.Execute(null);
            vm.OpenLogCommand.Execute(null);
            picker.SelectedIndex = 2;
            Require(vm.PageTitle == "Tools · 工具" && vm.Message.Contains("No install log yet."),
                "Bilingual mode must refresh the current action result.");
            Require(StateService.LoadUi().Language == "bi", "The selection must already be saved.");
            window.Close();

            var reopened = new MainViewModel(checkAccounts: false);
            var second = new MainWindow(reopened);
            Require(((ComboBox)second.FindName("LanguagePicker")).SelectedIndex == 2 &&
                reopened.PageBody.Contains("安裝") && reopened.PageBody.Contains("Chocolatey"),
                "A new window must restore the bilingual selector and step.");
            ((ComboBox)second.FindName("LanguagePicker")).SelectedIndex = 0;
            Require(reopened.NextLabel == "Next" && StateService.LoadUi().Language == "en",
                "Switching back must restore and persist English.");
            second.Close();
            Console.WriteLine("PASS: three modes, live labels, accessible picker, action result, technical literal and reopen.");
        }
        finally
        {
            app.Shutdown();
            fixture.Delete(recursive: true);
        }
    }
}
