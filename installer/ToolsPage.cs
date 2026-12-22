using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.IO;
using System.Windows;
using System.Windows.Controls;
using static APL.Setup.Strings;

namespace APL.Setup
{
    internal sealed class ToolsPage : Page
    {
        private readonly Button preview, vetro, repair, sources, tv, diag, certBackup, diagCopy;
        private readonly TextBlock vetroText, toolsHint;
        private readonly StackPanel diagResults;
        private List<InstallDiag.Row> diagRows;

        internal ToolsPage(MainWindow main) : base(main, "tools", "ToolsPage.xaml")
        {
            preview = F<Button>("PreviewButton");
            vetro = F<Button>("VetroButton");
            repair = F<Button>("RepairButton");
            sources = F<Button>("SourcesButton");
            tv = F<Button>("TvButton");
            vetroText = F<TextBlock>("VetroText");
            toolsHint = F<TextBlock>("ToolsHint");
            diag = F<Button>("DiagButton");
            certBackup = F<Button>("CertBackupButton");
            diagCopy = F<Button>("DiagCopyButton");
            diagResults = F<StackPanel>("DiagResults");
            preview.Click += (s, e) => Preview();
            vetro.Click += (s, e) => Ui.Open(Vetro.Url(Main.Ip));
            repair.Click += (s, e) => Console("repair-tizenbrew.ps1", T("Repair TizenBrew"));
            sources.Click += (s, e) => Console("diagnose-sources.ps1", T("Diagnose inputs"));
            tv.Click += (s, e) => Console("diagnose-tv.ps1", T("Diagnose the screen"));
            diag.Click += (s, e) => RunDiag();
            certBackup.Click += (s, e) => BackupCert();
            diagCopy.Click += (s, e) => CopyDiag();
        }

        internal override void UpdateActions()
        {
            bool busy = Main.Runner.Busy, ready = Main.Runner.Root != null;
            preview.IsEnabled = ready;
            vetro.IsEnabled = Vetro.IsIPv4(Main.Ip);
            repair.IsEnabled = sources.IsEnabled = tv.IsEnabled = ready && !busy;
            diag.IsEnabled = !busy;
            certBackup.IsEnabled = !busy && CertDir() != null;
            diagCopy.IsEnabled = diagRows != null;
            toolsHint.Text = busy ? T("One task at a time: wait for the current one to finish ({0}).", Main.Runner.TaskName)
                                  : T("Repair and the diagnostics open in their own window, because they ask questions.");
        }

        /// <summary>The certificate folder install.ps1 -CheckOnly found, or null.</summary>
        private string CertDir()
        {
            object cert = Main.Install.Check != null ? Json.Get(Main.Install.Check, "certificate") : null;
            string dir = cert != null ? Json.Str(cert, "dir") : null;
            return !string.IsNullOrEmpty(dir) && Directory.Exists(dir) ? dir : null;
        }

        private void RunDiag()
        {
            object cert = Main.Install.Check != null ? Json.Get(Main.Install.Check, "certificate") : null;
            diagRows = InstallDiag.Rows("tizen", Main.Ip, true,
                cert != null ? Json.Str(cert, "dir") : null,
                Main.Install.Check != null ? Json.Str(Main.Install.Check, "profile") : null,
                cert != null && Json.Bool(cert, "valid"),
                Main.VetroChecked, Main.ScreenReady);
            diagResults.Children.Clear();
            foreach (var row in diagRows)
            {
                diagResults.Children.Add(Ui.Separator(new Thickness(38, 6, 0, 6)));
                var g = new Grid();
                g.ColumnDefinitions.Add(new ColumnDefinition { Width = new GridLength(38) });
                g.ColumnDefinitions.Add(new ColumnDefinition());
                var badge = Ui.Badge(row.State, 22);
                badge.HorizontalAlignment = HorizontalAlignment.Left;
                badge.VerticalAlignment = VerticalAlignment.Top;
                g.Children.Add(badge);
                var texts = new StackPanel();
                texts.Children.Add(Ui.Text(row.Title, "Label"));
                texts.Children.Add(Ui.Text(row.Detail, "Secondary", new Thickness(0, 2, 0, 0)));
                Grid.SetColumn(texts, 1);
                g.Children.Add(texts);
                diagResults.Children.Add(g);
            }
            UpdateActions();
            Reveal(diagResults);
        }

        private void BackupCert()
        {
            string dir = CertDir();
            if (dir == null) { RunDiag(); return; }
            var dlg = new Microsoft.Win32.SaveFileDialog
            {
                Title = T("Back Up Certificate"),
                Filter = T("Zip file (*.zip)|*.zip"),
                FileName = "aurora-samsung-certificate-backup.zip",
                InitialDirectory = Environment.GetFolderPath(Environment.SpecialFolder.MyDocuments)
            };
            if (dlg.ShowDialog(Main.Window) != true) return;
            try
            {
                int n = InstallDiag.BackupCertificate(dir, dlg.FileName);
                var _ = Main.Ask(T("Certificate backed up"), T("{0} file(s) in {1}. It contains private keys: keep it private, never share or commit it, and keep the certificate password with it.", n, dlg.FileName), T("OK"), cancel: null);
            }
            catch (Exception ex) { Log.Error("certificate backup", ex); Main.ShowError(ex.Message); }
        }

        private void CopyDiag()
        {
            if (diagRows == null) RunDiag();
            try { Clipboard.SetText(InstallDiag.Report(diagRows)); } catch (Exception ex) { Log.Error("diag copy", ex); }
        }


        private void Console(string script, string title)
        {
            try { Main.Runner.OpenConsole(script, title); }
            catch (Exception ex) { Log.Error("console " + script, ex); Main.ShowError(ex.Message); }
        }

        /// <summary>Like PREVIEW.bat: Edge or Chrome in app mode, else the default browser.</summary>
        private void Preview()
        {
            string page = Path.Combine(Main.Runner.Root, "launcher", "index.html");
            if (!File.Exists(page)) { Main.ShowError(T("The launcher files are missing: {0}", page)); return; }
            string url = new Uri(page).AbsoluteUri;
            string pf86 = Environment.GetFolderPath(Environment.SpecialFolder.ProgramFilesX86);
            string pf = Environment.GetEnvironmentVariable("ProgramW6432") ?? Environment.GetFolderPath(Environment.SpecialFolder.ProgramFiles);
            string local = Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData);
            foreach (string exe in new[]
            {
                Path.Combine(pf86, @"Microsoft\Edge\Application\msedge.exe"),
                Path.Combine(pf, @"Microsoft\Edge\Application\msedge.exe"),
                Path.Combine(pf, @"Google\Chrome\Application\chrome.exe"),
                Path.Combine(local, @"Google\Chrome\Application\chrome.exe")
            })
            {
                if (!File.Exists(exe)) continue;
                try
                {
                    Process.Start(new ProcessStartInfo(exe, "--app=\"" + url + "\" --window-size=1400,820") { UseShellExecute = false });
                    return;
                }
                catch (Exception ex) { Log.Error("preview " + exe, ex); }
            }
            Ui.Open(page);
        }
    }

    internal sealed class AboutPage : Page
    {
        // Deliberately the original project's: the launcher is Knikt's work ("Created by Knikt (Gero Corp.)"
        // just below), so its GitHub page, compatibility guide and license are his. The fork's own notes
        // live in this repository's README.md and docs/ instead.
        internal const string GitHub = "https://github.com/Knikt/APL-Launcher";

        internal AboutPage(MainWindow main) : base(main, "about", "AboutPage.xaml")
        {
            F<System.Windows.Controls.Image>("BigIcon").Source = Ui.AppIcon();
            F<TextBlock>("VersionText").Text = T("Version {0}", BuildInfo.Version);
            F<Button>("GitHubLink").Click += (s, e) => Ui.Open(GitHub);
            F<Button>("CompatLink").Click += (s, e) => Ui.Open(GitHub + "/blob/main/docs/compatibility.md");
            F<Button>("LicenseLink").Click += (s, e) => Ui.Open(GitHub + "/blob/main/LICENSE");
        }
    }
}
