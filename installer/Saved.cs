using System;
using System.Collections.Generic;
using System.IO;
using System.Text;
using System.Text.RegularExpressions;

namespace APL.Setup
{
    internal sealed class Site
    {
        public string Name = "", Url = "";
    }

    internal sealed class SavedKeys
    {
        public string Tmdb = "", YouTube = "", Fanart = "", Trakt = "", TraktSecret = "",
                      Football = "", Spotify = "", Omdb = "", AniList = "", OpenSubtitles = "";
        public List<Site> Sites = new List<Site>();

        /// <summary>By the name keys.local.js uses (KeyDefs.All).</summary>
        public string Get(string id)
        {
            switch (id)
            {
                case "tmdb": return Tmdb;
                case "youtube": return YouTube;
                case "fanart": return Fanart;
                case "trakt": return Trakt;
                case "traktsecret": return TraktSecret;
                case "football": return Football;
                case "spotify": return Spotify;
                case "omdb": return Omdb;
                case "anilist": return AniList;
                case "opensubtitles": return OpenSubtitles;
                default: return "";
            }
        }

        public void Set(string id, string value)
        {
            switch (id)
            {
                case "tmdb": Tmdb = value; break;
                case "youtube": YouTube = value; break;
                case "fanart": Fanart = value; break;
                case "trakt": Trakt = value; break;
                case "traktsecret": TraktSecret = value; break;
                case "football": Football = value; break;
                case "spotify": Spotify = value; break;
                case "omdb": Omdb = value; break;
                case "anilist": AniList = value; break;
                case "opensubtitles": OpenSubtitles = value; break;
            }
        }
    }

    /// <summary>What the scripts saved in %APPDATA%\APL-Launcher, read to prefill the form. The app itself only
    /// writes the TV chosen on its first page (setup-platform.txt) and the LG Home choice (setup-lg-home.txt).
    /// The folder keeps its old name on purpose: the saved keys, the TV addresses and the choices of every
    /// earlier install are in it, and renaming it would lose them.</summary>
    internal static class Saved
    {
        private static readonly string Dir = Path.Combine(
            Environment.GetFolderPath(Environment.SpecialFolder.ApplicationData), "APL-Launcher");

        /// <summary>setup-platform.txt: "webos rooted", "tizen", "android"…</summary>
        internal static bool Platform(out string platform, out bool rooted)
        {
            platform = "tizen"; rooted = true;
            try
            {
                string f = Path.Combine(Dir, "setup-platform.txt");
                if (!File.Exists(f)) return false;
                string[] w = File.ReadAllText(f).Trim().ToLowerInvariant().Split(' ');
                if (w[0] != "tizen" && w[0] != "webos" && w[0] != "android") return false;
                platform = w[0];
                rooted = w.Length > 1 && w[1] == "rooted";
                return true;
            }
            catch { return false; }
        }

        internal static void SavePlatform(string platform, bool rooted)
        {
            try
            {
                Directory.CreateDirectory(Dir);
                File.WriteAllText(Path.Combine(Dir, "setup-platform.txt"), platform + (rooted ? " rooted" : ""));
            }
            catch (Exception ex) { Log.Error("setup-platform.txt", ex); }
        }

        /// <summary>setup-lg-home.txt: "lg" once an LG install was started with "Home opens Aurora" off. The
        /// next install keeps LG's Home the same way: the Setup never switches the TV's Home without being asked.</summary>
        internal static bool LgHomeIsApl()
        {
            try
            {
                string f = Path.Combine(Dir, "setup-lg-home.txt");
                return !File.Exists(f) || File.ReadAllText(f).Trim().ToLowerInvariant() != "lg";
            }
            catch { return true; }
        }

        internal static void SaveLgHome(bool apl)
        {
            try
            {
                Directory.CreateDirectory(Dir);
                File.WriteAllText(Path.Combine(Dir, "setup-lg-home.txt"), apl ? "apl" : "lg");
            }
            catch (Exception ex) { Log.Error("setup-lg-home.txt", ex); }
        }

        /// <summary>(1.3.16) vetro-port.txt: the port typed in Setup for Vetro (#75), tried first next time; 0 when none.</summary>
        internal static int VetroPort()
        {
            try
            {
                string f = Path.Combine(Dir, "vetro-port.txt");
                int p;
                return File.Exists(f) && int.TryParse(File.ReadAllText(f).Trim(), out p) && Vetro.ValidPort(p) ? p : 0;
            }
            catch { return 0; }
        }

        internal static void SaveVetroPort(int p)
        {
            try
            {
                Directory.CreateDirectory(Dir);
                string f = Path.Combine(Dir, "vetro-port.txt");
                if (Vetro.ValidPort(p)) File.WriteAllText(f, p.ToString());
                else if (File.Exists(f)) File.Delete(f);
            }
            catch (Exception ex) { Log.Error("vetro-port.txt", ex); }
        }

        internal static string TvIp()
        {
            try
            {
                string f = Path.Combine(Dir, "tv-ip.txt");
                return File.Exists(f) ? File.ReadAllText(f).Trim() : "";
            }
            catch { return ""; }
        }

        internal static SavedKeys Keys()
        {
            var k = new SavedKeys();
            try
            {
                string f = Path.Combine(Dir, "keys.local.js");
                if (!File.Exists(f)) return k;
                // window.APL_KEYS = { tmdb: "…", youtube: "…", …, webApps: [{ name: "…", url: "…" }] };
                string js = File.ReadAllText(f, Encoding.UTF8);
                foreach (var def in KeyDefs.All) k.Set(def.Id, Field(js, def.Id));
                var list = Regex.Match(js, @"webApps\s*:\s*\[(.*?)\]", RegexOptions.Singleline);
                if (list.Success)
                {
                    foreach (Match o in Regex.Matches(list.Groups[1].Value, @"\{(.*?)\}", RegexOptions.Singleline))
                    {
                        var s = new Site { Name = Field(o.Groups[1].Value, "name"), Url = Field(o.Groups[1].Value, "url") };
                        if (s.Name.Length > 0 || s.Url.Length > 0) k.Sites.Add(s);
                    }
                }
            }
            catch (Exception ex) { Log.Error("keys.local.js", ex); }
            return k;
        }

        /// <summary>Writes imported API keys (configuration package, 1.99.63) into
        /// keys.local.js, merging over what is saved: the sites as apps and the
        /// AniList token already on this PC stay (the token never travels in a
        /// code, so an import must not erase it). Same file shape the install
        /// scripts write; values are never logged.</summary>
        internal static void SaveKeysMerge(Dictionary<string, string> incoming)
        {
            if (incoming == null || incoming.Count == 0) return;
            var k = Keys();
            foreach (var kv in incoming)
                if (kv.Key != "anilist") k.Set(kv.Key, KeyClean.Clean(kv.Key, kv.Value));
            Directory.CreateDirectory(Dir);
            var sb = new StringBuilder();
            sb.Append("window.APL_KEYS = {\r\n");
            foreach (var def in KeyDefs.All)
                sb.Append("    ").Append(def.Id).Append(": ").Append(Json.Quote(k.Get(def.Id))).Append(",\r\n");
            sb.Append("    webApps: [");
            for (int i = 0; i < k.Sites.Count; i++)
            {
                if (i > 0) sb.Append(", ");
                sb.Append("{ name: ").Append(Json.Quote(k.Sites[i].Name))
                  .Append(", url: ").Append(Json.Quote(k.Sites[i].Url)).Append(" }");
            }
            sb.Append("]\r\n};\r\n");
            string tmp = Path.Combine(Dir, "keys.local.js.tmp");
            File.WriteAllText(tmp, sb.ToString(), new UTF8Encoding(false));
            string f = Path.Combine(Dir, "keys.local.js");
            if (File.Exists(f)) File.Delete(f);
            File.Move(tmp, f);
            Log.Info("api keys saved from a configuration code (" + incoming.Count + " keys)");
        }

        // name: "value" or 'value', with the key itself possibly quoted
        private static string Field(string js, string name)
        {
            var m = Regex.Match(js, @"[""']?\b" + name + @"[""']?\s*:\s*(?:""((?:[^""\\]|\\.)*)""|'((?:[^'\\]|\\.)*)')",
                                RegexOptions.IgnoreCase | RegexOptions.Singleline);
            if (!m.Success) return "";
            string v = m.Groups[1].Success ? m.Groups[1].Value : m.Groups[2].Value;
            return Regex.Replace(v, @"\\(u[0-9a-fA-F]{4}|.)", e =>
            {
                string x = e.Groups[1].Value;
                if (x.Length == 5) return ((char)Convert.ToInt32(x.Substring(1), 16)).ToString();
                return x == "n" ? "\n" : x == "t" ? "\t" : x;
            }).Trim();
        }
    }
}
