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

    // Every visible string goes through here: the chosen language first, then the owner's personal
    // wording from the seed (if the host applied one), the same order the host apps use.
    public static string Text(string english) => Wording.Apply(Localize(english));

    static string Localize(string english)
    {
        if (Mode == "en" || !Cantonese.TryGetValue(english, out string? translated)) return english;
        if (Mode == "yue") return translated;
        return english + (english.Length > 32 ? "\n" : " · ") + translated;
    }

    public static string Format(string template, params object[] values) =>
        Wording.Apply(string.Format(CultureInfo.CurrentCulture, Localize(template), values));

    // A visible string that is not translated (a tool or machine name, a reason from the install script):
    // only the personal wording applies.
    public static string Words(string text) => Wording.Apply(text);

    public static void UpdateWindowResources(ResourceDictionary resources)
    {
        foreach (string english in Cantonese.Keys)
            resources["SetupText" + Regex.Replace(english, "[^A-Za-z0-9]", "")] = Text(english);
    }
}
