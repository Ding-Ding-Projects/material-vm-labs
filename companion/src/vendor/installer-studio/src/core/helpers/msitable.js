// Prints one MSI table as JSON, read with Windows' own Installer database API
// (read-only; it does not need the Windows Installer service). Every
// character outside printable ASCII is written as \uXXXX so the output
// survives any console code page.
//   cscript //nologo //E:jscript msitable.js <file.msi> <Table>
var installer = new ActiveXObject("WindowsInstaller.Installer");
var db = installer.OpenDatabase(WScript.Arguments(0), 0);
var table = WScript.Arguments(1);

function esc(s) {
  var out = '"';
  for (var i = 0; i < s.length; i++) {
    var c = s.charCodeAt(i);
    if (c === 34) out += '\\"';
    else if (c === 92) out += '\\\\';
    else if (c >= 32 && c < 127) out += s.charAt(i);
    else { var h = c.toString(16); while (h.length < 4) h = "0" + h; out += "\\u" + h; }
  }
  return out + '"';
}

var exists = db.OpenView("SELECT `Name` FROM `_Tables` WHERE `Name`='" + table.replace(/'/g, "") + "'");
exists.Execute();
if (exists.Fetch() == null) { WScript.Echo("[]"); WScript.Quit(0); }

var view = db.OpenView("SELECT * FROM `" + table.replace(/`/g, "") + "`");
view.Execute();
var info = view.ColumnInfo(0);
var names = [];
for (var k = 1; k <= info.FieldCount; k++) names.push(info.StringData(k));
var rows = [];
var rec;
while ((rec = view.Fetch()) != null) {
  var cells = [];
  for (var j = 1; j <= names.length; j++) {
    var v = rec.IsNull(j) ? "" : rec.StringData(j);
    cells.push(esc(names[j - 1]) + ":" + esc(String(v)));
  }
  rows.push("{" + cells.join(",") + "}");
}
WScript.Echo("[" + rows.join(",") + "]");
