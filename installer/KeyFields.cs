using System;
using System.Collections.Generic;
using System.Net.Http;
using System.Text.RegularExpressions;
using System.Threading.Tasks;
using System.Windows;
using System.Windows.Controls;
using static APL.Setup.Strings;

namespace APL.Setup
{
    /// <summary>One API key the launcher understands (launcher/js/keys.example.js): its name in
    /// keys.local.js, the script parameter that carries it, where it is obtained, and whether it
    /// can be tried from the PC without an account.</summary>
    internal sealed class KeyDef
    {
        internal readonly string Id, Param, Label, Help, Url, UrlText;
        internal readonly bool Testable;
        internal KeyDef(string id, string param, string label, string help, string url, string urlText, bool testable)
        {
            Id = id; Param = param; Label = label; Help = help; Url = url; UrlText = urlText; Testable = testable;
        }
    }

    internal static class KeyDefs
    {
        internal static readonly KeyDef[] All =
        {
            new KeyDef("tmdb", "-Tmdb", "TMDB key",
                "The live Top Shelf, and artwork for films and series.",
                "https://www.themoviedb.org/settings/api", "themoviedb.org", true),
            new KeyDef("youtube", "-YouTube", "YouTube key",
                "Shows YouTube trends in the Top Shelf.",
                "https://console.cloud.google.com/apis/credentials", "console.cloud.google.com", true),
            new KeyDef("fanart", "-Fanart", "Fanart.tv key",
                "HD logos and textless backgrounds.",
                "https://fanart.tv/get-an-api-key/", "fanart.tv", true),
            new KeyDef("trakt", "-Trakt", "Trakt Client ID",
                "Continue Watching, Watchlist and recommendations, from your own Trakt app. Sign-in happens on the TV, with a code; it cannot be tested here.",
                "https://trakt.tv/oauth/applications", "trakt.tv/oauth/applications", false),
            new KeyDef("traktsecret", "-TraktSecret", "Trakt Client Secret (optional)",
                "Only for older Trakt apps; new apps sign in with PKCE and issue no secret, so leave it empty. Sign-in happens on the TV, with a code; it cannot be tested here.",
                "https://trakt.tv/oauth/applications", "trakt.tv/oauth/applications", false),
            new KeyDef("football", "-Football", "football-data.org token",
                "Brasileirão Série A: next match, results and table (free plan, delayed scores).",
                "https://www.football-data.org/client/register", "football-data.org", true),
            new KeyDef("spotify", "-Spotify", "Spotify Client ID",
                "Now Playing, controls and your playlists (control needs Premium). In your app, add the redirect URI http://127.0.0.1:8888/callback. Sign-in happens on the TV, by QR code; it cannot be tested here.",
                "https://developer.spotify.com/dashboard", "developer.spotify.com/dashboard", true),
            new KeyDef("omdb", "-Omdb", "OMDb key",
                "IMDb, Rotten Tomatoes and Metascore ratings (free key, 1,000 calls a day).",
                "https://www.omdbapi.com/apikey.aspx", "omdbapi.com/apikey.aspx", true),
            new KeyDef("anilist", "-AniList", "AniList token",
                "Your Watching list with progress (optional; trending and search need no token). Sign-in happens on the TV, with a PIN code; it cannot be tested here.",
                "https://anilist.co/settings/developer", "anilist.co/settings/developer", false),
            new KeyDef("opensubtitles", "-OpenSubtitles", "OpenSubtitles Api-Key",
                "Portuguese subtitle availability badge (free key; nothing is downloaded).",
                "https://www.opensubtitles.com/consumers", "opensubtitles.com/consumers", true),
        };
    }

    /// <summary>A pasted key arrives dirty: label ("spotify: …"), quotes, spaces.
    /// Clean keeps only the key itself (the scripts' old punctuation strip glued
    /// the label onto it); FormatOk knows the certain shapes, Spotify's Client
    /// ID included, so a wrong paste is flagged before installing.</summary>
    internal static class KeyClean
    {
        private static readonly Dictionary<string, int> Hex = new Dictionary<string, int>
        { { "tmdb", 32 }, { "fanart", 32 }, { "football", 32 }, { "spotify", 32 }, { "trakt", 64 }, { "traktsecret", 64 } };

        internal static string Clean(string id, string value)
        {
            string t = value ?? "";
            var lab = Regex.Match(t, @"\b" + id + @"\b[^A-Za-z0-9]{0,24}[:=]\s*", RegexOptions.IgnoreCase);
            if (lab.Success) t = t.Substring(lab.Index + lab.Length);
            else
            {
                var named = Regex.Match(t, @"(?:client[ _-]?id|client[ _-]?secret|api[ _-]?key|token|chave)\s*[:=]\s*", RegexOptions.IgnoreCase);
                if (named.Success) t = t.Substring(named.Index + named.Length);
            }
            t = Regex.Replace(t, "[\"\'‘’“”]", "");
            t = Regex.Replace(t, @"\s+", "");
            int n;
            if (Hex.TryGetValue(id, out n))
            {
                var hx = Regex.Match(t, "[a-f0-9]{" + n + "}", RegexOptions.IgnoreCase);
                if (hx.Success) return hx.Value;
            }
            if (id == "youtube") { var yt = Regex.Match(t, "AIza[A-Za-z0-9_-]{35}"); if (yt.Success) return yt.Value; }
            if (id == "anilist" || id == "tmdb") { var jwt = Regex.Match(t, "eyJ[A-Za-z0-9_.-]+"); if (jwt.Success) return jwt.Value; }
            return Regex.Replace(t, "[^A-Za-z0-9._-]", "");
        }

        internal static bool FormatOk(string id, string value)
        {
            string k = Clean(id, value);
            if (k.Length == 0) return false;
            int n;
            if (Hex.TryGetValue(id, out n) && !(id == "tmdb" && k.StartsWith("eyJ")))
                return Regex.IsMatch(k, "^[a-f0-9]{" + n + "}$", RegexOptions.IgnoreCase);
            if (id == "youtube") return Regex.IsMatch(k, "^AIza[A-Za-z0-9_-]{35}$");
            if (id == "omdb") return Regex.IsMatch(k, "^[A-Za-z0-9]{8}$");
            if (id == "anilist") return Regex.IsMatch(k, "^eyJ[A-Za-z0-9_.-]+$");
            return Regex.IsMatch(k, "^[A-Za-z0-9._-]{8,}$");
        }

        internal static string Hint(string id, string value)
        {
            string k = Clean(id, value);
            return k.Length == 0 ? "" : k.Length + " · " + k.Substring(0, 2) + "…" + k.Substring(k.Length - 2);
        }
    }

    /// <summary>Tries a key against its service, the way the TV does before keeping it
    /// (launcher/js/liveshelf.js). True: accepted. False: refused (400/401/403, or OMDb's
    /// "Invalid API key"). Null: could not tell (no network, timeout, a 5xx) — that never
    /// blocks installing. The key itself is never logged.</summary>
    internal static class KeyTest
    {
        private static readonly HttpClient Http = new HttpClient { Timeout = TimeSpan.FromSeconds(8) };

        internal static async Task<bool?> Check(string id, string key)
        {
            string url;
            string header = null;
            switch (id)
            {
                case "tmdb": url = "https://api.themoviedb.org/3/configuration?api_key=" + Uri.EscapeDataString(key); break;
                case "youtube": url = "https://www.googleapis.com/youtube/v3/videos?part=id&chart=mostPopular&maxResults=1&key=" + Uri.EscapeDataString(key); break;
                case "fanart": url = "https://webservice.fanart.tv/v3/movies/550?api_key=" + Uri.EscapeDataString(key); break;
                case "football": url = "https://api.football-data.org/v4/competitions/BSA"; header = "X-Auth-Token"; break;
                case "omdb": url = "https://www.omdbapi.com/?apikey=" + Uri.EscapeDataString(key) + "&i=tt3896198"; break;
                case "opensubtitles": url = "https://api.opensubtitles.com/api/v1/infos/formats"; header = "Api-Key"; break;
                default: return null;
            }
            try
            {
                using (var req = new HttpRequestMessage(HttpMethod.Get, url))
                {
                    req.Headers.TryAddWithoutValidation("User-Agent", "Aurora Setup");
                    if (header != null) req.Headers.TryAddWithoutValidation(header, key);
                    using (var res = await Http.SendAsync(req).ConfigureAwait(false))
                    {
                        int code = (int)res.StatusCode;
                        if (code == 400 || code == 401 || code == 403) return false;
                        if (!res.IsSuccessStatusCode) return null;
                        if (id == "omdb")
                        {
                            string body = await res.Content.ReadAsStringAsync().ConfigureAwait(false);
                            if (body.IndexOf("Invalid API key", StringComparison.OrdinalIgnoreCase) >= 0) return false;
                        }
                        return true;
                    }
                }
            }
            catch { return null; }   // offline, DNS, timeout: unknown, not a refusal
        }
    }

    /// <summary>The API-key fields of the install pages (Samsung, LG and Android TV share them):
    /// a label, what the key is for, a link to the official page, the box, and — where the
    /// service allows it without an account — a Test button with its ✓/✗ beside it.</summary>
    internal sealed class KeyFields
    {
        internal readonly StackPanel View = new StackPanel();
        private readonly Dictionary<string, TextBox> boxes = new Dictionary<string, TextBox>();
        private readonly Dictionary<string, TextBlock> results = new Dictionary<string, TextBlock>();
        private readonly Button testAll;
        private bool testing;

        internal KeyFields()
        {
            bool first = true;
            foreach (var def in KeyDefs.All)
            {
                if (!first) View.Children.Add(Ui.Separator(new Thickness(0)));
                first = false;
                View.Children.Add(Row(def));
            }
            View.Children.Add(Ui.Separator(new Thickness(0)));
            var foot = new StackPanel { Margin = new Thickness(0, 12, 0, 4) };
            testAll = new Button { Content = T("Test keys"), Style = Ui.Res<Style>("Button.Secondary"), HorizontalAlignment = HorizontalAlignment.Left };
            testAll.Click += async (s, e) => await TestAll();
            foot.Children.Add(testAll);
            foot.Children.Add(Ui.Text(T("Testing only asks each service whether the key is accepted; nothing is saved or sent anywhere else, and a key that cannot be checked (no network) never blocks installing."),
                                      "Secondary", new Thickness(2, 8, 0, 0)));
            // What left the TV's Settings (1.99.61) is edited on the Settings page of this
            // Setup and carried by the configuration package code; the Brasileirão team
            // still lives on the TV, and the backup code is made and restored there.
            foot.Children.Add(Ui.Text(T("Your YouTube channels, the screen saver album, the weather city and the rest of what left the TV's Settings are edited on the Settings page of this Setup, and the configuration package code built there carries them to the TV. Your Brasileirão team stays on the TV, and the settings backup code (AURB1) is created and restored on the TV itself (Ajustes › Sistema › Backup dos Ajustes). Reinstalling keeps everything on the TV."),
                                      "Secondary", new Thickness(2, 8, 0, 0)));
            View.Children.Add(foot);
        }

        private FrameworkElement Row(KeyDef def)
        {
            var g = new Grid { Margin = new Thickness(0, 12, 0, 12) };
            g.ColumnDefinitions.Add(new ColumnDefinition());
            g.ColumnDefinitions.Add(new ColumnDefinition { Width = new GridLength(290) });
            var t = new StackPanel { Margin = new Thickness(0, 0, 20, 0), VerticalAlignment = VerticalAlignment.Center };
            t.Children.Add(Ui.Text(T(def.Label), "Label"));
            t.Children.Add(Ui.Text(T(def.Help), "Secondary", new Thickness(0, 2, 0, 0)));
            var link = Ui.Text("", "Secondary", new Thickness(0, 2, 0, 0));
            Ui.Rich(link, T("Get it at [{0}]({1})", def.UrlText, def.Url));
            t.Children.Add(link);
            g.Children.Add(t);

            var right = new StackPanel { VerticalAlignment = VerticalAlignment.Center };
            var box = new TextBox { Tag = T("Not set") };
            boxes[def.Id] = box;
            right.Children.Add(box);
            if (def.Testable)
            {
                var line = new StackPanel { Orientation = Orientation.Horizontal, Margin = new Thickness(0, 6, 0, 0) };
                var test = new Button { Content = T("Test"), Style = Ui.Res<Style>("Button.Plain"), Margin = new Thickness(-10, 0, 0, 0) };
                var result = Ui.Text("", "Secondary");
                result.VerticalAlignment = VerticalAlignment.Center;
                results[def.Id] = result;
                string id = def.Id;
                test.Click += async (s, e) => await TestOne(id);
                box.TextChanged += (s, e) => { result.Text = ""; };
                line.Children.Add(test);
                line.Children.Add(result);
                right.Children.Add(line);
            }
            Grid.SetColumn(right, 1);
            g.Children.Add(right);
            return g;
        }

        internal void Fill(SavedKeys keys)
        {
            foreach (var def in KeyDefs.All) boxes[def.Id].Text = keys.Get(def.Id);
        }

        internal Dictionary<string, string> Values()
        {
            var v = new Dictionary<string, string>();
            foreach (var def in KeyDefs.All) v[def.Id] = KeyClean.Clean(def.Id, boxes[def.Id].Text);
            return v;
        }

        internal void FillValues(Dictionary<string, string> values)
        {
            foreach (var def in KeyDefs.All)
            {
                string v;
                if (values != null && values.TryGetValue(def.Id, out v)) boxes[def.Id].Text = v;
            }
        }

        /// <summary>The script arguments: every key, empty ones too (an empty key clears the old one).</summary>
        internal List<string> Args()
        {
            var args = new List<string>();
            foreach (var def in KeyDefs.All) { args.Add(def.Param); args.Add(KeyClean.Clean(def.Id, boxes[def.Id].Text)); }
            return args;
        }

        /// <summary>Every typed key, for the runner's redaction list: none may reach the log.</summary>
        internal List<string> Secrets()
        {
            var list = new List<string>();
            foreach (var def in KeyDefs.All) { list.Add(boxes[def.Id].Text.Trim()); list.Add(KeyClean.Clean(def.Id, boxes[def.Id].Text)); }
            return list;
        }

        private async Task TestOne(string id)
        {
            TextBlock result;
            if (!results.TryGetValue(id, out result)) return;
            string key = KeyClean.Clean(id, boxes[id].Text);
            if (key.Length == 0) { result.Text = T("Nothing to test yet."); return; }
            if (!KeyClean.FormatOk(id, key))
            {
                result.Text = "✗ " + T("Wrong shape ({0}): paste only the key, without its label", KeyClean.Hint(id, key));
                return;
            }
            if (id == "spotify") { result.Text = "✓ " + T("Shape OK ({0}); sign-in on the TV proves it", KeyClean.Hint(id, key)); return; }
            result.Text = T("Testing…");
            bool? ok = await KeyTest.Check(id, key);
            if (KeyClean.Clean(id, boxes[id].Text) != key) { result.Text = ""; return; }   // changed while testing
            result.Text = ok == true ? "✓ " + T("Accepted")
                        : ok == false ? "✗ " + T("Refused: check the key")
                        : "? " + T("Could not check (network?)");
        }

        private async Task TestAll()
        {
            if (testing) return;
            testing = true;
            testAll.IsEnabled = false;
            try
            {
                var pending = new List<Task>();
                foreach (var def in KeyDefs.All)
                    if (def.Testable && boxes[def.Id].Text.Trim().Length > 0) pending.Add(TestOne(def.Id));
                await Task.WhenAll(pending);
            }
            finally { testing = false; testAll.IsEnabled = true; }
        }
    }
}
