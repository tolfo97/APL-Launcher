using System;
using System.Collections.Generic;
using System.Globalization;
using System.Linq;
using System.Net.Http;
using System.Text.RegularExpressions;
using System.Threading.Tasks;
using System.Windows;
using System.Windows.Controls;
using System.Windows.Controls.Primitives;
using static APL.Setup.Strings;

namespace APL.Setup
{
    /// <summary>
    /// Settings (Ajustes): everything that left the TV's Settings in the lean TV (1.99.61),
    /// edited on the PC. Values are kept in SetupState (%APPDATA%\APL-Launcher\
    /// setup-settings.json, the Home Assistant token encrypted apart) in the exact shape
    /// the TV saves, ready for the configuration package (SettingsPackage.cs)
    /// to pack into an AURB1 code the TV applies.
    /// What the PC can reach on the screen through Vetro (fine picture/sound, remote
    /// buttons, installed apps, diagnostics) also acts/read there right away, in
    /// SettingsTv.cs; what it cannot reach is said plainly, never invented.
    /// API keys stay on the Install page (KeyFields, cleaning/validation of 1.99.59).
    /// </summary>
    internal sealed partial class SettingsPage : Page
    {
        private SetupState state;
        private readonly StackPanel sections;
        private readonly TextBlock stateText, saveResult;

        // Weather / region / wallpaper
        private TextBox cityBox;
        private StackPanel cityResults;
        private TextBlock cityNow;
        private Dictionary<string, object> weatherPlace;
        private ComboBox regionBox, shelfArtBox, shelfWallBox;
        // YouTube
        private TextBox channelsBox;
        private CheckBox ytMineToggle;
        // Screen saver (per profile)
        private ComboBox saverProfileBox;
        private readonly Dictionary<string, CheckBox> themeChecks = new Dictionary<string, CheckBox>();
        private readonly Dictionary<string, CheckBox> placeChecks = new Dictionary<string, CheckBox>();
        private CheckBox shuffleAerial, shuffleArt, shufflePhotos;
        private TextBox albumBox;
        private TextBox immichUrlBox, immichKeyBox, immichAlbumBox;
        private TextBlock immichResult;
        private ComboBox albumSecsBox;
        private TextBlock albumResult;
        private string saverProfileId = "p1";
        private Dictionary<string, object> paintedSaver;
        // Profiles
        private StackPanel profileRows;
        private List<SetupState.Profile> profiles = new List<SetupState.Profile>();
        private string currentProfile = "p1";
        // Home Assistant
        private TextBox haUrlBox, haTokenBox;
        private TextBlock haResult;

        // What the controls showed when the page opened: saving writes only what was
        // actually edited, so an untouched section never overwrites the TV's value
        // with a default when the package is applied.
        private string initialRegion, initialArt, initialWall, initialChannels, initialProfiles;
        private bool initialYtMine;

        private static readonly HttpClient Web = new HttpClient { Timeout = TimeSpan.FromSeconds(10) };

        internal SettingsPage(MainWindow main) : base(main, "settings", "SettingsPage.xaml")
        {
            sections = F<StackPanel>("Sections");
            stateText = F<TextBlock>("StateText");
            saveResult = F<TextBlock>("SaveResult");
            F<Button>("SaveButton").Click += (s, e) => Save();
            F<Button>("ReloadButton").Click += (s, e) => Reload();
            Reload();
        }

        private void Reload()
        {
            state = SetupState.Load();
            profiles = state.Profiles();
            currentProfile = state.CurrentProfileId();
            saverProfileId = currentProfile;
            weatherPlace = state.Pref("weatherPlace") as Dictionary<string, object>;
            sections.Children.Clear();
            sections.Children.Add(PackageCard());
            sections.Children.Add(WeatherCard());
            sections.Children.Add(YouTubeCard());
            sections.Children.Add(SaverCard());
            sections.Children.Add(ProfilesCard());
            sections.Children.Add(NativeCard());
            sections.Children.Add(RemoteCard());
            sections.Children.Add(HomeAssistantCard());
            sections.Children.Add(ArtworkCard());
            sections.Children.Add(AppsCard());
            sections.Children.Add(DiagnosticsCard());
            RefreshStateText();
            saveResult.Text = "";
        }

        private void RefreshStateText()
        {
            stateText.Text = T("Saved on this PC in {0} ({1} edited values). Build the configuration package below and apply its code on the TV; what you do not edit keeps the TV's value. Fine picture/sound and the remote buttons can also be applied to the TV right away, below. API keys stay on the Install page.",
                               SetupState.FilePath, state.CountEdits());
        }

        // ---------- small builders ----------

        private static Border Card(string title, string help)
        {
            var panel = new StackPanel();
            panel.Children.Add(Ui.Text(T(title), "H2"));
            if (help != null) panel.Children.Add(Ui.Text(T(help), "Secondary", new Thickness(0, 4, 0, 0)));
            return new Border { Style = Ui.Res<Style>("Card"), Margin = new Thickness(0, 16, 0, 0), Child = panel };
        }

        private static StackPanel Body(Border card) { return (StackPanel)card.Child; }

        private static FrameworkElement Row(string label, string help, FrameworkElement control)
        {
            var g = new Grid { Margin = new Thickness(0, 12, 0, 0) };
            g.ColumnDefinitions.Add(new ColumnDefinition());
            g.ColumnDefinitions.Add(new ColumnDefinition { Width = new GridLength(290) });
            var t = new StackPanel { Margin = new Thickness(0, 0, 20, 0), VerticalAlignment = VerticalAlignment.Center };
            t.Children.Add(Ui.Text(T(label), "Label"));
            if (help != null) t.Children.Add(Ui.Text(T(help), "Secondary", new Thickness(0, 2, 0, 0)));
            g.Children.Add(t);
            control.VerticalAlignment = VerticalAlignment.Center;
            Grid.SetColumn(control, 1);
            g.Children.Add(control);
            return g;
        }

        private static ComboBox Choice(IEnumerable<string> labels, int selected)
        {
            var box = new ComboBox();
            foreach (string label in labels) box.Items.Add(label);
            box.SelectedIndex = Math.Max(0, Math.Min(selected, box.Items.Count - 1));
            return box;
        }

        private static Button Btn(string text, string style, Action click)
        {
            var b = new Button { Content = T(text), Style = Ui.Res<Style>("Button." + style), HorizontalAlignment = HorizontalAlignment.Left };
            if (click != null) b.Click += (s, e) => click();
            return b;
        }

        private static string Str(object v) { return v as string ?? ""; }
        private static bool BoolOr(object v, bool fallback) { return v is bool ? (bool)v : fallback; }

        // ---------- weather, region, wallpaper ----------

        private Border WeatherCard()
        {
            var card = Card("Weather, Where to Watch and Wallpaper",
                            "The weather city, the country of the streaming services and the background behind every app. Showing the weather stays on the TV.");
            var body = Body(card);

            cityNow = Ui.Text("", "Secondary", new Thickness(0, 12, 0, 0));
            body.Children.Add(cityNow);
            PaintCity();
            var searchRow = new Grid { Margin = new Thickness(0, 8, 0, 0) };
            searchRow.ColumnDefinitions.Add(new ColumnDefinition());
            searchRow.ColumnDefinitions.Add(new ColumnDefinition { Width = GridLength.Auto });
            cityBox = new TextBox { Tag = T("City name") };
            if (weatherPlace != null) cityBox.Text = Str(Json.Get(weatherPlace, "name"));
            cityBox.KeyDown += (s, e) => { if (e.Key == System.Windows.Input.Key.Enter) SearchCity(); };
            searchRow.Children.Add(cityBox);
            var search = Btn("Search city", "Secondary", SearchCity);
            search.Margin = new Thickness(10, 0, 0, 0);
            Grid.SetColumn(search, 1);
            searchRow.Children.Add(search);
            body.Children.Add(searchRow);
            cityResults = new StackPanel();
            body.Children.Add(cityResults);
            body.Children.Add(Ui.Text(T("Found by Open-Meteo (no key, no account), the same service the TV asks. Picking a city also turns the weather on, as on the TV."),
                                      "Secondary", new Thickness(2, 8, 0, 0)));

            string region = Str(state.Pref("watchRegion"));
            int at = Array.IndexOf(SetupValidate.Regions, region.Length > 0 ? region : "BR");
            regionBox = Choice(new[] { "Brasil (BR)", "United States (US)", "Portugal (PT)", "España (ES)",
                                       "France (FR)", "United Kingdom (GB)", "México (MX)", "Argentina (AR)" }, at < 0 ? 0 : at);
            initialRegion = SetupValidate.Regions[Math.Max(0, regionBox.SelectedIndex)];
            body.Children.Add(Row("Where to Watch", "The country of the streaming services shown for each title (Globoplay, Netflix, Prime Video…), from TMDB. Data by JustWatch, via TMDB.", regionBox));

            string art = Str(state.Pref("shelfArt"));
            int artAt = Array.IndexOf(SetupValidate.ShelfArt, art.Length > 0 ? art : "sheets");
            shelfArtBox = Choice(new[] { T("Sheets of Light"), T("Large Logo"), T("Wallpaper"), T("Black") }, artAt < 0 ? 0 : artAt);
            initialArt = SetupValidate.ShelfArt[Math.Max(0, shelfArtBox.SelectedIndex)];
            body.Children.Add(Row("App Background", "Apps with their own artwork keep it. For the others: sheets of light, their logo, the wallpaper below, or plain black.", shelfArtBox));

            var walls = new List<string>(SetupValidate.ShelfWalls);
            string wall = Str(state.Pref("shelfWall"));
            if (wall.Length > 0 && !walls.Contains(wall)) walls.Add(wall);   // a USB picture / extra backdrop already chosen: kept, not invented
            shelfWallBox = Choice(walls.Select(WallLabel), Math.Max(0, walls.IndexOf(wall.Length > 0 ? wall : "pic:dusk")));
            shelfWallBox.Tag = walls;
            initialWall = walls[Math.Max(0, shelfWallBox.SelectedIndex)];
            body.Children.Add(Row("Wallpaper", "Behind every app, instead of their pictures. Choosing one turns App Background to Wallpaper, as on the TV.", shelfWallBox));
            body.Children.Add(Ui.Text(T("A picture of your own from a USB stick stays on the TV: the picture itself lives in the screen's storage, and this PC cannot take it or send a new one yet. If it is the wallpaper chosen there, it is kept above as it is."),
                                      "Secondary", new Thickness(2, 8, 0, 0)));
            return card;
        }

        private static string WallLabel(string id)
        {
            switch (id)
            {
                case "aerial": return T("Aerial (Video)");
                case "pic:dusk": return T("Dusk");
                case "pic:linen": return T("Linen");
                case "pic:forest": return T("Forest");
                case "pic:night": return T("Night");
                case "grad:blue": return T("Blue Gradient");
                case "grad:sunset": return T("Sunset Gradient");
                case "grad:mint": return T("Mint Gradient");
                case "grad:purple": return T("Purple Gradient");
                case "grad:graphite": return T("Graphite Gradient");
                default: return id.StartsWith("user:", StringComparison.Ordinal)
                    ? T("My Picture (on the TV)") + " · " + id : id;
            }
        }

        private void PaintCity()
        {
            cityNow.Text = weatherPlace == null
                ? T("No city chosen here yet: the TV keeps the one it has.")
                : T("City: {0} ({1})", Str(Json.Get(weatherPlace, "name")), Str(Json.Get(weatherPlace, "region")));
        }

        private async void SearchCity()
        {
            string q = cityBox.Text.Trim();
            if (q.Length < 2) return;
            cityResults.Children.Clear();
            cityResults.Children.Add(Ui.Text(T("Searching…"), "Secondary", new Thickness(2, 8, 0, 0)));
            try
            {
                string url = "https://geocoding-api.open-meteo.com/v1/search?name=" + Uri.EscapeDataString(q) +
                             "&count=6&language=" + (Strings.Portuguese ? "pt" : Strings.French ? "fr" : "en") + "&format=json";
                string body = await Web.GetStringAsync(url).ConfigureAwait(true);
                object json;
                var found = new List<Dictionary<string, object>>();
                if (Json.TryParse(body, out json))
                {
                    foreach (object r in Json.List(json, "results"))
                    {
                        if (!(Json.Get(r, "latitude") is double)) continue;
                        string region = string.Join(", ", new[] { Json.Str(r, "admin1"), Json.Str(r, "country") }
                            .Where(x => !string.IsNullOrEmpty(x)));
                        found.Add(new Dictionary<string, object>
                        {
                            { "name", Json.Str(r, "name") ?? "" }, { "region", region },
                            { "cc", (Json.Str(r, "country_code") ?? "").ToUpperInvariant() },
                            { "lat", (double)Json.Get(r, "latitude") }, { "lon", (double)Json.Get(r, "longitude") }
                        });
                    }
                }
                cityResults.Children.Clear();
                if (found.Count == 0)
                {
                    cityResults.Children.Add(Ui.Text(T("No city found with that name."), "Secondary", new Thickness(2, 8, 0, 0)));
                    return;
                }
                foreach (var place in found)
                {
                    var pick = place;
                    var b = Btn(Str(pick["name"]) + " · " + Str(pick["region"]), "Plain", () =>
                    {
                        weatherPlace = pick;
                        cityBox.Text = Str(pick["name"]);
                        cityResults.Children.Clear();
                        PaintCity();
                    });
                    b.Margin = new Thickness(-10, 2, 0, 0);
                    cityResults.Children.Add(b);
                }
            }
            catch (Exception ex)
            {
                Log.Error("weather city search", ex);
                cityResults.Children.Clear();
                cityResults.Children.Add(Ui.Text(T("No answer from the weather service: {0}", T("no network")), "Secondary", new Thickness(2, 8, 0, 0)));
            }
        }

        // ---------- YouTube channels ----------

        private Border YouTubeCard()
        {
            var card = Card("YouTube Channels",
                            "The channels whose newest videos appear in TizenTube's Top Shelf: one @handle per line. A pasted channel address keeps only its handle.");
            var body = Body(card);
            var saved = Json.List(state.Prefs, "ytChannels").Select(x => x as string).Where(x => x != null).ToList();
            channelsBox = new TextBox
            {
                Text = string.Join("\n", saved.Select(h => "@" + h)),
                AcceptsReturn = true, Height = 150, VerticalScrollBarVisibility = ScrollBarVisibility.Auto,
                Tag = T("@channel, one per line")
            };
            body.Children.Add(channelsBox);
            initialChannels = channelsBox.Text;
            ytMineToggle = new CheckBox { Style = Ui.Res<Style>("Toggle"), IsChecked = BoolOr(state.Pref("ytMine"), true) };
            initialYtMine = ytMineToggle.IsChecked == true;
            body.Children.Add(Row("YouTube: My Channels", "TizenTube's Top Shelf shows the newest videos of these channels, not the trending ones. Needs a YouTube key (Install page). Turning it on/off also stays on the TV.", ytMineToggle));
            if (saved.Count == 0)
                body.Children.Add(Ui.Text(T("No list saved here yet: the TV keeps the list it already has. Saving an empty list here clears it on the TV when the package is applied."),
                                          "Secondary", new Thickness(2, 8, 0, 0)));
            return card;
        }

        // ---------- screen saver (per profile: aerialHidden and the Shuffle/album prefs are profile keys) ----------

        private Border SaverCard()
        {
            var card = Card("Screen Saver: Aerial, Shuffle and Photos",
                            "Which Aerial themes and places show, what Shuffle mixes, and the photo album. Type, Preview and Showing stay on the TV. These choices are per profile, as on the TV.");
            var body = Body(card);
            saverProfileBox = Choice(profiles.Select(p => p.Name.Length > 0 ? p.Name : p.Id),
                                     Math.Max(0, profiles.FindIndex(p => p.Id == saverProfileId)));
            saverProfileBox.SelectionChanged += (s, e) =>
            {
                if (saverProfileBox.SelectedIndex < 0 || saverProfileBox.SelectedIndex >= profiles.Count) return;
                CollectSaver();   // keep what was edited for the profile being left
                saverProfileId = profiles[saverProfileBox.SelectedIndex].Id;
                PaintSaver();
            };
            body.Children.Add(Row("Profile", "The profile these screen saver choices belong to.", saverProfileBox));

            body.Children.Add(Ui.Text(T("Aerial Themes"), "Label", new Thickness(0, 16, 0, 4)));
            themeChecks.Clear();
            var themeNames = new Dictionary<string, string>
            {
                { "cityscape", "Cities" }, { "space", "Earth from Space" },
                { "underwater", "Underwater" }, { "landscape", "Landscapes" }
            };
            foreach (string theme in SetupValidate.AerialThemes)
            {
                var check = new CheckBox { Content = T(themeNames[theme]), Margin = new Thickness(0, 4, 0, 0) };
                themeChecks[theme] = check;
                body.Children.Add(check);
            }
            body.Children.Add(Ui.Text(T("Choose Places"), "Label", new Thickness(0, 16, 0, 4)));
            placeChecks.Clear();
            var grid = new UniformGrid { Columns = 3 };
            foreach (string place in SetupValidate.AerialPlaces)
            {
                var check = new CheckBox { Content = T(place), Margin = new Thickness(0, 4, 8, 0) };
                placeChecks[place] = check;
                grid.Children.Add(check);
            }
            body.Children.Add(grid);
            body.Children.Add(Ui.Text(T("Unchecked themes and places are hidden, as on the TV. Hiding everything leaves photos instead."),
                                      "Secondary", new Thickness(2, 8, 0, 0)));

            body.Children.Add(Ui.Text(T("Shuffle Sources"), "Label", new Thickness(0, 16, 0, 4)));
            shuffleAerial = new CheckBox { Content = T("Aerial Videos"), Margin = new Thickness(0, 4, 0, 0) };
            shuffleArt = new CheckBox { Content = T("App Artwork"), Margin = new Thickness(0, 4, 0, 0) };
            shufflePhotos = new CheckBox { Content = T("Photos"), Margin = new Thickness(0, 4, 0, 0) };
            body.Children.Add(shuffleAerial);
            body.Children.Add(shuffleArt);
            body.Children.Add(shufflePhotos);

            albumBox = new TextBox { Tag = "https://…" };
            body.Children.Add(Row("Photo Album Address", "One image address, or the address of a JSON list of image addresses (a list of addresses, or of {url, title}). No account needed. Empty keeps only the launcher wallpapers.", albumBox));
            albumSecsBox = Choice(SetupValidate.PhotoSecs.Select(n => T("{0} seconds", n)), 1);
            body.Children.Add(Row("Time per Photo", "How long each photo and artwork stays. Aerial videos in Shuffle play a short segment.", albumSecsBox));
            var testRow = new StackPanel { Orientation = Orientation.Horizontal, Margin = new Thickness(0, 12, 0, 0) };
            testRow.Children.Add(Btn("Test album", "Secondary", TestAlbum));
            albumResult = Ui.Text("", "Secondary", new Thickness(12, 0, 0, 0));
            albumResult.VerticalAlignment = VerticalAlignment.Center;
            testRow.Children.Add(albumResult);
            body.Children.Add(testRow);

            body.Children.Add(Ui.Text(T("Immich"), "Label", new Thickness(0, 20, 0, 4)));
            body.Children.Add(Ui.Text(T("Your own Immich server feeds Photos and Shuffle. The API key (in Immich: Account Settings, API Keys) is kept encrypted on this PC, never in the settings file and never in a log; it travels only in the warned variant of the package, like the Home Assistant token. Google Photos is not connected: since March 2025 Google's Library API only sees media an app created itself, and the official Picker API needs your own Google Cloud OAuth project plus picking photos interactively each session — the album address above and Immich are the ways in."),
                                      "Secondary", new Thickness(2, 0, 0, 0)));
            immichUrlBox = new TextBox { Text = Str(Json.Get(state.Requests, "immichUrl")), Tag = "http://192.168.1.10:2283" };
            body.Children.Add(Row("Immich Address", null, immichUrlBox));
            immichKeyBox = new TextBox { Tag = state.ImmichKeySaved ? T("Saved (type to replace)") : T("Paste the API key") };
            body.Children.Add(Row("Immich API Key", "Paste only the key; a label or quotes around it are cleaned.", immichKeyBox));
            immichAlbumBox = new TextBox { Text = Str(Json.Get(state.Requests, "immichAlbum")), Tag = T("Album id (optional)") };
            body.Children.Add(Row("Immich Album", "Optional: the album id from its Immich address. Empty shows random photos from the library.", immichAlbumBox));
            var immichRow = new StackPanel { Orientation = Orientation.Horizontal, Margin = new Thickness(0, 12, 0, 0) };
            immichRow.Children.Add(Btn("Test Immich", "Secondary", TestImmich));
            var forget = Btn("Forget Immich key", "Plain", () =>
            {
                state.SaveImmichKey(null);
                immichKeyBox.Text = "";
                immichKeyBox.Tag = T("Paste the API key");
                immichResult.Text = T("Immich key forgotten on this PC. The TV keeps the one it has until the package is applied.");
            });
            forget.Margin = new Thickness(6, 0, 0, 0);
            immichRow.Children.Add(forget);
            immichResult = Ui.Text(state.ImmichKeySaved ? T("An Immich key is saved on this PC.") : "", "Secondary", new Thickness(12, 0, 0, 0));
            immichResult.VerticalAlignment = VerticalAlignment.Center;
            immichRow.Children.Add(immichResult);
            body.Children.Add(immichRow);
            PaintSaver();
            return card;
        }

        private Dictionary<string, object> SaverPrefs()
        {
            object raw;
            return state.Data.TryGetValue("apl.prefs." + saverProfileId, out raw)
                ? raw as Dictionary<string, object> ?? new Dictionary<string, object>()
                : new Dictionary<string, object>();
        }

        private void PaintSaver()
        {
            var prefs = SaverPrefs();
            var hidden = new HashSet<string>(Json.List(prefs, "aerialHidden").Select(x => x as string).Where(x => x != null));
            foreach (var kv in themeChecks) kv.Value.IsChecked = !hidden.Contains(kv.Key);
            foreach (var kv in placeChecks) kv.Value.IsChecked = !hidden.Contains(kv.Key);
            shuffleAerial.IsChecked = BoolOr(Json.Get(prefs, "saverShuffleAerial"), true);
            shuffleArt.IsChecked = BoolOr(Json.Get(prefs, "saverShuffleArt"), true);
            shufflePhotos.IsChecked = BoolOr(Json.Get(prefs, "saverShufflePhotos"), true);
            albumBox.Text = Str(Json.Get(prefs, "saverPhotoUrl"));
            int secs = Json.Int(prefs, "saverPhotoSecs");
            int at = Array.IndexOf(SetupValidate.PhotoSecs, secs == 0 ? 14 : secs);
            albumSecsBox.SelectedIndex = at < 0 ? 1 : at;
            albumResult.Text = "";
            paintedSaver = SaverValues();
        }

        private Dictionary<string, object> SaverValues()
        {
            var hidden = new List<object>();
            foreach (var kv in themeChecks) if (kv.Value.IsChecked != true) hidden.Add(kv.Key);
            foreach (var kv in placeChecks) if (kv.Value.IsChecked != true) hidden.Add(kv.Key);
            return new Dictionary<string, object>
            {
                { "aerialHidden", hidden },
                { "saverShuffleAerial", shuffleAerial.IsChecked == true },
                { "saverShuffleArt", shuffleArt.IsChecked == true },
                { "saverShufflePhotos", shufflePhotos.IsChecked == true },
                { "saverPhotoUrl", albumBox.Text.Trim() },
                { "saverPhotoSecs", (double)SetupValidate.PhotoSecs[Math.Max(0, albumSecsBox.SelectedIndex)] }
            };
        }

        /// <summary>Only the keys actually changed since the paint are written: an untouched
        /// theme list never overwrites the TV's with "everything shown".</summary>
        private void CollectSaver()
        {
            if (paintedSaver == null) return;
            var now = SaverValues();
            var changed = now.Where(kv =>
                SetupState.WriteJson(kv.Value, 0) != SetupState.WriteJson(paintedSaver[kv.Key], 0)).ToList();
            if (changed.Count == 0) return;
            var prefs = state.ProfilePrefs(saverProfileId);
            foreach (var kv in changed) prefs[kv.Key] = kv.Value;
            paintedSaver = now;
        }

        private async void TestImmich()
        {
            string error;
            string url = SetupValidate.HaUrl(immichUrlBox.Text, out error);
            if (error != null || url.Length == 0)
            {
                immichResult.Text = "✗ " + T("Type the Immich address first, like http://192.168.1.10:2283.");
                return;
            }
            string key = SetupValidate.CleanImmichKey(immichKeyBox.Text);
            if (key.Length == 0) key = SetupState.ImmichKey() ?? "";
            if (key.Length == 0)
            {
                immichResult.Text = T("Paste the Immich API key first.");
                return;
            }
            if (!SetupValidate.ImmichKeyShape(key))
            {
                immichResult.Text = "✗ " + T("That does not look like an Immich API key: paste only the key, without its label.");
                return;
            }
            immichResult.Text = T("Testing…");
            try
            {
                string album = immichAlbumBox.Text.Trim();
                string path = album.Length > 0 ? "/api/albums/" + Uri.EscapeDataString(album)
                                               : "/api/search/random";
                using (var req = new HttpRequestMessage(
                    album.Length > 0 ? HttpMethod.Get : HttpMethod.Post, url + path))
                {
                    req.Headers.TryAddWithoutValidation("x-api-key", key);
                    if (album.Length == 0)
                        req.Content = new StringContent("{\"size\":5,\"type\":\"IMAGE\"}",
                                                        System.Text.Encoding.UTF8, "application/json");
                    using (var resp = await Web.SendAsync(req).ConfigureAwait(true))
                    {
                        if (resp.IsSuccessStatusCode)
                        {
                            string body = await resp.Content.ReadAsStringAsync().ConfigureAwait(true);
                            object json;
                            int n = 0;
                            if (Json.TryParse(body, out json))
                            {
                                var list = json as System.Collections.Generic.List<object>
                                           ?? Json.List(json, "assets");
                                foreach (object item in list)
                                {
                                    string type = Json.Str(item, "type");
                                    if (type == null || type == "IMAGE") n++;
                                }
                            }
                            immichResult.Text = "✓ " + T("Immich connected: {0} photos ready for the screen saver.", n);
                        }
                        else if ((int)resp.StatusCode == 401 || (int)resp.StatusCode == 403)
                            immichResult.Text = "✗ " + T("Immich refused that API key. Create one in Immich under Account Settings, API Keys.");
                        else
                            immichResult.Text = "✗ " + T("Immich answered {0}.", (int)resp.StatusCode);
                    }
                }
            }
            catch (Exception ex)
            {
                Log.Error("immich test", ex);   // the exception carries no key
                immichResult.Text = "? " + T("Could not check (network?)");
            }
        }

        private async void TestAlbum()
        {
            string url = albumBox.Text.Trim();
            if (url.Length == 0) { albumResult.Text = T("Empty: only the launcher wallpapers show."); return; }
            if (!SetupValidate.AlbumUrl(url)) { albumResult.Text = "✗ " + T("That address doesn't look right. Nothing was saved."); return; }
            albumResult.Text = T("Testing…");
            try
            {
                using (var resp = await Web.GetAsync(url).ConfigureAwait(true))
                {
                    if (!resp.IsSuccessStatusCode)
                    {
                        albumResult.Text = "✗ " + T("The address answered {0}.", (int)resp.StatusCode);
                        return;
                    }
                    string type = resp.Content.Headers.ContentType != null ? resp.Content.Headers.ContentType.MediaType : "";
                    if (type.StartsWith("image/", StringComparison.OrdinalIgnoreCase))
                    {
                        albumResult.Text = "✓ " + T("One image, as the TV expects.");
                        return;
                    }
                    string body = await resp.Content.ReadAsStringAsync().ConfigureAwait(true);
                    object json;
                    if (body.Length < 2000000 && Json.TryParse(body, out json))
                    {
                        var items = json as List<object> ?? Json.List(json, "photos");
                        if (items.Count == 0) items = Json.List(json, "items");
                        albumResult.Text = items.Count > 0
                            ? "✓ " + T("A list of {0} photos, as the TV expects.", items.Count)
                            : "✗ " + T("That address is not an image nor a list of image addresses.");
                        return;
                    }
                    albumResult.Text = "✗ " + T("That address is not an image nor a list of image addresses.");
                }
            }
            catch (Exception ex)
            {
                Log.Error("album test", ex);
                albumResult.Text = "? " + T("Could not check (network?)");
            }
        }

        // ---------- profiles ----------

        private Border ProfilesCard()
        {
            var card = Card("Household Profiles",
                            "Create, rename, recolor or delete a profile. Each one keeps its own Home Screen, preferences and recent apps; switching profile stays on the TV. A profile's own layout and hidden apps stay on the TV and are not touched here.");
            var body = Body(card);
            profileRows = new StackPanel();
            body.Children.Add(profileRows);
            var add = Btn("Add profile", "Secondary", () =>
            {
                CollectProfiles();
                int n = 1;
                string id;
                do { id = "p" + (++n); } while (profiles.Any(p => p.Id == id));
                profiles.Add(new SetupState.Profile
                {
                    Id = id,
                    Name = T("Profile {0}", profiles.Count + 1),
                    Color = SetupState.ProfileColors[profiles.Count % SetupState.ProfileColors.Length]
                });
                PaintProfiles();
                RefreshSaverProfiles();
            });
            add.Margin = new Thickness(0, 14, 0, 0);
            body.Children.Add(add);
            PaintProfiles();
            initialProfiles = ProfilesKey();
            return card;
        }

        private string ProfilesKey()
        {
            return currentProfile + "|" + string.Join(";", profiles.Select(p =>
                p.Id + ":" + p.Name + ":" + p.Color + ":" + p.Kid + ":" + p.Avatar));
        }

        private void PaintProfiles()
        {
            profileRows.Children.Clear();
            foreach (var profile in profiles)
            {
                var p = profile;
                var g = new Grid { Margin = new Thickness(0, 12, 0, 0) };
                g.ColumnDefinitions.Add(new ColumnDefinition { Width = new GridLength(36) });
                g.ColumnDefinitions.Add(new ColumnDefinition());
                g.ColumnDefinitions.Add(new ColumnDefinition { Width = new GridLength(150) });
                g.ColumnDefinitions.Add(new ColumnDefinition { Width = new GridLength(130) });
                g.ColumnDefinitions.Add(new ColumnDefinition { Width = GridLength.Auto });

                var dot = Ui.Dot("Accent", 26);
                try { dot.Fill = new System.Windows.Media.SolidColorBrush(
                    (System.Windows.Media.Color)System.Windows.Media.ColorConverter.ConvertFromString(p.Color)); }
                catch { }
                dot.VerticalAlignment = VerticalAlignment.Center;
                g.Children.Add(dot);

                var name = new TextBox { Text = p.Name, Tag = T("Name"), Margin = new Thickness(0, 0, 10, 0) };
                name.TextChanged += (s, e) => p.Name = name.Text;
                Grid.SetColumn(name, 1);
                g.Children.Add(name);

                var color = Choice(SetupState.ProfileColors, Math.Max(0, Array.IndexOf(SetupState.ProfileColors, p.Color.ToLowerInvariant())));
                color.Margin = new Thickness(0, 0, 10, 0);
                color.SelectionChanged += (s, e) =>
                {
                    if (color.SelectedIndex >= 0) { p.Color = SetupState.ProfileColors[color.SelectedIndex]; PaintProfiles(); }
                };
                Grid.SetColumn(color, 2);
                g.Children.Add(color);

                var kid = Choice(new[] { T("No age limit"), T("Kids up to {0}", 7), T("Kids up to {0}", 12), T("Kids up to {0}", 15) },
                                 p.Kid == 7 ? 1 : p.Kid == 12 ? 2 : p.Kid == 15 ? 3 : 0);
                kid.Margin = new Thickness(0, 0, 10, 0);
                kid.SelectionChanged += (s, e) => p.Kid = new[] { 0, 7, 12, 15 }[Math.Max(0, kid.SelectedIndex)];
                Grid.SetColumn(kid, 3);
                g.Children.Add(kid);

                var actions = new StackPanel { Orientation = Orientation.Horizontal, VerticalAlignment = VerticalAlignment.Center };
                if (p.Id == currentProfile)
                {
                    var now = Ui.Text(T("Current"), "Secondary");
                    now.VerticalAlignment = VerticalAlignment.Center;
                    actions.Children.Add(now);
                }
                else
                {
                    actions.Children.Add(Btn("Make current", "Plain", () => { currentProfile = p.Id; PaintProfiles(); }));
                }
                var remove = Btn("Remove", "Plain", async () =>
                {
                    if (profiles.Count < 2) return;
                    bool yes = await Main.Ask(T("Remove this profile?"),
                        T("{0} and its screen saver choices here go away. On the TV, applying the package removes the profile and its preferences there too.", p.Name),
                        T("Remove"), danger: true, glyph: "\uE74D", tileColor: "Red");
                    if (!yes) return;
                    CollectProfiles();
                    profiles.Remove(p);
                    if (currentProfile == p.Id) currentProfile = profiles[0].Id;
                    if (saverProfileId == p.Id) saverProfileId = currentProfile;
                    PaintProfiles();
                    RefreshSaverProfiles();
                    PaintSaver();
                });
                remove.IsEnabled = profiles.Count > 1;
                actions.Children.Add(remove);
                Grid.SetColumn(actions, 4);
                g.Children.Add(actions);
                profileRows.Children.Add(g);
            }
        }

        private void CollectProfiles() { /* names/colors/kid are kept live by their controls */ }

        private void RefreshSaverProfiles()
        {
            if (saverProfileBox == null) return;
            saverProfileBox.Items.Clear();
            foreach (var p in profiles) saverProfileBox.Items.Add(p.Name.Length > 0 ? p.Name : p.Id);
            saverProfileBox.SelectedIndex = Math.Max(0, profiles.FindIndex(p => p.Id == saverProfileId));
        }

        // ---------- Home Assistant ----------

        private Border HomeAssistantCard()
        {
            var card = Card("Home Assistant",
                            "The address and the long-lived access token (in Home Assistant: Profile, Security, Long-lived access tokens). The token is kept encrypted on this PC, never in the settings file and never in a log; it travels only in the warned variant of the configuration package, like the API keys.");
            var body = Body(card);
            haUrlBox = new TextBox { Text = Str(Json.Get(state.Requests, "haUrl")), Tag = "http://homeassistant.local:8123" };
            body.Children.Add(Row("Address", null, haUrlBox));
            haTokenBox = new TextBox { Tag = state.HaTokenSaved ? T("Saved (type to replace)") : T("Paste the token") };
            body.Children.Add(Row("Long-lived access token", "Paste only the token; a label or quotes around it are cleaned, as with the API keys.", haTokenBox));
            var row = new StackPanel { Orientation = Orientation.Horizontal, Margin = new Thickness(0, 12, 0, 0) };
            row.Children.Add(Btn("Test connection", "Secondary", TestHa));
            var clear = Btn("Forget token", "Plain", () =>
            {
                state.SaveHaToken(null);
                haTokenBox.Text = "";
                haTokenBox.Tag = T("Paste the token");
                haResult.Text = T("Token forgotten on this PC. The TV keeps the one it has until the package is applied.");
            });
            clear.Margin = new Thickness(6, 0, 0, 0);
            row.Children.Add(clear);
            haResult = Ui.Text(state.HaTokenSaved ? T("A token is saved on this PC.") : "", "Secondary", new Thickness(12, 0, 0, 0));
            haResult.VerticalAlignment = VerticalAlignment.Center;
            row.Children.Add(haResult);
            body.Children.Add(row);
            return card;
        }

        private async void TestHa()
        {
            string error;
            string url = SetupValidate.HaUrl(haUrlBox.Text, out error);
            if (error != null) { haResult.Text = "✗ " + T(error); return; }
            string token = SetupValidate.CleanHaToken(haTokenBox.Text);
            if (token.Length == 0) token = SetupState.HaToken() ?? "";
            if (url.Length == 0 || token.Length == 0)
            {
                haResult.Text = T("Type the address and the token first.");
                return;
            }
            if (!SetupValidate.HaTokenShape(token))
            {
                haResult.Text = "✗ " + T("That does not look like a long-lived token ({0}): paste only the token, without its label",
                                         KeyClean.Hint("anilist", token));
                return;
            }
            haResult.Text = T("Testing…");
            try
            {
                string origin = new Uri(url).GetLeftPart(UriPartial.Authority);
                using (var req = new HttpRequestMessage(HttpMethod.Get, origin + "/api/states"))
                {
                    req.Headers.TryAddWithoutValidation("Authorization", "Bearer " + token);
                    using (var resp = await Web.SendAsync(req).ConfigureAwait(true))
                    {
                        if (resp.IsSuccessStatusCode)
                        {
                            // Read-only: count entities and the ones the house can
                            // control on the TV. The token never reaches the screen.
                            string body = await resp.Content.ReadAsStringAsync().ConfigureAwait(true);
                            object json;
                            int total = 0, controllable = 0;
                            var domains = new System.Collections.Generic.HashSet<string>
                                { "light", "switch", "fan", "climate", "media_player", "scene",
                                  "cover", "lock", "input_boolean", "automation" };
                            var list = Json.TryParse(body, out json)
                                ? json as System.Collections.Generic.List<object> : null;
                            if (list != null)
                            {
                                foreach (object item in list)
                                {
                                    string id = Json.Str(item, "entity_id");
                                    if (string.IsNullOrEmpty(id)) continue;
                                    total++;
                                    if (domains.Contains(id.Split('.')[0])) controllable++;
                                }
                            }
                            haResult.Text = "✓ " + T("Home Assistant accepted the token: {0} entities, {1} the house can control on the TV.",
                                                     total, controllable);
                        }
                        else
                        {
                            haResult.Text = (int)resp.StatusCode == 401 ? "✗ " + T("Home Assistant refused that token.")
                                : "✗ " + T("Home Assistant answered {0}.", (int)resp.StatusCode);
                        }
                    }
                }
            }
            catch (Exception ex)
            {
                Log.Error("home assistant test", ex);   // the exception carries no token
                haResult.Text = "? " + T("Could not check (network?)");
            }
        }

        // ---------- save ----------

        /// <returns>True when everything validated and was saved.</returns>
        private bool Save()
        {
            var errors = new List<string>();

            if (weatherPlace != null)
            {
                string err = SetupValidate.WeatherPlace(Str(Json.Get(weatherPlace, "name")), Str(Json.Get(weatherPlace, "region")),
                    Str(Json.Get(weatherPlace, "cc")),
                    Json.Get(weatherPlace, "lat") is double ? (double)Json.Get(weatherPlace, "lat") : 999,
                    Json.Get(weatherPlace, "lon") is double ? (double)Json.Get(weatherPlace, "lon") : 999);
                if (err != null) errors.Add(T(err));
                else
                {
                    state.SetPref("weatherPlace", weatherPlace);
                    state.SetPref("weather", true);
                }
            }
            string region = SetupValidate.Regions[Math.Max(0, regionBox.SelectedIndex)];
            if (region != initialRegion) state.SetPref("watchRegion", region);
            var walls = (List<string>)shelfWallBox.Tag;
            string wall = walls[Math.Max(0, shelfWallBox.SelectedIndex)];
            string art = SetupValidate.ShelfArt[Math.Max(0, shelfArtBox.SelectedIndex)];
            if (wall != initialWall)
            {
                state.SetPref("shelfWall", wall);
                // Choosing a wallpaper turns App Background to Wallpaper, as on the TV.
                if (art == initialArt) { art = "wall"; shelfArtBox.SelectedIndex = Array.IndexOf(SetupValidate.ShelfArt, "wall"); }
            }
            if (art != initialArt) state.SetPref("shelfArt", art);

            string channelError;
            var channels = SetupValidate.Channels(channelsBox.Text, out channelError);
            if (channelError != null) errors.Add(channelError.StartsWith("\u0001", StringComparison.Ordinal)
                    ? T("\"{0}\" does not look like a YouTube @handle (3 to 30 letters, numbers, dots, dashes).", channelError.Substring(1))
                    : T(channelError));
            else
            {
                if (channelsBox.Text != initialChannels)
                    state.SetPref("ytChannels", channels.Cast<object>().ToList());
                if ((ytMineToggle.IsChecked == true) != initialYtMine)
                    state.SetPref("ytMine", ytMineToggle.IsChecked == true);
            }

            CollectSaver();
            if (!SetupValidate.AlbumUrl(albumBox.Text))
                errors.Add(T("That address doesn't look right. Nothing was saved."));

            CollectProfiles();
            if (ProfilesKey() != initialProfiles)
            {
                string profileError = SetupValidate.Profiles(profiles, currentProfile);
                if (profileError != null) errors.Add(T(profileError));
                else state.SetProfiles(profiles, currentProfile);
            }

            CollectNative(errors);
            CollectRemote(errors);
            CollectArtwork();

            string haError;
            string haUrl = SetupValidate.HaUrl(haUrlBox.Text, out haError);
            if (haError != null) errors.Add(T(haError));
            else if (haUrl.Length > 0) state.Requests["haUrl"] = haUrl;
            else state.Requests.Remove("haUrl");
            string token = SetupValidate.CleanHaToken(haTokenBox.Text);
            if (token.Length > 0)
            {
                if (!SetupValidate.HaTokenShape(token))
                    errors.Add(T("That does not look like a long-lived token ({0}): paste only the token, without its label",
                                 KeyClean.Hint("anilist", token)));
                else
                {
                    state.SaveHaToken(token);
                    haTokenBox.Text = "";
                    haTokenBox.Tag = T("Saved (type to replace)");
                }
            }

            string immichError;
            string immichUrl = SetupValidate.HaUrl(immichUrlBox.Text, out immichError);
            if (immichError != null) errors.Add(T("That Immich address doesn't look right. Nothing was saved."));
            else if (immichUrl.Length > 0) state.Requests["immichUrl"] = immichUrl;
            else state.Requests.Remove("immichUrl");
            string immichAlbum = immichAlbumBox.Text.Trim();
            if (immichAlbum.Length > 0 && !System.Text.RegularExpressions.Regex.IsMatch(immichAlbum, "^[A-Za-z0-9-]{8,64}$"))
                errors.Add(T("That does not look like an Immich album id. Nothing was saved."));
            else state.Requests["immichAlbum"] = immichAlbum;
            string immichKey = SetupValidate.CleanImmichKey(immichKeyBox.Text);
            if (immichKey.Length > 0)
            {
                if (!SetupValidate.ImmichKeyShape(immichKey))
                    errors.Add(T("That does not look like an Immich API key: paste only the key, without its label."));
                else
                {
                    state.SaveImmichKey(immichKey);
                    immichKeyBox.Text = "";
                    immichKeyBox.Tag = T("Saved (type to replace)");
                }
            }

            if (errors.Count > 0)
            {
                saveResult.Text = "✗ " + string.Join("\n✗ ", errors);
                Reveal(saveResult);
                return false;
            }
            try
            {
                state.Save();
                RefreshStateText();
                saveResult.Text = "✓ " + T("Saved. Build the configuration package above and apply its code on the TV; until then, what is already on the TV keeps working.");
            }
            catch (Exception ex)
            {
                Log.Error("setup settings save", ex);
                saveResult.Text = "✗ " + ex.Message;
                Reveal(saveResult);
                return false;
            }
            Reveal(saveResult);
            return true;
        }
    }
}
