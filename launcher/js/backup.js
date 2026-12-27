/* ============================================================
   backup.js — Settings backup as a code (Settings > System >
   Settings Backup).

   The settings that matter (preferences of every profile, the
   profiles themselves, weather city, region, update channel and
   the Home Assistant layout/backdrop) are packed into one text
   code the viewer can keep: photograph the QR codes part by part,
   or copy the whole code where a keyboard allows. Restoring is
   pasting the code (or its parts, in any order) back here.

   Nothing leaves the TV by itself: no server, no account. The
   code only exists on this screen until the viewer takes it away.

   Never in the code, even in the "with API keys" variant:
   account tokens (Trakt, Spotify, the remote token, the AniList
   token inside apl.keys), passwords and every cache. Accounts
   are reconnected by hand after a restore. The one exception,
   since the configuration package (1.99.63): the Home Assistant
   long-lived token may travel in the warned variant, treated
   exactly like an API key ("keep it like a password").

   Format v1 (backup, made on the TV): JSON { v:1, app:"x.y.z",
   at:ISO, data:{key:value} } -> a small LZ77 of our own (no
   library) -> base64url, wrapped as
   "AURB1.<payload>.<crc32 of the payload, 8 hex digits>".
   Restoring a v1 code replaces the settings, as it always did.

   Format v2 (configuration package, Fase 1 of the clean-up):
   { v:2, kind:"package", app, at, data, native, requests,
   secrets } in the same AURB1 wrapping. Aurora Setup builds it
   from setup-settings.json: data is the same map as v1 but
   partial (only what was edited there; an absent preference
   keeps the TV's value, so applying merges key by key instead
   of replacing), native carries the fine picture/sound values,
   requests the one-off actions (Home Assistant address, search
   artwork again, remote-button rules, give Home back) and
   secrets, only in the warned variant, the Home Assistant
   token; the API keys ride in data.apl.keys, also warned only.
   Everything is whitelist-checked here before the summary is
   even shown: a code cannot write outside the lists below.
   The same code is the three doors (PC Setup, phone Setup
   later, this TV): Setup also reads a code made here to edit.
   Fase 2 (1.99.67), local network: Aurora Setup (PC or phone)
   finds this screen through Vetro (Samsung) and drops the same
   package, in a small JSON envelope { v, from, at, code }, into
   the inbox file below through Vetro's /exec. The launcher polls
   that file while it is in front and ALWAYS asks here first —
   summary, Apply or Refuse — before anything changes; refusing
   (or applying) deletes the file, and a package already decided
   is never shown twice. No manual code, but also no silent apply:
   whoever can write the file still needs the person with the
   remote. LG and Android have no Vetro inbox: there the code/QR
   above stays the way, and the panel says so.

   For QR codes the whole code is cut in parts of at most 360
   characters, each shown as "AURB1 <i>/<n> <chunk>" (the QR
   encoder tops out around 412 characters).
   ============================================================ */
(function (global) {
    "use strict";

    var APL = global.APL = global.APL || {};
    function t(text, vars) { return APL.t ? APL.t(text, vars) : String(text); }
    function store() { return global.localStorage; }

    /* ---------- what goes in, and what never does ---------- */
    /* Whitelist, exact keys. Per-profile preferences come in by prefix. */
    var KEYS = ["apl.prefs", "apl.profiles", "apl.weather", "apl.region",
                "apl.channel", "apl.ha.layout", "apl.ha.backdrop"];
    var PROFILE_PREFIX = "apl.prefs.";
    var API_KEYS = "apl.keys";            // only in the separate, warned variant
    /* Inside apl.prefs / apl.prefs.*: state of the moment, not a setting.
       sleepAt is a one-off timestamp, ccHintCount a tip counter, sourcePorts
       this screen's HDMI ports as read through Vetro, homeAppSaved the way
       back of a toggle of this screen, servicesCut what was blocked on this
       screen (with the Samsung values to put back), gameWanted a pending
       Game Mode request, recentApps this profile's history on this screen. */
    var TRANSIENT = { sleepAt: 1, ccHintCount: 1, sourcePorts: 1, homeAppSaved: 1,
                      servicesCut: 1, gameWanted: 1, recentApps: 1, gaveHome: 1, pictureModeKept: 1,
                      updateNotified: 1, androidSetupAsked: 1, listingsAsked: 1, moduleNoticeShown: 1,
                      userWalls: 1 };

    function isWhitelisted(k, includeKeys) {
        if (KEYS.indexOf(k) >= 0) return true;
        if (k.indexOf(PROFILE_PREFIX) === 0 && k.length > PROFILE_PREFIX.length) return true;
        return !!(includeKeys && k === API_KEYS);
    }
    function isPrefsKey(k) { return k === "apl.prefs" || k.indexOf(PROFILE_PREFIX) === 0; }
    function knownPrefKeys() {
        var list = APL.sys && APL.sys.prefKeys;
        if (!list || !list.length) return null;      // no list: accept, minus transient
        var set = {};
        list.forEach(function (k) { set[k] = 1; });
        return set;
    }
    /* Change Icon (appIcons, 1.99.65): { appId: tile } where tile is one of
       the launcher's own catalogue pictures (launcher.js iconChoices: the
       catalogue tiles plus its four own) or an https image address the
       viewer chose in Aurora Setup. The same shape rules live in
       installer/Package.cs and the Android Setup; here a local tile must
       also be one this screen actually has, so a code cannot point a tile
       at a picture that does not exist. At most 64 icons, app ids of at
       most 80 characters, addresses of at most 512, https only and no
       credential in the address. An empty map is a real value: it clears
       every chosen icon on this screen. */
    var ICON_MAX = 64, ICON_URL_MAX = 512;
    var OWN_ICON_TILES = ["images/tile-tizentube.png", "images/tile-tizenbrew.png",
                          "images/tile-internet.png", "images/tile-hotiptv.png"];
    function knownIconTiles() {
        var set = {}, i, cat = global.APL_CATALOG;
        OWN_ICON_TILES.forEach(function (tile) { set[tile] = 1; });
        if (cat && cat.length) {
            for (i = 0; i < cat.length; i++) if (cat[i] && cat[i].tile) set[cat[i].tile] = 1;
            return set;
        }
        return null;      // no catalogue loaded: the shape below is the check
    }
    function iconValueOk(value, knownTiles) {
        if (typeof value !== "string" || !value) return false;
        if (/^images\/(apps\/[a-z0-9][a-z0-9-]*-tile\.png|tile-[a-z0-9][a-z0-9-]*\.png)$/.test(value))
            return !knownTiles || !!knownTiles[value];
        if (value.length > ICON_URL_MAX) return false;
        var m = /^https:\/\/([A-Za-z0-9](?:[A-Za-z0-9.-]*[A-Za-z0-9])?)(?::[0-9]{1,5})?(\/[^\s'"<>\\]*)?$/.exec(value);
        if (!m || m[1].indexOf(".") < 0 || m[1].indexOf("..") >= 0) return false;
        return true;
    }
    /* The appIcons map rebuilt entry by entry; null when it is not a map. */
    function cleanAppIcons(value, counter) {
        if (!value || typeof value !== "object" || value instanceof Array) return null;
        var out = {}, knownTiles = knownIconTiles(), kept = 0;
        Object.keys(value).forEach(function (appId) {
            if (kept >= ICON_MAX || !/^[A-Za-z0-9_.-]{1,80}$/.test(appId) ||
                !iconValueOk(value[appId], knownTiles)) {
                if (counter) counter.ignored++;
                return;
            }
            out[appId] = value[appId];
            kept++;
        });
        return out;
    }
    /* A copy of a preferences object without the transient keys; with
       `known`, also without keys this version does not know (counted). */
    function cleanPrefs(value, known, counter) {
        var out = {};
        if (!value || typeof value !== "object") return out;
        Object.keys(value).forEach(function (k) {
            if (TRANSIENT[k]) return;
            if (known && !known[k]) { if (counter) counter.ignored++; return; }
            if (k === "appIcons") {
                var icons = cleanAppIcons(value[k], counter);
                if (icons) out[k] = icons;
                else if (counter) counter.ignored++;
                return;
            }
            out[k] = value[k];
        });
        return out;
    }
    /* The API keys of a v1 backup, minus the AniList token: that one is an
       account token, not a key, and account tokens never travel. Only the
       names the launcher knows (KEY_NAMES below) survive either way. */
    function cleanApiKeys(value) {
        var out = {};
        if (!value || typeof value !== "object") return out;
        Object.keys(value).forEach(function (k) {
            if (KEY_NAMES.indexOf(k) >= 0 && typeof value[k] === "string") out[k] = value[k];
        });
        return out;
    }
    /* ---------- the configuration package (v2): strict whitelists ----------
       A package is data from another machine, so nothing in it is trusted:
       every section is rebuilt from the lists below and the rest is counted
       as ignored. The same lists live in Aurora Setup (installer/Package.cs
       and SetupValidate); keep them in step. */
    /* API keys that may travel in the warned variant. "anilist" is absent on
       purpose: it is an account token, and account tokens never travel. */
    var KEY_NAMES = ["tmdb", "youtube", "fanart", "trakt", "traktsecret",
                     "football", "spotify", "omdb", "opensubtitles"];
    /* Fine picture/sound (system.js NATIVE, SetupValidate.NativeDefs):
       id -> [min, max, step] for a slider, or the list of choices. */
    var NATIVE_DEFS = {
        tint: [0, 30, 1], shadow: [-5, 5, 1], gamma: [-3, 3, 1],
        blur: [0, 10, 1], judder: [0, 10, 1], contrastUp: [0, 1, 3],
        colorSpace: [0, 1], colorTone: [1, 2, 5, 6], clarity: [0, 2, 4],
        balance: [0, 20, 1], eq0: [0, 100, 10], eq1: [0, 100, 10],
        eq2: [0, 100, 10], eq3: [0, 100, 10], eq4: [0, 100, 10],
        delay: [0, 250, 10], earc: [0, 1], feedback: [0, 1, 2, 3]
    };
    var NATIVE_CHOICES = { contrastUp: 1, colorSpace: 1, colorTone: 1,
                           clarity: 1, earc: 1, feedback: 1 };
    var PROFILE_ID_RE = /^p[0-9]+$/;
    var APP_ID_RE = /^[A-Za-z0-9_.-]+$/;
    var AURORA_IDS = ["APLauncher.Home", "APLauncher.Overlay", "apl.launcher.overlay"];

    function isObj(v) { return !!v && typeof v === "object" && !(v instanceof Array); }
    function isInt(v) { return typeof v === "number" && isFinite(v) && Math.floor(v) === v; }

    /* One API key, cleaned and shape-checked like liveshelf.js does when a
       key is typed (1.99.59): a dirty or broken key is dropped, never saved. */
    function cleanOneKey(name, value) {
        if (typeof value !== "string") return "";
        var k = APL.cleanKey ? APL.cleanKey(name, value)
                             : value.replace(/["'\s]/g, "");
        if (!k) return "";
        if (APL.keyFormatOk) return APL.keyFormatOk(name, k) ? k : "";
        return /^[A-Za-z0-9._-]{8,}$/.test(k) ? k : "";
    }
    function cleanKeysMap(value, counter) {
        var out = {};
        if (!isObj(value)) return out;
        Object.keys(value).forEach(function (k) {
            if (KEY_NAMES.indexOf(k) < 0) { if (counter) counter.ignored++; return; }
            var v = cleanOneKey(k, value[k]);
            if (v) out[k] = v;
            else if (value[k]) { if (counter) counter.ignored++; }
        });
        return out;
    }
    /* apl.profiles as the TV saves it, rebuilt field by field; null when the
       shape is not one the TV could have made. */
    function cleanProfiles(value, counter) {
        if (!isObj(value) || !(value.list instanceof Array)) return null;
        if (!value.list.length || value.list.length > 12) return null;
        var list = [], seen = {}, i, p, name;
        for (i = 0; i < value.list.length; i++) {
            p = value.list[i];
            if (!isObj(p) || typeof p.id !== "string" || !PROFILE_ID_RE.test(p.id) || seen[p.id]) return null;
            name = typeof p.name === "string" ? p.name.replace(/^\s+|\s+$/g, "") : "";
            if (!name || name.length > 40) return null;
            if (typeof p.color !== "string" || !/^#[0-9a-fA-F]{6}$/.test(p.color)) return null;
            seen[p.id] = 1;
            var one = { id: p.id, name: name, color: p.color };
            if (typeof p.avatar === "string" && p.avatar &&
                /^[A-Za-z0-9_.\/-]{1,80}$/.test(p.avatar) && p.avatar.indexOf("..") < 0) one.avatar = p.avatar;
            else if (p.avatar && counter) counter.ignored++;
            if (p.kid === 7 || p.kid === 12 || p.kid === 15) one.kid = p.kid;
            else if (p.kid && counter) counter.ignored++;
            list.push(one);
        }
        var current = typeof value.current === "string" && seen[value.current] ? value.current : list[0].id;
        return { current: current, list: list };
    }
    function cleanNative(value, counter) {
        var out = {};
        if (!isObj(value)) return out;
        Object.keys(value).forEach(function (id) {
            var def = NATIVE_DEFS[id], v = value[id], ok = false;
            if (def && isInt(v)) {
                if (NATIVE_CHOICES[id]) ok = def.indexOf(v) >= 0;
                else ok = v >= def[0] && v <= def[1] && (v - def[0]) % def[2] === 0;
            }
            if (ok) out[id] = v;
            else if (counter) counter.ignored++;
        });
        return out;
    }
    /* http(s) address without credentials in it: a password in an address
       would ride the code in plain sight and land in logs. */
    function cleanHaUrl(value) {
        if (typeof value !== "string") return "";
        var u = value.replace(/^\s+|\s+$/g, "").replace(/\/+$/, "");
        if (!/^https?:\/\/[^\s'"<>@]+$/i.test(u)) return "";
        return u;
    }
    function cleanRemoteRules(value, counter) {
        var out = [];
        if (!(value instanceof Array)) return out;
        value.slice(0, 16).forEach(function (r) {
            /* SetupValidate.RemoteRule, same rules: OK (28) is never a
               shortcut; Home (63) and Play/Pause (244) stay with Aurora. */
            if (!isObj(r) || !isInt(r.code) || r.code < 1 || r.code > 9999 || r.code === 28 ||
                typeof r.appId !== "string" || !APP_ID_RE.test(r.appId) ||
                ((r.code === 63 || r.code === 244) && AURORA_IDS.indexOf(r.appId) < 0)) {
                if (counter) counter.ignored++;
                return;
            }
            out.push({ code: r.code, appId: r.appId });
        });
        if (value.length > 16 && counter) counter.ignored += value.length - 16;
        return out;
    }
    function cleanRequests(value, counter) {
        var out = {};
        if (!isObj(value)) return out;
        Object.keys(value).forEach(function (k) {
            if (k === "haUrl") {
                var u = cleanHaUrl(value[k]);
                if (u) out.haUrl = u; else if (value[k] && counter) counter.ignored++;
            } else if (k === "immichUrl") {
                var iu = cleanHaUrl(value[k]);
                if (iu) out.immichUrl = iu; else if (value[k] && counter) counter.ignored++;
            } else if (k === "immichAlbum") {
                if (typeof value[k] === "string" && /^[A-Za-z0-9-]{0,64}$/.test(value[k])) out.immichAlbum = value[k];
                else if (value[k] && counter) counter.ignored++;
            } else if (k === "artworkSearchAt") {
                if (typeof value[k] === "string" && value[k]) out.artworkSearchAt = value[k].slice(0, 40);
                else if (value[k] === true) out.artworkSearchAt = "yes";
                else if (counter) counter.ignored++;
            } else if (k === "remoteRules") {
                var rules = cleanRemoteRules(value[k], counter);
                if (rules.length) out.remoteRules = rules;
            } else if (k === "giveHomeBack") {
                if (value[k] === true) out.giveHomeBack = true;
                else if (value[k] && counter) counter.ignored++;
            } else if (counter) counter.ignored++;
        });
        return out;
    }
    /* Only the Home Assistant token, only in the warned variant, only in the
       shape Home Assistant issues. Anything else here is ignored. */
    function cleanSecrets(value, counter) {
        var out = {};
        if (!isObj(value)) return out;
        Object.keys(value).forEach(function (k) {
            if (k === "haToken" && typeof value[k] === "string" &&
                /^eyJ[A-Za-z0-9_.-]{40,}$/.test(value[k])) out.haToken = value[k];
            else if (k === "immichKey" && typeof value[k] === "string" &&
                /^[A-Za-z0-9._-]{16,128}$/.test(value[k])) out.immichKey = value[k];
            else if (counter) counter.ignored++;
        });
        return out;
    }
    /* The partial data map of a package: the three buckets Setup edits, plus
       apl.keys in the warned variant. A v1-only key (apl.region, the HA
       layout…) does not belong in a package and is ignored. */
    function cleanPackageData(value, counter) {
        var out = {}, known = knownPrefKeys();
        if (!isObj(value)) return out;
        Object.keys(value).forEach(function (k) {
            if (k === "apl.prefs" || (k.indexOf(PROFILE_PREFIX) === 0 &&
                    PROFILE_ID_RE.test(k.slice(PROFILE_PREFIX.length)))) {
                if (isObj(value[k])) out[k] = cleanPrefs(value[k], known, counter);
                else if (counter) counter.ignored++;
            } else if (k === "apl.profiles") {
                var profiles = cleanProfiles(value[k], counter);
                if (profiles) out[k] = profiles;
                else if (counter) counter.ignored++;
            } else if (k === API_KEYS) {
                var keys = cleanKeysMap(value[k], counter);
                if (Object.keys(keys).length) out[k] = keys;
            } else if (counter) counter.ignored++;
        });
        return out;
    }
    /* sanitizePackage(body) -> the package as this TV will apply it, with
       everything outside the whitelists already gone and counted. */
    function sanitizePackage(body) {
        var counter = { ignored: 0 };
        return {
            data: cleanPackageData(body.data, counter),
            native: cleanNative(body.native, counter),
            requests: cleanRequests(body.requests, counter),
            secrets: cleanSecrets(body.secrets, counter),
            ignored: counter.ignored
        };
    }
    function readValue(raw) {
        /* Most keys hold JSON; a few hold a plain word (apl.region "BR",
           apl.channel "stable", a backdrop id). Keep the parsed value when
           there is one, the word itself otherwise. */
        try {
            var v = JSON.parse(raw);
            return (v !== null && typeof v === "object") || typeof v === "number" || typeof v === "boolean" ? v : raw;
        } catch (e) { return raw; }
    }
    function writeValue(k, v) {
        store().setItem(k, typeof v === "string" ? v : JSON.stringify(v));
    }

    /* collect(includeKeys) -> { storageKey: parsedValue } */
    function collect(includeKeys) {
        var data = {}, ls = store(), i, k, raw;
        if (!ls) return data;
        for (i = 0; i < ls.length; i++) {
            k = ls.key(i);
            if (!k || !isWhitelisted(k, includeKeys)) continue;
            raw = ls.getItem(k);
            if (raw === null || raw === undefined) continue;
            var v = readValue(raw);
            if (isPrefsKey(k)) v = cleanPrefs(v, null, null);
            if (k === API_KEYS) v = cleanApiKeys(v);
            data[k] = v;
        }
        return data;
    }

    /* ---------- UTF-8, LZ77, base64url, CRC32 (all our own, ES5) ---------- */
    function utf8Encode(str) {
        var bytes = [], i, c, c2;
        for (i = 0; i < str.length; i++) {
            c = str.charCodeAt(i);
            if (c >= 0xD800 && c <= 0xDBFF && i + 1 < str.length) {
                c2 = str.charCodeAt(i + 1);
                if (c2 >= 0xDC00 && c2 <= 0xDFFF) { c = 0x10000 + ((c - 0xD800) << 10) + (c2 - 0xDC00); i++; }
            }
            if (c < 0x80) bytes.push(c);
            else if (c < 0x800) { bytes.push(0xC0 | (c >> 6), 0x80 | (c & 0x3F)); }
            else if (c < 0x10000) { bytes.push(0xE0 | (c >> 12), 0x80 | ((c >> 6) & 0x3F), 0x80 | (c & 0x3F)); }
            else { bytes.push(0xF0 | (c >> 18), 0x80 | ((c >> 12) & 0x3F), 0x80 | ((c >> 6) & 0x3F), 0x80 | (c & 0x3F)); }
        }
        return bytes;
    }
    function utf8Decode(bytes) {
        var out = [], i = 0, c, need, cp, j;
        while (i < bytes.length) {
            c = bytes[i];
            if (c < 0x80) { out.push(String.fromCharCode(c)); i++; continue; }
            if ((c & 0xE0) === 0xC0) { need = 1; cp = c & 0x1F; }
            else if ((c & 0xF0) === 0xE0) { need = 2; cp = c & 0x0F; }
            else if ((c & 0xF8) === 0xF0) { need = 3; cp = c & 0x07; }
            else return null;
            if (i + need >= bytes.length) return null;
            for (j = 1; j <= need; j++) {
                var b = bytes[i + j];
                if ((b & 0xC0) !== 0x80) return null;
                cp = (cp << 6) | (b & 0x3F);
            }
            i += need + 1;
            if (cp >= 0x10000) {
                cp -= 0x10000;
                out.push(String.fromCharCode(0xD800 + (cp >> 10), 0xDC00 + (cp & 0x3FF)));
            } else out.push(String.fromCharCode(cp));
        }
        return out.join("");
    }
    /* Token stream: 0x00 <len-1> <literal bytes…> | 0x01 <offset-1 hi> <lo> <len-3>.
       Offsets reach back up to 65535 bytes, matches run 3..258 bytes. */
    function lzCompress(bytes) {
        var out = [], table = {}, i = 0, litStart = 0, n = bytes.length;
        function hash(p) { return ((bytes[p] << 10) ^ (bytes[p + 1] << 5) ^ bytes[p + 2]) & 0x7FFF; }
        function flushLiterals(end) {
            while (litStart < end) {
                var run = Math.min(256, end - litStart), j;
                out.push(0, run - 1);
                for (j = 0; j < run; j++) out.push(bytes[litStart + j]);
                litStart += run;
            }
        }
        while (i + 2 < n) {
            var h = hash(i), cand = table[h], bestLen = 0, bestOff = 0;
            table[h] = i;
            if (cand !== undefined && cand < i && i - cand <= 65535) {
                var len = 0, max = Math.min(258, n - i);
                while (len < max && bytes[cand + len] === bytes[i + len]) len++;
                /* A match token is 4 bytes, and splitting a literal run
                   costs its 2-byte header again: a short match can make
                   the code bigger, not smaller (channel names are full
                   of 3-byte repeats). */
                if (len >= (litStart < i ? 7 : 5)) { bestLen = len; bestOff = i - cand; }
            }
            if (bestLen) {
                flushLiterals(i);
                out.push(1, (bestOff - 1) >> 8, (bestOff - 1) & 0xFF, bestLen - 3);
                /* Index the tail of the match so the next search stays useful. */
                var tail = i + bestLen - 2;
                if (tail + 2 < n && tail > i) table[hash(tail)] = tail;
                i += bestLen;
                litStart = i;
            } else i++;
        }
        flushLiterals(n);
        return out;
    }
    function lzDecompress(bytes) {
        var out = [], i = 0, MAX = 2097152;    // 2 MB: far above any settings, far below trouble
        while (i < bytes.length) {
            var tag = bytes[i++];
            if (tag === 0) {
                if (i >= bytes.length) return null;
                var run = bytes[i++] + 1, j;
                if (i + run > bytes.length || out.length + run > MAX) return null;
                for (j = 0; j < run; j++) out.push(bytes[i + j]);
                i += run;
            } else if (tag === 1) {
                if (i + 2 >= bytes.length) return null;
                var off = ((bytes[i] << 8) | bytes[i + 1]) + 1, len = bytes[i + 2] + 3, k;
                i += 3;
                if (off > out.length || out.length + len > MAX) return null;
                for (k = 0; k < len; k++) out.push(out[out.length - off]);
            } else return null;
        }
        return out;
    }
    var B64 = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_";
    var B64_REV = {};
    (function () { for (var i = 0; i < B64.length; i++) B64_REV[B64.charAt(i)] = i; })();
    function b64Encode(bytes) {
        var out = "", i;
        for (i = 0; i + 2 < bytes.length; i += 3) {
            var v = (bytes[i] << 16) | (bytes[i + 1] << 8) | bytes[i + 2];
            out += B64.charAt((v >> 18) & 63) + B64.charAt((v >> 12) & 63) + B64.charAt((v >> 6) & 63) + B64.charAt(v & 63);
        }
        var left = bytes.length - i;
        if (left === 1) {
            var a = bytes[i] << 16;
            out += B64.charAt((a >> 18) & 63) + B64.charAt((a >> 12) & 63);
        } else if (left === 2) {
            var b = (bytes[i] << 16) | (bytes[i + 1] << 8);
            out += B64.charAt((b >> 18) & 63) + B64.charAt((b >> 12) & 63) + B64.charAt((b >> 6) & 63);
        }
        return out;
    }
    function b64Decode(text) {
        var clean = String(text).replace(/=+$/, ""), bytes = [], acc = 0, bits = 0, i, v;
        if (clean.length % 4 === 1) return null;
        for (i = 0; i < clean.length; i++) {
            v = B64_REV[clean.charAt(i)];
            if (v === undefined) return null;
            acc = (acc << 6) | v; bits += 6;
            if (bits >= 8) { bits -= 8; bytes.push((acc >> bits) & 0xFF); }
        }
        return bytes;
    }
    var CRC_TABLE = null;
    function crc32(text) {
        if (!CRC_TABLE) {
            CRC_TABLE = [];
            for (var n = 0; n < 256; n++) {
                var c = n;
                for (var k = 0; k < 8; k++) c = (c & 1) ? (0xEDB88320 ^ (c >>> 1)) : (c >>> 1);
                CRC_TABLE[n] = c >>> 0;
            }
        }
        var crc = 0xFFFFFFFF, i;
        for (i = 0; i < text.length; i++) crc = CRC_TABLE[(crc ^ text.charCodeAt(i)) & 0xFF] ^ (crc >>> 8);
        crc = (crc ^ 0xFFFFFFFF) >>> 0;
        var hex = crc.toString(16);
        while (hex.length < 8) hex = "0" + hex;
        return hex;
    }

    /* ---------- the code ---------- */
    function currentVersion() {
        var v = (APL.sys && APL.sys.version) || "";
        if (!v || v === "1.0.0") v = (global.APL_BUILD && global.APL_BUILD.version) || v;
        return v || "0.0.0";
    }
    function cmpVersion(a, b) {
        var pa = String(a).split("."), pb = String(b).split("."), i;
        for (i = 0; i < Math.max(pa.length, pb.length); i++) {
            var d = (parseInt(pa[i], 10) || 0) - (parseInt(pb[i], 10) || 0);
            if (d) return d < 0 ? -1 : 1;
        }
        return 0;
    }
    /* encode(data, opts) -> "AURB1.<payload>.<crc>"; data is collect()'s map.
       opts.at / opts.app exist for tests; normally now / this launcher. */
    function encode(data, opts) {
        opts = opts || {};
        var body = { v: 1, app: opts.app || currentVersion(),
                     at: opts.at || new Date().toISOString(), data: data || {} };
        var payload = b64Encode(lzCompress(utf8Encode(JSON.stringify(body))));
        return "AURB1." + payload + "." + crc32(payload);
    }
    /* encodePackage(pkg, opts) -> the same AURB1 wrapping, body v2.
       pkg is { data, native, requests, secrets } as Aurora Setup builds it;
       it is sanitized first, so even a caller here cannot pack a secret
       outside the warned lists. */
    function encodePackage(pkg, opts) {
        opts = opts || {};
        var clean = sanitizePackage(pkg || {});
        var body = { v: 2, kind: "package", app: opts.app || currentVersion(),
                     at: opts.at || new Date().toISOString(),
                     data: clean.data, native: clean.native,
                     requests: clean.requests };
        if (Object.keys(clean.secrets).length) body.secrets = clean.secrets;
        var payload = b64Encode(lzCompress(utf8Encode(JSON.stringify(body))));
        return "AURB1." + payload + "." + crc32(payload);
    }
    /* parts(code) -> ["AURB1 1/n <chunk>", …], chunks of at most 360 chars. */
    var PART_CHARS = 360;
    function parts(code) {
        var chunks = [], i;
        for (i = 0; i < code.length; i += PART_CHARS) chunks.push(code.substr(i, PART_CHARS));
        if (!chunks.length) chunks.push("");
        return chunks.map(function (chunk, idx) {
            return "AURB1 " + (idx + 1) + "/" + chunks.length + " " + chunk;
        });
    }
    function fail(error, extra) {
        var r = { ok: false, error: error };
        if (extra) Object.keys(extra).forEach(function (k) { r[k] = extra[k]; });
        return r;
    }
    /* decode(text) -> { ok:true, v, app, at, data } or { ok:false, error, … }.
       Accepts the whole code (spaces and line breaks anywhere), or the QR
       parts pasted in sequence, in any order, duplicates included. */
    function decode(text) {
        var raw = String(text === null || text === undefined ? "" : text);
        if (!raw.replace(/\s+/g, "")) return fail("empty");
        var code = null, m, re = /AURB1\s+(\d+)\s*\/\s*(\d+)\s+([A-Za-z0-9_.\-]+)/g, found = [], total = 0;
        while ((m = re.exec(raw)) !== null) found.push(m);
        if (found.length) {
            var byIndex = {}, i, idx, n;
            for (i = 0; i < found.length; i++) {
                idx = parseInt(found[i][1], 10); n = parseInt(found[i][2], 10);
                if (!total) total = n;
                if (n !== total || idx < 1 || idx > total) return fail("parts");
                if (byIndex[idx] !== undefined && byIndex[idx] !== found[i][3]) return fail("parts-conflict");
                byIndex[idx] = found[i][3];
            }
            var missing = [];
            for (i = 1; i <= total; i++) if (byIndex[i] === undefined) missing.push(i);
            if (missing.length) {
                return fail("parts-missing", { missing: missing, have: total - missing.length, total: total });
            }
            code = "";
            for (i = 1; i <= total; i++) code += byIndex[i];
        } else {
            var compact = raw.replace(/\s+/g, "");
            m = /AURB1\.[A-Za-z0-9_\-]+\.[0-9a-fA-F]{8}/.exec(compact);
            if (!m) return fail(compact.indexOf("AURB") >= 0 ? "format" : "format");
            code = m[0];
        }
        var seg = code.split(".");
        if (seg.length !== 3 || seg[0] !== "AURB1" || !seg[1]) return fail("format");
        if (crc32(seg[1]) !== seg[2].toLowerCase()) return fail("crc");
        var bytes = b64Decode(seg[1]);
        if (!bytes) return fail("corrupt");
        var plain = lzDecompress(bytes);
        if (!plain) return fail("corrupt");
        var json = utf8Decode(plain);
        if (json === null) return fail("corrupt");
        var body;
        try { body = JSON.parse(json); } catch (e) { return fail("corrupt"); }
        if (!body || typeof body !== "object" || !body.data || typeof body.data !== "object") return fail("corrupt");
        if (typeof body.v !== "number" || body.v < 1) return fail("corrupt");
        if (body.v > 2) return fail("version", { v: body.v });
        if (body.app && cmpVersion(body.app, currentVersion()) > 0) {
            return fail("app-newer", { app: body.app, current: currentVersion() });
        }
        if (body.v === 2) {
            if (body.kind !== "package") return fail("corrupt");
            /* Sanitized at the door: from here on, the summary, the apply
               and the execution only ever see whitelisted values. */
            var clean = sanitizePackage(body);
            return { ok: true, v: 2, kind: "package", app: body.app || "", at: body.at || "",
                     data: clean.data, native: clean.native, requests: clean.requests,
                     secrets: clean.secrets, ignored: clean.ignored };
        }
        return { ok: true, v: body.v, kind: "backup", app: body.app || "", at: body.at || "", data: body.data };
    }
    /* What the confirmation shows before anything is applied. For a package
       it also says what actually changes on this screen: preference values
       that differ from the ones saved here, counted and named. */
    function summarize(parsed) {
        var data = (parsed && parsed.data) || {};
        if (parsed && parsed.kind === "package") {
            var prefs = data["apl.prefs"] || {}, changed = [], same = 0, settings = 0;
            Object.keys(data).forEach(function (k) {
                if (!isPrefsKey(k) || !isObj(data[k])) return;
                var here = {};
                try { here = JSON.parse(store().getItem(k) || "{}") || {}; } catch (e) { here = {}; }
                Object.keys(data[k]).forEach(function (name) {
                    settings++;
                    if (JSON.stringify(here[name]) === JSON.stringify(data[k][name])) same++;
                    else changed.push(name);
                });
            });
            var list = data["apl.profiles"] && data["apl.profiles"].list;
            var keys = data[API_KEYS] ? Object.keys(data[API_KEYS]) : [];
            return { kind: "package", at: parsed.at || "", app: parsed.app || "",
                     settings: settings, changed: changed, same: same,
                     profiles: list ? list.length : 0,
                     profileNames: list ? list.map(function (p) { return p.name; }) : [],
                     channels: prefs.ytChannels && prefs.ytChannels.length ? prefs.ytChannels.length : 0,
                     icons: prefs.appIcons ? Object.keys(prefs.appIcons).length : 0,
                     city: prefs.weatherPlace && prefs.weatherPlace.name ? prefs.weatherPlace.name : "",
                     keys: keys, includesKeys: keys.length > 0,
                     haUrl: (parsed.requests && parsed.requests.haUrl) || "",
                     haToken: !!(parsed.secrets && parsed.secrets.haToken),
                     immichUrl: (parsed.requests && parsed.requests.immichUrl) || "",
                     immichKey: !!(parsed.secrets && parsed.secrets.immichKey),
                     native: Object.keys(parsed.native || {}),
                     remoteRules: (parsed.requests && parsed.requests.remoteRules) || [],
                     artwork: !!(parsed.requests && parsed.requests.artworkSearchAt),
                     giveHomeBack: !!(parsed.requests && parsed.requests.giveHomeBack),
                     ignored: parsed.ignored || 0 };
        }
        var counter = { ignored: 0 }, known = knownPrefKeys();
        var profiles = 0, channels = 0, items = 0;
        Object.keys(data).forEach(function (k) {
            if (!isWhitelisted(k, true)) { counter.ignored++; return; }
            items++;
            if (k.indexOf(PROFILE_PREFIX) === 0) profiles++;
            if (isPrefsKey(k)) cleanPrefs(data[k], known, counter);
        });
        var prefs2 = data["apl.prefs"];
        if (prefs2 && prefs2.ytChannels && prefs2.ytChannels.length) channels = prefs2.ytChannels.length;
        var icons2 = prefs2 && prefs2.appIcons && typeof prefs2.appIcons === "object"
            ? Object.keys(cleanAppIcons(prefs2.appIcons, null) || {}).length : 0;
        var list2 = data["apl.profiles"] && data["apl.profiles"].list;
        return { kind: "backup", at: parsed.at || "", app: parsed.app || "", items: items,
                 profiles: list2 && list2.length ? list2.length : profiles,
                 channels: channels, icons: icons2, includesKeys: !!data[API_KEYS],
                 ignored: counter.ignored };
    }
    /* apply(parsed) -> { applied:[keys], ignored:n, removed:[profile keys] }.
       Only whitelisted keys land; inside preferences only keys this version
       knows, minus the transient ones. Old per-profile preferences that are
       not in the backup are removed, so a restore is the whole household.
       API keys merge (the AniList token here is kept: it never travels). */
    function apply(parsed) {
        if (parsed && parsed.kind === "package") return applyPackageData(parsed);
        var data = (parsed && parsed.data) || {}, known = knownPrefKeys();
        var counter = { ignored: 0 }, applied = [], removed = [], ls = store(), k, i;
        Object.keys(data).forEach(function (key) {
            if (!isWhitelisted(key, true)) { counter.ignored++; return; }
            var v = data[key];
            if (isPrefsKey(key)) {
                v = cleanPrefs(v, known, counter);
                /* Transient keys belong to this screen (userWalls names blobs in its own database):
                   a restore replaces the rest, never these. */
                var herePrefs = {};
                try { herePrefs = JSON.parse(ls.getItem(key) || "{}") || {}; } catch (e) { herePrefs = {}; }
                Object.keys(TRANSIENT).forEach(function (name) {
                    if (name in herePrefs) v[name] = herePrefs[name];
                });
            }
            if (key === API_KEYS) {
                var here = {};
                try { here = JSON.parse(ls.getItem(API_KEYS) || "{}") || {}; } catch (e) { here = {}; }
                var incoming = cleanApiKeys(v);
                Object.keys(incoming).forEach(function (name) { here[name] = incoming[name]; });
                v = here;
            }
            writeValue(key, v);
            applied.push(key);
        });
        var existing = [];
        for (i = 0; i < ls.length; i++) { k = ls.key(i); if (k) existing.push(k); }
        existing.forEach(function (key) {
            if (key.indexOf(PROFILE_PREFIX) === 0 && !(key in data)) {
                try { ls.removeItem(key); } catch (e) {}
                removed.push(key);
            }
        });
        /* Newer than the IndexedDB copy, so the copy follows the restore
           instead of undoing it at the next start. */
        try { ls.setItem("apl.rev", String(Date.now())); } catch (e) {}
        return { applied: applied, ignored: counter.ignored, removed: removed };
    }

    /* The storage half of a package: merge, never replace. An absent
       preference keeps the TV's value; a profile bucket keeps its layout,
       hidden apps and everything Setup does not edit; a profile removed in
       Setup loses its bucket here, as the restore always did. API keys
       merge over the ones here (the AniList token here is kept: it never
       travels). The Home Assistant address/token land in apl.ha.conn, the
       store ha.js reads, preserving whichever half the package lacks. */
    function applyPackageData(parsed) {
        var data = parsed.data || {}, ls = store(), applied = [], removed = [], k;
        Object.keys(data).forEach(function (key) {
            if (isPrefsKey(key) && isObj(data[key])) {
                var here = {};
                try { here = JSON.parse(ls.getItem(key) || "{}") || {}; } catch (e) { here = {}; }
                if (!isObj(here)) here = {};
                Object.keys(data[key]).forEach(function (name) { here[name] = data[key][name]; });
                writeValue(key, here);
                applied.push(key);
            } else if (key === "apl.profiles") {
                writeValue(key, data[key]);
                applied.push(key);
                var keep = {};
                data[key].list.forEach(function (p) { keep[PROFILE_PREFIX + p.id] = 1; });
                var existing = [], i;
                for (i = 0; i < ls.length; i++) { k = ls.key(i); if (k) existing.push(k); }
                existing.forEach(function (old) {
                    if (old.indexOf(PROFILE_PREFIX) === 0 && !keep[old] && !(old in data)) {
                        try { ls.removeItem(old); } catch (e) {}
                        removed.push(old);
                    }
                });
            } else if (key === API_KEYS) {
                var keys = {};
                try { keys = JSON.parse(ls.getItem(API_KEYS) || "{}") || {}; } catch (e) { keys = {}; }
                Object.keys(data[key]).forEach(function (name) { keys[name] = data[key][name]; });
                writeValue(key, keys);
                applied.push(key);
            }
        });
        var haUrl = parsed.requests && parsed.requests.haUrl;
        var haToken = parsed.secrets && parsed.secrets.haToken;
        var ha = "";
        if (haUrl || haToken) {
            var conn = {};
            try { conn = JSON.parse(ls.getItem("apl.ha.conn") || "{}") || {}; } catch (e) { conn = {}; }
            if (!isObj(conn)) conn = {};
            var url = haUrl || (typeof conn.url === "string" ? conn.url : "");
            if (url) {
                var next = { url: url };
                var token = haToken || (typeof conn.token === "string" ? conn.token : "");
                if (token) next.token = token;
                /* Rooms/scenes the viewer arranged here ride along untouched
                   when the house is the same (a fresh token for the same
                   address must not wipe the layout); a different address is
                   a different house, so its layout starts clean. */
                var sameHouse = !haUrl || !conn.url || haUrl === conn.url;
                ["rooms", "scenes", "refresh", "expires"].forEach(function (f) {
                    if (conn[f] !== undefined && sameHouse) next[f] = conn[f];
                });
                ls.setItem("apl.ha.conn", JSON.stringify(next));
                if (haToken) { try { ls.removeItem("apl.ha.signedout"); } catch (e) {} }
                ha = haToken ? "url+token" : "url";
                applied.push("apl.ha.conn");
            } else ha = "no-url";
        }
        var immichUrl = parsed.requests && parsed.requests.immichUrl;
        var immichAlbum = parsed.requests && parsed.requests.immichAlbum;
        var immichKey = parsed.secrets && parsed.secrets.immichKey;
        if (immichUrl || immichAlbum !== undefined || immichKey) {
            var ic = {};
            try { ic = JSON.parse(ls.getItem("apl.immich.conn") || "{}") || {}; } catch (e) { ic = {}; }
            if (!isObj(ic)) ic = {};
            var nextIc = { url: immichUrl || (typeof ic.url === "string" ? ic.url : ""),
                           key: immichKey || (typeof ic.key === "string" ? ic.key : ""),
                           album: immichAlbum !== undefined ? immichAlbum
                                  : (typeof ic.album === "string" ? ic.album : "") };
            if (nextIc.url || nextIc.key) {
                ls.setItem("apl.immich.conn", JSON.stringify(nextIc));
                applied.push("apl.immich.conn");
            }
        }
        try { ls.setItem("apl.rev", String(Date.now())); } catch (e) {}
        return { applied: applied, ignored: parsed.ignored || 0, removed: removed, ha: ha };
    }

    /* The acting half of a package, where this screen can reach: fine
       picture/sound one by one (native.set writes and reads back; what the
       TV refuses is named, never hidden), remote-button rules through
       Vetro, give Home back through overlay.js, and the artwork search
       (cache cleared now, the search itself runs as the launcher restarts
       with the new settings). Nothing here blocks the settings above:
       a refusal is reported, the rest still applies. */
    function executePackage(parsed) {
        var result = { nativeOk: [], nativeRefused: [], remoteOk: 0, remoteRefused: [],
                       artwork: false, giveHomeBack: "" };
        var chain = Promise.resolve();
        Object.keys(parsed.native || {}).forEach(function (id) {
            chain = chain.then(function () {
                if (!APL.sys || !APL.sys.native || !APL.sys.native.set) {
                    result.nativeRefused.push(id);
                    return null;
                }
                return APL.sys.native.set(id, parsed.native[id]).then(function () {
                    result.nativeOk.push(id);
                }, function () { result.nativeRefused.push(id); });
            });
        });
        var rules = (parsed.requests && parsed.requests.remoteRules) || [];
        if (rules.length) {
            chain = chain.then(function () {
                if (!APL.sys || !APL.sys.vetroGet || !APL.sys.vetroPost) {
                    rules.forEach(function (r) { result.remoteRefused.push(r.code); });
                    return null;
                }
                return APL.sys.vetroGet("/remap").then(function (got) {
                    var all = (got && got.rules) || [];
                    rules.forEach(function (want) {
                        var found = null, i;
                        for (i = 0; i < all.length; i++) {
                            var tr = all[i] && all[i].trigger;
                            if (tr && tr.type === "physical" && String(tr.value) === String(want.code)) found = all[i];
                        }
                        var launch = [{ type: "launch", appId: want.appId }];
                        if (found) { found.enabled = true; found.actions = launch; }
                        else {
                            var id = "physical_" + want.code, taken = {};
                            all.forEach(function (r) { taken[r.id] = 1; });
                            if (taken[id]) id += "_apl";
                            all.push({ id: id, enabled: true,
                                       trigger: { type: "physical", value: String(want.code) },
                                       actions: launch });
                        }
                    });
                    return APL.sys.vetroPost("/remap", { rules: all }).then(function (r) {
                        if (r && !r.sent && r.ok) result.remoteOk = rules.length;
                        else rules.forEach(function (want) { result.remoteRefused.push(want.code); });
                    });
                }).then(null, function () {
                    rules.forEach(function (want) { result.remoteRefused.push(want.code); });
                });
            });
        }
        if (parsed.requests && parsed.requests.giveHomeBack) {
            chain = chain.then(function () {
                if (APL.overlay && APL.overlay.giveHomeBackQuiet) {
                    return APL.overlay.giveHomeBackQuiet().then(function () {
                        result.giveHomeBack = "ok";
                    }, function () { result.giveHomeBack = "refused"; });
                }
                result.giveHomeBack = "unavailable";
                return null;
            });
        }
        return chain.then(function () {
            if (parsed.requests && parsed.requests.artworkSearchAt) {
                /* refreshArt clears the found artwork and searches again;
                   the restart right after carries the search on with the
                   new settings (the cache is already clean). */
                if (APL.refreshArt) { try { APL.refreshArt(); result.artwork = true; } catch (e) {} }
                else if (APL.autoArt && APL.allApps) {
                    try { APL.autoArt.refresh(APL.allApps(), function () {}); result.artwork = true; } catch (e) {}
                }
            }
            return result;
        });
    }
    /* applyPackage(parsed) -> Promise of the storage result plus `done`,
       the execution result. */
    function applyPackage(parsed) {
        var stored = applyPackageData(parsed);
        return executePackage(parsed).then(function (done) {
            stored.done = done;
            return stored;
        });
    }

    /* ---------- the panel (wpick, like API Keys / My Channels) ---------- */
    var root = null, titleEl, noteEl, qrBox, fieldEl, listEl, nav = null, isOpen = false;
    var view = "menu", codeParts = [], partAt = 0, withKeys = false, pasted = [];
    function el(tag, cls, text) {
        var e = document.createElement(tag);
        if (cls) e.className = cls;
        if (text !== null && text !== undefined) e.textContent = text;
        return e;
    }
    function row(label, sub) {
        var r = el("div", "wpick__row");
        r.appendChild(el("span", "wpick__name", label));
        if (sub) r.appendChild(el("span", "wpick__region", sub));
        return r;
    }
    /* The listwrap clips and never moves; the list inside scrolls, clamped
       (the 1.99.49 panel fix, same maths as liveshelf.js). */
    function scrollList(r) {
        if (!listEl || !r || r === listEl || r === fieldEl) return;
        var viewH = 612, top = r.offsetTop, h = r.offsetHeight, y = listEl._y || 0;
        if (top + y < 0) y = -top;
        else if (top + h + y > viewH) y = viewH - top - h;
        var min = -Math.max(0, listEl.scrollHeight - viewH);
        if (y < min) y = min;
        if (y > 0) y = 0;
        listEl._y = y;
        listEl.style.transform = "translateY(" + y + "px)";
    }
    function setRows(rows, focusAt) {
        listEl.innerHTML = ""; listEl._y = 0; listEl.style.transform = "";
        rows.forEach(function (r) { listEl.appendChild(r); });
        nav.setTiles(rows);
        nav.focus(focusAt || 0);
    }
    function build() {
        root = el("section", "wpick");
        var box = el("div", "wpick__box");
        titleEl = el("h2", "wpick__title", t("Settings Backup"));
        noteEl = el("p", "wpick__note", "");
        qrBox = el("div", "wpick__qr");
        fieldEl = el("input", "wpick__field");
        fieldEl.type = "text";
        fieldEl.maxLength = 100000;
        fieldEl.setAttribute("autocomplete", "off");
        fieldEl.setAttribute("spellcheck", "false");
        listEl = el("div", "wpick__list");
        var wrap = el("div", "wpick__listwrap");
        wrap.appendChild(listEl);
        box.appendChild(titleEl); box.appendChild(noteEl); box.appendChild(qrBox);
        box.appendChild(fieldEl); box.appendChild(wrap);
        root.appendChild(box);
        document.body.appendChild(root);
        fieldEl.addEventListener("keydown", function (e) {
            var c = e.keyCode;
            if (c === 13 || c === 65376) {
                e.preventDefault(); e.stopPropagation();
                if (view === "import") { fieldEl.blur(); tryRestore(); }
                else if (fieldEl.select) fieldEl.select();
            } else if (c === 65385 || c === 10009 || c === 27) {
                e.preventDefault(); e.stopPropagation(); fieldEl.blur(); nav.focus(0);
            }
        });
        nav = new APL.Nav({
            onFocus: function (i, r) { scrollList(r); },
            onSelect: function (i) { pick(i); },
            onBack: function () { if (view === "menu") close(); else showMenu(); }
        });
    }
    function showMenu() {
        view = "menu";
        fieldEl.blur();
        titleEl.textContent = t("Settings Backup");
        noteEl.textContent = t("Nothing leaves the TV by itself: the code only exists here until you take it away. Accounts (Trakt, Spotify, AniList) never go in the code; reconnect them after a restore. A configuration package from Aurora Setup is applied here too, from the same code.");
        qrBox.style.display = "none"; fieldEl.style.display = "none";
        setRows([
            row(t("Create a Backup Code"), t("Settings and profiles, no keys, no accounts.")),
            row(t("Create a Code with API Keys"), t("Keep it like a password. The AniList token stays out.")),
            row(t("Restore or Apply a Code"), t("A backup from a TV, or a configuration package from Aurora Setup. Paste the code, or its QR parts one by one.")),
            row(t("Check the Local Network"), inboxAvailable()
                ? t("A package sent by Aurora Setup on this network waits here for your confirmation. Nothing applies by itself.")
                : t("No local-network inbox on this screen (Samsung with Vetro only). The code and its QR parts above still work.")),
            row(t("Back"))
        ], 0);
    }
    function showExport(includeKeys) {
        view = "export"; withKeys = includeKeys; partAt = 0;
        codeParts = parts(encode(collect(includeKeys)));
        titleEl.textContent = t("Settings Backup");
        fieldEl.style.display = "";
        fieldEl.readOnly = true;
        fieldEl.value = codeParts.length === 1 ? codeParts[0].replace(/^AURB1 1\/1 /, "") : joinParts();
        drawPart();
    }
    function joinParts() {
        return codeParts.map(function (p) { return p.replace(/^AURB1 \d+\/\d+ /, ""); }).join("");
    }
    function drawPart() {
        noteEl.textContent = t("Part {i} of {n}. Photograph each QR code, or copy the whole code below.", { i: partAt + 1, n: codeParts.length })
            + (withKeys ? " " + t("This code has your API keys: keep it like a password.") : "");
        qrBox.style.display = "";
        qrBox.innerHTML = "";
        if (APL.qr) qrBox.appendChild(APL.qr.canvas(codeParts[partAt], 230));
        var txt = el("div", "wpick__qrtext");
        txt.appendChild(el("div", "wpick__qrhead", t("Scan with your phone to keep this part.")));
        txt.appendChild(el("div", "wpick__qrurl", codeParts[partAt].substr(0, 24) + "…"));
        qrBox.appendChild(txt);
        var rows = [];
        if (partAt > 0) rows.push(row(t("Previous Part")));
        if (partAt < codeParts.length - 1) rows.push(row(t("Next Part")));
        rows.push(row(t("Back")));
        setRows([fieldEl].concat(rows), rows.length > 1 ? 1 : 0);
    }
    function showImport() {
        view = "import"; pasted = [];
        titleEl.textContent = t("Restore or Apply a Code");
        noteEl.textContent = t("Paste the whole code, or one QR part at a time. Nothing changes until you confirm.");
        qrBox.style.display = "none";
        fieldEl.style.display = "";
        fieldEl.readOnly = false;
        fieldEl.value = "";
        fieldEl.placeholder = t("Paste the backup or package code");
        setRows([fieldEl, row(t("Continue")), row(t("Back"))], 0);
        fieldEl.focus();
    }
    function errorText(r) {
        if (r.error === "empty") return t("Paste a backup code first.");
        if (r.error === "crc") return t("This code is damaged or incomplete (its check digits do not match). Nothing was changed.");
        if (r.error === "version") return t("This code uses a newer backup format than this launcher knows. Update the launcher first. Nothing was changed.");
        if (r.error === "app-newer") return t("This code was made by launcher {app}, newer than this one ({current}). Update the launcher first. Nothing was changed.", { app: r.app, current: r.current });
        if (r.error === "parts-conflict") return t("Two different parts claim the same number. Start the paste again. Nothing was changed.");
        if (r.error === "parts") return t("These parts do not belong to the same code. Nothing was changed.");
        return t("That is not a backup code. Nothing was changed.");
    }
    /* Friendly names for the summary: the settings Setup edits, in the
       words of their rows. Anything else shows its own name. */
    var PREF_LABELS = {
        weather: "Weather", weatherPlace: "Weather City", watchRegion: "Where to Watch",
        shelfArt: "App Background", shelfWall: "Wallpaper", ytChannels: "YouTube Channels",
        ytMine: "YouTube: My Channels", autoArt: "Find artwork online",
        homeReturn: "Return to the Launcher", aerialHidden: "Aerial Themes and Places",
        saverShuffleAerial: "Shuffle: Aerial Videos", saverShuffleArt: "Shuffle: App Artwork",
        saverShufflePhotos: "Shuffle: Photos", saverPhotoUrl: "Photo Album",
        saverPhotoSecs: "Time per Photo", appIcons: "App Icons"
    };
    var NATIVE_LABELS = {
        tint: "Tint (G/R)", shadow: "Shadow Detail", gamma: "Gamma",
        blur: "Blur Reduction", judder: "Judder Reduction", contrastUp: "Contrast Enhancer",
        colorSpace: "Color Space", colorTone: "Color Tone", clarity: "Picture Clarity",
        balance: "Balance", eq0: "Equalizer: 100 Hz", eq1: "Equalizer: 300 Hz",
        eq2: "Equalizer: 1 kHz", eq3: "Equalizer: 3 kHz", eq4: "Equalizer: 10 kHz",
        delay: "Digital Output Audio Delay", earc: "HDMI-eARC Mode", feedback: "Sound Feedback"
    };
    function labels(ids, map) {
        return ids.map(function (id) { return map[id] ? t(map[id]) : id; }).join(", ");
    }
    function packageLines(s) {
        var lines = [
            t("Configuration package made on {date} by Aurora Setup {app}.", { date: s.when, app: s.app || "?" }),
            t("Settings: {n} ({c} change here, {same} already as they are) · Profiles: {p} · YouTube channels: {ch}",
              { n: s.settings, c: s.changed.length, same: s.same, p: s.profiles, ch: s.channels })
        ];
        if (s.changed.length) lines.push(t("Changes: {list}", { list: labels(s.changed, PREF_LABELS) }));
        if (s.profileNames.length) lines.push(t("Profiles: {list}", { list: s.profileNames.join(", ") }));
        if (s.city) lines.push(t("Weather city: {city}", { city: s.city }));
        if (s.icons) lines.push(t("App icons: {n} (inside Aurora only, not on the Samsung home screen).", { n: s.icons }));
        if (s.keys.length) lines.push(t("API keys: {n} ({list}). Keep this code like a password. The AniList token is never in a code.",
                                        { n: s.keys.length, list: s.keys.join(", ") }));
        if (s.haUrl) lines.push(t("Home Assistant address: {url}", { url: s.haUrl }));
        if (s.haToken) lines.push(t("Includes the Home Assistant token: keep this code like a password."));
        if (s.immichUrl) lines.push(t("Immich address: {url}", { url: s.immichUrl }));
        if (s.immichKey) lines.push(t("Includes the Immich API key: keep this code like a password."));
        if (!s.keys.length && !s.haToken && !s.immichKey) lines.push(t("No API keys, no accounts."));
        if (s.native.length) lines.push(t("Fine picture and sound: {list}", { list: labels(s.native, NATIVE_LABELS) }));
        if (s.remoteRules.length) lines.push(t("Remote buttons: {list}", { list: s.remoteRules.map(function (r) {
            return r.code + " → " + r.appId; }).join(", ") }));
        if (s.artwork) lines.push(t("Search for artwork again, for all apps."));
        if (s.giveHomeBack) lines.push(t("Give Home back to Samsung."));
        lines.push(t("What the package does not mention keeps the value on this screen. Layout and hidden apps of each profile are not touched. Accounts (Trakt, Spotify, AniList) stay connected here."));
        if (s.ignored) lines.push(t("{n} unknown settings in the code will be ignored.", { n: s.ignored }));
        return lines;
    }
    function packageResultLines(stored) {
        var done = stored.done || {}, lines = [t("Package applied. Restarting the launcher…")];
        if (done.nativeOk && done.nativeOk.length)
            lines.push(t("Fine picture and sound applied: {list}", { list: labels(done.nativeOk, NATIVE_LABELS) }));
        if (done.nativeRefused && done.nativeRefused.length)
            lines.push(t("The TV refused: {list}. Try those in the Samsung settings.", { list: labels(done.nativeRefused, NATIVE_LABELS) }));
        if (done.remoteOk) lines.push(t("Remote buttons: {n} rule(s) saved in Vetro.", { n: done.remoteOk }));
        if (done.remoteRefused && done.remoteRefused.length)
            lines.push(t("Remote buttons Vetro did not save: {list}", { list: done.remoteRefused.join(", ") }));
        if (done.artwork) lines.push(t("Artwork cleared; the search runs again as the launcher restarts."));
        if (done.giveHomeBack === "ok") lines.push(t("Home is Samsung's again."));
        if (done.giveHomeBack === "refused" || done.giveHomeBack === "unavailable")
            lines.push(t("Home could not be given back from here; use Aurora Setup."));
        if (stored.ha === "no-url") lines.push(t("The Home Assistant token had no address to go with, so it was not saved."));
        if (stored.removed && stored.removed.length)
            lines.push(t("Profiles removed here: {n}.", { n: stored.removed.length }));
        return lines;
    }
    /* Apply a decoded package and report, shared by the pasted code and
       the local-network inbox: same summary result, same restart. */
    function applyPackageFlow(r) {
        close();
        if (APL.toast) APL.toast(t("Applying the package…"), true);
        applyPackage(r).then(function (stored) {
            var lines = packageResultLines(stored);
            var restart = function () { global.location.reload(); };
            if (APL.alert) {
                APL.alert({ title: t("Package Applied"), message: lines.join("\n"), focus: 0,
                    buttons: [{ label: t("Restart Now"), run: restart }] });
                global.setTimeout(function () { if (!isOpen) restart(); }, 30000);
            } else {
                if (APL.toast) APL.toast(lines.join(" "), true);
                global.setTimeout(restart, 2500);
            }
        });
    }
    /* ---------- Fase 2: the local-network inbox (Samsung/Vetro) ---------- */
    var INBOX_FILE = "/opt/usr/home/owner/share/aurora-package-inbox.json";
    var inboxBusy = false, inboxShowing = false;
    var inboxTimer = 0, inboxFails = 0;     // poll cadence: see inboxPoll below
    function inboxAvailable() {
        return !!(APL.sys && APL.sys.exec && !APL.sys.PREVIEW && !APL.platform &&
                  !(APL.sys.noVetro && APL.sys.noVetro()));
    }
    /* parseInbox(text) -> { from, at, code, parsed, id } or null. Only a
       configuration package may arrive this way, never a v1 backup (that
       one replaces everything and stays a pasted-code decision), and the
       sender name is display text only, cleaned and capped. */
    function parseInbox(text) {
        var env;
        try { env = JSON.parse(String(text || "")); } catch (e) { return null; }
        if (!isObj(env) || env.v !== 1 || typeof env.code !== "string") return null;
        if (env.code.length > 200000) return null;
        var parsed = decode(env.code);
        if (!parsed.ok || parsed.kind !== "package") return null;
        var from = typeof env.from === "string"
            ? env.from.replace(/[^A-Za-z0-9 _.-]/g, "").replace(/^\s+|\s+$/g, "").slice(0, 40) : "";
        return { from: from, at: typeof env.at === "string" ? env.at.slice(0, 40) : "",
                 code: env.code, parsed: parsed, id: crc32(env.code) };
    }
    function inboxSeen(id) {
        try { return store().getItem("apl.inboxSeen") === id; } catch (e) { return false; }
    }
    function inboxDecide(id) {
        try { store().setItem("apl.inboxSeen", id); } catch (e) {}
        if (APL.sys && APL.sys.exec)
            APL.sys.exec("rm -f " + INBOX_FILE).then(null, function () {});
    }
    function checkInbox(manual) {
        if (inboxBusy) return;
        if (!inboxAvailable()) {
            if (manual && APL.toast)
                APL.toast(t("On this screen there is no local-network inbox (it needs Samsung with Vetro). Use the code or its QR parts from Aurora Setup instead."), true);
            return;
        }
        if (!manual && (inboxShowing || (global.document && global.document.hidden) ||
                        (APL.alert && APL.alert.isOpen && APL.alert.isOpen()) ||
                        (APL.screensaver && APL.screensaver.isActive && APL.screensaver.isActive()))) return;
        inboxBusy = true;
        APL.sys.exec("head -c 262144 " + INBOX_FILE + " 2>/dev/null").then(function (r) {
            inboxBusy = false; inboxFails = 0;
            var text = String((r && r.output) || "").replace(/^\s+|\s+$/g, "");
            if (!text) {
                if (manual && APL.toast) APL.toast(t("No package waiting from the local network. In Aurora Setup, choose this TV and send the package; it appears here for your confirmation."));
                return;
            }
            var box = parseInbox(text);
            if (!box) {
                /* A damaged or foreign file must not nag every poll. */
                inboxDecide("damaged-" + crc32(text.slice(0, 4096)));
                if (manual && APL.toast) APL.toast(t("What arrived on the local network was not a configuration package. Nothing was changed."), true);
                return;
            }
            if (inboxSeen(box.id)) { inboxDecide(box.id); return; }
            var s = summarize(box.parsed);
            var when = s.at ? new Date(s.at) : null;
            s.when = when && !isNaN(when.getTime()) ? when.toLocaleString(APL.locale || undefined) : (s.at || "?");
            var lines = [t("Sent by {from} on the local network. Nothing was applied yet: check the summary and choose.", { from: box.from || "Aurora Setup" })]
                .concat(packageLines(s));
            inboxShowing = true;
            if (!APL.alert) { inboxShowing = false; return; }
            APL.alert({ title: t("Package Received — Apply or Refuse?"), message: lines.join("\n"), focus: 0,
                buttons: [{ label: t("Refuse"), run: function () {
                                inboxShowing = false; inboxDecide(box.id);
                                if (APL.toast) APL.toast(t("Package refused. Nothing was changed."));
                            } },
                          { label: t("Apply"), destructive: true, run: function () {
                                inboxShowing = false; inboxDecide(box.id);
                                applyPackageFlow(box.parsed);
                            } }] });
        }, function () {
            inboxBusy = false; inboxFails++;
            if (manual && APL.toast) APL.toast(t("Vetro is not responding (open Vetro once on the screen)"));
        });
    }
    /* Poll while the launcher is in front: cheap (one cat), and the alert
       only ever appears here, in front of the person with the remote.
       The cadence is a chain, not a fixed interval, so it can back off
       where polling cannot help: hidden behind an app it waits a minute
       (coming back to the front checks at once, below), and a Vetro that
       keeps failing is asked 20 s, 40 s, 80 s… up to five minutes apart
       instead of being poked every twenty seconds all evening. In front
       with Vetro answering — the case a package is being sent in — it
       stays at twenty seconds, empty inbox or not: promptness there is
       the feature. An alert or the screen saver in front also keeps the
       twenty seconds, so the package is offered soon after they close. */
    function inboxPoll() {
        inboxTimer = 0;
        var hidden = !!(global.document && global.document.hidden);
        if (!hidden) checkInbox(false);
        var delay = hidden ? 60000
            : inboxFails < 2 ? 20000
            : Math.min(20000 * Math.pow(2, inboxFails - 1), 300000);
        inboxTimer = global.setTimeout(inboxPoll, delay);
    }
    if (global.setTimeout) {
        inboxTimer = global.setTimeout(inboxPoll, 8000);
        if (global.document && global.document.addEventListener)
            global.document.addEventListener("visibilitychange", function () {
                if (global.document.hidden || !inboxTimer) return;
                global.clearTimeout(inboxTimer);
                inboxTimer = global.setTimeout(inboxPoll, 1000);   // back in front: a waiting package shows now
            });
    }
    function tryRestore() {
        var text = String(fieldEl.value || "");
        if (text.replace(/\s+/g, "")) pasted.push(text);
        var r = decode(pasted.join("\n"));
        if (!r.ok) {
            if (r.error === "parts-missing") {
                fieldEl.value = "";
                noteEl.textContent = t("Parts received: {have} of {total}. Still missing: {list}. Paste the next part.", { have: r.have, total: r.total, list: r.missing.join(", ") });
                nav.focus(0); fieldEl.focus();
            } else {
                pasted = [];
                noteEl.textContent = errorText(r);
                nav.focus(0);
            }
            return;
        }
        pasted = [];
        var s = summarize(r);
        var when = s.at ? new Date(s.at) : null;
        s.when = when && !isNaN(when.getTime()) ? when.toLocaleString(APL.locale || undefined) : (s.at || "?");
        if (s.kind === "package") {
            var doPackage = function () { applyPackageFlow(r); };
            if (APL.alert) {
                APL.alert({ title: t("Apply This Package?"), message: packageLines(s).join("\n"), focus: 0,
                    buttons: [{ label: t("Cancel") },
                              { label: t("Apply"), destructive: true, run: doPackage }] });
            } else doPackage();
            return;
        }
        var lines = [
            t("Made on {date} by launcher {app}.", { date: s.when, app: s.app || "?" }),
            t("Items: {n} · Profiles: {p} · YouTube channels: {c}", { n: s.items, p: s.profiles, c: s.channels }),
            s.includesKeys ? t("Includes API keys (the AniList token is never in a code).") : t("No API keys, no accounts."),
            t("This replaces the settings and profiles on this screen. Accounts stay connected here; on another screen, reconnect them after.")
        ];
        if (s.icons) lines.push(t("App icons: {n} (inside Aurora only, not on the Samsung home screen).", { n: s.icons }));
        if (s.ignored) lines.push(t("{n} unknown settings in the code will be ignored.", { n: s.ignored }));
        var doApply = function () {
            apply(r);
            close();
            if (APL.toast) APL.toast(t("Settings restored. Restarting the launcher…"), true);
            global.setTimeout(function () { if (!isOpen) global.location.reload(); }, 900);
        };
        if (APL.alert) {
            APL.alert({ title: t("Restore This Backup?"), message: lines.join("\n"), focus: 0,
                buttons: [{ label: t("Cancel") },
                          { label: t("Restore"), destructive: true, run: doApply }] });
        } else doApply();
    }
    function pick(i) {
        if (view === "menu") {
            if (i === 0) showExport(false);
            else if (i === 1) showExport(true);
            else if (i === 2) showImport();
            else if (i === 3) { inboxShowing = false; checkInbox(true); }
            else close();
        } else if (view === "export") {
            if (i === 0) { if (fieldEl.select) fieldEl.select(); fieldEl.focus(); return; }
            var labels = [];
            if (partAt > 0) labels.push("prev");
            if (partAt < codeParts.length - 1) labels.push("next");
            labels.push("back");
            var act = labels[i - 1];
            if (act === "prev") { partAt--; drawPart(); }
            else if (act === "next") { partAt++; drawPart(); }
            else showMenu();
        } else if (view === "import") {
            if (i === 0) { fieldEl.focus(); return; }
            if (i === 1) tryRestore();
            else showMenu();
        }
    }
    function close() {
        if (!isOpen) return;
        isOpen = false;
        fieldEl.blur();
        root.classList.remove("is-open");
        APL.popNav(nav);
    }
    function open() {
        if (isOpen) return;
        if (!root) build();
        isOpen = true;
        root.classList.add("is-open");
        APL.pushNav(nav);
        showMenu();
    }

    APL.backup = { open: open, encode: encode, encodePackage: encodePackage,
                   decode: decode, collect: collect, apply: apply,
                   applyPackage: applyPackage, parts: parts, summarize: summarize,
                   checkInbox: checkInbox, inboxAvailable: inboxAvailable,
                   _test: { lzCompress: lzCompress, lzDecompress: lzDecompress,
                            utf8Encode: utf8Encode, utf8Decode: utf8Decode, crc32: crc32,
                            parseInbox: parseInbox, INBOX_FILE: INBOX_FILE } };
})(window);
