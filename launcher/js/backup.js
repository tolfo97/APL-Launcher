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
   account tokens (Trakt, Spotify, Home Assistant, the remote
   token, the AniList token inside apl.keys), passwords and every
   cache. Accounts are reconnected by hand after a restore.

   Format v1: JSON { v:1, app:"x.y.z", at:ISO, data:{key:value} }
   -> a small LZ77 of our own (no library) -> base64url, wrapped
   as "AURB1.<payload>.<crc32 of the payload, 8 hex digits>".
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
                      servicesCut: 1, gameWanted: 1, recentApps: 1 };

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
    /* A copy of a preferences object without the transient keys; with
       `known`, also without keys this version does not know (counted). */
    function cleanPrefs(value, known, counter) {
        var out = {};
        if (!value || typeof value !== "object") return out;
        Object.keys(value).forEach(function (k) {
            if (TRANSIENT[k]) return;
            if (known && !known[k]) { if (counter) counter.ignored++; return; }
            out[k] = value[k];
        });
        return out;
    }
    /* The API keys, minus the AniList token: that one is an account token,
       not a key, and account tokens never travel. */
    function cleanApiKeys(value) {
        var out = {};
        if (!value || typeof value !== "object") return out;
        Object.keys(value).forEach(function (k) { if (k !== "anilist") out[k] = value[k]; });
        return out;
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
        if (body.v > 1) return fail("version", { v: body.v });
        if (body.app && cmpVersion(body.app, currentVersion()) > 0) {
            return fail("app-newer", { app: body.app, current: currentVersion() });
        }
        return { ok: true, v: body.v, app: body.app || "", at: body.at || "", data: body.data };
    }
    /* What the confirmation shows before anything is applied. */
    function summarize(parsed) {
        var data = (parsed && parsed.data) || {}, counter = { ignored: 0 }, known = knownPrefKeys();
        var profiles = 0, channels = 0, items = 0;
        Object.keys(data).forEach(function (k) {
            if (!isWhitelisted(k, true)) { counter.ignored++; return; }
            items++;
            if (k.indexOf(PROFILE_PREFIX) === 0) profiles++;
            if (isPrefsKey(k)) cleanPrefs(data[k], known, counter);
        });
        var prefs = data["apl.prefs"];
        if (prefs && prefs.ytChannels && prefs.ytChannels.length) channels = prefs.ytChannels.length;
        var list = data["apl.profiles"] && data["apl.profiles"].list;
        return { at: parsed.at || "", app: parsed.app || "", items: items,
                 profiles: list && list.length ? list.length : profiles,
                 channels: channels, includesKeys: !!data[API_KEYS],
                 ignored: counter.ignored };
    }
    /* apply(parsed) -> { applied:[keys], ignored:n, removed:[profile keys] }.
       Only whitelisted keys land; inside preferences only keys this version
       knows, minus the transient ones. Old per-profile preferences that are
       not in the backup are removed, so a restore is the whole household.
       API keys merge (the AniList token here is kept: it never travels). */
    function apply(parsed) {
        var data = (parsed && parsed.data) || {}, known = knownPrefKeys();
        var counter = { ignored: 0 }, applied = [], removed = [], ls = store(), k, i;
        Object.keys(data).forEach(function (key) {
            if (!isWhitelisted(key, true)) { counter.ignored++; return; }
            var v = data[key];
            if (isPrefsKey(key)) v = cleanPrefs(v, known, counter);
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
        noteEl.textContent = t("Nothing leaves the TV by itself: the code only exists here until you take it away. Accounts (Trakt, Spotify, Home Assistant) never go in the code; reconnect them after a restore.");
        qrBox.style.display = "none"; fieldEl.style.display = "none";
        setRows([
            row(t("Create a Backup Code"), t("Settings and profiles, no keys, no accounts.")),
            row(t("Create a Code with API Keys"), t("Keep it like a password. The AniList token stays out.")),
            row(t("Restore from a Code"), t("Paste a code, or its QR parts one by one.")),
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
        titleEl.textContent = t("Restore from a Code");
        noteEl.textContent = t("Paste the whole code, or one QR part at a time. Nothing changes until you confirm.");
        qrBox.style.display = "none";
        fieldEl.style.display = "";
        fieldEl.readOnly = false;
        fieldEl.value = "";
        fieldEl.placeholder = t("Paste the backup code");
        setRows([fieldEl, row(t("Restore")), row(t("Back"))], 0);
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
        var lines = [
            t("Made on {date} by launcher {app}.", { date: when && !isNaN(when.getTime()) ? when.toLocaleString(APL.locale || undefined) : (s.at || "?"), app: s.app || "?" }),
            t("Items: {n} · Profiles: {p} · YouTube channels: {c}", { n: s.items, p: s.profiles, c: s.channels }),
            s.includesKeys ? t("Includes API keys (the AniList token is never in a code).") : t("No API keys, no accounts."),
            t("This replaces the settings and profiles on this screen. Accounts stay connected here; on another screen, reconnect them after.")
        ];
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

    APL.backup = { open: open, encode: encode, decode: decode, collect: collect,
                   apply: apply, parts: parts, summarize: summarize,
                   _test: { lzCompress: lzCompress, lzDecompress: lzDecompress,
                            utf8Encode: utf8Encode, utf8Decode: utf8Decode, crc32: crc32 } };
})(window);
