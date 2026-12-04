using System.Globalization;
using System.Text;
using System.Text.Json;
using System.Text.RegularExpressions;

namespace MaterialVmLabsSetup.Localization;

// The owner's personal wording, applied to every visible string the same way the host apps apply it
// (companion/renderer/shared/vocab.js): whole words, longest phrase first, case-insensitive, with the
// matched text's case kept, and exact technical text (paths, hosts, file names, identifiers) untouched.
// It arrives only in the seed the host wrote for this machine (C:\MaterialVmLabs\seed.json, "wording").
// Without it nothing changes. Its content is never logged or written anywhere by this app.
public sealed class Wording
{
    public const int MaxLength = 2 * 1024 * 1024;
    public static readonly string SeedPath = @"C:\MaterialVmLabs\seed.json";

    // Mirrors vocab.js: a token containing \ / @ _ = or a dotted name or a URL scheme is technical.
    static readonly Regex Technical = new(@"[\\/@_=]|[A-Za-z0-9_]\.[A-Za-z0-9_]|://", RegexOptions.CultureInvariant);
    const string LeadPunct = "(\"'\u201C\u2018[";
    const string TrailPunct = ")\"'\u201D\u2019].,;:!?";

    readonly Regex _re;
    readonly Dictionary<string, string> _exact = new(StringComparer.Ordinal);
    readonly Dictionary<string, List<string>> _byLower = new(StringComparer.Ordinal);

    public int Count => _exact.Count;

    public static Wording? Current { get; private set; }

    Wording(List<KeyValuePair<string, string>> entries)
    {
        foreach (var e in entries)
        {
            _exact[e.Key] = e.Value;
            var l = e.Key.ToLowerInvariant();
            if (!_byLower.TryGetValue(l, out var list)) _byLower[l] = list = new List<string>();
            list.Add(e.Key);
        }
        var keys = entries.Select(e => e.Key).OrderByDescending(k => k.Length).Select(Regex.Escape);
        _re = new Regex(@"(?<![\p{L}\p{N}])(" + string.Join("|", keys) + @")(?![\p{L}\p{N}])",
            RegexOptions.IgnoreCase | RegexOptions.CultureInvariant, TimeSpan.FromSeconds(1));
    }

    // Validates with the same rules as vocab.js validate(). Returns the wording or the reason it was refused.
    public static Wording? Parse(string? json, out string? error)
    {
        error = null;
        if (string.IsNullOrEmpty(json)) { error = "The wording is empty."; return null; }
        if (json.Length > MaxLength) { error = "The wording file is larger than 2 MB."; return null; }
        try
        {
            using var doc = JsonDocument.Parse(json);
            var root = doc.RootElement;
            if (root.ValueKind != JsonValueKind.Object) { error = "The file must be a JSON object."; return null; }
            if (!root.TryGetProperty("schemaVersion", out var sv) || sv.ValueKind != JsonValueKind.Number || !sv.TryGetDouble(out var d) || d != 1)
            { error = "Unsupported schemaVersion; expected 1."; return null; }
            if (!root.TryGetProperty("entries", out var entries) || entries.ValueKind != JsonValueKind.Object)
            { error = "The file needs an \"entries\" object."; return null; }
            var list = new List<KeyValuePair<string, string>>();
            var seen = new HashSet<string>(StringComparer.Ordinal);
            foreach (var p in entries.EnumerateObject())
            {
                if (!seen.Add(p.Name)) { error = "A phrase appears twice in entries."; return null; }
                if (p.Value.ValueKind != JsonValueKind.String) { error = "Every entry value must be text."; return null; }
                var v = p.Value.GetString() ?? "";
                if (p.Name.Trim().Length == 0) { error = "An entry has an empty phrase."; return null; }
                if ((p.Name + v).Any(c => c < '\u0020')) { error = "An entry contains a control character."; return null; }
                list.Add(new(p.Name, v));
            }
            if (list.Count == 0) { error = "The \"entries\" object is empty."; return null; }
            return new Wording(list);
        }
        catch (JsonException) { error = "The file is not valid JSON."; return null; }
    }

    // Reads the wording from the seed. Any problem leaves the original wording in place.
    public static void LoadFromSeed(string? path = null)
    {
        Current = null;
        try
        {
            var p = path ?? Environment.GetEnvironmentVariable("MVL_SETUP_SEED") ?? SeedPath;
            if (!File.Exists(p)) return;
            var info = new FileInfo(p);
            if (info.Length > 4L * MaxLength) return;
            using var seed = JsonDocument.Parse(File.ReadAllText(p, Encoding.UTF8).TrimStart('\uFEFF'));
            if (seed.RootElement.ValueKind != JsonValueKind.Object || !seed.RootElement.TryGetProperty("wording", out var w)) return;
            // The host writes the wording as one JSON string; an object is accepted too.
            var text = w.ValueKind == JsonValueKind.String ? w.GetString() : w.ValueKind == JsonValueKind.Object ? w.GetRawText() : null;
            Current = Parse(text, out _);
        }
        catch { Current = null; }
    }

    public static void Use(Wording? wording) => Current = wording;

    public static string Apply(string text) => Current == null || string.IsNullOrEmpty(text) ? text : Current.Translate(text);

    public string Translate(string text)
    {
        if (string.IsNullOrEmpty(text)) return text;
        try
        {
            return _re.Replace(text, m =>
            {
                if (TechnicalAt(text, m.Index, m.Index + m.Length)) return m.Value;
                return Pick(m.Value) ?? m.Value;
            });
        }
        catch (RegexMatchTimeoutException) { return text; }
    }

    static bool TechnicalAt(string text, int start, int end)
    {
        int a = start, b = end;
        while (a > 0 && !char.IsWhiteSpace(text[a - 1])) a--;
        while (b < text.Length && !char.IsWhiteSpace(text[b])) b++;
        var token = text[a..b].TrimStart(LeadPunct.ToCharArray()).TrimEnd(TrailPunct.ToCharArray());
        return Technical.IsMatch(token);
    }

    // lower, upper (two or more letters, all capitals), title or mixed.
    internal static string Shape(string s)
    {
        string lower = s.ToLowerInvariant(), upper = s.ToUpperInvariant();
        if (s == lower) return "lower";
        int letters = s.Count(c => char.ToLowerInvariant(c) != char.ToUpperInvariant(c));
        if (s == upper && letters > 1) return "upper";
        if (s[0] == upper[0] && s[1..] == lower[1..]) return "title";
        return "mixed";
    }

    // Same rule as pick() in vocab.js: an entry with the same spelling wins as written; otherwise the
    // entry with the same case shape, then an all-lowercase phrase, then the first; its value is then
    // adapted to the matched text's case, without carrying over capitals that only mirror the phrase.
    string? Pick(string m)
    {
        if (_exact.TryGetValue(m, out var same)) return same;
        if (!_byLower.TryGetValue(m.ToLowerInvariant(), out var cands) || cands.Count == 0) return null;
        var ms = Shape(m);
        var key = cands.FirstOrDefault(k => Shape(k) == ms) ?? cands.FirstOrDefault(k => Shape(k) == "lower") ?? cands[0];
        var v = _exact[key];
        if (v.Length == 0) return v;
        var ks = Shape(key);
        if (ks == ms) return v;
        var b = v;
        if (ks == "upper" && Shape(v) == "upper") b = v.ToLowerInvariant();
        else if (ks == "title" && Shape(v) == "title") b = char.ToLowerInvariant(v[0]) + v[1..];
        if (ms == "upper") return b.ToUpperInvariant();
        if (ms == "title" || (ms == "mixed" && char.IsUpper(m[0])))
            return char.IsLower(b[0]) ? char.ToUpper(b[0], CultureInfo.InvariantCulture) + b[1..] : b;
        return b;
    }
}
