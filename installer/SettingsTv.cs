using System;
using System.Collections.Generic;
using System.Globalization;
using System.Linq;
using System.Net.NetworkInformation;
using System.Text.RegularExpressions;
using System.Threading.Tasks;
using System.Windows;
using System.Windows.Controls;
using static APL.Setup.Strings;

namespace APL.Setup
{
    /// <summary>
    /// The Settings sections that talk to the screen from this PC through Vetro:
    /// fine picture/sound (the screen's own avoc settings, read and written with the
    /// same commands system.js uses), the remote buttons (Vetro /remap rules), the
    /// installed-apps list (Vetro /apps), artwork search (a request for the package;
    /// the search itself runs on the TV) and diagnostics (what this PC can really
    /// read: Vetro /status, /apps, /remap and shell answers — never invented TV data).
    /// Samsung only: on LG/Android these cards say so instead of pretending.
    /// </summary>
    internal sealed partial class SettingsPage
    {
        private bool Samsung { get { return Main.Platform == "tizen"; } }
        private string TvIp { get { return Main.Ip ?? ""; } }

        private TextBlock SamsungOnly(StackPanel body)
        {
            var note = Ui.Text(T("This part talks to a Samsung TV through Vetro. On LG and Android TV it is not available from the PC yet; the values above are still saved for the configuration package."),
                               "Secondary", new Thickness(0, 12, 0, 0));
            body.Children.Add(note);
            return note;
        }

        private async Task<string> Exec(string cmd, int timeoutMs = 30000)
        {
            return await Vetro.ExecAsync(TvIp, cmd, timeoutMs).ConfigureAwait(true);
        }

        // ---------- fine picture and sound ----------

        private sealed class NativeRow
        {
            public SetupValidate.NativeDef Def;
            public CheckBox Set;
            public Slider Slider;
            public ComboBox Choice;
            public TextBlock Value;
            public int Current()
            {
                if (Choice != null) return Def.Choices[Math.Max(0, Choice.SelectedIndex)];
                int v = (int)Math.Round(Slider.Value);
                if (Def.Step > 1) v = Def.Min + (int)Math.Round((double)(v - Def.Min) / Def.Step) * Def.Step;
                return Math.Max(Def.Min, Math.Min(Def.Max, v));
            }
            public void Show(int v)
            {
                if (Choice != null)
                {
                    int at = Array.IndexOf(Def.Choices, v);
                    if (at >= 0) Choice.SelectedIndex = at;
                }
                else Slider.Value = Math.Max(Def.Min, Math.Min(Def.Max, v));
                Paint();
            }
            public void Paint()
            {
                int v = Current();
                Value.Text = Def.Choices != null ? T(Def.ChoiceLabels[Math.Max(0, Array.IndexOf(Def.Choices, v))])
                    : Def.Id == "tint" ? (v == 15 ? "0/0" : v < 15 ? T("G{0}", 15 - v) : T("R{0}", v - 15))
                    : Def.Id == "balance" ? (v == 10 ? T("Center") : v < 10 ? T("L{0}", 10 - v) : T("R{0}", v - 10))
                    : Def.Id.StartsWith("eq", StringComparison.Ordinal) ? (v - 50).ToString(CultureInfo.InvariantCulture)
                    : Def.Id == "delay" ? v + " ms"
                    : (Def.Id == "shadow" || Def.Id == "gamma") && v > 0 ? "+" + v
                    : v.ToString(CultureInfo.InvariantCulture);
                bool on = Set.IsChecked == true;
                if (Slider != null) Slider.IsEnabled = on;
                if (Choice != null) Choice.IsEnabled = on;
                Value.Opacity = on ? 1 : 0.45;
            }
        }

        private readonly List<NativeRow> nativeRows = new List<NativeRow>();
        private TextBlock nativeResult;

        private Border NativeCard()
        {
            var card = Card("Fine Picture and Sound",
                            "Tint, shadow detail, gamma, color space and tone, picture clarity, balance, the equalizer bands, audio delay, HDMI-eARC and sound feedback. Tick only what you want to set: unticked values keep the TV's. Resetting stays on the TV.");
            var body = Body(card);
            nativeRows.Clear();
            string[] picture = { "tint", "shadow", "gamma", "blur", "judder", "contrastUp", "colorSpace", "colorTone", "clarity" };
            body.Children.Add(Ui.Text(T("Picture Expert Settings"), "Label", new Thickness(0, 16, 0, 0)));
            foreach (string id in picture) body.Children.Add(NativeRowView(DefOf(id)));
            body.Children.Add(Ui.Text(T("Sound Expert Settings"), "Label", new Thickness(0, 16, 0, 0)));
            foreach (var def in SetupValidate.NativeDefs.Where(d => !picture.Contains(d.Id)))
                body.Children.Add(NativeRowView(def));
            if (!Samsung) SamsungOnly(body);
            var row = new StackPanel { Orientation = Orientation.Horizontal, Margin = new Thickness(0, 16, 0, 0) };
            var read = Btn("Read from the TV", "Secondary", ReadNative);
            read.IsEnabled = Samsung;
            row.Children.Add(read);
            var apply = Btn("Apply to the TV now", "Secondary", ApplyNative);
            apply.IsEnabled = Samsung;
            apply.Margin = new Thickness(10, 0, 0, 0);
            row.Children.Add(apply);
            nativeResult = Ui.Text("", "Secondary", new Thickness(12, 0, 0, 0));
            nativeResult.VerticalAlignment = VerticalAlignment.Center;
            row.Children.Add(nativeResult);
            body.Children.Add(row);
            body.Children.Add(Ui.Text(T("Reading and applying go through Vetro, with the same commands the TV's own Ajustes used. A value the TV refuses is reported, not hidden. Saved values also go in the configuration package, for another screen."),
                                      "Secondary", new Thickness(2, 8, 0, 0)));
            return card;
        }

        private static SetupValidate.NativeDef DefOf(string id)
        {
            return SetupValidate.NativeDefs.First(d => d.Id == id);
        }

        private FrameworkElement NativeRowView(SetupValidate.NativeDef def)
        {
            var row = new NativeRow { Def = def };
            object saved;
            bool has = state.Native.TryGetValue(def.Id, out saved);
            int start = has ? (int)Math.Round(Convert.ToDouble(saved, CultureInfo.InvariantCulture))
                : def.Choices != null ? def.Choices[0] : (def.Min + def.Max) / 2;
            var g = new Grid { Margin = new Thickness(0, 10, 0, 0) };
            g.ColumnDefinitions.Add(new ColumnDefinition { Width = new GridLength(220) });
            g.ColumnDefinitions.Add(new ColumnDefinition());
            g.ColumnDefinitions.Add(new ColumnDefinition { Width = new GridLength(90) });
            g.ColumnDefinitions.Add(new ColumnDefinition { Width = new GridLength(110) });
            var label = Ui.Text(T(def.Label), "Label");
            label.VerticalAlignment = VerticalAlignment.Center;
            g.Children.Add(label);
            if (def.Choices != null)
            {
                row.Choice = Choice(def.ChoiceLabels.Select(T), Math.Max(0, Array.IndexOf(def.Choices, start)));
                row.Choice.SelectionChanged += (s, e) => row.Paint();
                Grid.SetColumn(row.Choice, 1);
                g.Children.Add(row.Choice);
            }
            else
            {
                row.Slider = new Slider
                {
                    Minimum = def.Min, Maximum = def.Max, Value = start,
                    TickFrequency = def.Step, IsSnapToTickEnabled = true,
                    SmallChange = def.Step, LargeChange = def.Step * 5
                };
                row.Slider.ValueChanged += (s, e) => row.Paint();
                Grid.SetColumn(row.Slider, 1);
                g.Children.Add(row.Slider);
            }
            row.Value = Ui.Text("", "Secondary", new Thickness(12, 0, 0, 0));
            row.Value.VerticalAlignment = VerticalAlignment.Center;
            Grid.SetColumn(row.Value, 2);
            g.Children.Add(row.Value);
            row.Set = new CheckBox { Content = T("Set this"), IsChecked = has, VerticalAlignment = VerticalAlignment.Center };
            row.Set.Checked += (s, e) => row.Paint();
            row.Set.Unchecked += (s, e) => row.Paint();
            Grid.SetColumn(row.Set, 3);
            g.Children.Add(row.Set);
            nativeRows.Add(row);
            row.Paint();
            return g;
        }

        private void CollectNative(List<string> errors)
        {
            foreach (var row in nativeRows)
            {
                if (row.Set.IsChecked != true) { state.Native.Remove(row.Def.Id); continue; }
                int v = row.Current();
                string err = SetupValidate.NativeValue(row.Def, v);
                if (err != null) errors.Add(T(err, T(row.Def.Label), row.Def.Min, row.Def.Max));
                else state.Native[row.Def.Id] = (double)v;
            }
        }

        private async void ReadNative()
        {
            nativeResult.Text = T("Reading…");
            try
            {
                // One command for everything, like system.js tvSettings.
                string cmd = string.Join("; ", SetupValidate.NativeDefs.Select(d =>
                    "echo " + d.Id + " $(" + SetupValidate.NativeGetCommand(d) + " 2>/dev/null)"));
                string output = await Exec(cmd);
                int read = 0;
                foreach (string line in output.Split('\n'))
                {
                    string[] w = line.Trim().Split(new[] { ' ' }, StringSplitOptions.RemoveEmptyEntries);
                    if (w.Length < 3) continue;
                    var row = nativeRows.FirstOrDefault(r => r.Def.Id == w[0]);
                    int v;
                    if (row == null || w[w.Length - 1] != "0" || !int.TryParse(w[w.Length - 2], out v)) continue;
                    // Answers look like "ii <value> <code>"; code 0 is all well. GetEarcEnable
                    // answers with fewer words: its value is the second-to-last either way.
                    row.Show(v);
                    row.Set.IsChecked = true;
                    read++;
                }
                nativeResult.Text = read > 0
                    ? "✓ " + T("Read {0} values from the TV. Unticking keeps the TV's value.", read)
                    : "✗ " + T("The TV answered, but no value could be read.");
            }
            catch (Exception ex)
            {
                Log.Error("native read", ex);
                nativeResult.Text = "✗ " + ex.Message;
            }
        }

        private async void ApplyNative()
        {
            var chosen = nativeRows.Where(r => r.Set.IsChecked == true).ToList();
            if (chosen.Count == 0) { nativeResult.Text = T("Tick at least one value first."); return; }
            nativeResult.Text = T("Applying…");
            int ok = 0;
            var refused = new List<string>();
            foreach (var row in chosen)
            {
                int want = row.Current();
                try
                {
                    string output = await Exec(SetupValidate.NativeSetCommand(row.Def, want) + " 2>&1; " +
                                               SetupValidate.NativeGetCommand(row.Def) + " 2>&1");
                    string[] lines = output.Trim().Split('\n');
                    string[] w = lines[lines.Length - 1].Trim().Split(new[] { ' ' }, StringSplitOptions.RemoveEmptyEntries);
                    int back;
                    if (w.Length >= 3 && w[w.Length - 1] == "0" && int.TryParse(w[w.Length - 2], out back) && back == want) ok++;
                    else refused.Add(T(row.Def.Label));
                }
                catch (Exception ex)
                {
                    Log.Error("native apply " + row.Def.Id, ex);
                    refused.Add(T(row.Def.Label));
                }
            }
            nativeResult.Text = refused.Count == 0
                ? "✓ " + T("Applied {0} values on the TV.", ok)
                : T("Applied {0}; the TV refused: {1}.", ok, string.Join(", ", refused));
        }

        // ---------- remote buttons ----------

        private TextBlock remoteResult, remoteRules;
        private ComboBox remoteAppBox;
        private TextBox remoteCodeBox;
        private List<string> remoteAppIds = new List<string>();

        private Border RemoteCard()
        {
            var card = Card("Remote Buttons",
                            "Check and repair the buttons in Vetro, give Home back to Samsung, Alexa on the microphone button, and point a shortcut button (Samsung TV Plus, Prime Video, Globoplay…) at the app you choose.");
            var body = Body(card);
            if (!Samsung) { SamsungOnly(body); return card; }
            remoteRules = Ui.Text("", "Secondary", new Thickness(0, 12, 0, 0));
            body.Children.Add(remoteRules);
            var row = new StackPanel { Orientation = Orientation.Horizontal, Margin = new Thickness(0, 12, 0, 0) };
            row.Children.Add(Btn("Check the remote buttons", "Secondary", CheckRemote));
            var give = Btn("Give Home back to Samsung", "Secondary", GiveHomeBack);
            give.Margin = new Thickness(10, 0, 0, 0);
            row.Children.Add(give);
            var alexa = Btn("Alexa on the microphone button", "Secondary", AlexaMic);
            alexa.Margin = new Thickness(10, 0, 0, 0);
            row.Children.Add(alexa);
            body.Children.Add(row);

            body.Children.Add(Ui.Text(T("Shortcut button"), "Label", new Thickness(0, 18, 0, 0)));
            body.Children.Add(Ui.Text(T("Samsung TV Plus is code 560 and Prime Video is 221 on the remotes Aurora knows. A Globoplay button has no code Aurora knows yet: in Vetro's Remapper, press it once and read its code, then type it here. The app list comes from the TV (Installed Apps below)."),
                                      "Secondary", new Thickness(0, 4, 0, 0)));
            var preset = new StackPanel { Orientation = Orientation.Horizontal, Margin = new Thickness(0, 10, 0, 0) };
            preset.Children.Add(Btn("Samsung TV Plus (560)", "Plain", () => remoteCodeBox.Text = "560"));
            var prime = Btn("Prime Video (221)", "Plain", () => remoteCodeBox.Text = "221");
            prime.Margin = new Thickness(6, 0, 0, 0);
            preset.Children.Add(prime);
            body.Children.Add(preset);
            remoteCodeBox = new TextBox { Tag = T("Button code"), Width = 150, HorizontalAlignment = HorizontalAlignment.Left };
            object savedRules;
            var rules = Json.List(state.Requests, "remoteRules");
            if (rules.Count > 0)
            {
                remoteCodeBox.Text = Json.Int(rules[0], "code").ToString(CultureInfo.InvariantCulture);
                savedRules = Json.Str(rules[0], "appId");
            }
            else savedRules = null;
            body.Children.Add(Row("Button code", null, remoteCodeBox));
            remoteAppBox = new ComboBox { IsEditable = true, Tag = T("App id") };
            remoteAppBox.SelectionChanged += (s, e) =>
            {
                int at = remoteAppBox.SelectedIndex;
                if (at >= 0 && at < remoteAppIds.Count) remoteAppBox.Text = remoteAppIds[at];
            };
            if (savedRules != null) remoteAppBox.Text = (string)savedRules;
            body.Children.Add(Row("Opens", "The app this button opens, instead of Samsung's.", remoteAppBox));
            var applyRow = new StackPanel { Orientation = Orientation.Horizontal, Margin = new Thickness(0, 12, 0, 0) };
            applyRow.Children.Add(Btn("Apply shortcut to the TV now", "Secondary", ApplyRemoteRule));
            var clear = Btn("Remove shortcut", "Plain", ClearRemoteRule);
            clear.Margin = new Thickness(6, 0, 0, 0);
            applyRow.Children.Add(clear);
            body.Children.Add(applyRow);
            remoteResult = Ui.Text("", "Secondary", new Thickness(0, 10, 0, 0));
            body.Children.Add(remoteResult);
            body.Children.Add(Ui.Text(T("A shortcut is a Vetro rule that launches the app directly, the same kind the installer makes for Home and Play/Pause. It needs Vetro intercepting the remote (Remapper), and the button then no longer opens Samsung's app. Home and Play/Pause stay with Aurora."),
                                      "Secondary", new Thickness(2, 8, 0, 0)));
            return card;
        }

        private static string KeyName(int code)
        {
            switch (code)
            {
                case 63: return "Home";
                case 244: return "⏯";
                case 560: return "Samsung TV Plus";
                case 221: return "Prime Video";
                case 497: return "Multi View";
                default: return Strings.T("key {0}", code);
            }
        }

        private async Task<List<object>> RemapRules()
        {
            object r = await Vetro.GetAsync(TvIp, "/remap").ConfigureAwait(true);
            return Json.List(r, "rules").Where(x => x is Dictionary<string, object>).ToList();
        }

        private async Task SaveRemapRules(List<object> rules)
        {
            string body = SetupState.WriteJson(new Dictionary<string, object> { { "rules", rules } }, 0);
            object r = await Vetro.PostAsync(TvIp, "/remap", body).ConfigureAwait(true);
            if (r == null || Json.Get(r, "sent") != null || (Json.Get(r, "ok") is bool && !Json.Bool(r, "ok")))
                throw new InvalidOperationException(T("Vetro did not save the buttons"));
        }

        private static int RuleCode(object rule)
        {
            object trigger = Json.Get(rule, "trigger");
            int code;
            return int.TryParse(Json.Str(trigger, "value") ?? "", out code) ? code : 0;
        }

        private static List<string> RuleApps(object rule)
        {
            return Json.List(rule, "actions")
                .Where(a => Json.Str(a, "type") == "launch")
                .Select(a => Json.Str(a, "appId") ?? "").ToList();
        }

        private void PaintRules(List<object> rules)
        {
            if (rules.Count == 0)
            {
                remoteRules.Text = T("Vetro has no button rules on this TV yet.");
                return;
            }
            remoteRules.Text = string.Join("\n", rules.Select(rule =>
            {
                int code = RuleCode(rule);
                var apps = RuleApps(rule);
                return "• " + KeyName(code) + " (" + code + ") → " +
                       (apps.Count > 0 ? string.Join(", ", apps) : T("no app")) +
                       (Json.Get(rule, "enabled") is bool && !Json.Bool(rule, "enabled") ? " · " + T("off") : "");
            }));
        }

        /// <summary>overlay.js setUpButtons, from the PC: Home (and Play/Pause, Multi View and
        /// the shortcut buttons, when their apps are there) open Aurora Overlay/the launcher.</summary>
        private async void CheckRemote()
        {
            remoteResult.Text = T("Checking the buttons in Vetro…");
            try
            {
                var apps = await InstalledApps();
                var ids = new HashSet<string>(apps.Select(a => a.Id));
                string target = ids.Contains("APLauncher.Overlay") ? "APLauncher.Overlay"
                    : ids.Contains("apl.launcher.overlay") ? "apl.launcher.overlay" : "APLauncher.Home";
                var rules = await RemapRules();
                var changed = new List<int>();
                Action<int, bool> point = (code, always) =>
                {
                    var rule = rules.FirstOrDefault(r => RuleCode(r) == code);
                    if (rule != null)
                    {
                        var launch = RuleApps(rule);
                        if (!always || (Json.Get(rule, "enabled") as bool? != false && launch.Count == 1 && launch[0] == target)) return;
                        ((Dictionary<string, object>)rule)["enabled"] = true;
                        ((Dictionary<string, object>)rule)["actions"] = new List<object>
                            { new Dictionary<string, object> { { "type", "launch" }, { "appId", target } } };
                    }
                    else
                    {
                        string id = "physical_" + code;
                        if (rules.Any(r => Json.Str(r, "id") == id)) id += "_apl";
                        rules.Add(new Dictionary<string, object>
                        {
                            { "id", id }, { "enabled", true },
                            { "trigger", new Dictionary<string, object> { { "type", "physical" }, { "value", code.ToString(CultureInfo.InvariantCulture) } } },
                            { "actions", new List<object> { new Dictionary<string, object> { { "type", "launch" }, { "appId", target } } } }
                        });
                    }
                    changed.Add(code);
                };
                point(63, true);
                if (target != "APLauncher.Home")
                {
                    point(244, true);
                    point(497, false);
                    if (ids.Contains("AquaPlay02.AquaPlay")) point(560, false);
                    if (ids.Contains("xvvl3S1bvH.TizenBrewStandalone")) point(221, false);
                }
                if (changed.Count > 0) await SaveRemapRules(rules);
                PaintRules(rules);
                string intercepting = await Intercepting();
                remoteResult.Text = (changed.Count > 0 ? "✓ " + T("Buttons repaired: {0}.", string.Join(", ", changed.Select(KeyName)))
                        : "✓ " + T("The buttons were already set up."))
                    + (intercepting.Length > 0 ? "\n" + intercepting : "");
            }
            catch (Exception ex)
            {
                Log.Error("remote check", ex);
                remoteResult.Text = "✗ " + ex.Message;
            }
        }

        /// <summary>Whether Vetro intercepts the remote at all (overlay.js reads its store).</summary>
        private async Task<string> Intercepting()
        {
            try
            {
                string output = await Exec("cat /opt/usr/home/owner/share/vetro-remap.json 2>/dev/null");
                object store;
                if (!Json.TryParse(output, out store)) return "";
                object input = Json.Get(store, "input");
                bool on = Json.Bool(input, "enabled") && !string.IsNullOrEmpty(Json.Str(input, "device"));
                return on ? "" : T("One step left, in Vetro: open {0}, then Remapper. Choose your remote (Smart Control when it is paired over Bluetooth, rc device by infrared) and turn on Remote interception.",
                                   Vetro.Url(TvIp));
            }
            catch { return ""; }
        }

        private async void GiveHomeBack()
        {
            bool yes = await Main.Ask(T("Give Home Back to Samsung?"),
                T("Home and the other buttons open Samsung's own screens again. Aurora stays installed, and Check the remote buttons brings it back. Start on Aurora and Return to the Launcher are preferences on the TV: they are turned off when the configuration package is applied on the TV, so until then the TV may still come back to Aurora when an app closes."),
                T("Give It Back"), danger: true, glyph: "\uE7F4", tileColor: "Orange");
            if (!yes) return;
            remoteResult.Text = T("Giving Home back to Samsung…");
            try
            {
                var rules = await RemapRules();
                var keep = rules.Where(rule => !RuleApps(rule).Any(app =>
                    app == "APLauncher.Home" || app == "APLauncher.Overlay" || app == "apl.launcher.overlay")).ToList();
                int removed = rules.Count - keep.Count;
                if (removed > 0) await SaveRemapRules(keep);
                state.Requests["giveHomeBack"] = true;
                state.SetPref("homeReturn", false);
                PaintRules(keep);
                remoteResult.Text = "✓ " + T("{0} Vetro rule(s) removed. To come back, open Aurora from Samsung's Apps, then Check the remote buttons here.", removed);
            }
            catch (Exception ex)
            {
                Log.Error("give home back", ex);
                remoteResult.Text = "✗ " + ex.Message;
            }
        }

        /// <summary>services.js alexaMic, from the PC: voice services back, the microphone
        /// router on, then Samsung's Voice menu on the screen for the Amazon sign-in.</summary>
        private async void AlexaMic()
        {
            remoteResult.Text = T("Turning the microphone back on…");
            try
            {
                var apps = await InstalledApps();
                var hub = apps.FirstOrDefault(a => a.Id == "org.tizen.multi-assistant-service");
                if (hub == null) throw new InvalidOperationException(T("No Alexa on this screen"));
                if (hub.Disabled)
                {
                    object r = await Vetro.PostAsync(TvIp, "/quick", "{\"id\":\"voice-all\",\"off\":false}").ConfigureAwait(true);
                    if (r == null || (Json.Get(r, "ok") is bool && !Json.Bool(r, "ok")))
                        throw new InvalidOperationException(T("Vetro did not turn the microphone back on"));
                }
                foreach (string flag in new[] { "onboot", "autorestart" })
                {
                    bool on = flag == "onboot" ? hub.OnBoot : hub.AutoRestart;
                    if (on) continue;
                    string body = SetupState.WriteJson(new Dictionary<string, object>
                    {
                        { "appId", hub.Id }, { "action", "flags" }, { "flag", flag }, { "enabled", true }
                    }, 0);
                    await Vetro.PostAsync(TvIp, "/components/action", body).ConfigureAwait(true);
                }
                await Exec("app_launcher -s org.tizen.multi-assistant-service >/dev/null 2>&1; " +
                           "app_launcher -s org.tizen.menu menuitem general-voice-voice-assistant >/dev/null 2>&1; true");
                remoteResult.Text = "✓ " + T("On the TV, in the Voice menu, choose Amazon Alexa and sign in to your Amazon account. Then hold the microphone button on the remote and talk to Alexa.");
            }
            catch (Exception ex)
            {
                Log.Error("alexa mic", ex);
                remoteResult.Text = "✗ " + ex.Message;
            }
        }

        private void CollectRemote(List<string> errors)
        {
            if (!Samsung || remoteCodeBox == null) return;
            string codeText = remoteCodeBox.Text.Trim();
            string appId = (remoteAppBox.Text ?? "").Trim();
            if (codeText.Length == 0 && appId.Length == 0) { state.Requests.Remove("remoteRules"); return; }
            int code;
            if (!int.TryParse(codeText, out code))
            {
                errors.Add(T("That button code is not a code Vetro knows."));
                return;
            }
            string err = SetupValidate.RemoteRule(code, appId);
            if (err != null) { errors.Add(T(err)); return; }
            state.Requests["remoteRules"] = new List<object>
            {
                new Dictionary<string, object> { { "code", (double)code }, { "appId", appId } }
            };
        }

        private async void ApplyRemoteRule()
        {
            int code;
            string appId = (remoteAppBox.Text ?? "").Trim();
            if (!int.TryParse(remoteCodeBox.Text.Trim(), out code) || SetupValidate.RemoteRule(code, appId) != null)
            {
                remoteResult.Text = "✗ " + T(SetupValidate.RemoteRule(code, appId) ?? "That button code is not a code Vetro knows.");
                return;
            }
            remoteResult.Text = T("Applying…");
            try
            {
                var rules = await RemapRules();
                var rule = rules.FirstOrDefault(r => RuleCode(r) == code);
                var launch = new List<object> { new Dictionary<string, object> { { "type", "launch" }, { "appId", appId } } };
                if (rule != null)
                {
                    ((Dictionary<string, object>)rule)["enabled"] = true;
                    ((Dictionary<string, object>)rule)["actions"] = launch;
                }
                else
                {
                    string id = "physical_" + code;
                    if (rules.Any(r => Json.Str(r, "id") == id)) id += "_apl";
                    rules.Add(new Dictionary<string, object>
                    {
                        { "id", id }, { "enabled", true },
                        { "trigger", new Dictionary<string, object> { { "type", "physical" }, { "value", code.ToString(CultureInfo.InvariantCulture) } } },
                        { "actions", launch }
                    });
                }
                await SaveRemapRules(rules);
                PaintRules(rules);
                string intercepting = await Intercepting();
                remoteResult.Text = "✓ " + T("{0} now opens {1}.", KeyName(code), appId)
                    + (intercepting.Length > 0 ? "\n" + intercepting : "");
            }
            catch (Exception ex)
            {
                Log.Error("remote shortcut", ex);
                remoteResult.Text = "✗ " + ex.Message;
            }
        }

        private async void ClearRemoteRule()
        {
            int code;
            if (!int.TryParse(remoteCodeBox.Text.Trim(), out code))
            {
                remoteResult.Text = "✗ " + T("Type the button code first.");
                return;
            }
            try
            {
                var rules = await RemapRules();
                var keep = rules.Where(r => RuleCode(r) != code).ToList();
                if (keep.Count != rules.Count) await SaveRemapRules(keep);
                state.Requests.Remove("remoteRules");
                PaintRules(keep);
                remoteResult.Text = "✓ " + T("{0} is back to Samsung.", KeyName(code));
            }
            catch (Exception ex)
            {
                Log.Error("remote shortcut remove", ex);
                remoteResult.Text = "✗ " + ex.Message;
            }
        }

        // ---------- artwork ----------

        private CheckBox artworkToggle, autoArtToggle;
        private bool initialAutoArt;

        private Border ArtworkCard()
        {
            var card = Card("App Artwork",
                            "Finding logos and artwork online. The search itself runs on the TV, where the apps are: asking here records the request, and the configuration package makes the TV search again when it is applied on the TV.");
            var body = Body(card);
            autoArtToggle = new CheckBox { Style = Ui.Res<Style>("Toggle"), IsChecked = BoolOr(state.Pref("autoArt"), true) };
            initialAutoArt = autoArtToggle.IsChecked == true;
            body.Children.Add(Row("Find artwork online", "Logos, backgrounds and content found automatically (App Store, TMDB).", autoArtToggle));
            artworkToggle = new CheckBox { Style = Ui.Res<Style>("Toggle"), IsChecked = Json.Get(state.Requests, "artworkSearchAt") != null };
            body.Children.Add(Row("Search for artwork again", "Clears the artwork found and searches again for all apps, on the TV.", artworkToggle));
            return card;
        }

        private void CollectArtwork()
        {
            if ((autoArtToggle.IsChecked == true) != initialAutoArt)
                state.SetPref("autoArt", autoArtToggle.IsChecked == true);
            if (artworkToggle.IsChecked == true)
            {
                if (Json.Get(state.Requests, "artworkSearchAt") == null)
                    state.Requests["artworkSearchAt"] = DateTime.UtcNow.ToString("yyyy-MM-dd'T'HH:mm:ss'Z'", CultureInfo.InvariantCulture);
            }
            else state.Requests.Remove("artworkSearchAt");
        }

        // ---------- installed apps ----------

        internal sealed class TvApp
        {
            public string Id = "", Name = "";
            public bool Disabled, OnBoot, AutoRestart;
        }

        private TextBlock appsResult;
        private StackPanel appsList;

        private Border AppsCard()
        {
            var card = Card("Installed Apps",
                            "The apps on the screen, read from the TV through Vetro. Showing or hiding an app on the Home Screen stays on the TV, with the grid in sight.");
            var body = Body(card);
            if (!Samsung) { SamsungOnly(body); return card; }
            var row = new StackPanel { Orientation = Orientation.Horizontal, Margin = new Thickness(0, 12, 0, 0) };
            row.Children.Add(Btn("Read the apps from the TV", "Secondary", ReadApps));
            appsResult = Ui.Text("", "Secondary", new Thickness(12, 0, 0, 0));
            appsResult.VerticalAlignment = VerticalAlignment.Center;
            row.Children.Add(appsResult);
            body.Children.Add(row);
            appsList = new StackPanel { Margin = new Thickness(0, 8, 0, 0) };
            body.Children.Add(appsList);
            return card;
        }

        private async Task<List<TvApp>> InstalledApps()
        {
            object inv = await Vetro.GetAsync(TvIp, "/apps?refresh=1", 60000).ConfigureAwait(true);
            string registryError = Json.Str(inv, "registryError");
            if (!string.IsNullOrEmpty(registryError))
                throw new InvalidOperationException(T("Vetro has no access to the app registry ({0}).", registryError));
            var apps = new List<TvApp>();
            foreach (object r in Json.List(inv, "apps"))
            {
                var app = new TvApp
                {
                    Id = Json.Str(r, "appId") ?? "",
                    Name = Json.Str(r, "name") ?? Json.Str(r, "appName") ?? "",
                    Disabled = Json.Bool(r, "disabled"),
                    OnBoot = Json.Bool(r, "onboot"),
                    AutoRestart = Json.Bool(r, "autorestart")
                };
                if (app.Id.Length > 0) apps.Add(app);
            }
            return apps.OrderBy(a => a.Name.Length > 0 ? a.Name : a.Id, StringComparer.CurrentCultureIgnoreCase).ToList();
        }

        private async void ReadApps()
        {
            appsResult.Text = T("Reading…");
            try
            {
                var apps = await InstalledApps();
                appsList.Children.Clear();
                foreach (var app in apps)
                {
                    string line = (app.Name.Length > 0 ? app.Name + " · " : "") + app.Id +
                                  (app.Disabled ? " · " + T("disabled") : "");
                    appsList.Children.Add(Ui.Text(line, "Secondary", new Thickness(0, 3, 0, 0)));
                }
                appsResult.Text = "✓ " + T("{0} apps on the TV.", apps.Count);
                // The shortcut picker offers the same ids.
                if (remoteAppBox != null)
                {
                    string typed = remoteAppBox.Text;
                    remoteAppIds = apps.Select(a => a.Id).ToList();
                    remoteAppBox.Items.Clear();
                    foreach (var app in apps)
                        remoteAppBox.Items.Add(app.Name.Length > 0 ? app.Name + " · " + app.Id : app.Id);
                    remoteAppBox.Text = typed;
                }
            }
            catch (Exception ex)
            {
                Log.Error("installed apps", ex);
                appsResult.Text = "✗ " + ex.Message;
            }
        }

        // ---------- diagnostics ----------

        private TextBox diagBox;
        private TextBlock diagResult;

        private Border DiagnosticsCard()
        {
            var card = Card("Diagnostics",
                            "Network details, Smart Hub diagnostics and the detailed About, read from the TV through Vetro. Only what the TV answers is shown: a detail it does not give is said to be unavailable, never filled in.");
            var body = Body(card);
            if (!Samsung) { SamsungOnly(body); return card; }
            var row = new StackPanel { Orientation = Orientation.Horizontal, Margin = new Thickness(0, 12, 0, 0) };
            row.Children.Add(Btn("Run diagnostics", "Secondary", RunDiagnostics));
            var copy = Btn("Copy report", "Plain", () =>
            {
                if (diagBox.Text.Length > 0) Clipboard.SetText(diagBox.Text);
            });
            copy.Margin = new Thickness(6, 0, 0, 0);
            row.Children.Add(copy);
            diagResult = Ui.Text("", "Secondary", new Thickness(12, 0, 0, 0));
            diagResult.VerticalAlignment = VerticalAlignment.Center;
            row.Children.Add(diagResult);
            body.Children.Add(row);
            diagBox = new TextBox { Style = Ui.Res<Style>("LogBox"), Margin = new Thickness(0, 12, 0, 0), Height = 320 };
            body.Children.Add(diagBox);
            return card;
        }

        private async void RunDiagnostics()
        {
            diagResult.Text = T("Asking the TV…");
            var lines = new List<string>();
            try
            {
                // From this PC: reachability and latency, honestly labelled as the PC's view.
                try
                {
                    using (var ping = new Ping())
                    {
                        var reply = await ping.SendPingAsync(TvIp, 3000).ConfigureAwait(true);
                        lines.Add(T("From this PC: {0} answered in {1} ms.", TvIp, reply.RoundtripTime));
                    }
                }
                catch { lines.Add(T("From this PC: {0} did not answer a ping (the TV may ignore pings).", TvIp)); }

                object status = await Vetro.GetAsync(TvIp, "/status").ConfigureAwait(true);
                object agent = Json.Get(status, "agent"), app = Json.Get(status, "app");
                lines.Add(T("Vetro: version {0}, model {1}, agent {2}.",
                            Json.Str(status, "version") ?? Json.Str(app, "version") ?? "?",
                            Json.Str(status, "model") ?? Json.Str(status, "modelName") ?? Json.Str(status, "deviceName") ?? "?",
                            agent is Dictionary<string, object> ? (Json.Bool(agent, "connected") ? T("connected") : T("not connected")) : "?"));

                var apps = await InstalledApps();
                lines.Add(T("Installed apps: {0} ({1} disabled).", apps.Count, apps.Count(a => a.Disabled)));

                var rules = await RemapRules();
                lines.Add(T("Remote button rules: {0}.", rules.Count));
                foreach (var rule in rules)
                    lines.Add("  " + KeyName(RuleCode(rule)) + " (" + RuleCode(rule) + ") → " +
                              string.Join(", ", RuleApps(rule)));

                // Network and About details: the screen's own shell answers. Each command is
                // read-only; one that the firmware lacks simply yields its section as unavailable.
                lines.Add("");
                lines.Add(T("Network (as the TV reports it):"));
                lines.Add(await Section("ip -4 -o addr show scope global 2>/dev/null; ip route show default 2>/dev/null; grep nameserver /etc/resolv.conf 2>/dev/null; ip -o link show 2>/dev/null | grep -v LOOPBACK"));
                lines.Add(T("Wi-Fi name and signal are not read from here: the TV reports them only to its own menus. The one-line status stays in Ajustes on the TV."));
                lines.Add("");
                lines.Add(T("About this screen (as the TV reports it):"));
                lines.Add(await Section("grep -iE '^(Model|Firmware|Version)' /etc/info.ini 2>/dev/null; uname -a 2>/dev/null; df -h /opt/usr 2>/dev/null | tail -1; free -m 2>/dev/null | head -2"));
                lines.Add("");
                lines.Add(T("Smart Hub diagnostics — what each app publishes to Samsung's home:"));
                lines.Add(await HubDiag());
                diagBox.Text = string.Join("\n", lines);
                diagResult.Text = "✓ " + T("Report ready. Tokens in addresses are hidden.");
            }
            catch (Exception ex)
            {
                Log.Error("diagnostics", ex);
                diagBox.Text = string.Join("\n", lines);
                diagResult.Text = "✗ " + ex.Message;
            }
            Reveal(diagBox);
        }

        private async Task<string> Section(string cmd)
        {
            try
            {
                string output = (await Exec(cmd)).Trim();
                return output.Length > 0 ? output : T("Unavailable on this TV.");
            }
            catch (Exception ex) { return T("Unavailable on this TV ({0}).", ex.Message); }
        }

        /// <summary>liveshelf.js hubApps/hubTiles: the preview database, read as root through
        /// Vetro, addresses with their tokens hidden (Vetro.HideTokens).</summary>
        private async Task<string> HubDiag()
        {
            const string db = "/opt/usr/home/owner/apps_rw/com.samsung.tv.contentservicemanager/data/.preview.db";
            const string join = " from tiles t join sections s on s._id = t.section_id join accelerators a on a._id = s.accelerator_id";
            try
            {
                string output = await Exec("sqlite3 -readonly -json " + db + " \"select a.app_pkg_name pkg, count(*) n" +
                                           join + " where t.image_url like 'http%' group by a.app_pkg_name\" 2>/dev/null");
                object json;
                if (!Json.TryParse(output.Trim(), out json)) return T("Nothing published yet.");
                var pkgs = json as List<object>;
                if (pkgs == null || pkgs.Count == 0) return T("Nothing published yet.");
                var lines = new List<string>();
                foreach (object row in pkgs.Take(12))
                {
                    string pkg = Json.Str(row, "pkg") ?? "";
                    lines.Add(pkg + " · " + Json.Int(row, "n"));
                    if (!Regex.IsMatch(pkg, "^[A-Za-z0-9]{10}$")) continue;
                    string tiles = await Exec("sqlite3 -readonly -json " + db +
                        " \"select s.title section, t.title, t.subtitle sub, t.image_url url, coalesce(t.action_play_url, t.action_click_url) link" +
                        join + " where a.app_pkg_name = '" + pkg + "' and t.image_url like 'http%'" +
                        " order by s.position, s._id, t.position, t._id limit 3\" 2>/dev/null");
                    object tileJson;
                    if (!Json.TryParse(tiles.Trim(), out tileJson)) continue;
                    foreach (object tile in (tileJson as List<object>) ?? new List<object>())
                        lines.Add("  " + (Json.Str(tile, "title") ?? "?") + " · " + (Json.Str(tile, "sub") ?? "-") +
                                  " | " + (Json.Str(tile, "section") ?? "") + " | " +
                                  Vetro.HideTokens(Json.Str(tile, "url")) + " | " + Vetro.HideTokens(Json.Str(tile, "link")));
                }
                return string.Join("\n", lines);
            }
            catch (Exception ex) { return T("Unavailable on this TV ({0}).", ex.Message); }
        }
    }
}
