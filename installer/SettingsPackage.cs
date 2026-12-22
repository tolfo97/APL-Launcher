using System;
using System.Collections.Generic;
using System.Threading.Tasks;
using System.Windows;
using System.Windows.Controls;
using System.Windows.Media;
using System.Windows.Shapes;
using static APL.Setup.Strings;

namespace APL.Setup
{
    /// <summary>
    /// The configuration package card (1.99.63): build the AURB1 code from what
    /// is saved on this page, copy it or photograph its QR parts, and apply it
    /// on the TV (Ajustes › Sistema › Backup dos Ajustes › Restaurar ou aplicar
    /// um código). The same card reads a code made on the TV back in for
    /// editing — one package, three doors. Fase 2 (1.99.67): the same package
    /// can be sent over the local network to the chosen Samsung TV (Vetro
    /// inbox); the TV shows the summary and asks Apply or Refuse there, so
    /// sending never applies by itself and no code needs typing.
    /// The warned variant carries the API keys and the Home Assistant token:
    /// it is labelled "keep it like a password" wherever it appears, and the
    /// summary names keys, never values.
    /// </summary>
    internal sealed partial class SettingsPage
    {
        private TextBox packageBox, importBox;
        private TextBlock packageResult, packagePartText;
        private Canvas packageQr;
        private List<string> packageParts = new List<string>();
        private int packagePartAt;
        private string packageCode = "";

        private Border PackageCard()
        {
            var card = Card("Configuration Package",
                            "One code with everything edited on this page — city, channels, themes, album, profiles, fine picture and sound, remote buttons and the Home Assistant address. On the TV, open Ajustes, System, Settings Backup, Restore or Apply a Code, and paste the code or its QR parts one by one. The TV shows what changes and asks before applying; what the package does not mention keeps the TV's value.");
            var body = Body(card);

            var row = new StackPanel { Orientation = Orientation.Horizontal, Margin = new Thickness(0, 14, 0, 0) };
            row.Children.Add(Btn("Build package code", "Secondary", () => BuildPackage(false)));
            var warned = Btn("Build with API keys and Home Assistant token", "Plain", () => BuildPackage(true));
            warned.Margin = new Thickness(10, 0, 0, 0);
            row.Children.Add(warned);
            body.Children.Add(row);
            body.Children.Add(Ui.Text(T("The second code also carries your API keys and the Home Assistant token, so another screen needs nothing retyped: keep it like a password. The AniList token never travels, and accounts (Trakt, Spotify, AniList) always connect on the TV, by code or QR."),
                                      "Secondary", new Thickness(2, 8, 0, 0)));

            packageBox = new TextBox
            {
                Style = Ui.Res<Style>("LogBox"), Margin = new Thickness(0, 12, 0, 0),
                Height = 90, IsReadOnly = true, Tag = T("The package code appears here")
            };
            body.Children.Add(packageBox);

            var qrRow = new StackPanel { Orientation = Orientation.Horizontal, Margin = new Thickness(0, 12, 0, 0) };
            packageQr = new Canvas { Width = 232, Height = 232, Background = Brushes.White };
            qrRow.Children.Add(packageQr);
            var qrSide = new StackPanel { Margin = new Thickness(16, 0, 0, 0) };
            packagePartText = Ui.Text(T("Build a code first: its QR parts appear here, one by one, to photograph with your phone."),
                                      "Secondary");
            packagePartText.MaxWidth = 340;
            qrSide.Children.Add(packagePartText);
            var partRow = new StackPanel { Orientation = Orientation.Horizontal, Margin = new Thickness(0, 12, 0, 0) };
            partRow.Children.Add(Btn("Previous part", "Plain", () => ShowPart(packagePartAt - 1)));
            var next = Btn("Next part", "Plain", () => ShowPart(packagePartAt + 1));
            next.Margin = new Thickness(6, 0, 0, 0);
            partRow.Children.Add(next);
            var copy = Btn("Copy code", "Secondary", () =>
            {
                if (packageCode.Length > 0) Clipboard.SetText(packageCode);
            });
            copy.Margin = new Thickness(10, 0, 0, 0);
            partRow.Children.Add(copy);
            qrSide.Children.Add(partRow);
            qrRow.Children.Add(qrSide);
            body.Children.Add(qrRow);

            var sendRow = new StackPanel { Orientation = Orientation.Horizontal, Margin = new Thickness(0, 16, 0, 0) };
            sendRow.Children.Add(Btn("Send to the TV on the Local Network", "Secondary", () => SendPackage(false)));
            var sendWarned = Btn("Send with API Keys and Home Assistant Token", "Plain", () => SendPackage(true));
            sendWarned.Margin = new Thickness(10, 0, 0, 0);
            sendRow.Children.Add(sendWarned);
            body.Children.Add(sendRow);
            body.Children.Add(Ui.Text(T("Sending finds the TV chosen on the Install page through Vetro (Samsung) and leaves the package in the launcher's inbox: the TV shows the summary and asks Apply or Refuse there — nothing applies by itself, and no code needs typing. On LG and Android TV there is no inbox yet; use the code or its QR parts above."),
                                      "Secondary", new Thickness(2, 8, 0, 0)));

            packageResult = Ui.Text("", "Secondary", new Thickness(2, 12, 0, 0));
            body.Children.Add(packageResult);

            body.Children.Add(Ui.Text(T("Edit a code from the TV"), "Label", new Thickness(0, 20, 0, 4)));
            body.Children.Add(Ui.Text(T("Paste a backup or package code made on the TV (or its QR parts together) to load its city, channels, themes, album and profiles here and edit them. Only what this page edits is taken in; layout, hidden apps and accounts stay on the TV. Values here that the code does not mention are kept."),
                                      "Secondary", new Thickness(2, 0, 0, 0)));
            importBox = new TextBox
            {
                Style = Ui.Res<Style>("LogBox"), Margin = new Thickness(0, 10, 0, 0),
                Height = 90, Tag = T("Paste the backup or package code")
            };
            body.Children.Add(importBox);
            var importRow = new StackPanel { Orientation = Orientation.Horizontal, Margin = new Thickness(0, 10, 0, 0) };
            importRow.Children.Add(Btn("Load code for editing", "Secondary", ImportPackage));
            body.Children.Add(importRow);
            return card;
        }

        private void BuildPackage(bool withSecrets)
        {
            if (!Save()) return;   // the package carries what is saved; errors are already shown
            AurPackage.Summary summary;
            packageCode = AurPackage.Encode(state, withSecrets, out summary);
            packageParts = AurPackage.Parts(packageCode);
            packageBox.Text = packageCode;
            ShowPart(0);
            var lines = new List<string>
            {
                "✓ " + T("Package built: {0} settings, {1} profile(s), {2} YouTube channel(s), {3} part(s).",
                         summary.Settings, summary.Profiles, summary.Channels, packageParts.Count)
            };
            if (summary.Icons > 0)
                lines.Add(T("App icons: {0} (inside Aurora only, not on the Samsung home screen).", summary.Icons));
            if (summary.Keys.Count > 0)
                lines.Add(T("API keys included: {0} ({1}). Keep this code like a password.",
                            summary.Keys.Count, string.Join(", ", summary.Keys)));
            if (summary.HaToken)
                lines.Add(T("Home Assistant token included: keep this code like a password."));
            if (summary.ImmichKey)
                lines.Add(T("Immich API key included: keep this code like a password."));
            if (withSecrets && summary.Keys.Count == 0 && !summary.HaToken)
                lines.Add(T("No API keys or Home Assistant token are saved on this PC yet, so none went into the code."));
            if (!withSecrets)
                lines.Add(T("No API keys and no token in this code."));
            packageResult.Text = string.Join("\n", lines);
            Reveal(packageResult);
        }

        private async void SendPackage(bool withSecrets)
        {
            if (!Samsung)
            {
                packageResult.Text = "✗ " + T("On LG and Android TV there is no local-network inbox yet; use the package code or its QR parts above.");
                Reveal(packageResult);
                return;
            }
            if (!Vetro.IsIPv4(TvIp))
            {
                packageResult.Text = "✗ " + T("Choose the TV first (Install page), so the Setup knows where to send.");
                Reveal(packageResult);
                return;
            }
            if (!Save()) return;
            AurPackage.Summary summary;
            string code = AurPackage.Encode(state, withSecrets, out summary);
            packageResult.Text = T("Sending to the TV at {0}…", TvIp);
            Reveal(packageResult);
            try
            {
                string done = "";
                foreach (string cmd in AurPackage.InboxCommands(code, "Aurora Setup (PC)"))
                    done = await Exec(cmd, 30000);
                if (done.IndexOf("aurora-inbox-ok", StringComparison.Ordinal) < 0)
                    throw new InvalidOperationException(T("The TV did not confirm receiving the package."));
                var lines = new List<string>
                {
                    "✓ " + T("Package sent to the TV at {0}: {1} settings, {2} profile(s). On the TV, check the summary and choose Apply or Refuse — nothing was applied yet.",
                             TvIp, summary.Settings, summary.Profiles)
                };
                if (summary.Keys.Count > 0 || summary.HaToken)
                    lines.Add(T("This package carries secrets (API keys and/or the Home Assistant token): it travelled only on your local network, into the TV's inbox, and the TV deletes it when you choose."));
                else
                    lines.Add(T("No API keys, no token in this package."));
                packageResult.Text = string.Join("\n", lines);
                Log.Info("configuration package sent to the TV inbox (" +
                         (withSecrets ? "warned variant, " : "no secrets, ") +
                         summary.Settings + " settings)");   // counts only, never a value or the code
            }
            catch (Exception ex)
            {
                packageResult.Text = "✗ " + ex.Message + " " +
                    T("Nothing was applied. Check that the TV is on, Vetro answers (Install page) and both are on the same network, or use the code above.");
                Log.Error("configuration package send", ex);
            }
            Reveal(packageResult);
        }

        private void ShowPart(int at)
        {
            if (packageParts.Count == 0) return;
            packagePartAt = Math.Max(0, Math.Min(at, packageParts.Count - 1));
            string part = packageParts[packagePartAt];
            packagePartText.Text = T("Part {0} of {1}. Photograph each QR code, or copy the whole code above.",
                                     packagePartAt + 1, packageParts.Count);
            packageQr.Children.Clear();
            bool[,] matrix = Qr.Matrix(part);
            int n = matrix.GetLength(0), quiet = 4;
            double scale = Math.Floor(232.0 / (n + quiet * 2));
            if (scale < 1) scale = 1;
            for (int y = 0; y < n; y++)
                for (int x = 0; x < n; x++)
                {
                    if (!matrix[y, x]) continue;
                    var rect = new Rectangle { Width = scale, Height = scale, Fill = Brushes.Black };
                    Canvas.SetLeft(rect, (x + quiet) * scale);
                    Canvas.SetTop(rect, (y + quiet) * scale);
                    packageQr.Children.Add(rect);
                }
        }

        private async void ImportPackage()
        {
            var decoded = AurPackage.Decode(importBox.Text);
            if (!decoded.Ok)
            {
                packageResult.Text = "✗ " + ImportError(decoded);
                Reveal(packageResult);
                return;
            }
            var s = AurPackage.Summarize(decoded);
            var lines = new List<string>
            {
                s.Kind == "package"
                    ? T("Configuration package made on {0} by Aurora Setup {1}.", s.At, s.App)
                    : T("Backup made on {0} by launcher {1}.", s.At, s.App),
                T("Settings this page edits: {0} · Profiles: {1} · YouTube channels: {2}",
                  s.Settings, s.Profiles, s.Channels)
            };
            if (s.ProfileNames.Count > 0) lines.Add(T("Profiles: {0}", string.Join(", ", s.ProfileNames)));
            if (s.City.Length > 0) lines.Add(T("Weather city: {0}", s.City));
            if (s.Icons > 0)
                lines.Add(T("App icons: {0} (inside Aurora only, not on the Samsung home screen).", s.Icons));
            if (s.Keys.Count > 0)
                lines.Add(T("API keys: {0} ({1}), saved on this PC like the Install page's. Keep the code like a password.",
                            s.Keys.Count, string.Join(", ", s.Keys)));
            if (s.HaToken) lines.Add(T("Home Assistant token included, kept encrypted on this PC."));
            if (s.ImmichUrl.Length > 0) lines.Add(T("Immich address: {0}", s.ImmichUrl));
            if (s.ImmichKey) lines.Add(T("Immich API key included, kept encrypted on this PC."));
            lines.Add(T("Loading replaces the values here that the code mentions; the rest is kept. Nothing is sent to the TV until you build a package and apply it there."));
            bool yes = await Main.Ask(T("Load This Code for Editing?"), string.Join("\n", lines),
                                      T("Load"), danger: true, glyph: "download", tileColor: "Orange");
            if (!yes) return;
            try
            {
                Dictionary<string, string> keys;
                string haToken, immichKey;
                int ignored = AurPackage.ImportInto(state, decoded, out keys, out haToken, out immichKey);
                if (keys.Count > 0) Saved.SaveKeysMerge(keys);
                if (haToken != null) state.SaveHaToken(haToken);
                if (immichKey != null) state.SaveImmichKey(immichKey);
                state.Save();
                Reload();
                packageResult.Text = "✓ " + T("Code loaded for editing ({0} value(s) this page does not edit were left out). Build a package above when you are done.",
                                              ignored);
                Reveal(packageResult);
            }
            catch (Exception ex)
            {
                Log.Error("configuration code import", ex);
                packageResult.Text = "✗ " + ex.Message;
                Reveal(packageResult);
            }
        }

        private static string ImportError(AurPackage.Decoded d)
        {
            switch (d.Error)
            {
                case "empty": return T("Paste a backup or package code first.");
                case "crc": return T("This code is damaged or incomplete (its check digits do not match). Nothing was loaded.");
                case "version": return T("This code uses a newer format than this Setup knows. Update Aurora Setup first. Nothing was loaded.");
                case "app-newer": return T("This code was made by a newer Aurora. Update Aurora Setup first. Nothing was loaded.");
                case "parts-missing":
                    return T("Parts received: {0} of {1}. Still missing: {2}. Paste them together with the rest.",
                             d.Have, d.Total, string.Join(", ", d.Missing));
                case "parts-conflict": return T("Two different parts claim the same number. Start the paste again. Nothing was loaded.");
                case "parts": return T("These parts do not belong to the same code. Nothing was loaded.");
                default: return T("That is not a backup or package code. Nothing was loaded.");
            }
        }
    }
}
