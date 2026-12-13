using System;
using System.Collections.Generic;
using System.Globalization;
using System.Linq;
using System.Text;
using System.Text.RegularExpressions;

namespace APL.Setup
{
    /// <summary>
    /// The configuration package (1.99.63, Fase 1 of the clean-up): one AURB1 code,
    /// three doors. This Setup builds it from setup-settings.json (data is the same
    /// map the TV backup uses, partial: only what was edited here), the TV applies
    /// it in Ajustes › Sistema › Backup dos Ajustes › Restaurar ou aplicar um
    /// código, and this Setup also reads a code made on the TV (backup v1 or
    /// package v2) back in for editing. No network discovery yet: that is Fase 2.
    ///
    /// Format v2, same wrapping as the v1 backup (launcher/js/backup.js):
    ///   { "v":2, "kind":"package", "app":"1.99.63", "at":ISO,
    ///     "data":     { "apl.prefs": {…}, "apl.profiles": {…}, "apl.prefs.p1": {…},
    ///                   "apl.keys": {…} }        keys only in the warned variant
    ///     "native":   { "tint": 15, … }           fine picture/sound
    ///     "requests": { "haUrl": "…", "artworkSearchAt": "…",
    ///                   "remoteRules": [ { "code": 560, "appId": "…" } ],
    ///                   "giveHomeBack": true }
    ///     "secrets":  { "haToken": "…" } }        only in the warned variant
    ///   -> LZ77 (the TV's own, token for token) -> base64url
    ///   -> "AURB1.&lt;payload&gt;.&lt;crc32 of the payload, 8 hex digits&gt;",
    ///   cut in parts of at most 360 characters for QR codes, as the backup is.
    ///
    /// Secrets: API keys and the Home Assistant token travel only in the warned
    /// variant ("keep it like a password"). The AniList token never travels: it
    /// is an account token, like Trakt's and Spotify's, which never travel
    /// either. Nothing here is logged; a summary names keys, never values.
    /// Everything read from a code is whitelist-checked before it touches the
    /// state, the same lists backup.js enforces on the TV.
    /// </summary>
    internal static class AurPackage
    {
        internal sealed class Decoded
        {
            public bool Ok;
            public string Error = "";       // empty, format, crc, corrupt, version, app-newer, parts, parts-missing, parts-conflict
            public int[] Missing;
            public int Have, Total;
            public int V;
            public string Kind = "";        // "backup" (v1) or "package" (v2)
            public string App = "", At = "";
            public Dictionary<string, object> Data = new Dictionary<string, object>();
            public Dictionary<string, object> Native = new Dictionary<string, object>();
            public Dictionary<string, object> Requests = new Dictionary<string, object>();
            public Dictionary<string, object> Secrets = new Dictionary<string, object>();
            public int Ignored;
        }

        internal sealed class Summary
        {
            public string Kind = "", App = "", At = "", City = "", HaUrl = "";
            public int Settings, Profiles, Channels, Icons, Native, RemoteRules, Ignored;
            public List<string> Keys = new List<string>();
            public List<string> ProfileNames = new List<string>();
            public bool HaToken, Artwork, GiveHomeBack, ImmichKey;
            public string ImmichUrl = "";
            public bool Warned { get { return Keys.Count > 0 || HaToken || ImmichKey; } }
        }

        // What this Setup edits, and therefore all it ever sends or takes in.
        // The TV accepts any preference it knows in a package; the Setup is
        // stricter on purpose, so a code from elsewhere cannot smuggle a
        // setting past the editors into the next package.
        private static readonly string[] GlobalPrefs =
            { "weather", "weatherPlace", "watchRegion", "shelfArt", "shelfWall",
              "ytChannels", "ytMine", "autoArt", "homeReturn", "appIcons" };
        private static readonly string[] ProfilePrefs =
            { "aerialHidden", "saverShuffleAerial", "saverShuffleArt",
              "saverShufflePhotos", "saverPhotoUrl", "saverPhotoSecs" };
        /// <summary>API keys that may travel in the warned variant. "anilist" is
        /// absent on purpose (account token). Same list as backup.js KEY_NAMES.</summary>
        internal static readonly string[] KeyNames =
            { "tmdb", "youtube", "fanart", "trakt", "traktsecret",
              "football", "spotify", "omdb", "opensubtitles" };

        // ---------- building ----------

        /// <summary>Builds the code from the saved state. With secrets, the API keys
        /// saved on this PC (keys.local.js, cleaned and shape-checked as on the
        /// Install page) and the Home Assistant token ride along; without, neither
        /// does. The summary is what the screen shows beside the code.</summary>
        internal static string Encode(SetupState state, bool withSecrets, out Summary summary)
        {
            int ignored = 0;
            var data = CleanData(state.Data, ref ignored);
            if (withSecrets)
            {
                var saved = Saved.Keys();
                var keys = new Dictionary<string, object>();
                foreach (string name in KeyNames)
                {
                    string k = KeyClean.Clean(name, saved.Get(name));
                    if (k.Length > 0 && KeyClean.FormatOk(name, k)) keys[name] = k;
                }
                if (keys.Count > 0) data["apl.keys"] = keys;
            }
            var body = new Dictionary<string, object>
            {
                { "v", 2.0 }, { "kind", "package" }, { "app", BuildInfo.Version },
                { "at", DateTime.UtcNow.ToString("yyyy-MM-dd'T'HH:mm:ss'Z'", CultureInfo.InvariantCulture) },
                { "data", data },
                { "native", CleanNative(state.Native, ref ignored) },
                { "requests", CleanRequests(state.Requests, ref ignored) }
            };
            if (withSecrets)
            {
                var secrets = new Dictionary<string, object>();
                string token = SetupState.HaToken();
                if (token != null && SetupValidate.HaTokenShape(token)) secrets["haToken"] = token;
                string immich = SetupState.ImmichKey();
                if (immich != null && SetupValidate.ImmichKeyShape(immich)) secrets["immichKey"] = immich;
                if (secrets.Count > 0) body["secrets"] = secrets;
            }
            string payload = B64Encode(LzCompress(Encoding.UTF8.GetBytes(WriteCompact(body))));
            string code = "AURB1." + payload + "." + Crc32(payload);
            summary = Summarize(Decode(code));
            Log.Info("configuration package built (" + (withSecrets ? "warned variant, " : "no secrets, ") +
                     summary.Settings + " settings, " + summary.Keys.Count + " keys, " +
                     code.Length + " characters)");   // counts only, never a value
            return code;
        }

        /// <summary>The launcher's local-network inbox on a Samsung TV (backup.js
        /// INBOX_FILE). Aurora Setup drops one envelope there through Vetro /exec;
        /// the launcher polls it and asks on the TV before applying anything.</summary>
        internal const string InboxFile = "/opt/usr/home/owner/share/aurora-package-inbox.json";

        /// <summary>Envelope { v, from, at, code } as JSON text. The code inside is
        /// the same AURB1 package (secrets only in its warned variant); the sender
        /// name is display text the TV cleans and caps.</summary>
        internal static string InboxEnvelope(string code, string from)
        {
            var env = new Dictionary<string, object>
            {
                { "v", 1.0 },
                { "from", Regex.Replace(from ?? "Aurora Setup", "[^A-Za-z0-9 _.-]", "").Trim() },
                { "at", DateTime.UtcNow.ToString("yyyy-MM-dd'T'HH:mm:ss'Z'", CultureInfo.InvariantCulture) },
                { "code", code ?? "" }
            };
            return WriteCompact(env);
        }

        /// <summary>Shell commands that write the envelope into the inbox atomically
        /// (base64 chunks appended, decoded, renamed over the inbox): the launcher
        /// never reads a half-written package. No secret is logged by the caller;
        /// the commands themselves carry the code, so they are never written down.</summary>
        internal static List<string> InboxCommands(string code, string from)
        {
            string b64 = Convert.ToBase64String(Encoding.UTF8.GetBytes(InboxEnvelope(code, from)));
            var cmds = new List<string>();
            string tmp = InboxFile + ".b64";
            for (int i = 0; i < b64.Length; i += 4000)
            {
                string chunk = b64.Substring(i, Math.Min(4000, b64.Length - i));
                cmds.Add("printf %s '" + chunk + "' " + (i == 0 ? ">" : ">>") + " " + tmp);
            }
            cmds.Add("base64 -d " + tmp + " > " + InboxFile + ".tmp && mv " + InboxFile + ".tmp " + InboxFile +
                     " && rm -f " + tmp + " && echo aurora-inbox-ok");
            return cmds;
        }

        /// <summary>Parts of at most 360 characters, as the TV backup cuts them.</summary>
        internal static List<string> Parts(string code)
        {
            var chunks = new List<string>();
            for (int i = 0; i < code.Length; i += 360)
                chunks.Add(code.Substring(i, Math.Min(360, code.Length - i)));
            if (chunks.Count == 0) chunks.Add("");
            var parts = new List<string>();
            for (int i = 0; i < chunks.Count; i++)
                parts.Add("AURB1 " + (i + 1) + "/" + chunks.Count + " " + chunks[i]);
            return parts;
        }

        // ---------- reading ----------

        internal static Decoded Decode(string text)
        {
            var fail = new Func<string, Decoded>(e => new Decoded { Ok = false, Error = e });
            string raw = text ?? "";
            if (Regex.Replace(raw, @"\s+", "").Length == 0) return fail("empty");
            string code = null;
            var found = Regex.Matches(raw, @"AURB1\s+(\d+)\s*/\s*(\d+)\s+([A-Za-z0-9_.\-]+)");
            if (found.Count > 0)
            {
                var byIndex = new Dictionary<int, string>();
                int total = 0;
                foreach (Match m in found)
                {
                    int idx = int.Parse(m.Groups[1].Value, CultureInfo.InvariantCulture);
                    int n = int.Parse(m.Groups[2].Value, CultureInfo.InvariantCulture);
                    if (total == 0) total = n;
                    if (n != total || idx < 1 || idx > total) return fail("parts");
                    string there;
                    if (byIndex.TryGetValue(idx, out there) && there != m.Groups[3].Value)
                        return fail("parts-conflict");
                    byIndex[idx] = m.Groups[3].Value;
                }
                var missing = new List<int>();
                for (int i = 1; i <= total; i++) if (!byIndex.ContainsKey(i)) missing.Add(i);
                if (missing.Count > 0)
                    return new Decoded { Ok = false, Error = "parts-missing",
                                         Missing = missing.ToArray(), Have = total - missing.Count, Total = total };
                var sb = new StringBuilder();
                for (int i = 1; i <= total; i++) sb.Append(byIndex[i]);
                code = sb.ToString();
            }
            else
            {
                var m = Regex.Match(Regex.Replace(raw, @"\s+", ""), @"AURB1\.[A-Za-z0-9_\-]+\.[0-9a-fA-F]{8}");
                if (!m.Success) return fail("format");
                code = m.Value;
            }
            string[] seg = code.Split('.');
            if (seg.Length != 3 || seg[0] != "AURB1" || seg[1].Length == 0) return fail("format");
            if (Crc32(seg[1]) != seg[2].ToLowerInvariant()) return fail("crc");
            byte[] packed = B64Decode(seg[1]);
            byte[] plain = packed == null ? null : LzDecompress(packed);
            if (plain == null) return fail("corrupt");
            object parsed;
            if (!Json.TryParse(Encoding.UTF8.GetString(plain), out parsed)) return fail("corrupt");
            var body = parsed as Dictionary<string, object>;
            var data = body == null ? null : Json.Get(body, "data") as Dictionary<string, object>;
            if (body == null || data == null) return fail("corrupt");
            object vObj = Json.Get(body, "v");
            if (!(vObj is double) || (double)vObj < 1) return fail("corrupt");
            int v = (int)(double)vObj;
            if (v > 2) return fail("version");
            string app = Json.Str(body, "app") ?? "";
            if (app.Length > 0 && CompareVersion(app, BuildInfo.Version) > 0) return fail("app-newer");
            var decoded = new Decoded { Ok = true, V = v, App = app, At = Json.Str(body, "at") ?? "" };
            if (v == 2)
            {
                if (Json.Str(body, "kind") != "package") return fail("corrupt");
                decoded.Kind = "package";
                int ignored = 0;
                decoded.Data = CleanData(data, ref ignored);
                decoded.Native = CleanNative(Json.Get(body, "native") as Dictionary<string, object>, ref ignored);
                decoded.Requests = CleanRequests(Json.Get(body, "requests") as Dictionary<string, object>, ref ignored);
                decoded.Secrets = CleanSecrets(Json.Get(body, "secrets") as Dictionary<string, object>, ref ignored);
                decoded.Ignored = ignored;
            }
            else
            {
                decoded.Kind = "backup";
                decoded.Data = data;   // filtered on import, like the TV filters on restore
            }
            return decoded;
        }

        private static int CompareVersion(string a, string b)
        {
            string[] pa = a.Split('.'), pb = b.Split('.');
            for (int i = 0; i < Math.Max(pa.Length, pb.Length); i++)
            {
                int x, y;
                int.TryParse(i < pa.Length ? pa[i] : "0", out x);
                int.TryParse(i < pb.Length ? pb[i] : "0", out y);
                if (x != y) return x < y ? -1 : 1;
            }
            return 0;
        }

        internal static Summary Summarize(Decoded d)
        {
            var s = new Summary { Kind = d.Kind, App = d.App, At = d.At, Ignored = d.Ignored };
            foreach (var kv in d.Data)
            {
                var bucket = kv.Value as Dictionary<string, object>;
                if (bucket == null) continue;
                if (kv.Key == "apl.prefs" || kv.Key.StartsWith("apl.prefs.", StringComparison.Ordinal))
                    s.Settings += bucket.Count;
            }
            var prefs = Json.Get(d.Data, "apl.prefs") as Dictionary<string, object>;
            s.Channels = Json.List(prefs, "ytChannels").Count;
            var icons = Json.Get(prefs, "appIcons") as Dictionary<string, object>;
            s.Icons = icons == null ? 0 : icons.Count;
            var place = Json.Get(prefs, "weatherPlace") as Dictionary<string, object>;
            s.City = Json.Str(place, "name") ?? "";
            foreach (object item in Json.List(Json.Get(d.Data, "apl.profiles"), "list"))
            {
                s.Profiles++;
                string name = Json.Str(item, "name");
                if (!string.IsNullOrEmpty(name)) s.ProfileNames.Add(name);
            }
            var keys = Json.Get(d.Data, "apl.keys") as Dictionary<string, object>;
            if (keys != null) s.Keys.AddRange(keys.Keys.Where(k => KeyNames.Contains(k)));
            s.Native = d.Native.Count;
            s.HaUrl = Json.Str(d.Requests, "haUrl") ?? "";
            s.RemoteRules = Json.List(d.Requests, "remoteRules").Count;
            s.Artwork = Json.Get(d.Requests, "artworkSearchAt") != null;
            s.GiveHomeBack = Json.Bool(d.Requests, "giveHomeBack");
            s.HaToken = Json.Get(d.Secrets, "haToken") is string;
            s.ImmichKey = Json.Get(d.Secrets, "immichKey") is string;
            s.ImmichUrl = Json.Str(d.Requests, "immichUrl") ?? "";
            return s;
        }

        // ---------- importing a code for editing ----------

        /// <summary>Merges a decoded code into the state, whitelist first: only what
        /// this Setup edits is taken in, the rest is counted as ignored (a TV backup
        /// carries the whole household; layout, hidden apps and the preferences
        /// with no editor here stay on the TV and are not smuggled into the next
        /// package). API keys and the Home Assistant token come back separately,
        /// for the caller to store where they belong; the AniList token, if a
        /// foreign code carries one, is dropped. Returns the ignored count.</summary>
        internal static int ImportInto(SetupState state, Decoded d,
                                       out Dictionary<string, string> keys, out string haToken,
                                       out string immichKey)
        {
            keys = new Dictionary<string, string>();
            haToken = null;
            immichKey = null;
            int ignored = d.Ignored;
            var data = d.Kind == "package" ? d.Data : CleanData(d.Data, ref ignored);
            foreach (var kv in data)
            {
                if (kv.Key == "apl.keys")
                {
                    var map = kv.Value as Dictionary<string, object>;
                    if (map != null)
                        foreach (var k in map)
                            if (k.Value is string) keys[k.Key] = (string)k.Value;
                    continue;
                }
                if (kv.Key == "apl.profiles")
                {
                    var holder = kv.Value as Dictionary<string, object>;
                    var list = new List<SetupState.Profile>();
                    foreach (object item in Json.List(holder, "list"))
                        list.Add(new SetupState.Profile
                        {
                            Id = Json.Str(item, "id") ?? "", Name = Json.Str(item, "name") ?? "",
                            Color = Json.Str(item, "color") ?? "#0a84ff",
                            Avatar = Json.Str(item, "avatar") ?? "", Kid = Json.Int(item, "kid")
                        });
                    string current = Json.Str(holder, "current") ?? (list.Count > 0 ? list[0].Id : "p1");
                    if (list.Count > 0 && SetupValidate.Profiles(list, current) == null)
                        state.SetProfiles(list, current);
                    else ignored++;
                    continue;
                }
                var bucket = kv.Value as Dictionary<string, object>;
                if (bucket == null) { ignored++; continue; }
                Dictionary<string, object> into;
                if (kv.Key == "apl.prefs") into = state.Prefs;
                else if (kv.Key.StartsWith("apl.prefs.", StringComparison.Ordinal))
                    into = state.ProfilePrefs(kv.Key.Substring("apl.prefs.".Length));
                else { ignored++; continue; }
                foreach (var pref in bucket) into[pref.Key] = pref.Value;
            }
            foreach (var kv in d.Native) state.Native[kv.Key] = kv.Value;
            foreach (var kv in d.Requests) state.Requests[kv.Key] = kv.Value;
            object token = Json.Get(d.Secrets, "haToken");
            if (token is string && SetupValidate.HaTokenShape((string)token)) haToken = (string)token;
            object ikey = Json.Get(d.Secrets, "immichKey");
            if (ikey is string && SetupValidate.ImmichKeyShape((string)ikey)) immichKey = (string)ikey;
            Log.Info("configuration code imported (" + d.Kind + ", " + keys.Count +
                     " keys, " + ignored + " ignored)");   // counts only
            return ignored;
        }

        // ---------- whitelists (the same lists backup.js enforces) ----------

        private static Dictionary<string, object> CleanData(Dictionary<string, object> data, ref int ignored)
        {
            var outMap = new Dictionary<string, object>();
            if (data == null) return outMap;
            foreach (var kv in data)
            {
                if (kv.Key == "apl.prefs")
                {
                    var bucket = CleanPrefs(kv.Value as Dictionary<string, object>, GlobalPrefs, ref ignored);
                    if (bucket.Count > 0) outMap[kv.Key] = bucket;
                }
                else if (kv.Key.StartsWith("apl.prefs.", StringComparison.Ordinal) &&
                         Regex.IsMatch(kv.Key.Substring("apl.prefs.".Length), "^p[0-9]+$"))
                {
                    var bucket = CleanPrefs(kv.Value as Dictionary<string, object>, ProfilePrefs, ref ignored);
                    if (bucket.Count > 0) outMap[kv.Key] = bucket;
                }
                else if (kv.Key == "apl.profiles")
                {
                    var profiles = CleanProfiles(kv.Value as Dictionary<string, object>, ref ignored);
                    if (profiles != null) outMap[kv.Key] = profiles;
                    else ignored++;
                }
                else if (kv.Key == "apl.keys")
                {
                    var keys = CleanKeys(kv.Value as Dictionary<string, object>, ref ignored);
                    if (keys.Count > 0) outMap[kv.Key] = keys;
                }
                else ignored++;
            }
            return outMap;
        }

        private static Dictionary<string, object> CleanPrefs(
            Dictionary<string, object> bucket, string[] allowed, ref int ignored)
        {
            var outMap = new Dictionary<string, object>();
            if (bucket == null) return outMap;
            foreach (var kv in bucket)
            {
                if (!allowed.Contains(kv.Key)) { ignored++; continue; }
                object v = CleanPrefValue(kv.Key, kv.Value, ref ignored);
                if (v == null && kv.Value != null) { ignored++; continue; }
                if (v != null) outMap[kv.Key] = v;
            }
            return outMap;
        }

        /// <summary>One preference value in the shape its editor makes; null drops it.</summary>
        private static object CleanPrefValue(string key, object value, ref int ignored)
        {
            switch (key)
            {
                case "weather":
                case "ytMine":
                case "autoArt":
                case "homeReturn":
                case "saverShuffleAerial":
                case "saverShuffleArt":
                case "saverShufflePhotos":
                    return value is bool ? value : null;
                case "weatherPlace":
                {
                    var p = value as Dictionary<string, object>;
                    if (p == null) return null;
                    string name = Json.Str(p, "name"), region = Json.Str(p, "region") ?? "",
                           cc = Json.Str(p, "cc");
                    object lat = Json.Get(p, "lat"), lon = Json.Get(p, "lon");
                    if (name == null || !(lat is double) || !(lon is double)) return null;
                    if (SetupValidate.WeatherPlace(name, region, cc, (double)lat, (double)lon) != null) return null;
                    return new Dictionary<string, object>
                        { { "name", name }, { "region", region }, { "cc", cc }, { "lat", lat }, { "lon", lon } };
                }
                case "watchRegion":
                    return value is string && SetupValidate.Regions.Contains((string)value) ? value : null;
                case "shelfArt":
                    return value is string && SetupValidate.ShelfArt.Contains((string)value) ? value : null;
                case "shelfWall":
                    // A USB picture (user:…) or an extra backdrop already chosen on
                    // the TV is preserved, never invented; anything else must be a
                    // known id shape.
                    return value is string && Regex.IsMatch((string)value, "^(aerial|pic:[A-Za-z0-9_-]+|grad:[A-Za-z0-9_-]+|user:[^\\s'\"<>]+)$")
                        ? value : null;
                case "ytChannels":
                {
                    var list = value as List<object>;
                    if (list == null) return null;
                    string error;
                    var channels = SetupValidate.Channels(
                        string.Join("\n", list.OfType<string>()), out error);
                    return error == null ? channels.Cast<object>().ToList() : null;
                }
                case "aerialHidden":
                {
                    var list = value as List<object>;
                    if (list == null) return null;
                    var known = new HashSet<string>(SetupValidate.AerialThemes.Concat(SetupValidate.AerialPlaces));
                    return list.OfType<string>().Where(known.Contains).Cast<object>().ToList();
                }
                case "saverPhotoUrl":
                    return value is string && SetupValidate.AlbumUrl((string)value) ? value : null;
                case "appIcons":
                    return CleanAppIcons(value, ref ignored);
                case "saverPhotoSecs":
                    return value is double && SetupValidate.PhotoSecs.Contains((int)(double)value) &&
                           (double)value == (int)(double)value ? value : null;
                default:
                    return null;
            }
        }

        /// <summary>Change Icon (1.99.65): { appId: tile } where tile is one of
        /// the launcher's own catalogue pictures or an https image address.
        /// The same shape rules backup.js enforces on the TV (which also
        /// checks a local tile against the catalogue it has): at most 64
        /// icons, app ids of at most 80 characters, addresses of at most 512,
        /// https only, no credential in the address. An empty map is a real
        /// value: it clears every chosen icon on the TV. Icons change the
        /// tile inside Aurora only, never the Samsung home screen.</summary>
        private static Dictionary<string, object> CleanAppIcons(object value, ref int ignored)
        {
            var map = value as Dictionary<string, object>;
            if (map == null) return null;
            var outMap = new Dictionary<string, object>();
            foreach (var kv in map)
            {
                string tile = kv.Value as string;
                if (outMap.Count >= 64 || !Regex.IsMatch(kv.Key, "^[A-Za-z0-9_.-]{1,80}$") ||
                    tile == null || !IconValueOk(tile))
                { ignored++; continue; }
                outMap[kv.Key] = tile;
            }
            return outMap;
        }

        private static bool IconValueOk(string value)
        {
            if (Regex.IsMatch(value, "^images/(apps/[a-z0-9][a-z0-9-]*-tile\\.png|tile-[a-z0-9][a-z0-9-]*\\.png)$"))
                return true;
            if (value.Length > 512) return false;
            var m = Regex.Match(value,
                "^https://([A-Za-z0-9](?:[A-Za-z0-9.-]*[A-Za-z0-9])?)(?::[0-9]{1,5})?(/[^\\s'\"<>\\\\]*)?$");
            return m.Success && m.Groups[1].Value.Contains(".") &&
                   !m.Groups[1].Value.Contains("..");
        }

        private static Dictionary<string, object> CleanProfiles(Dictionary<string, object> holder, ref int ignored)
        {
            if (holder == null) return null;
            var list = new List<SetupState.Profile>();
            foreach (object item in Json.List(holder, "list"))
            {
                var p = new SetupState.Profile
                {
                    Id = Json.Str(item, "id") ?? "", Name = (Json.Str(item, "name") ?? "").Trim(),
                    Color = Json.Str(item, "color") ?? "", Avatar = Json.Str(item, "avatar") ?? "",
                    Kid = Json.Int(item, "kid")
                };
                if (p.Avatar.Length > 0 &&
                    !(Regex.IsMatch(p.Avatar, "^[A-Za-z0-9_.\\/-]{1,80}$") && !p.Avatar.Contains("..")))
                { p.Avatar = ""; ignored++; }
                list.Add(p);
            }
            string current = Json.Str(holder, "current");
            if (current == null || !list.Any(p => p.Id == current))
                current = list.Count > 0 ? list[0].Id : "p1";
            if (SetupValidate.Profiles(list, current) != null) return null;
            var items = new List<object>();
            foreach (var p in list)
            {
                var d = new Dictionary<string, object>
                    { { "id", p.Id }, { "name", p.Name }, { "color", p.Color } };
                if (p.Avatar.Length > 0) d["avatar"] = p.Avatar;
                if (p.Kid != 0) d["kid"] = (double)p.Kid;
                items.Add(d);
            }
            return new Dictionary<string, object> { { "current", current }, { "list", items } };
        }

        private static Dictionary<string, object> CleanKeys(Dictionary<string, object> map, ref int ignored)
        {
            var outMap = new Dictionary<string, object>();
            if (map == null) return outMap;
            foreach (var kv in map)
            {
                if (!KeyNames.Contains(kv.Key) || !(kv.Value is string)) { ignored++; continue; }
                string k = KeyClean.Clean(kv.Key, (string)kv.Value);
                if (k.Length > 0 && KeyClean.FormatOk(kv.Key, k)) outMap[kv.Key] = k;
                else if (((string)kv.Value).Length > 0) ignored++;
            }
            return outMap;
        }

        private static Dictionary<string, object> CleanNative(Dictionary<string, object> map, ref int ignored)
        {
            var outMap = new Dictionary<string, object>();
            if (map == null) return outMap;
            foreach (var kv in map)
            {
                var def = SetupValidate.NativeDefs.FirstOrDefault(d => d.Id == kv.Key);
                if (def == null || !(kv.Value is double) || (double)kv.Value != Math.Floor((double)kv.Value) ||
                    SetupValidate.NativeValue(def, (int)(double)kv.Value) != null)
                { ignored++; continue; }
                outMap[kv.Key] = kv.Value;
            }
            return outMap;
        }

        private static Dictionary<string, object> CleanRequests(Dictionary<string, object> map, ref int ignored)
        {
            var outMap = new Dictionary<string, object>();
            if (map == null) return outMap;
            foreach (var kv in map)
            {
                switch (kv.Key)
                {
                    case "haUrl":
                    {
                        string error;
                        string url = SetupValidate.HaUrl(kv.Value as string, out error);
                        // No credentials in the address: a password there would
                        // ride the code in plain sight.
                        if (error == null && url.Length > 0 && !url.Contains("@")) outMap[kv.Key] = url;
                        else if (kv.Value is string && ((string)kv.Value).Length > 0) ignored++;
                        break;
                    }
                    case "immichUrl":
                    {
                        string error;
                        string url = SetupValidate.HaUrl(kv.Value as string, out error);
                        if (error == null && url.Length > 0 && !url.Contains("@")) outMap[kv.Key] = url;
                        else if (kv.Value is string && ((string)kv.Value).Length > 0) ignored++;
                        break;
                    }
                    case "immichAlbum":
                        if (kv.Value is string && Regex.IsMatch((string)kv.Value, "^[A-Za-z0-9-]{0,64}$"))
                            outMap[kv.Key] = kv.Value;
                        else ignored++;
                        break;
                    case "artworkSearchAt":
                        if (kv.Value is string && ((string)kv.Value).Length > 0)
                            outMap[kv.Key] = ((string)kv.Value).Substring(0, Math.Min(40, ((string)kv.Value).Length));
                        else if (kv.Value is bool && (bool)kv.Value) outMap[kv.Key] = "yes";
                        else ignored++;
                        break;
                    case "remoteRules":
                    {
                        var rules = new List<object>();
                        var list = kv.Value as List<object>;
                        if (list != null)
                            foreach (object item in list.Take(16))
                            {
                                int code = Json.Int(item, "code");
                                string appId = Json.Str(item, "appId") ?? "";
                                if (SetupValidate.RemoteRule(code, appId) == null)
                                    rules.Add(new Dictionary<string, object>
                                        { { "code", (double)code }, { "appId", appId } });
                                else ignored++;
                            }
                        if (list != null && list.Count > 16) ignored += list.Count - 16;
                        if (rules.Count > 0) outMap[kv.Key] = rules;
                        break;
                    }
                    case "giveHomeBack":
                        if (kv.Value is bool && (bool)kv.Value) outMap[kv.Key] = true;
                        else if (kv.Value is bool && !(bool)kv.Value) { /* absent means no */ }
                        else ignored++;
                        break;
                    default:
                        ignored++;
                        break;
                }
            }
            return outMap;
        }

        private static Dictionary<string, object> CleanSecrets(Dictionary<string, object> map, ref int ignored)
        {
            var outMap = new Dictionary<string, object>();
            if (map == null) return outMap;
            foreach (var kv in map)
            {
                if (kv.Key == "haToken" && kv.Value is string && SetupValidate.HaTokenShape((string)kv.Value))
                    outMap[kv.Key] = kv.Value;
                else if (kv.Key == "immichKey" && kv.Value is string && SetupValidate.ImmichKeyShape((string)kv.Value))
                    outMap[kv.Key] = kv.Value;
                else ignored++;
            }
            return outMap;
        }

        // ---------- compact JSON (the reader is Json.cs) ----------

        private static string WriteCompact(object value)
        {
            var sb = new StringBuilder();
            WriteCompact(sb, value);
            return sb.ToString();
        }

        private static void WriteCompact(StringBuilder sb, object value)
        {
            if (value == null) { sb.Append("null"); return; }
            if (value is bool) { sb.Append((bool)value ? "true" : "false"); return; }
            if (value is double)
            {
                double d = (double)value;
                sb.Append(d == Math.Floor(d) && Math.Abs(d) < 1e15
                    ? ((long)d).ToString(CultureInfo.InvariantCulture)
                    : d.ToString("R", CultureInfo.InvariantCulture));
                return;
            }
            if (value is int) { sb.Append(((int)value).ToString(CultureInfo.InvariantCulture)); return; }
            var s = value as string;
            if (s != null) { sb.Append(Json.Quote(s)); return; }
            var map = value as Dictionary<string, object>;
            if (map != null)
            {
                sb.Append("{");
                bool first = true;
                foreach (var kv in map)
                {
                    if (!first) sb.Append(",");
                    first = false;
                    sb.Append(Json.Quote(kv.Key)).Append(":");
                    WriteCompact(sb, kv.Value);
                }
                sb.Append("}");
                return;
            }
            var list = value as List<object>;
            if (list != null)
            {
                sb.Append("[");
                for (int i = 0; i < list.Count; i++)
                {
                    if (i > 0) sb.Append(",");
                    WriteCompact(sb, list[i]);
                }
                sb.Append("]");
                return;
            }
            sb.Append(Json.Quote(value.ToString()));
        }

        // ---------- LZ77, base64url, CRC32: the TV's own, token for token ----------
        // Token stream: 0x00 <len-1> <literal bytes…> | 0x01 <offset-1 hi> <lo> <len-3>.

        private static byte[] LzCompress(byte[] bytes)
        {
            var outBytes = new List<byte>();
            var table = new Dictionary<int, int>();
            int i = 0, litStart = 0, n = bytes.Length;
            Func<int, int> hash = p => ((bytes[p] << 10) ^ (bytes[p + 1] << 5) ^ bytes[p + 2]) & 0x7FFF;
            Action<int> flush = end =>
            {
                while (litStart < end)
                {
                    int run = Math.Min(256, end - litStart);
                    outBytes.Add(0);
                    outBytes.Add((byte)(run - 1));
                    for (int j = 0; j < run; j++) outBytes.Add(bytes[litStart + j]);
                    litStart += run;
                }
            };
            while (i + 2 < n)
            {
                int h = hash(i), cand, bestLen = 0, bestOff = 0;
                bool has = table.TryGetValue(h, out cand);
                table[h] = i;
                if (has && cand < i && i - cand <= 65535)
                {
                    int len = 0, max = Math.Min(258, n - i);
                    while (len < max && bytes[cand + len] == bytes[i + len]) len++;
                    if (len >= (litStart < i ? 7 : 5)) { bestLen = len; bestOff = i - cand; }
                }
                if (bestLen > 0)
                {
                    flush(i);
                    outBytes.Add(1);
                    outBytes.Add((byte)((bestOff - 1) >> 8));
                    outBytes.Add((byte)((bestOff - 1) & 0xFF));
                    outBytes.Add((byte)(bestLen - 3));
                    int tail = i + bestLen - 2;
                    if (tail + 2 < n && tail > i) table[hash(tail)] = tail;
                    i += bestLen;
                    litStart = i;
                }
                else i++;
            }
            flush(n);
            return outBytes.ToArray();
        }

        private static byte[] LzDecompress(byte[] bytes)
        {
            var outBytes = new List<byte>();
            int i = 0;
            const int Max = 2097152;   // 2 MB, as on the TV
            while (i < bytes.Length)
            {
                int tag = bytes[i++];
                if (tag == 0)
                {
                    if (i >= bytes.Length) return null;
                    int run = bytes[i++] + 1;
                    if (i + run > bytes.Length || outBytes.Count + run > Max) return null;
                    for (int j = 0; j < run; j++) outBytes.Add(bytes[i + j]);
                    i += run;
                }
                else if (tag == 1)
                {
                    if (i + 2 >= bytes.Length) return null;
                    int off = ((bytes[i] << 8) | bytes[i + 1]) + 1, len = bytes[i + 2] + 3;
                    i += 3;
                    if (off > outBytes.Count || outBytes.Count + len > Max) return null;
                    for (int k = 0; k < len; k++) outBytes.Add(outBytes[outBytes.Count - off]);
                }
                else return null;
            }
            return outBytes.ToArray();
        }

        private const string B64 = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_";

        private static string B64Encode(byte[] bytes)
        {
            var sb = new StringBuilder();
            int i;
            for (i = 0; i + 2 < bytes.Length; i += 3)
            {
                int v = (bytes[i] << 16) | (bytes[i + 1] << 8) | bytes[i + 2];
                sb.Append(B64[(v >> 18) & 63]).Append(B64[(v >> 12) & 63])
                  .Append(B64[(v >> 6) & 63]).Append(B64[v & 63]);
            }
            int left = bytes.Length - i;
            if (left == 1)
            {
                int a = bytes[i] << 16;
                sb.Append(B64[(a >> 18) & 63]).Append(B64[(a >> 12) & 63]);
            }
            else if (left == 2)
            {
                int b = (bytes[i] << 16) | (bytes[i + 1] << 8);
                sb.Append(B64[(b >> 18) & 63]).Append(B64[(b >> 12) & 63]).Append(B64[(b >> 6) & 63]);
            }
            return sb.ToString();
        }

        private static byte[] B64Decode(string text)
        {
            string clean = text.TrimEnd('=');
            if (clean.Length % 4 == 1) return null;
            var bytes = new List<byte>();
            int acc = 0, bits = 0;
            foreach (char c in clean)
            {
                int v = B64.IndexOf(c);
                if (v < 0) return null;
                acc = unchecked((acc << 6) | v);
                bits += 6;
                if (bits >= 8) { bits -= 8; bytes.Add((byte)((acc >> bits) & 0xFF)); }
            }
            return bytes.ToArray();
        }

        private static string Crc32(string text)
        {
            uint crc = 0xFFFFFFFF;
            foreach (char c in text)
            {
                crc ^= (byte)c;
                for (int k = 0; k < 8; k++)
                    crc = (crc & 1) != 0 ? 0xEDB88320 ^ (crc >> 1) : crc >> 1;
            }
            return (crc ^ 0xFFFFFFFF).ToString("x8", CultureInfo.InvariantCulture);
        }
    }
}
