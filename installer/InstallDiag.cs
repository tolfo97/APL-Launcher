using System;
using System.Collections.Generic;
using System.IO;
using System.IO.Compression;
using System.Linq;
using System.Net;
using System.Net.NetworkInformation;
using System.Net.Sockets;
using System.Text;
using static APL.Setup.Strings;

namespace APL.Setup
{
    /// <summary>
    /// One-touch install diagnostics (Tools page on Samsung, the form on LG/Android TV).
    /// Everything here is read-only and honest about its limits: the PC can compare
    /// subnets with its own masks and read what the install check already found, but
    /// it cannot see the TV's Developer Mode screen, its DUID list inside a
    /// distributor certificate, or whether a router isolates Wi-Fi clients. Those
    /// rows say what to look at instead of pretending to have detected it.
    /// </summary>
    internal static class InstallDiag
    {
        internal sealed class Row
        {
            internal Status State;
            internal string Title, Detail;
            internal Row(Status s, string title, string detail) { State = s; Title = title; Detail = detail; }
        }

        /// <summary>Rows for one platform. certDir/profile come from install.ps1 -CheckOnly
        /// (Samsung only; null elsewhere). vetroReady is only known on Samsung.</summary>
        internal static List<Row> Rows(string platform, string tvIp, bool rooted,
                                       string certDir, string certProfile, bool certValid, bool vetroKnown, bool vetroReady)
        {
            var rows = new List<Row>();
            rows.Add(SubnetRow(tvIp));
            rows.Add(CompatibilityRow(platform, rooted));
            if (platform == "tizen")
            {
                rows.Add(new Row(vetroKnown && vetroReady ? Status.Ok : Status.Warn,
                    T("Vetro on the screen"),
                    vetroKnown && vetroReady
                        ? T("Vetro answers and its root service is ready: the install can go through it.")
                        : T("Not confirmed from here. Open Vetro once on the screen, wait a minute, and check the Install page: it must say Vetro is ready before installing.")));
                rows.Add(CertificateRow(certDir, certProfile, certValid));
                rows.Add(new Row(Status.Warn, T("Error 1010 / DUID"),
                    T("If the TV refuses the package with error 1010, it is almost always the certificate, not the package: the distributor certificate must be a Samsung TV profile that contains this screen's DUID, and it must not be expired. The Setup cannot read the DUID list inside your certificate, so it cannot confirm this for you. Recreate the distributor certificate for this screen's DUID (Apps2Samsung, or Tizen Studio's Certificate Manager), use Permit to install applications if your tool offers it, then install again. Keep the same author certificate: changing it makes the TV treat Aurora as a different app.")));
                rows.Add(new Row(Status.Warn, T("USB stick install"),
                    T("Installing a .wgt from a USB stick is not supported on current Samsung TVs, and this Setup does not use USB: it installs over the local network through Vetro. A stick is still fine for photos and media, just not for installing Aurora.")));
            }
            else if (platform == "webos")
            {
                rows.Add(new Row(Status.Warn, rooted ? T("Root access (SSH)") : T("Developer Mode"),
                    rooted
                        ? T("The Setup connects over SSH as root. If it cannot, check on the TV that the Homebrew Channel's SSH server is on and that the root password is the one typed here; the PC cannot read either from the network.")
                        : T("Without root the install uses LG's Developer Mode: Dev Mode Status and Key Server on, and the passphrase typed here. Developer Mode lasts 1000 hours and Aurora renews it by itself every day; if it ever runs out, LG removes the app and it must be installed again.")));
                rows.Add(new Row(Status.Warn, T("USB stick install"),
                    T("This Setup installs over the local network, not from a USB stick. Keep the TV and this PC on the same network while it runs.")));
            }
            else
            {
                rows.Add(new Row(Status.Warn, T("USB / network debugging"),
                    T("This Setup installs with adb to the TV's IP address, so Network debugging (or Wireless debugging with its pairing port and code) must be on and this PC allowed on the TV. USB debugging exists on Android TV, but this Setup does not install over a USB cable: a cable alone will not make the install work here.")));
            }
            rows.Add(new Row(Status.Warn, T("If it goes wrong (rollback)"),
                T("Reinstalling keeps the settings on the TV. If a new version misbehaves, install the previous release's package the same way (Aurora Setup or Apps2Samsung custom install) instead of uninstalling first: uninstalling removes the app and its settings. On Samsung, turning off Start on Aurora (Settings › General & Privacy) or using Restore in this Setup puts Samsung's home back without removing Aurora. There is no automatic rollback of a package install, so keep the previous .wgt until the new one is confirmed on the screen.")));
            return rows;
        }

        private static Row CertificateRow(string certDir, string certProfile, bool certValid)
        {
            if (!string.IsNullOrEmpty(certDir) && certValid)
                return new Row(Status.Ok, T("Samsung certificate"),
                    T("A valid certificate was found at {0}. Use Back Up Certificate below before changing PCs or recreating it: the backup contains private keys, so keep it private and never share or commit it.", certDir));
            if (!string.IsNullOrEmpty(certProfile))
                return new Row(Status.Warn, T("Samsung certificate"),
                    T("A Tizen Studio signing profile (“{0}”) was found, but no certificate folder the Setup can back up for you. Export or copy the certificate from Tizen Studio's Certificate Manager yourself, and keep the password with it: without both, a new PC cannot sign for this screen.", certProfile));
            if (!string.IsNullOrEmpty(certDir))
                return new Row(Status.Fail, T("Samsung certificate"),
                    T("The certificate at {0} is expired or invalid. Back it up anyway before recreating it, then create a new author and distributor certificate for this screen's DUID.", certDir));
            return new Row(Status.Fail, T("Samsung certificate"),
                T("No Samsung certificate was found on this PC yet (or this PC has not been checked). Create one for this screen's DUID with Apps2Samsung or Tizen Studio's Certificate Manager, then run these checks again."));
        }

        private static Row CompatibilityRow(string platform, bool rooted)
        {
            string detail;
            if (platform == "tizen")
                detail = T("Samsung Tizen 7 and newer: the full package (launcher + Overlay) through Vetro on a rooted screen. Tizen 6: the launcher alone. Older or unrooted screens are not promised: the Setup cannot read the TV's Tizen version from here, so check it on the TV (Settings › Support › About This TV) if you are not sure.");
            else if (platform == "webos")
                detail = rooted
                    ? T("LG webOS rooted: Home opens Aurora and the debloat is available. The root depends on the TV's firmware and can be removed by an LG software update, which is why updates stay blocked on a rooted TV.")
                    : T("LG webOS without root: Developer Mode install, Aurora opens from LG's app list and Home keeps opening LG's Home. Root-only features (Home opens Aurora, debloat) are not available this way.");
            else
                detail = T("Android TV / Google TV: Aurora installs as a launcher app with its remote buttons service (Accessibility). Home opens Aurora once that service is on; some TVs also need Aurora chosen as the default home app in their own settings.");
            return new Row(Status.Warn, T("Compatibility"), detail);
        }

        /// <summary>PC addresses with their real masks, private ranges only, gateway first.</summary>
        internal static List<KeyValuePair<string, string>> LocalNets()
        {
            var found = new List<KeyValuePair<int, KeyValuePair<string, string>>>();
            try
            {
                foreach (var nic in NetworkInterface.GetAllNetworkInterfaces())
                {
                    if (nic.OperationalStatus != OperationalStatus.Up) continue;
                    if (nic.NetworkInterfaceType == NetworkInterfaceType.Loopback ||
                        nic.NetworkInterfaceType == NetworkInterfaceType.Tunnel) continue;
                    var props = nic.GetIPProperties();
                    bool gateway = props.GatewayAddresses.Any(g =>
                        g.Address.AddressFamily == AddressFamily.InterNetwork && !g.Address.Equals(IPAddress.Any));
                    foreach (var ua in props.UnicastAddresses)
                    {
                        if (ua.Address.AddressFamily != AddressFamily.InterNetwork || ua.IPv4Mask == null) continue;
                        byte[] b = ua.Address.GetAddressBytes();
                        bool isPrivate = b[0] == 10 || (b[0] == 172 && b[1] >= 16 && b[1] <= 31) || (b[0] == 192 && b[1] == 168);
                        if (!isPrivate) continue;
                        var pair = new KeyValuePair<string, string>(ua.Address.ToString(), ua.IPv4Mask.ToString());
                        if (!found.Any(p => p.Value.Key == pair.Key))
                            found.Add(new KeyValuePair<int, KeyValuePair<string, string>>(gateway ? 0 : 1, pair));
                    }
                }
            }
            catch (Exception ex) { Log.Error("install diag interfaces", ex); }
            return found.OrderBy(p => p.Key).Select(p => p.Value).ToList();
        }

        private static uint ToUInt(string ip)
        {
            byte[] b = IPAddress.Parse(ip).GetAddressBytes();
            return ((uint)b[0] << 24) | ((uint)b[1] << 16) | ((uint)b[2] << 8) | b[3];
        }

        private static string FromUInt(uint v)
        {
            return (v >> 24) + "." + ((v >> 16) & 255) + "." + ((v >> 8) & 255) + "." + (v & 255);
        }

        internal static Row SubnetRow(string tvIp)
        {
            tvIp = (tvIp ?? "").Trim();
            if (!Vetro.IsIPv4(tvIp))
                return new Row(Status.Warn, T("PC and TV on the same network"),
                    T("Type the TV's IP address first (Install page): without it the Setup cannot compare networks."));
            var nets = LocalNets();
            if (nets.Count == 0)
                return new Row(Status.Warn, T("PC and TV on the same network"),
                    T("This PC shows no private IPv4 network the Setup can compare with {0}. Check that the PC is on your home Wi-Fi or cable, not only on a VPN.", tvIp));
            uint tv = ToUInt(tvIp);
            foreach (var net in nets)
            {
                uint mask = ToUInt(net.Value);
                if ((ToUInt(net.Key) & mask) == (tv & mask))
                    return new Row(Status.Ok, T("PC and TV on the same network"),
                        T("This PC is {0} (mask {1}) and the TV is {2}: same subnet ({3}). That is what discovery and the install expect.", net.Key, net.Value, tvIp, FromUInt(tv & mask)));
            }
            string mine = string.Join(", ", nets.Select(n => n.Key + " / " + n.Value).ToArray());
            return new Row(Status.Warn, T("PC and TV on the same network"),
                T("The TV ({0}) is not on any subnet of this PC ({1}). It can still work if the router routes between them, but discovery, pairing and Developer Mode often fail across subnets, guest Wi-Fi or a VPN. Prefer the same Wi-Fi or cable network for both, then check again. The Setup cannot see the TV's own mask or the router's isolation settings.", tvIp, mine));
        }

        /// <summary>Zips the certificate folder to dest. The zip holds private keys:
        /// the caller warns, and dest inside the source folder is refused.</summary>
        internal static int BackupCertificate(string certDir, string dest)
        {
            if (string.IsNullOrEmpty(certDir) || !Directory.Exists(certDir))
                throw new InvalidOperationException(T("No certificate folder was found to back up. Run the checks first, or export the certificate from Tizen Studio's Certificate Manager."));
            string src = Path.GetFullPath(certDir).TrimEnd(Path.DirectorySeparatorChar) + Path.DirectorySeparatorChar;
            string full = Path.GetFullPath(dest);
            if (full.StartsWith(src, StringComparison.OrdinalIgnoreCase))
                throw new InvalidOperationException(T("Choose a place outside the certificate folder for the backup."));
            if (File.Exists(full)) File.Delete(full);
            int count = 0;
            using (var zip = ZipFile.Open(full, ZipArchiveMode.Create))
            {
                foreach (string file in Directory.GetFiles(certDir, "*", SearchOption.AllDirectories))
                {
                    string rel = Path.GetFullPath(file).Substring(src.Length);
                    zip.CreateEntryFromFile(file, rel, CompressionLevel.Optimal);
                    count++;
                }
            }
            if (count == 0)
            {
                try { File.Delete(full); } catch { }
                throw new InvalidOperationException(T("The certificate folder is empty, so there was nothing to back up."));
            }
            return count;
        }

        internal static string Report(List<Row> rows)
        {
            var sb = new StringBuilder();
            sb.AppendLine(T("Aurora Setup — install diagnostics"));
            foreach (var r in rows)
            {
                string mark = r.State == Status.Ok ? "[OK]" : r.State == Status.Fail ? "[X]" : "[!]";
                sb.AppendLine(mark + " " + r.Title + ": " + r.Detail);
            }
            return sb.ToString();
        }
    }
}
