using System.Globalization;
using System.Text.Json;
using System.Text.RegularExpressions;
using System.Windows;

namespace MaterialVmLabsSetup.Localization;

internal static class SetupLanguage
{
    private static readonly Dictionary<string, string> Cantonese = Load();
    public static string Mode { get; private set; } = "en";

    private static Dictionary<string, string> Load()
    {
        using var stream = typeof(SetupLanguage).Assembly.GetManifestResourceStream("GuestSetup.Cantonese.json")
            ?? throw new InvalidOperationException("Guest Setup translations are missing.");
        return JsonSerializer.Deserialize<Dictionary<string, string>>(stream)!;
    }

    public static void Select(string? mode) => Mode = mode is "yue" or "bi" ? mode : "en";

    public static string Text(string english)
    {
        if (Mode == "en" || !Cantonese.TryGetValue(english, out string? translated)) return english;
        if (Mode == "yue") return translated;
        return english + (english.Length > 32 ? "\n" : " · ") + translated;
    }

    public static string Format(string template, params object[] values) =>
        string.Format(CultureInfo.CurrentCulture, Text(template), values);

    public static void UpdateWindowResources(ResourceDictionary resources)
    {
        foreach (string english in Cantonese.Keys)
            resources["SetupText" + Regex.Replace(english, "[^A-Za-z0-9]", "")] = Text(english);
    }
}
