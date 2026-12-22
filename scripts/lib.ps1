# ============================================================
#  lib.ps1 — functions shared by the Aurora scripts.
#  Loaded automatically by the other scripts (. "$PSScriptRoot\lib.ps1").
# ============================================================

$ErrorActionPreference = 'Stop'

# Message language: French when Windows is in French, English otherwise.
# Tr "English text" "texte français" "Texto em português" returns the text for that language.
$script:French = (Get-UICulture).TwoLetterISOLanguageName -eq 'fr'
$script:Portuguese = $true   # this fork speaks Brazilian Portuguese by default
if ($env:APL_LANG) { $script:French = $env:APL_LANG -eq 'fr'; $script:Portuguese = $env:APL_LANG -eq 'pt' }   # language chosen by Aurora Setup
else { $script:French = $false }
function Tr([string]$En, [string]$Fr, [string]$Pt) {
    if ($script:Portuguese -and $Pt) { return $Pt }
    if ($script:French) { return $Fr } else { return $En }
}

# Started by Aurora Setup (APL_GUI=1): no questions, UTF-8 output, and marker lines
# the app reads (APL-STEP, APL-PROGRESS, APL-RESULT, APL-CHECK, APL-PLAN).
$script:Gui = [bool]$env:APL_GUI
if ($script:Gui) { try { [Console]::OutputEncoding = New-Object Text.UTF8Encoding($false) } catch {} }
function Send-Gui([string]$Line) { if ($script:Gui) { [Console]::Out.WriteLine($Line); [Console]::Out.Flush() } }
function Send-Progress([int]$Percent, [string]$Text) {
    Send-Gui "APL-PROGRESS $([Math]::Max(0, [Math]::Min(100, $Percent))) $Text"
    if (-not $script:Gui) { Write-Progress -Activity (Tr "Optimization" "Optimisation" "Otimização") -Status $Text -PercentComplete $Percent }
}

# For APL Overlay: a C# compiler (Visual Studio Build Tools) and the .NET 6 runtime.
function Find-CSharpCompiler {
    foreach ($dir in @(${env:ProgramFiles(x86)}, $env:ProgramFiles)) {
        if (-not $dir) { continue }
        $found = $null
        try {
            $found = Get-ChildItem (Join-Path $dir "Microsoft Visual Studio") -Filter csc.exe -Recurse -ErrorAction SilentlyContinue |
                     Where-Object { $_.FullName -match 'Roslyn' } | Select-Object -First 1
        } catch {}
        if ($found) { return $found.FullName }
    }
    return $null
}
function Find-Net6 {
    $dir = Join-Path $env:ProgramFiles "dotnet\shared\Microsoft.NETCore.App"
    return Get-ChildItem $dir -Directory -Filter "6.*" -ErrorAction SilentlyContinue | Sort-Object Name -Descending | Select-Object -First 1
}

function Find-Tool {
    param(
        [string]$Explicit,
        [string]$Name,              # 'sdb.exe' | 'tizen.bat'
        [string[]]$Candidates
    )
    if ($Explicit -and (Test-Path -LiteralPath $Explicit)) { return (Resolve-Path -LiteralPath $Explicit).Path }
    $cmd = Get-Command $Name -ErrorAction SilentlyContinue
    if ($cmd) { return $cmd.Source }
    foreach ($c in $Candidates) {
        if (Test-Path -LiteralPath $c) { return (Resolve-Path -LiteralPath $c).Path }
    }
    return $null
}

function Find-Sdb {
    param([string]$Sdb)
    $cand = @(
        "$env:USERPROFILE\tizen-studio\tools\sdb.exe",
        "C:\tizen-studio\tools\sdb.exe",
        "$env:LOCALAPPDATA\Tizen\tizen-studio\tools\sdb.exe",
        ".\work\sdb\data\tools\sdb.exe"
    )
    $p = Find-Tool -Explicit $Sdb -Name 'sdb.exe' -Candidates $cand
    if (-not $p) { throw (Tr "sdb.exe not found. Install Tizen Studio or pass -Sdb 'C:\path\sdb.exe'." "sdb.exe introuvable. Installez Tizen Studio ou passez -Sdb 'C:\chemin\sdb.exe'." "sdb.exe não encontrado. Instale o Tizen Studio ou informe -Sdb 'C:\path\sdb.exe'.") }
    return $p
}

function Find-Tizen {
    param([string]$TizenCli)
    $cand = @(
        "$env:USERPROFILE\tizen-studio\tools\ide\bin\tizen.bat",
        "C:\tizen-studio\tools\ide\bin\tizen.bat",
        "$env:LOCALAPPDATA\Tizen\tizen-studio\tools\ide\bin\tizen.bat",
        ".\work\tizen-studio\tools\ide\bin\tizen.bat"
    )
    $p = Find-Tool -Explicit $TizenCli -Name 'tizen.bat' -Candidates $cand
    if (-not $p) { throw (Tr "tizen.bat (Tizen Studio CLI) not found. Install Tizen Studio (with the CLI) or pass -TizenCli." "tizen.bat (CLI Tizen Studio) introuvable. Installez Tizen Studio (avec le CLI) ou passez -TizenCli." "tizen.bat (CLI do Tizen Studio) não encontrado. Instale o Tizen Studio (com a CLI) ou informe -TizenCli.") }
    return $p
}

# The screen's IP address, remembered on this PC (no hard-coded value)
# One file per kind of TV: tv-ip.txt (Samsung), webos-ip.txt (LG), android-ip.txt
function Get-SavedTvIp([string]$Name = "tv-ip.txt") {
    $f = Join-Path $env:APPDATA "APL-Launcher\$Name"
    if (Test-Path $f) { return ([IO.File]::ReadAllText($f)).Trim() }
    return ""
}
function Save-TvIp([string]$Ip, [string]$Name = "tv-ip.txt") {
    $d = Join-Path $env:APPDATA "APL-Launcher"
    New-Item -ItemType Directory -Force -Path $d | Out-Null
    [IO.File]::WriteAllText((Join-Path $d $Name), $Ip)
}

# The saved API keys, remembered on this PC so the next install prefills them.
# They live in %APPDATA%\APL-Launcher\setup-keys.dat, encrypted for this Windows
# user (DPAPI, like setup-secrets.dat): the blob of exactly the keys.local.js
# text, the same store Aurora Setup reads and writes (installer\Saved.cs).
# The plain keys.local.js older versions kept there is legacy: reading it
# migrates it into setup-keys.dat and deletes the plain copy. The
# keys.local.js inside the launcher folder is the package source for the TV
# and is a different file. Values are never written to the log.
function Save-SavedKeysText([string]$Text) {
    try {
        Add-Type -AssemblyName System.Security -ErrorAction Stop
        $d = Join-Path $env:APPDATA "APL-Launcher"
        New-Item -ItemType Directory -Force -Path $d | Out-Null
        $blob = [System.Security.Cryptography.ProtectedData]::Protect(
            [Text.Encoding]::UTF8.GetBytes($Text), $null, 'CurrentUser')
        [IO.File]::WriteAllBytes((Join-Path $d "setup-keys.dat"), $blob)
        $legacy = Join-Path $d "keys.local.js"
        if (Test-Path -LiteralPath $legacy) { Remove-Item -LiteralPath $legacy -Force }
        return $true
    } catch { return $false }   # no DPAPI, no plain fallback: the install goes on, only the prefill is lost
}
function Get-SavedKeysText {
    $d = Join-Path $env:APPDATA "APL-Launcher"
    $legacy = Join-Path $d "keys.local.js"
    if (Test-Path -LiteralPath $legacy) {
        $text = [IO.File]::ReadAllText($legacy)
        Save-SavedKeysText $text | Out-Null   # migrates and deletes the plain copy; on failure it stays
        return $text
    }
    $dat = Join-Path $d "setup-keys.dat"
    if (-not (Test-Path -LiteralPath $dat)) { return $null }
    try {
        Add-Type -AssemblyName System.Security -ErrorAction Stop
        $bytes = [System.Security.Cryptography.ProtectedData]::Unprotect(
            [IO.File]::ReadAllBytes($dat), $null, 'CurrentUser')
        return [Text.Encoding]::UTF8.GetString($bytes)
    } catch { return $null }   # another Windows user's store: left as it is, reads as no keys
}

function Test-TvIp {
    param([string]$Ip)
    if ($Ip -notmatch '^(?:[0-9]{1,3}\.){3}[0-9]{1,3}$') {
        throw (Tr "Invalid IPv4 address: '$Ip'. Example: 192.168.1.50" "Adresse IPv4 invalide : '$Ip'. Exemple : 192.168.1.50" "Endereço IPv4 inválido: '$Ip'. Exemplo: 192.168.1.50")
    }
}

function Invoke-WithRetry {
    param([scriptblock]$Script, [int]$Max = 4)
    $delay = 2
    for ($i = 1; $i -le $Max; $i++) {
        try { return & $Script }
        catch {
            if ($i -eq $Max) { throw }
            Write-Host (Tr "  … failed (attempt $i/$Max), retrying in ${delay}s" "  … échec (tentative $i/$Max), nouvel essai dans ${delay}s" "  … falhou (tentativa $i/$Max), tentando novamente em ${delay}s") -ForegroundColor DarkYellow
            Start-Sleep -Seconds $delay
            $delay *= 2
        }
    }
}

function Connect-Tv {
    param([string]$Sdb, [string]$Ip)
    Test-TvIp $Ip
    Write-Host (Tr "SDB connection to $Ip …" "Connexion SDB à $Ip …" "Conexão SDB com $Ip …")
    Invoke-WithRetry { & $Sdb connect $Ip | Out-Host }
    $serial = "$Ip`:26101"
    $devices = & $Sdb devices
    if (-not ($devices -match [regex]::Escape($Ip))) {
        throw (Tr "The TV does not show up in 'sdb devices'. Easiest fix: open Vetro on the screen (Apps), wait 1 minute and try again. DO NOT CHANGE 'Host PC IP' in developer mode: TizenBrew and Vetro need 127.0.0.1." "Le téléviseur n'apparaît pas dans 'sdb devices'. Le plus simple : ouvre Vetro sur l'écran (Applis), attends 1 minute et relance. NE CHANGE PAS « Host PC IP » du mode développeur : TizenBrew et Vetro ont besoin de 127.0.0.1." "A TV não aparece em 'sdb devices'. Solução mais fácil: abra o Vetro na TV (Apps), aguarde 1 minuto e tente novamente. NÃO ALTERE 'Host PC IP' no modo desenvolvedor: TizenBrew e Vetro precisam de 127.0.0.1.")
    }
    Write-Host (Tr "Connected: $serial" "Connecté : $serial" "Conectado: $serial") -ForegroundColor Green
    return $serial
}

# Runs an external tool (sdb, tizen…) and captures its text output.
# Otherwise Windows PowerShell 5 turns the slightest error message from
# the tool into a terminating error when the error output is redirected.
function Invoke-Native {
    param([Parameter(Mandatory = $true)][string]$Exe, [string[]]$Arguments)
    $old = $ErrorActionPreference
    $ErrorActionPreference = 'Continue'
    try {
        $out = & $Exe @Arguments 2>&1 | ForEach-Object { "$_" }
        return [pscustomobject]@{ Output = ($out -join "`n"); ExitCode = $LASTEXITCODE }
    } finally { $ErrorActionPreference = $old }
}

# ------------------------------------------------------------------
#  Installation through Vetro (already on the screen, with root access).
#  Vetro requires "Host PC IP = 127.0.0.1": the PC then cannot
#  install through sdb. So we go through Vetro, changing nothing:
#  copy the package to the screen, check its hash, install it with
#  Vetro's /install function, then check the list of apps.
# ------------------------------------------------------------------
# Vetro's port: 8099, or the one it was built with (VETRO_PORT=…, when another app holds 8099). Aurora Setup
# finds it and passes it in APL_VETRO_PORT (installer/Vetro.cs).
function Get-VetroPort {
    if ("$env:APL_VETRO_PORT" -match '^\d{4,5}$') { return [int]$env:APL_VETRO_PORT }
    return 8099
}

# Vetro 0.5 and later with pairing on answers 401 to unpaired devices (#75). Aurora Setup pairs the PC with the
# code shown on the screen and passes its key in APL_VETRO_TOKEN. Every Invoke-RestMethod of these scripts that sets no
# headers of its own goes to the screen (Vetro, or the TV's own API on port 8001); the calls to GitHub and the other
# services set their own -Headers, and the downloads use Invoke-WebRequest: the key never goes there. Windows
# PowerShell does not give a default-value block the address yet, so it can't be filtered by address here.
if ("$env:APL_VETRO_TOKEN" -match '^[0-9a-f]{64}$') {
    $PSDefaultParameterValues['Invoke-RestMethod:Headers'] = @{ Authorization = "Bearer $env:APL_VETRO_TOKEN" }
}

function Test-Vetro {
    param([string]$Ip)
    try {
        $st = Invoke-RestMethod -Uri "http://$Ip`:$(Get-VetroPort)/status" -TimeoutSec 8
        return [bool]($st.agent -and $st.agent.connected)
    } catch { return $false }
}

function Invoke-VetroExec {
    param([string]$Base, [string]$Cmd, [int]$Timeout = 60)
    $body = @{ cmd = $Cmd } | ConvertTo-Json -Compress
    $r = Invoke-RestMethod -Uri "$Base/exec" -Method Post -ContentType 'application/json' -Body $body -TimeoutSec $Timeout
    if (-not $r.ok) { throw (Tr "the screen refused a command ($($r.stderr)$($r.error))" "l'écran a refusé une commande ($($r.stderr)$($r.error))" "a TV recusou um comando ($($r.stderr)$($r.error))") }
    return [string]$r.output
}

# A vconf value read through Vetro, '' when it can't be read
function Get-VconfValue {
    param([string]$Base, [string]$Key)
    try { $o = Invoke-VetroExec $Base "vconftool get $Key 2>&1" } catch { return '' }
    if ($o -match 'value = (\S+)') { return $Matches[1] }
    return ''
}

# What the screen runs, read through Vetro: its Tizen version (/etc/info.ini, "Model=Tizen9/TV;", 0 when
# unknown) and whether .NET 6 or newer is there. APL Overlay, the .NET bridge and the start-up service of the
# full package need it: on Tizen 6.5 (The Frame 2022, issue #21) they don't run, and with them goes everything
# the launcher asks Vetro. $null when Vetro does not answer.
# Tizen 6 gets its own two packages instead, one pair for 6.0 and one for 6.5 (tools/make-tizen6.py), and
# info.ini says "Tizen6" on both (#10, #21). Tizen6 is then '6.0' or '6.5', from the platform version
# (/etc/config/model-config.xml, else /etc/tizen-release), else from the TizenFX version the screen ships
# (csapi-tv-tizenfx.version: its API level, 8 on 6.0 and 9 on 6.5; 12.x on Tizen 9); '' when it can't be told.
function Get-ScreenPlatform {
    param([string]$Base)
    try {
        $o = Invoke-VetroExec $Base ("grep -o -E 'Tizen[0-9]+' /etc/info.ini 2>/dev/null | head -1; " +
                                     "ls -d /usr/share/dotnet/shared/Microsoft.NETCore.App/[6-9].* /usr/share/dotnet/shared/Microsoft.NETCore.App/[1-9][0-9].* 2>/dev/null | head -1; " +
                                     "grep -o -E 'platform[.]version.{0,20}>[0-9]+[.][0-9]+' /etc/config/model-config.xml 2>/dev/null | head -1; " +
                                     "sed -n 's/^VERSION *= */release /p' /etc/tizen-release 2>/dev/null | head -1; " +
                                     "sed -n '1s/^/tizenfx /p' /usr/share/dotnet.tizen/framework/csapi-tv-tizenfx.version 2>/dev/null; true")
    } catch { return $null }
    $tizen = 0
    if ($o -match 'Tizen(\d+)') { $tizen = [int]$Matches[1] }
    $version = ''
    if ($o -match 'platform[.]version.{0,20}>(\d+\.\d+)') { $version = $Matches[1] }
    elseif ($o -match '(?m)^release (\d+\.\d+)') { $version = $Matches[1] }
    $tizen6 = ''
    if ($tizen -eq 6 -or ($tizen -eq 0 -and $version -like '6.*')) {
        if ($version -match '^6\.(\d+)$') { $tizen6 = if ([int]$Matches[1] -ge 5) { '6.5' } else { '6.0' } }
        elseif ($o -match '(?m)^tizenfx ([89])\.') { $tizen6 = if ($Matches[1] -eq '9') { '6.5' } else { '6.0' } }
    }
    [pscustomobject]@{ Tizen = $tizen; DotNet6 = [bool]($o -match 'Microsoft\.NETCore\.App/\d'); Version = $version; Tizen6 = $tizen6 }
}

# What a .wgt or .tpk is: Type ('wgt' or 'tpk'), Package (its id), Version, Hybrid: a .wgt with .NET apps in it
# (tizen-manifest.xml: the full package, or the Tizen 6 one), and Overlay: a .wgt with APL Overlay among its apps
# (the full package, Tizen 7 and newer; not the Tizen 6 launcher package, nor the launcher alone).
function Get-PackageInfo {
    param([string]$Path)
    Add-Type -AssemblyName System.IO.Compression.FileSystem
    $text = @{}
    $zip = [IO.Compression.ZipFile]::OpenRead($Path)
    try {
        foreach ($name in @('config.xml', 'tizen-manifest.xml')) {
            $entry = $zip.GetEntry($name)
            if (-not $entry) { continue }
            $reader = New-Object IO.StreamReader($entry.Open())
            try { $text[$name] = $reader.ReadToEnd() } finally { $reader.Close() }
        }
    } finally { $zip.Dispose() }
    $config = $text['config.xml']; $manifest = $text['tizen-manifest.xml']
    if ($config) {
        $type = 'wgt'
        $version = ([regex]::Match($config, '<widget[^>]*\sversion="([^"]+)"')).Groups[1].Value
        $package = ([regex]::Match($config, '<tizen:application[^>]*\spackage="([^"]+)"')).Groups[1].Value
    } elseif ($manifest) {
        $type = 'tpk'
        $version = ([regex]::Match($manifest, '<manifest[^>]*\sversion="([^"]+)"')).Groups[1].Value
        $package = ([regex]::Match($manifest, '<manifest[^>]*\spackage="([^"]+)"')).Groups[1].Value
    } else { throw (Tr "$Path is not a Tizen package (no config.xml, no tizen-manifest.xml)." "$Path n'est pas un paquet Tizen (pas de config.xml ni de tizen-manifest.xml)." "$Path não é um pacote Tizen (sem config.xml, sem tizen-manifest.xml).") }
    $hybrid = [bool]($config -and $manifest)
    $overlay = $hybrid -and $manifest -match 'appid="[^"]+\.Overlay"'
    [pscustomobject]@{ Type = $type; Package = $package; Version = $version; Hybrid = $hybrid; Overlay = [bool]$overlay }
}

# "Start on Aurora" undone: when the launcher is the screen's home app (db/appfw/home_appid, opened at
# power-on with Autorun Smart Hub), the firmware's own home app goes back (db/first_screen/type, else
# Samsung's home), read back. Returns the app set back, '' when nothing needed it.
function Reset-ScreenHomeApp {
    param([string]$Base)
    if ((Get-VconfValue $Base 'db/appfw/home_appid') -notlike 'APLauncher*') { return '' }
    $original = Get-VconfValue $Base 'db/first_screen/type'
    if (-not $original -or $original -like 'APLauncher*' -or $original -notmatch '^[A-Za-z0-9_.-]+$') { $original = 'com.samsung.tv.csfs' }
    Invoke-VetroExec $Base "vconftool set -f -t string db/appfw/home_appid $original" | Out-Null
    if ((Get-VconfValue $Base 'db/appfw/home_appid') -ne $original) {
        throw (Tr "the screen kept Aurora as its home app" "l'écran garde Aurora comme application d'accueil" "a TV manteve o Aurora como app inicial")
    }
    return $original
}

# Expiry of the certificates a .wgt is signed with (the first, signer's, certificate of author-signature.xml
# and signature1.xml): the earliest date, or $null if the package can't be read.
function Get-WgtCertExpiry {
    param([string]$Wgt)
    if (-not (Test-Path -LiteralPath $Wgt)) { return $null }
    try {
        Add-Type -AssemblyName System.IO.Compression.FileSystem
        $zip = [IO.Compression.ZipFile]::OpenRead($Wgt)
        try {
            $dates = @()
            foreach ($name in @('author-signature.xml', 'signature1.xml')) {
                $entry = $zip.GetEntry($name)
                if (-not $entry) { continue }
                $reader = New-Object IO.StreamReader($entry.Open())
                $xml = $reader.ReadToEnd()
                $reader.Close()
                $m = [regex]::Match($xml, '<X509Certificate>\s*([A-Za-z0-9+/=\s]+?)\s*</X509Certificate>')
                if ($m.Success) {
                    $bytes = [Convert]::FromBase64String(($m.Groups[1].Value -replace '\s', ''))
                    $dates += (New-Object System.Security.Cryptography.X509Certificates.X509Certificate2(, $bytes)).NotAfter
                }
            }
            if ($dates.Count) { return ($dates | Sort-Object | Select-Object -First 1) }
        } finally { $zip.Dispose() }
    } catch {}
    return $null
}

# -Wgt: a .wgt, or a .tpk (APL Overlay on Tizen 6: -AppId apl.launcher.overlay, its package of the same id).
function Install-ViaVetro {
    param([string]$Ip, [string]$Wgt, [string]$AppId = "APLauncher.Home", [string]$Name = "Aurora", [switch]$NoLaunch)
    $base = "http://$Ip`:$(Get-VetroPort)"
    # What the screen must show afterwards: an older package left in place still has the same id
    $info = Get-PackageInfo $Wgt
    $type = $info.Type
    $version = $info.Version
    $hybrid = $info.Overlay   # APL Overlay inside the launcher's package: it must be listed too
    # A .wgt's package is the start of its app id (APLauncher.Home); a .tpk's is in its manifest (apl.launcher.overlay)
    $pkg = if ($type -eq 'tpk') { $info.Package } else { ($AppId -split '\.')[0] }
    $tmp = "/tmp/apl-" + $pkg.ToLower() + "." + $type
    if (-not $version -or -not $pkg) { throw (Tr "$Wgt has no version or package id." "$Wgt n'a pas de version ou d'identifiant de paquet." "$Wgt não tem versão nem id de pacote.") }
    $b64 = [Convert]::ToBase64String([IO.File]::ReadAllBytes($Wgt))
    $chunk = 48000
    Invoke-VetroExec $base ": > $tmp.b64" | Out-Null
    for ($o = 0; $o -lt $b64.Length; $o += $chunk) {
        $part = $b64.Substring($o, [Math]::Min($chunk, $b64.Length - $o))
        Invoke-VetroExec $base "printf '%s' '$part' >> $tmp.b64" | Out-Null
        $pct = [int](100 * [Math]::Min($o + $chunk, $b64.Length) / $b64.Length)
        Write-Progress -Activity (Tr "Sending $Name to the screen" "Envoi de $Name vers l'écran" "Enviando $Name para a TV") -PercentComplete $pct -Status "$pct %"
    }
    Write-Progress -Activity (Tr "Sending $Name to the screen" "Envoi de $Name vers l'écran" "Enviando $Name para a TV") -Completed
    $sum = Invoke-VetroExec $base "base64 -d $tmp.b64 > $tmp && rm -f $tmp.b64 && chmod 644 $tmp && sha256sum $tmp"
    $local = (Get-FileHash -LiteralPath $Wgt -Algorithm SHA256).Hash.ToLowerInvariant()
    if ($sum -notmatch $local) { throw (Tr "the package arrived damaged on the screen (different hash). Run the installation again." "le paquet est arrivé abîmé sur l'écran (empreinte différente). Relance l'installation." "o pacote chegou corrompido à TV (hash diferente). Execute a instalação novamente.") }
    Write-Host (Tr "        Package copied to the screen and verified." "        Paquet copié sur l'écran et vérifié." "        Pacote copiado para a TV e verificado.") -ForegroundColor Green

    # 1) Samsung's install command (root, synchronous): shows the real reason if it fails. A .tpk's app is
    #    stopped first, as Aurora Setup always did for APL Overlay's own package.
    $out = ""
    $stop = if ($type -eq 'tpk') { "app_launcher -k $AppId >/dev/null 2>&1; " } else { "" }
    try { $out = Invoke-VetroExec $base "${stop}pkgcmd -i -t $type -p $tmp 2>&1; echo exit=`$?" 120 }
    catch { $out = (Tr "pkgcmd: " "pkgcmd : " "pkgcmd: ") + $_.Exception.Message }
    Write-Host (Tr "        Response from the screen:" "        Réponse de l'écran :" "        Resposta da TV:") -ForegroundColor DarkGray
    Write-Host ($out.Trim() -replace '(?m)^', '          ')

    # 2) Check the screen's package list.
    function Test-Installed {
        try {
            $n = Invoke-VetroExec $base "pkgcmd -l 2>/dev/null | grep -iF '[$pkg]' | grep -cF 'version [$version]' || true"
            if (($n.Trim() -split '\s+')[-1] -in @('', '0')) { return $false }
            if (-not $hybrid) { return $true }
            $n = Invoke-VetroExec $base "app_launcher -l 2>/dev/null | grep -c '$pkg.Overlay' || true"
            return (($n.Trim() -split '\s+')[-1] -notin @('', '0'))
        } catch { return $false }
    }
    $found = Test-Installed
    if (-not $found) {
        # 3) Second attempt with Vetro's installer.
        try {
            $r = Invoke-RestMethod -Uri "$base/install" -Method Post -ContentType 'application/json' `
                -Body (@{ path = $tmp } | ConvertTo-Json -Compress) -TimeoutSec 180
            Write-Host ((Tr "        Vetro: " "        Vetro : " "        Vetro: ") + "$($r | ConvertTo-Json -Compress -Depth 3)") -ForegroundColor DarkGray
        } catch {
            Write-Host ((Tr "        Vetro: " "        Vetro : " "        Vetro: ") + "$($_.ErrorDetails.Message)$($_.Exception.Message)") -ForegroundColor DarkGray
        }
        for ($i = 0; $i -lt 5 -and -not $found; $i++) { Start-Sleep -Seconds 4; $found = Test-Installed }
    }
    try { Invoke-VetroExec $base "rm -f $tmp" | Out-Null } catch {}
    if (-not $found) {
        throw (Tr "the screen did not install $Name $version. Send me all the text above ('Response from the screen')." "l'écran n'a pas installé $Name $version. Envoie-moi tout le texte au-dessus (« Réponse de l'écran »)." "a TV não instalou $Name $version. Envie-me todo o texto acima ('Resposta da TV').")
    }
    Write-Host (Tr "        $Name is installed." "        $Name est installé." "        $Name está instalado.") -ForegroundColor Green
    if ($NoLaunch) { return }
    try {
        Invoke-RestMethod -Uri "$base/apps/launch" -Method Post -ContentType 'application/json' `
            -Body (@{ appId = $AppId } | ConvertTo-Json -Compress) -TimeoutSec 25 | Out-Null
    } catch {}
}

function Write-Title {
    param([string]$Text)
    Write-Host ""
    Write-Host "==== $Text ====" -ForegroundColor Cyan
}
