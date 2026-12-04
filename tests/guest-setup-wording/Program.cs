// Personal wording in the guest Setup app: the same rules as the host apps (vocab.js), including
// case handling when a file has the same phrase in several cases, and what the seed carries.
using MaterialVmLabsSetup.Localization;
int fail = 0;
void Eq(string a, string b) { if (a != b) { fail++; Console.WriteLine($"FAIL got [{a}] want [{b}]"); } else Console.WriteLine($"ok [{a}]"); }
var w = Wording.Parse("{\"schemaVersion\":1,\"entries\":{\"software\":\"app\",\"machine\":\"box\"}}", out var e)!;
Eq(w.Translate("Install the software on this machine."), "Install the app on this box.");
Eq(w.Translate("Software ready"), "App ready");
Eq(w.Translate("(software)"), "(app)");
foreach (var t in new[]{"from software-static.download.prss.microsoft.com","https://example.test/software/setup.exe","C:\\Program Files\\software\\machine.exe","software_setup.exe","user@software.test","key=software"}) Eq(w.Translate(t), t);
Eq(w.Translate("Software from software-static.download.prss.microsoft.com"), "App from software-static.download.prss.microsoft.com");
var c = Wording.Parse("{\"schemaVersion\":1,\"entries\":{\"Refused\":\"Declined\",\"REFUSED\":\"DECLINED\"}}", out _)!;
Eq(c.Translate("Vocabulary file refused: x"), "Vocabulary file declined: x");
Eq(c.Translate("Refused, nothing"), "Declined, nothing");
Eq(c.Translate("REFUSED"), "DECLINED");
var u = Wording.Parse("{\"schemaVersion\":1,\"entries\":{\"REFUSED\":\"DECLINED\",\"VM\":\"lab box\"}}", out _)!;
Eq(u.Translate("file refused. vm VM"), "file declined. lab box lab box");
foreach (var bad in new[]{"[]","{\"schemaVersion\":2,\"entries\":{\"a\":\"b\"}}","{\"schemaVersion\":1,\"entries\":{}}","{\"schemaVersion\":1,\"entries\":{\"a\":1}}","{\"schemaVersion\":1,\"entries\":{\" \":\"b\"}}","{\"schemaVersion\":1,\"entries\":{\"a\":\"b\",\"a\":\"c\"}}","{\"schemaVersion\":1,\"entries\":{\"a\":\"b\\n\"}}","nope"}) { if (Wording.Parse(bad, out var err) != null) { fail++; Console.WriteLine("FAIL accepted " + bad); } else Console.WriteLine("refused: " + err); }
var f = Path.GetTempFileName(); File.WriteAllText(f, "\uFEFF{\"name\":\"x\",\"wording\":\"{\\\"schemaVersion\\\":1,\\\"entries\\\":{\\\"Tools\\\":\\\"Gear\\\"}}\"}");
Wording.LoadFromSeed(f); Eq(Wording.Apply("Tools ready"), "Gear ready");
File.WriteAllText(f, "{\"name\":\"x\"}"); Wording.LoadFromSeed(f); Eq(Wording.Apply("Tools ready"), "Tools ready");
Console.WriteLine(fail == 0 ? "ALL PASS" : $"{fail} FAILED"); return fail;
