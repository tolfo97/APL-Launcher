"""Checks run by CI and before each release.

    python3 tools/check.py

- every launcher script parses (node --check);
- version.json and js/build.js match launcher/config.xml and list existing files;
- the loader (LOADER) agrees in js/boot.js, tools/make-build.py and version.json;
- CHANGELOG.md has an entry for the current version, and version.json body and
  js/build.js scripts match index.html and version.json;
- version.json and js/build.js match launcher/config.xml and list existing files, and the
  fingerprints in version.json match the scripts and styles (the screens check them);
- every image referenced by the catalogs exists;
- no private file (keys, certificates, local avatars) is tracked by git;
- no personal default ships (YouTube channels, profile name, team, photo album, city start empty);
- the launcher unit tests pass (tools/test-launcher.js).
"""
import json, os, re, subprocess, sys

# The Windows runner console is cp1252: printing the check marks below would crash after the checks pass.
if hasattr(sys.stdout, "reconfigure"):
    sys.stdout.reconfigure(encoding="utf-8", errors="replace")
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from fingerprint import fingerprint

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..")
L = os.path.join(ROOT, "launcher")
errors = []

def fail(msg):
    errors.append(msg)

# 1. scripts parse
for name in sorted(os.listdir(os.path.join(L, "js"))):
    if name.endswith(".js"):
        r = subprocess.run(["node", "--check", os.path.join(L, "js", name)], capture_output=True, text=True)
        if r.returncode:
            fail("syntax: js/%s\n%s" % (name, r.stderr.strip()))
# the Android layer (android/web, added to the page by tools/make-android.py)
AW = os.path.join(ROOT, "android", "web")
for name in sorted(os.listdir(AW)) if os.path.isdir(AW) else []:
    if name.endswith(".js"):
        r = subprocess.run(["node", "--check", os.path.join(AW, name)], capture_output=True, text=True)
        if r.returncode:
            fail("syntax: android/web/%s\n%s" % (name, r.stderr.strip()))
for name in sorted(os.listdir(os.path.join(L, "bridge"))):
    if name.endswith(".js"):
        r = subprocess.run(["node", "--check", os.path.join(L, "bridge", name)], capture_output=True, text=True)
        if r.returncode:
            fail("syntax: bridge/%s\n%s" % (name, r.stderr.strip()))

# 1b. ES5 for the oldest screens: functions their browser engine doesn't have. String.padStart stopped the
# launcher at start on Tizen 4 (Chromium 56, #35); the others are missing on Tizen 6.0 (Chromium 76) too.
TOO_NEW = {".padStart(": "ES2017", ".padEnd(": "ES2017", "Object.fromEntries(": "ES2019", ".flatMap(": "ES2019",
           ".matchAll(": "ES2020", ".replaceAll(": "ES2021", "Promise.allSettled(": "ES2020", "structuredClone(": "2022"}
for name in sorted(os.listdir(os.path.join(L, "js"))):
    if name.endswith(".js") and ".local." not in name and name not in ("build.js",):
        text = open(os.path.join(L, "js", name), encoding="utf-8").read()
        for call, edition in TOO_NEW.items():
            if call in text:
                fail("js/%s uses %s (%s): too new for the browser of older screens, keep to ES5" % (name, call.strip(".("), edition))
# Android TV boxes can have an old WebView too (Android 7: Chromium 5x)
for name in sorted(os.listdir(AW)) if os.path.isdir(AW) else []:
    if name.endswith(".js"):
        text = open(os.path.join(AW, name), encoding="utf-8").read()
        for call, edition in TOO_NEW.items():
            if call in text:
                fail("android/web/%s uses %s (%s): keep to ES5" % (name, call.strip(".("), edition))
        code = re.sub(r"/\*.*?\*/|//[^\n]*|\"(?:\\.|[^\"\\\n])*\"|'(?:\\.|[^'\\\n])*'", "", text, flags=re.S)
        for word in ("=>", "`", "let ", "const ", "class "):
            if word in code:
                fail("android/web/%s uses %s: keep to ES5" % (name, word.strip()))

# 2. release manifest
config = open(os.path.join(L, "config.xml"), encoding="utf-8").read()
version = re.search(r'<widget[^>]*\sversion="([^"]+)"', config).group(1)
manifest = json.load(open(os.path.join(L, "version.json"), encoding="utf-8"))
if manifest["version"] != version:
    fail("version.json is %s but config.xml is %s: run tools/make-build.py" % (manifest["version"], version))
build = open(os.path.join(L, "js", "build.js"), encoding="utf-8").read()
if '"version": "%s"' % version not in build:
    fail("js/build.js does not match config.xml: run tools/make-build.py")
for path in manifest["scripts"] + manifest["styles"] + manifest["images"]:
    if ".local." not in path and not os.path.exists(os.path.join(L, path)):
        fail("missing file listed in version.json: " + path)
if manifest.get("ref") != "v" + version:
    fail("version.json has no ref v%s: run tools/make-build.py" % version)
for path in manifest["scripts"] + manifest["styles"]:
    full = os.path.join(L, path)
    if ".local." in path or not os.path.exists(full):
        continue
    if manifest.get("sums", {}).get(path) != fingerprint(full):
        fail("version.json's fingerprint of %s is out of date: run tools/make-build.py" % path)
index = open(os.path.join(L, "index.html"), encoding="utf-8").read()
for s in ("js/build.js", "js/boot.js"):
    if s not in index:
        fail("index.html must load " + s)

# 2b. the loader: boot.js, make-build.py and version.json must agree. boot.js is the copy that
# runs on the screen and never changes through an automatic update, so a version built with a
# different loader would either be refused or installed by a loader that does not know it.
boot = open(os.path.join(L, "js", "boot.js"), encoding="utf-8").read()
boot_loader = re.search(r"var LOADER = (\d+);", boot).group(1)
build_py = open(os.path.join(ROOT, "tools", "make-build.py"), encoding="utf-8").read()
py_loader = re.search(r"^LOADER = (\d+)", build_py, re.M).group(1)
if boot_loader != py_loader:
    fail("loader mismatch: js/boot.js LOADER=%s but tools/make-build.py LOADER=%s" % (boot_loader, py_loader))
if str(manifest["loader"]) != boot_loader:
    fail("loader mismatch: version.json loader=%s but js/boot.js LOADER=%s: run tools/make-build.py" % (manifest["loader"], boot_loader))

# 2c. the changelog must have an entry for the version being released.
changelog = open(os.path.join(ROOT, "CHANGELOG.md"), encoding="utf-8").read()
if "## %s " % version not in changelog:
    fail("CHANGELOG.md has no entry for version %s" % version)

# 2d. version.json body must be what index.html has now (make-build.py copies it verbatim).
html = open(os.path.join(L, "index.html"), encoding="utf-8").read()
body = html[html.index("<body"):]
body = body[body.index(">") + 1:]
body = body[:body.index("<!-- Samsung API")].strip()
if manifest["body"] != body:
    fail("version.json body does not match index.html: run tools/make-build.py")

# 2e. js/build.js must list the same scripts as version.json (the screen trusts build.js for
# what the installed version contains, and version.json for what the update brings).
built = json.loads(re.search(r"window\.APL_BUILD = (\{.*\});", build, re.S).group(1))
if built["scripts"] != manifest["scripts"]:
    fail("js/build.js scripts do not match version.json scripts: run tools/make-build.py")

# 3. catalog images
for cat in ("catalog.js", "devices.js"):
    text = open(os.path.join(L, "js", cat), encoding="utf-8").read()
    for path in re.findall(r'"(images/[^"]+)"', text):
        if not os.path.exists(os.path.join(L, path)):
            fail("%s references a missing image: %s" % (cat, path))

# 4. nothing private tracked
tracked = subprocess.run(["git", "-C", ROOT, "ls-files"], capture_output=True, text=True).stdout.split()
for f in tracked:
    if re.search(r"(\.local\.js$|\.p12$|\.pwd$|\.jks$|\.keystore$|password|images/avatars/(custom|memoji)/)", f, re.I):
        fail("private file tracked by git: " + f)

# 5. no personal defaults ship: YouTube channels start empty, the viewer adds theirs.
#    (1.99.73: a personal channel list once shipped as the default — never again.)
system_js = open(os.path.join(L, "js", "system.js"), encoding="utf-8").read()
if not re.search(r"ytChannels:\s*\[\s*\]", system_js):
    fail("ytChannels default must be empty: personal channels must not ship as a default")
for key in ("profileName", "footballTeam", "saverPhotoUrl"):
    if not re.search(key + r':\s*""', system_js):
        fail("%s default must be empty: personal data must not ship as a default" % key)
if not re.search(r"weatherPlace:\s*null", system_js):
    fail("weatherPlace default must be null: no personal city ships as a default")

# 6. every pictogram named in the UI exists in icons.js: a missing name
#    silently drew the info glyph (play/home, fixed in 1.99.75).
icons_js = open(os.path.join(L, "js", "icons.js"), encoding="utf-8").read()
known_icons = set(re.findall(r"^        ([a-zA-Z]+):", icons_js, re.M))
for js in ("settings-tree.js", "launcher.js", "appmenu.js", "controlcenter.js", "sources.js", "settings.js"):
    text = open(os.path.join(L, "js", js), encoding="utf-8").read()
    for name in set(re.findall(r'APL\.icon\("([a-zA-Z]+)"', text)) | set(re.findall(r'menu\([^,]+, "([a-zA-Z]+)"', text)):
        if name not in known_icons:
            fail("%s names a missing pictogram: %s" % (js, name))

# 7. the launcher unit tests (tools/test-launcher.js): AURB1 encode/decode/
#    whitelist with the golden vectors shared with Aurora Setup Android,
#    updater validation and ceilings, navigation, settings-tree invariants
#    and the pt table's coverage/orphans. Plain Node, no dependencies.
r = subprocess.run(["node", os.path.join(ROOT, "tools", "test-launcher.js")],
                   capture_output=True, text=True)
if r.returncode:
    fail("launcher tests failed:\n" + (r.stdout + r.stderr).strip())
else:
    print(r.stdout.strip().splitlines()[-1])

# 8. app discovery (upstream 1.4.3): the native Apple Music is listed, its -dummy and the system services are not
r = subprocess.run(["node", os.path.join(ROOT, "tools", "test-app-discovery.js")], capture_output=True, text=True)
if r.returncode:
    fail("app discovery test failed:\n" + (r.stdout + r.stderr).strip())
else:
    print(r.stdout.strip().splitlines()[-1])


if errors:
    print("\n".join("✗ " + e for e in errors))
    sys.exit(1)
print("✓ all checks passed (version %s, %d scripts, %d images)" % (version, len(manifest["scripts"]), len(manifest["images"])))
