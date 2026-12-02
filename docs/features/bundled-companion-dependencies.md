# Bundled companion dependencies

The Material VM Labs manager, documentation reader and build GUI carry their desktop runtime.
The application opens its renderer scripts, styles and fonts from local files inside its package.
The documentation reader loads its articles from the bundled data. The build GUI can open with
no checkout and unpack its bundled, hash-verified source.

Running a build is a separate operation. A fresh build host may need toolchain downloads, and
provisioning a guest may need a hypervisor, an operating-system image or access to a package
source. Reading records for a guest or runner also requires access to the host that owns them.
Those operations have their own availability and progress messages.

## Inspecting a package

The companion build reopens each packaged application archive before copying its output to
`dist`. It checks the version and entry points, every directly referenced startup script and stylesheet,
stylesheet resources such as fonts, and the prepared documentation and source files. The full
Squirrel package is reopened as a ZIP. Its application archive and key runtime files must match
the corresponding files in the build by SHA-256.

Each executable and full package must exceed a 75 MiB minimum. The pinned desktop runtime's
Windows x64 distribution is 158,262,038 bytes (about 151 MiB) as a ZIP. Using approximately half
of the ZIP size allows for different compression while still catching a tiny launcher without a
runtime. The build prints the measured size in bytes.

A fresh installation with networking unavailable is the runtime check. Open the manager, load a
bundled article in the documentation reader, and check that a portable build GUI can open and
recover its source with no nearby checkout. Package inspection alone does not perform those actions.
