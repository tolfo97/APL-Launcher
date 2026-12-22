/* ============================================================
   updater.js — automatic launcher updates, from GitHub.

   On the screen, 30 s after start-up and then every 6 h: reads
   launcher/version.json on GitHub. If the version is newer, downloads
   the code, the styles and the catalog (a few hundred KB), keeps them
   on the screen, then restarts the launcher as soon as the Home Screen
   is showing (otherwise at the next launch). New images are read
   directly from GitHub. Nothing to do on the PC.

   An update that changes the app's permissions (config.xml) or the
   loader cannot be done this way: a message then asks to run
   APL Launcher Setup again, just once.

   No mix of two versions: GitHub serves main from its cache for up to
   5 minutes after a push, so a screen could get some new files and
   some old ones. The version's files are read at its tag (version.json
   "ref"), which never changes, and each one must match its fingerprint
   ("sums", written by tools/make-build.py). Otherwise nothing is
   installed and the screen tries again 10 minutes later.

   The fingerprint is not optional: a downloaded file with no sum in
   the manifest is not installed at all, however it arrived. The tag
   ("ref") stays optional on purpose — a brand-new version may not
   have its tag yet, and waiting for it is a release decision, not
   something the screen should enforce; without the tag the files
   come from main, but each still has to match its sum, so a stale
   cache mix is refused exactly the same way. Sizes are capped too
   (manifest, file count, each file, the whole download, body,
   notes): a manifest is small by construction, and anything far
   beyond today's sizes is refused before it is saved.
   ============================================================ */
(function (global) {
    "use strict";

    var APL = global.APL, sys = APL.sys, U = global.APL_UPDATE;
    if (!U) return;

    var busy = false;
    var retries = {};                       // version -> tries after files that did not match

    /* The update check must never hang: a fetch that never answers left
       `busy` true and every later check returned silently. 20 s, with
       AbortController where the screen has it (Tizen 6/7 do); without it
       the fetch runs as before, with no timeout. */
    var FETCH_TIMEOUT = 20000;
    function isTimeout(e) { return !!e && (e.name === "AbortError" || e.name === "TimeoutError" || /abort/i.test(e.message || "")); }
    function timedFetch(url) {
        if (typeof global.AbortController === "undefined") return global.fetch(url, { cache: "no-store" });
        var c = new global.AbortController();
        var t = setTimeout(function () { try { c.abort(); } catch (e) {} }, FETCH_TIMEOUT);
        return global.fetch(url, { cache: "no-store", signal: c.signal }).then(function (r) { clearTimeout(t); return r; },
            function (e) { clearTimeout(t); throw e; });
    }

    /* Size caps, with generous headroom over today (1.99.75: 50 files,
       the largest 160 KB, 2.0 MB in all, a 2.5 KB body, a 10 KB
       manifest). They exist so a broken or hostile manifest cannot make
       the screen download, hold or save an unbounded bundle. */
    var MAX_MANIFEST = 262144;              // version.json itself
    var MAX_FILES = 128;                    // scripts + styles listed
    var MAX_FILE = 1048576;                 // one downloaded file, characters
    var MAX_TOTAL = 8388608;                // the whole download, characters
    var MAX_BODY = 65536;                   // version.json "body" (the page skeleton)
    var MAX_NOTES = 512;                    // version.json "notes" (one sentence, shown in a toast)

    function getText(url, max) {
        return timedFetch(url + (url.indexOf("?") > -1 ? "&" : "?") + "t=" + Date.now())
            .then(function (r) { if (!r.ok) throw new Error("HTTP " + r.status); return r.text(); })
            .then(function (t) {
                if (max && t.length > max) throw new Error(APL.t("the update file is invalid"));
                return t;
            });
    }

    /* version.json is code the screen will run, so its shape is checked
       before anything is saved or run. This is shape/path validation
       so a
       compromised repo/branch could still push code. Since upstream 1.4.2
       each file must also match its fingerprint in version.json ("sums")
       and is read at the version's tag ("ref"), so old and new files are
       never mixed; that is integrity against a stale cache, not a signature. */
    function isSafeRelPath(p, ext) {
        if (typeof p !== "string" || !p || p.charAt(0) === "/" || p.indexOf("\\") !== -1 ||
            p.indexOf("://") !== -1 || p.indexOf("//") !== -1) return false;
        var parts = p.split("/");
        for (var i = 0; i < parts.length; i++) if (parts[i] === ".." || parts[i] === "") return false;
        return p.slice(-ext.length) === ext;
    }
    function validateVersion(v) {
        var bad = new Error(APL.t("the update file is invalid"));
        if (!v || typeof v !== "object") throw bad;
        if (typeof v.version !== "string" || !/^\d+\.\d+\.\d+$/.test(v.version)) throw bad;
        if (!Array.isArray(v.scripts) || !v.scripts.length || !v.scripts.every(function (p) {
            return typeof p === "string" && p.indexOf("js/") === 0 && isSafeRelPath(p, ".js"); })) throw bad;
        if (v.styles !== undefined && (!Array.isArray(v.styles) || !v.styles.every(function (p) {
            return typeof p === "string" && p.indexOf("css/") === 0 && isSafeRelPath(p, ".css"); }))) throw bad;
        var listed = v.scripts.concat(v.styles || []), seen = {};
        if (listed.length > MAX_FILES) throw bad;
        for (var i = 0; i < listed.length; i++) {
            if (seen[listed[i]]) throw bad;                 // a file listed twice is not a manifest make-build.py wrote
            seen[listed[i]] = 1;
        }
        if (v.loader !== undefined && typeof v.loader !== "number") throw bad;
        if (v.reinstall !== undefined && typeof v.reinstall !== "string") throw bad;
        if (v.notes !== undefined && (typeof v.notes !== "string" || v.notes.length > MAX_NOTES)) throw bad;
        if (v.body !== undefined && v.body !== null && (typeof v.body !== "string" || v.body.length > MAX_BODY)) throw bad;
        /* "ref" is checked for shape when present, never required: see the header. */
        if (v.ref !== undefined && (typeof v.ref !== "string" || !/^[\w.\-]+$/.test(v.ref))) throw bad;
        if (v.sums !== undefined && (!v.sums || typeof v.sums !== "object" || Array.isArray(v.sums) ||
            Object.keys(v.sums).length > MAX_FILES ||
            !Object.keys(v.sums).every(function (p) {
                return ((p.indexOf("js/") === 0 && isSafeRelPath(p, ".js")) ||
                        (p.indexOf("css/") === 0 && isSafeRelPath(p, ".css"))) &&
                       typeof v.sums[p] === "string" && /^[0-9a-f]{8}$/.test(v.sums[p]); }))) throw bad;
        return v;
    }
    /* Fingerprint of a file: FNV-1a over its text, CRLF as LF. The same as fingerprint() in
       tools/make-build.py: the two must not differ. */
    function sum(t) {
        t = String(t).replace(/\r\n/g, "\n");
        var h = 0x811c9dc5;
        for (var i = 0; i < t.length; i++) {
            h ^= t.charCodeAt(i);
            h += (h << 1) + (h << 4) + (h << 7) + (h << 8) + (h << 24);      // h * 16777619, kept to 32 bits
        }
        return ("0000000" + (h >>> 0).toString(16)).slice(-8);
    }
    /* The version's own files: at its tag when GitHub has it, otherwise on main. */
    function at(ref) {
        return "https://raw.githubusercontent.com/" + U.REPO + "/" + ref + "/launcher/";
    }
    function manifestOf(v) {
        if (!v.ref || !/^[\w.\-]+$/.test(v.ref)) return Promise.resolve({ v: v, base: U.RAW });
        var base = at(v.ref);
        return getText(base + "version.json", MAX_MANIFEST).then(function (txt) {
            var t = validateVersion(JSON.parse(txt));
            return t.version === v.version ? { v: t, base: base } : { v: v, base: U.RAW };
        }, function () { return { v: v, base: U.RAW }; });
    }
    function stale(path, version) {
        var e = new Error(APL.t("the new version is still arriving on GitHub"));
        e.stale = path;
        e.version = version;
        return e;
    }

    function save(bundle) {
        var text = JSON.stringify(bundle);
        try { global.localStorage.setItem("apl.bundle", text); return; } catch (e) {}
        // Not enough space: clear the caches (Top Shelf, artwork) then try
        // again — but the old bundle is only removed once the new one is
        // proven to fit (written to a temporary key first), so a failed
        // save keeps the previous downloaded version as a rollback.
        try {
            var del = [];
            for (var i = 0; i < global.localStorage.length; i++) {
                var k = global.localStorage.key(i);
                if (/^apl\.(live|art)\./.test(k)) del.push(k);
            }
            del.forEach(function (k) { global.localStorage.removeItem(k); });
            global.localStorage.setItem("apl.bundle.tmp", text);
            global.localStorage.removeItem("apl.bundle");
            global.localStorage.setItem("apl.bundle", text);
            global.localStorage.removeItem("apl.bundle.tmp");
        } catch (e2) {
            try { global.localStorage.removeItem("apl.bundle.tmp"); } catch (e3) {}
            // Last resort: the temporary copy did not fit either, so only
            // removing the old bundle can make room for the new one.
            try { global.localStorage.removeItem("apl.bundle"); global.localStorage.setItem("apl.bundle", text); }
            catch (e4) { throw new Error(APL.t("not enough space on the screen")); }
        }
    }

    /* manual: true when requested from Settings (visible messages) */
    function check(manual) {
        if (busy) return Promise.resolve();
        if (sys.PREVIEW) { if (manual) APL.toast(APL.t("Preview: updates happen on the screen")); return Promise.resolve(); }
        // Another TV system (LG): GitHub's version is Samsung's until that system's own files are published
        // with it, and its loader would not run a downloaded version anyway (boot.js)
        if (APL.platform && !APL.platform.updates) {
            if (APL.platform.updateNotice) return notice(manual);
            if (manual) APL.toast(APL.t("On this TV, updates come as a new package"));
            return Promise.resolve();
        }
        busy = true;
        if (manual) APL.toast(APL.t("Checking for an update…"), true);
        return getText(U.RAW + "version.json", MAX_MANIFEST).then(function (txt) {
            var v = validateVersion(JSON.parse(txt));
            if (U.cmp(v.version, U.running) <= 0) {
                if (manual) APL.toast(APL.t("The launcher is up to date (version {v})", { v: U.running }));
                return;
            }
            // A version that failed to start is not downloaded again over and over
            var prev = null;
            try { prev = JSON.parse(global.localStorage.getItem("apl.bundle") || "null"); } catch (e) {}
            if (prev && prev.bad && prev.version === v.version && !manual) return;
            if ((v.loader || 1) > U.LOADER || (v.reinstall && U.cmp(v.reinstall, U.installed) > 0)) {
                if (manual || sys.pref("updateNotified") !== v.version) {
                    sys.setPref("updateNotified", v.version);
                    APL.toast(APL.t("Version {v} available: run the launcher Setup again on the PC (just once)", { v: v.version }));
                }
                return;
            }
            return manifestOf(v).then(function (m) {
                v = m.v;
                var paths = (v.scripts || []).concat(v.styles || []).filter(function (p) { return !/\.local\./.test(p); });
                var files = {}, sums = v.sums || {}, total = 0;
                /* Every downloaded file must carry its fingerprint: no sum, no
                   install. This is refused as an invalid manifest, not as a stale
                   cache — retrying in ten minutes cannot invent a sum, and the
                   next scheduled check (or a manual one) sees the fixed manifest.
                   The .local. files are the screen's own and are never downloaded,
                   so they are the only listed files without a sum. */
                for (var i = 0; i < paths.length; i++)
                    if (!sums[paths[i]]) throw new Error(APL.t("the update file is invalid"));
                return Promise.all(paths.map(function (p) {
                    return getText(m.base + p, MAX_FILE).then(function (t) {
                        total += t.length;
                        if (total > MAX_TOTAL) throw new Error(APL.t("the update file is invalid"));
                        if (sum(t) !== sums[p]) throw stale(p, v.version);
                        files[p] = t;
                    });
                })).then(function () {
                    save({ version: v.version, ref: m.base === U.RAW ? null : v.ref, loader: v.loader || 1, scripts: v.scripts,
                           styles: v.styles, body: v.body || null, files: files, at: Date.now(), repo: U.REPO, branch: U.BRANCH });
                    APL.toast(APL.t("Update {v} installed — {notes}", { v: v.version, notes: v.notes || APL.t("new launcher features") }));
                    restartWhenIdle();
                });
            });
        }).catch(function (e) {
            // Files that do not match: GitHub is still sending the old ones. Again in 10 minutes, up to 6 times
            if (e && e.stale && !manual) {
                var n = retries[e.version] = (retries[e.version] || 0) + 1;
                try { console.warn("APL: update not installed, " + e.stale + " does not match (try " + n + ")"); } catch (x) {}
                if (n <= 6) setTimeout(function () { check(false); }, 10 * 60 * 1000);
                return;
            }
            if (!manual) return;
            if (isTimeout(e)) APL.toast(APL.t("Update failed: {error}. Try again later.", { error: APL.t("timed out") }));
            /* A 404 from raw.githubusercontent.com only says the file was not found: it cannot tell a
               missing branch apart from a private repository, so the message must not claim either. */
            else if (/HTTP 404/.test(e.message || "")) APL.toast(APL.t("Update failed: the update was not found."));
            else APL.toast(APL.t("Update failed: {error}. Try again later.", { error: (e && e.message) || APL.t("no network") }));
        }).then(function () { busy = false; });
    }

    /* Restarts only on the Home Screen, with nothing open, after a few seconds. */
    function restartWhenIdle() {
        var tries = 0;
        setTimeout(function wait() {
            var open = (APL.settings && APL.settings.isOpen()) || (APL.controlCenter && APL.controlCenter.isOpen()) ||
                       (APL.contextMenu && APL.contextMenu.isOpen()) || (APL.sources && APL.sources.isOpen()) || (APL.search && APL.search.isOpen()) || (APL.screensaver && APL.screensaver.isActive()) ||
                       document.hidden;
            if (open) { if (++tries >= 30) return; setTimeout(wait, 20000); return; }   // ~10 minutes, then give up quietly
            global.location.reload();
        }, 4000);
    }

    /* The update channel (boot.js): "stable" follows the approved versions, "test" the ones still being tried.
       Only a loader that knows channels (U.CHANNELS) has them, and only Aurora has a Test channel
       (boot.js: CHANNELS has "test" only when REPO is tolfo97/Aurora). In the laboratory there is
       nothing to switch to, so the channel rows stay hidden and setChannel() refuses everything.
       Changing it forgets the downloaded version, restarts, and the first check of the new channel
       runs a few seconds after the start. */
    function channel() { return U.CHANNEL || "stable"; }
    function hasChannels() { return !!U.CHANNELS && !!U.CHANNELS.test && !APL.ccOverlay && !(APL.platform && !APL.platform.updates); }
    function setChannel(c) {
        if (busy) return;   // a check in progress would save the old channel's bundle afterwards
        if (!hasChannels() || !U.CHANNELS.hasOwnProperty(c) || c === channel()) return;
        try {
            global.localStorage.setItem("apl.channel", c);
            global.localStorage.removeItem("apl.bundle");
            global.localStorage.setItem("apl.checkNow", "1");
        } catch (e) { APL.toast(APL.t("Update failed: {error}. Try again later.", { error: (e && e.message) || APL.t("no network") })); return; }
        APL.toast(c === "test" ? APL.t("Test channel: the launcher is restarting…") : APL.t("Stable channel: the launcher is restarting…"));
        setTimeout(function () { global.location.reload(); }, 1400);
    }
    /* Right after a change of channel: look for the new version without waiting for the half minute */
    if (hasChannels() && !sys.PREVIEW) {
        var now = false;
        try { now = global.localStorage.getItem("apl.checkNow") === "1"; global.localStorage.removeItem("apl.checkNow"); } catch (e) {}
        if (now) setTimeout(function () { check(true); }, 6000);
    }

    /* Go back to the version installed by APL Launcher Setup */
    function reset() {
        try { global.localStorage.removeItem("apl.bundle"); } catch (e) {}
        APL.toast(APL.t("Going back to the installed version…"));
        setTimeout(function () { global.location.reload(); }, 1200);
    }

    /* Another TV system (LG, Android TV): the launcher can't update itself there, so it says when a new
       version is out and how to get it (APL.platform.updateNotice: the Homebrew Channel, APL Launcher Setup,
       the Downloader app). Once per version, on the Home Screen with nothing open; Check for Update asks now. */
    function notice(manual) {
        busy = true;
        if (manual) APL.toast(APL.t("Checking for an update…"), true);
        return getText(U.RAW + "version.json", MAX_MANIFEST).then(function (txt) {
            var v = validateVersion(JSON.parse(txt));
            if (U.cmp(v.version, U.installed) <= 0) {
                if (manual) APL.toast(APL.t("The launcher is up to date (version {v})", { v: U.installed }));
                return;
            }
            if (!manual && sys.pref("updateNotified") === v.version) return;
            whenIdle(function () {
                sys.setPref("updateNotified", v.version);
                APL.platform.updateNotice(v);
            }, manual);
        }).catch(function (e) {
            if (manual) APL.toast(APL.t("Update failed: {error}. Try again later.",
                { error: isTimeout(e) ? APL.t("timed out") : ((e && e.message) || APL.t("no network")) }));
        }).then(function () { busy = false; });
    }
    function idle() {
        return !((APL.settings && APL.settings.isOpen()) || (APL.controlCenter && APL.controlCenter.isOpen()) ||
                 (APL.contextMenu && APL.contextMenu.isOpen()) || (APL.alert && APL.alert.isOpen && APL.alert.isOpen()) ||
                 (APL.sources && APL.sources.isOpen()) || (APL.search && APL.search.isOpen()) ||
                 (APL.screensaver && APL.screensaver.isActive && APL.screensaver.isActive()) || document.hidden);
    }
    function whenIdle(fn, now) {
        if (now || idle()) { fn(); return; }
        setTimeout(function () { whenIdle(fn, false); }, 20000);
    }

    function auto() {
        if (APL.platform && !APL.platform.updates) { if (APL.platform.updateNotice) check(false); return; }
        if (sys.pref("autoUpdate")) check(false);
    }
    if (!APL.ccOverlay) {                   // not from the Control Center over the apps (LG, webos.js)
        setTimeout(auto, 30000);
        setInterval(auto, 6 * 3600 * 1000);
    }

    APL.updater = { check: check, reset: reset, sum: sum, running: function () { return U.running; },
                    installed: function () { return U.installed; }, fromBundle: function () { return U.fromBundle; },
                    channel: channel, hasChannels: hasChannels, setChannel: setChannel };
})(window);
