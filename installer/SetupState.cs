using System;
using System.Collections.Generic;
using System.Globalization;
using System.IO;
using System.Linq;
using System.Security.Cryptography;
using System.Text;
using System.Text.RegularExpressions;

namespace APL.Setup
{
    /// <summary>
    /// The settings Aurora Setup edits since the lean TV (1.99.61), kept on this PC until
    /// the configuration package (Package.cs) carries them to the screen.
    ///
    /// File: %APPDATA%\APL-Launcher\setup-settings.json — plain JSON, no secret in it:
    ///   { "format": "aurora-setup-settings", "version": 1, "updatedAt": "…", "app": "1.99.63",
    ///     "data":     { … }   exactly the AURB1 backup map (launcher/js/backup.js): the keys
    ///                         "apl.prefs", "apl.profiles", "apl.prefs.&lt;id&gt;" with the same
    ///                         preference names and values the TV saves, so the package packs this
    ///                         map into an AURB1 code as it is. Only what was edited here is
    ///                         present; an absent preference means "keep the TV's".
    ///     "native":   { "tint": 15, … }   fine picture/sound values (sys.native ids). They are
    ///                         the screen's own settings, not preferences, so they never enter
    ///                         the AURB1 backup; the package applies them on the TV, one by one.
    ///     "requests": { "artworkSearchAt": "…", "remoteRules": [ { "code": 560, "appId": "…" } ],
    ///                   "haUrl": "http://…" }   one-off actions/desired state that is not a
    ///                         preference. The Home Assistant address is here (not a secret);
    ///                         its token is not.
    ///     "secrets":  { "haToken": true }   presence only. The token itself lives in
    ///                         setup-secrets.dat, encrypted for this Windows user (DPAPI, like
    ///                         the Vetro pairing keys), and is never logged. It may
    ///                         travel only in the warned variant of the package, like the API
    ///                         keys; the AniList token never travels at all.
    ///   }
    /// API keys stay where they already were (setup-keys.dat, the DPAPI store Saved.cs
    /// and the install scripts share, with the cleaning/validation of 1.99.59); they are
    /// not duplicated here.
    /// </summary>
    internal sealed class SetupState
    {
        internal readonly Dictionary<string, object> Data = new Dictionary<string, object>();
        internal readonly Dictionary<string, object> Native = new Dictionary<string, object>();
        internal readonly Dictionary<string, object> Requests = new Dictionary<string, object>();
        internal bool HaTokenSaved;
        internal bool ImmichKeySaved;

        private static readonly string Dir = Path.Combine(
            Environment.GetFolderPath(Environment.SpecialFolder.ApplicationData), "APL-Launcher");
        internal static string FilePath { get { return Path.Combine(Dir, "setup-settings.json"); } }
        private static string SecretsPath { get { return Path.Combine(Dir, "setup-secrets.dat"); } }

        // ---------- the preference buckets (AURB1 data map) ----------

        internal Dictionary<string, object> Prefs
        {
            get { return Bucket("apl.prefs"); }
        }

        internal Dictionary<string, object> ProfilePrefs(string profileId)
        {
            return Bucket("apl.prefs." + profileId);
        }

        private Dictionary<string, object> Bucket(string key)
        {
            object v;
            var d = Data.TryGetValue(key, out v) ? v as Dictionary<string, object> : null;
            if (d == null) { d = new Dictionary<string, object>(); Data[key] = d; }
            return d;
        }

        internal object Pref(string key)
        {
            object v;
            return Prefs.TryGetValue(key, out v) ? v : null;
        }

        internal void SetPref(string key, object value)
        {
            if (value == null) Prefs.Remove(key); else Prefs[key] = value;
        }

        // ---------- profiles (apl.profiles: { current, list: [{ id, name, color, kid? }] }) ----------

        internal sealed class Profile
        {
            public string Id = "", Name = "", Color = "#0a84ff", Avatar = "";
            public int Kid;
        }

        internal static readonly string[] ProfileColors =
            { "#ff9f0a", "#30d158", "#0a84ff", "#bf5af2", "#ff375f", "#64d2ff", "#ffd60a", "#ac8e68" };

        internal List<Profile> Profiles()
        {
            var list = new List<Profile>();
            object raw;
            var holder = Data.TryGetValue("apl.profiles", out raw) ? raw as Dictionary<string, object> : null;
            foreach (object item in Json.List(holder, "list"))
            {
                var p = new Profile
                {
                    Id = Json.Str(item, "id") ?? "",
                    Name = Json.Str(item, "name") ?? "",
                    Color = Json.Str(item, "color") ?? "#0a84ff",
                    Avatar = Json.Str(item, "avatar") ?? "",
                    Kid = Json.Int(item, "kid")
                };
                if (p.Id.Length > 0) list.Add(p);
            }
            if (list.Count == 0) list.Add(new Profile { Id = "p1", Name = "", Color = ProfileColors[2] });
            return list;
        }

        internal string CurrentProfileId()
        {
            object raw;
            var holder = Data.TryGetValue("apl.profiles", out raw) ? raw as Dictionary<string, object> : null;
            string cur = Json.Str(holder, "current");
            var list = Profiles();
            return list.Any(p => p.Id == cur) ? cur : list[0].Id;
        }

        internal void SetProfiles(List<Profile> list, string current)
        {
            var items = new List<object>();
            foreach (var p in list)
            {
                var d = new Dictionary<string, object>
                {
                    { "id", p.Id }, { "name", p.Name }, { "color", p.Color }
                };
                if (p.Avatar.Length > 0) d["avatar"] = p.Avatar;
                if (p.Kid != 0) d["kid"] = (double)p.Kid;
                items.Add(d);
            }
            Data["apl.profiles"] = new Dictionary<string, object>
            {
                { "current", current }, { "list", items }
            };
            // Per-profile preferences of a deleted profile go with it (the TV restore does the same).
            var keep = new HashSet<string>(list.Select(p => "apl.prefs." + p.Id));
            foreach (string key in Data.Keys.Where(k => k.StartsWith("apl.prefs.", StringComparison.Ordinal) && !keep.Contains(k)).ToList())
                Data.Remove(key);
        }

        // ---------- file ----------

        internal static SetupState Load()
        {
            var state = new SetupState();
            try
            {
                if (File.Exists(FilePath))
                {
                    object root;
                    if (Json.TryParse(File.ReadAllText(FilePath, Encoding.UTF8), out root) && root is Dictionary<string, object>)
                    {
                        CopyInto(Json.Get(root, "data") as Dictionary<string, object>, state.Data);
                        CopyInto(Json.Get(root, "native") as Dictionary<string, object>, state.Native);
                        CopyInto(Json.Get(root, "requests") as Dictionary<string, object>, state.Requests);
                    }
                }
            }
            catch (Exception ex) { Log.Error("setup-settings.json", ex); }
            state.HaTokenSaved = HaToken() != null;
            state.ImmichKeySaved = ImmichKey() != null;
            return state;
        }

        private static void CopyInto(Dictionary<string, object> from, Dictionary<string, object> to)
        {
            if (from == null) return;
            foreach (var kv in from) to[kv.Key] = kv.Value;
        }

        /// <summary>Writes the state. Throws with a message for the user; the secret is never in it.</summary>
        internal void Save()
        {
            var root = new Dictionary<string, object>
            {
                { "format", "aurora-setup-settings" },
                { "version", 1.0 },
                { "updatedAt", DateTime.UtcNow.ToString("yyyy-MM-dd'T'HH:mm:ss'Z'", CultureInfo.InvariantCulture) },
                { "app", BuildInfo.Version },
                { "data", Pruned(Data) },
                { "native", Native },
                { "requests", Requests },
                { "secrets", new Dictionary<string, object> { { "haToken", HaTokenSaved } } }
            };
            Directory.CreateDirectory(Dir);
            string tmp = FilePath + ".tmp";
            File.WriteAllText(tmp, WriteJson(root, 0) + "\n", new UTF8Encoding(false));
            if (File.Exists(FilePath)) File.Delete(FilePath);
            File.Move(tmp, FilePath);
            Log.Info("setup settings saved (" + CountEdits() + " edited values)");
        }

        /// <summary>Empty buckets are dropped: absent means "keep the TV's value".</summary>
        private static Dictionary<string, object> Pruned(Dictionary<string, object> data)
        {
            var outMap = new Dictionary<string, object>();
            foreach (var kv in data)
            {
                var bucket = kv.Value as Dictionary<string, object>;
                if (bucket != null && bucket.Count == 0 && kv.Key != "apl.profiles") continue;
                outMap[kv.Key] = kv.Value;
            }
            return outMap;
        }

        internal int CountEdits()
        {
            int n = Native.Count + Requests.Count;
            foreach (var kv in Data)
            {
                var bucket = kv.Value as Dictionary<string, object>;
                n += bucket != null ? bucket.Count : 1;
            }
            return n;
        }

        // ---------- secrets: DPAPI, never logged, never in the JSON ----------
        // One encrypted file, one "name value" per line: "ha" (Home Assistant
        // token) and "immich" (Immich API key). Saving one keeps the other.

        private static Dictionary<string, string> LoadSecrets()
        {
            var all = new Dictionary<string, string>();
            try
            {
                if (!File.Exists(SecretsPath)) return all;
                string text = Encoding.UTF8.GetString(
                    ProtectedData.Unprotect(File.ReadAllBytes(SecretsPath), null, DataProtectionScope.CurrentUser));
                foreach (string line in text.Split('\n'))
                {
                    string[] w = line.Trim().Split(new[] { ' ' }, 2);
                    if (w.Length == 2 && w[1].Length > 0) all[w[0]] = w[1];
                }
            }
            catch (Exception ex) { Log.Error("setup-secrets.dat", ex); }
            return all;
        }

        private void SaveSecret(string name, string value)
        {
            Directory.CreateDirectory(Dir);
            var all = LoadSecrets();
            if (string.IsNullOrEmpty(value)) all.Remove(name);
            else all[name] = value;
            if (all.Count == 0)
            {
                if (File.Exists(SecretsPath)) File.Delete(SecretsPath);
                return;
            }
            var lines = new List<string>();
            foreach (var kv in all) lines.Add(kv.Key + " " + kv.Value);
            File.WriteAllBytes(SecretsPath, ProtectedData.Protect(
                Encoding.UTF8.GetBytes(string.Join("\n", lines)), null, DataProtectionScope.CurrentUser));
        }

        internal static string HaToken()
        {
            string v;
            return LoadSecrets().TryGetValue("ha", out v) ? v : null;
        }

        internal void SaveHaToken(string token)
        {
            SaveSecret("ha", token);
            HaTokenSaved = !string.IsNullOrEmpty(token);
        }

        internal static string ImmichKey()
        {
            string v;
            return LoadSecrets().TryGetValue("immich", out v) ? v : null;
        }

        internal void SaveImmichKey(string key)
        {
            SaveSecret("immich", key);
            ImmichKeySaved = !string.IsNullOrEmpty(key);
        }

        // ---------- JSON writing (the reader is Json.cs) ----------

        internal static string WriteJson(object value, int indent)
        {
            var sb = new StringBuilder();
            WriteValue(sb, value, indent);
            return sb.ToString();
        }

        private static void WriteValue(StringBuilder sb, object value, int indent)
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
                if (map.Count == 0) { sb.Append("{}"); return; }
                sb.Append("{\n");
                bool first = true;
                foreach (var kv in map)
                {
                    if (!first) sb.Append(",\n");
                    first = false;
                    sb.Append(new string(' ', (indent + 1) * 2)).Append(Json.Quote(kv.Key)).Append(": ");
                    WriteValue(sb, kv.Value, indent + 1);
                }
                sb.Append("\n").Append(new string(' ', indent * 2)).Append("}");
                return;
            }
            var list = value as List<object>;
            if (list != null)
            {
                // Short lists of words/numbers stay on one line (channels, hidden places).
                bool flat = list.All(x => x is string || x is double || x is int || x is bool);
                if (flat)
                {
                    sb.Append("[");
                    for (int i = 0; i < list.Count; i++)
                    {
                        if (i > 0) sb.Append(", ");
                        WriteValue(sb, list[i], indent);
                    }
                    sb.Append("]");
                    return;
                }
                if (list.Count == 0) { sb.Append("[]"); return; }
                sb.Append("[\n");
                for (int i = 0; i < list.Count; i++)
                {
                    if (i > 0) sb.Append(",\n");
                    sb.Append(new string(' ', (indent + 1) * 2));
                    WriteValue(sb, list[i], indent + 1);
                }
                sb.Append("\n").Append(new string(' ', indent * 2)).Append("]");
                return;
            }
            sb.Append(Json.Quote(value.ToString()));
        }
    }

    /// <summary>
    /// The same shapes the TV enforces (weather.js, screensaver.js, liveshelf.js, system.js
    /// NATIVE, overlay.js), checked here so a wrong paste is caught on the PC, not on the TV.
    /// Every method returns null when the value is fine, or an English message for T().
    /// </summary>
    internal static class SetupValidate
    {
        internal static readonly string[] Regions = { "BR", "US", "PT", "ES", "FR", "GB", "MX", "AR" };
        internal static readonly string[] ShelfArt = { "sheets", "logo", "wall", "black" };
        /// <summary>Built-in wallpapers (genart.js). "user:…" (a USB picture kept on the TV) and
        /// extra "pic:…" backdrops are preserved when already chosen, never invented here.</summary>
        internal static readonly string[] ShelfWalls =
            { "aerial", "pic:dusk", "pic:linen", "pic:forest", "pic:night",
              "grad:blue", "grad:sunset", "grad:mint", "grad:purple", "grad:graphite" };
        internal static readonly string[] AerialThemes = { "cityscape", "space", "underwater", "landscape" };
        /// <summary>Places of launcher/js/aerials.js (the token is the English place name).</summary>
        internal static readonly string[] AerialPlaces =
            { "China", "Dubai", "Grand Canyon", "Greenland", "Hawaii", "Hong Kong", "Iceland",
              "International Space Station", "Liwa", "London", "Los Angeles", "New York City",
              "Patagonia", "San Francisco", "Scotland", "Undersea", "Yosemite" };
        internal static readonly int[] PhotoSecs = { 10, 14, 20, 30 };

        /// <summary>Fine picture/sound (system.js NATIVE): id, min, max, step; choices carry their values.</summary>
        internal sealed class NativeDef
        {
            public string Id, Label, Get, Set;
            public int Min, Max, Step = 1;
            public int[] Choices;               // null: a slider between Min and Max
            public string[] ChoiceLabels;
        }

        private const string Avoc = "busctl --system call org.tizen.tv.avoc /org/tizen/tv/avoc org.tizen.tv.avoc.AvOutputControl ";

        internal static readonly NativeDef[] NativeDefs =
        {
            new NativeDef { Id = "tint", Label = "Tint (G/R)", Get = "GetColorTint i 0", Set = "SetColorTint yi -- V 1", Min = 0, Max = 30 },
            new NativeDef { Id = "shadow", Label = "Shadow Detail", Get = "GetBrightness i 0", Set = "SetBrightness ii -- V 1", Min = -5, Max = 5 },
            new NativeDef { Id = "gamma", Label = "Gamma", Get = "GetGamma i 0", Set = "SetGamma ii -- V 1", Min = -3, Max = 3 },
            new NativeDef { Id = "blur", Label = "Blur Reduction", Get = "GetBlurReduction i 0", Set = "SetBlurReduction iy -- 1 V", Min = 0, Max = 10 },
            new NativeDef { Id = "judder", Label = "Judder Reduction", Get = "GetJuddlerReduction i 0", Set = "SetJuddlerReduction iy -- 1 V", Min = 0, Max = 10 },
            new NativeDef { Id = "contrastUp", Label = "Contrast Enhancer", Get = "GetDynamicContrast i 0", Set = "SetDynamicContrast ii -- V 1",
                            Choices = new[] { 0, 1, 3 }, ChoiceLabels = new[] { "Disabled", "Low", "High" } },
            new NativeDef { Id = "colorSpace", Label = "Color Space", Get = "GetColorSpace i 0", Set = "SetColorSpace ii -- V 1",
                            Choices = new[] { 0, 1 }, ChoiceLabels = new[] { "Auto", "Native" } },
            new NativeDef { Id = "colorTone", Label = "Color Tone", Get = "GetColorToneMode i 0", Set = "SetColorToneMode ii -- V 1",
                            Choices = new[] { 1, 2, 5, 6 }, ChoiceLabels = new[] { "Cool", "Standard", "Warm1", "Warm2" } },
            new NativeDef { Id = "clarity", Label = "Picture Clarity", Get = "GetAutoMotionPlus i 0", Set = "SetAutoMotionPlus ii -- V 1",
                            Choices = new[] { 0, 2, 4 }, ChoiceLabels = new[] { "Disabled", "Auto", "Custom" } },
            new NativeDef { Id = "balance", Label = "Balance", Get = "GetBalance u 0", Set = "SetBalance uu -- V 1", Min = 0, Max = 20 },
            new NativeDef { Id = "eq0", Label = "Equalizer: 100 Hz", Get = "GetEqualizer uu 0 0", Set = "SetEqualizer iii -- 0 V 1", Min = 0, Max = 100, Step = 10 },
            new NativeDef { Id = "eq1", Label = "Equalizer: 300 Hz", Get = "GetEqualizer uu 1 0", Set = "SetEqualizer iii -- 1 V 1", Min = 0, Max = 100, Step = 10 },
            new NativeDef { Id = "eq2", Label = "Equalizer: 1 kHz", Get = "GetEqualizer uu 2 0", Set = "SetEqualizer iii -- 2 V 1", Min = 0, Max = 100, Step = 10 },
            new NativeDef { Id = "eq3", Label = "Equalizer: 3 kHz", Get = "GetEqualizer uu 3 0", Set = "SetEqualizer iii -- 3 V 1", Min = 0, Max = 100, Step = 10 },
            new NativeDef { Id = "eq4", Label = "Equalizer: 10 kHz", Get = "GetEqualizer uu 4 0", Set = "SetEqualizer iii -- 4 V 1", Min = 0, Max = 100, Step = 10 },
            new NativeDef { Id = "delay", Label = "Digital Output Audio Delay", Get = "GetDelay u 0", Set = "SetDelay uu -- V 1", Min = 0, Max = 250, Step = 10 },
            new NativeDef { Id = "earc", Label = "HDMI-eARC Mode", Get = "GetEarcEnable", Set = "SetEarcEnable i -- V",
                            Choices = new[] { 0, 1 }, ChoiceLabels = new[] { "Disabled", "Enabled" } },
            new NativeDef { Id = "feedback", Label = "Sound Feedback", Get = "GetSoundFeedback i 0", Set = "SetSoundFeedback ii -- 1 V",
                            Choices = new[] { 0, 1, 2, 3 }, ChoiceLabels = new[] { "Disabled", "Low", "Medium", "High" } },
        };

        internal static string NativeGetCommand(NativeDef def) { return Avoc + def.Get; }
        internal static string NativeSetCommand(NativeDef def, int value)
        {
            // Only the standalone V token (system.js nativeCommand): replacing the first V
            // anywhere once rewrote a method name itself (TV test 1.99.49).
            return Avoc + Regex.Replace(def.Set, @"(^|\s)V(?=\s|$)",
                "$1" + value.ToString(CultureInfo.InvariantCulture));
        }

        internal static string NativeValue(NativeDef def, int value)
        {
            if (def.Choices != null)
                return def.Choices.Contains(value) ? null : "That value is not one of the choices for {0}.";
            if (value < def.Min || value > def.Max)
                return "{0} goes from {1} to {2} on the TV.";
            if (def.Step > 1 && (value - def.Min) % def.Step != 0)
                return "{0} moves in steps of {1} on the TV.";
            return null;
        }

        /// <summary>One @handle per line (or comma-separated), as liveshelf.js cSave cleans it:
        /// "@" and spaces out, duplicates out (any case). Accented handles the TV already
        /// carries (laérciorefundini) stay valid.</summary>
        internal static List<string> Channels(string text, out string error)
        {
            error = null;
            var list = new List<string>();
            var seen = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
            foreach (string part in Regex.Split(text ?? "", @"[\r\n,;]+"))
            {
                string h = part.Trim();
                // A pasted channel address keeps only its handle.
                var url = Regex.Match(h, @"youtube\.com/@([^\s/?#]+)", RegexOptions.IgnoreCase);
                if (url.Success) h = url.Groups[1].Value;
                h = Regex.Replace(h.TrimStart('@'), @"\s+", "");
                if (h.Length == 0) continue;
                if (!Regex.IsMatch(h, @"^[\p{L}\p{N}._-]{3,30}$"))
                {
                    // The caller translates, then fills the handle in.
                    error = "\u0001" + h;
                    return list;
                }
                if (seen.Add(h)) list.Add(h);
            }
            if (list.Count > 100) error = "That is more than 100 channels; the Top Shelf would never finish loading.";
            return list;
        }

        /// <summary>screensaver.js validUrl, the same shape.</summary>
        internal static bool AlbumUrl(string url)
        {
            return string.IsNullOrEmpty(url) || Regex.IsMatch(url.Trim(), @"^https?://[^\s'""<>]+$", RegexOptions.IgnoreCase);
        }

        /// <summary>ha.js originOf/setToken: http(s) address, kept as typed minus trailing slashes.</summary>
        internal static string HaUrl(string text, out string error)
        {
            error = null;
            string u = (text ?? "").Trim().TrimEnd('/');
            if (u.Length == 0) return "";
            Uri uri;
            if (!Uri.TryCreate(u, UriKind.Absolute, out uri) ||
                (uri.Scheme != "http" && uri.Scheme != "https") || uri.Host.Length == 0)
            {
                error = "The address should look like http://homeassistant.local:8123";
                return u;
            }
            return u;
        }

        /// <summary>A pasted token arrives dirty like a key (1.99.59): label, quotes, spaces out.
        /// The value itself is never put in a message or a log.</summary>
        internal static string CleanHaToken(string text)
        {
            string t = text ?? "";
            var lab = Regex.Match(t, @"(?:long[ _-]?lived[ _-]?access[ _-]?token|access[ _-]?token|token)\s*[:=]\s*", RegexOptions.IgnoreCase);
            if (lab.Success) t = t.Substring(lab.Index + lab.Length);
            var jwt = Regex.Match(t, @"eyJ[A-Za-z0-9_.-]+");
            if (jwt.Success) return jwt.Value;
            return Regex.Replace(t, @"[""'\s]", "");
        }

        internal static bool HaTokenShape(string token)
        {
            return token != null && Regex.IsMatch(token, @"^eyJ[A-Za-z0-9_.-]{40,}$");
        }

        /// <summary>An Immich API key, cleaned like the other secrets; shape only,
        /// the value never reaches a message or a log.</summary>
        internal static string CleanImmichKey(string text)
        {
            string t = text ?? "";
            var lab = Regex.Match(t, @"(?:immich[ _-]?api[ _-]?key|api[ _-]?key|key)\s*[:=]\s*", RegexOptions.IgnoreCase);
            if (lab.Success) t = t.Substring(lab.Index + lab.Length);
            return Regex.Replace(t, @"[""'\s]", "");
        }

        internal static bool ImmichKeyShape(string key)
        {
            return key != null && Regex.IsMatch(key, @"^[A-Za-z0-9._-]{16,128}$");
        }

        internal static string WeatherPlace(string name, string region, string cc, double lat, double lon)
        {
            if (string.IsNullOrWhiteSpace(name)) return "Pick a city from the search results first.";
            if (lat < -90 || lat > 90 || lon < -180 || lon > 180) return "That city has coordinates the TV would refuse.";
            if (!Regex.IsMatch(cc ?? "", "^[A-Z]{2}$")) return "That city has no country code; pick another result.";
            return null;
        }

        internal static string Profiles(List<SetupState.Profile> list, string current)
        {
            if (list.Count == 0) return "There is always at least one profile.";
            if (list.Count > 12) return "At most 12 profiles fit on the TV.";
            var ids = new HashSet<string>();
            foreach (var p in list)
            {
                if (!Regex.IsMatch(p.Id ?? "", "^p[0-9]+$") || !ids.Add(p.Id))
                    return "A profile has a broken id; remove it and add it again.";
                if (string.IsNullOrWhiteSpace(p.Name) || p.Name.Trim().Length > 40)
                    return "Every profile needs a name of up to 40 characters.";
                if (!Regex.IsMatch(p.Color ?? "", "^#[0-9a-fA-F]{6}$"))
                    return "A profile color is not a color the TV knows.";
                if (p.Kid != 0 && p.Kid != 7 && p.Kid != 12 && p.Kid != 15)
                    return "A Kids Profile age is 7, 12 or 15.";
            }
            if (!ids.Contains(current)) return "The current profile is not in the list.";
            return null;
        }

        /// <summary>A desired remote rule (Vetro /remap): a physical code opening an app.
        /// Home (63) and Play/Pause (244) belong to Aurora/Overlay — pointing them elsewhere
        /// would strand the screen, so they are refused here; OK (28) is never a shortcut.</summary>
        internal static string RemoteRule(int code, string appId)
        {
            if (code < 1 || code > 9999) return "That button code is not a code Vetro knows.";
            if (code == 28) return "OK cannot be a shortcut: it is how everything is chosen.";
            if ((code == 63 || code == 244) && appId != "APLauncher.Home" &&
                appId != "APLauncher.Overlay" && appId != "apl.launcher.overlay")
                return "Home and Play/Pause stay with Aurora; use Check the remote buttons for them.";
            if (!Regex.IsMatch(appId ?? "", "^[A-Za-z0-9_.-]+$"))
                return "Pick the app from the TV's list, or type its id exactly.";
            return null;
        }
    }
}
