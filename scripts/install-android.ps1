# ============================================================
#  install-android.ps1 — installs Aurora on an Android TV or Google TV from this PC.
#  Started by Aurora Setup (Android TV); also runs on its own in PowerShell.
#
#    .\scripts\install-android.ps1 -TvIp 192.168.1.30
#    .\scripts\install-android.ps1 -TvIp 192.168.1.30 -PairPort 37123 -PairCode 482913   (Wireless debugging)
#
#  1. adb: Android's own tool (platform-tools), found on this PC or downloaded once from Google
#  2. the packages: -Apk, else dist\apl-launcher-v*-android.apk, else the latest GitHub release's .apk; and
#     APL Launcher Home Button, the optional module with the remote buttons service (dist\apl-launcher-home-button-v*-android.apk,
#     or the release's). It is a second app because Play Protect blocks a sideloaded app that declares an accessibility
#     service: adb installs it all the same.
#  3. connects to the TV (USB or Network debugging: the TV asks to allow this PC once)
#  4. installs them, turns on the module's remote buttons service (Home opens Aurora), lets the launcher draw
#     over apps (its Control Center over the app in front), gives it your API keys (TMDB, YouTube,
#     Fanart.tv, Trakt, football-data.org, Spotify, OMDb, AniList, OpenSubtitles; else the ones
#     saved by Aurora Setup) and opens it
#  -CheckOnly: only says what this PC has (APL-CHECK).
# ============================================================
param(
    [string]$TvIp,
    [string]$Port = "5555",
    [string]$PairPort,          # Wireless debugging (Android 11+): the pairing port and code the TV shows
    [string]$PairCode,
    [string]$Apk,
    [switch]$NoHomeService,     # no APL Launcher Home Button (Home keeps the TV's own launcher)
    [string]$Tmdb, [string]$YouTube, [string]$Fanart, [string]$Trakt, [string]$TraktSecret,
    [string]$Football, [string]$Spotify, [string]$Omdb, [string]$AniList, [string]$OpenSubtitles,
    # the API keys; none given: the Setup's saved ones
    [string]$Repo = "Knikt/APL-Launcher",
    [switch]$AplTv,             # also installs APL TV (apl-tv-android.apk of Knikt/APL-TV's latest release)
    [string]$AplTvRepo = "Knikt/APL-TV",
    [switch]$Unattended,
    [switch]$CheckOnly
)
$ErrorActionPreference = 'Stop'
. "$PSScriptRoot\lib.ps1"
$Root = Split-Path $PSScriptRoot -Parent
$Quiet = $Unattended -or $CheckOnly
$AppId = "com.knikt.apllauncher"
$ModuleId = "$AppId.home"                      # APL Launcher Home Button (android/homebutton)
$KeyService = "$ModuleId/$ModuleId.KeyService"
$OldService = "$AppId/$AppId.KeyService"       # 1.1.3 and before: the service was in the launcher itself
$Total = 4 + [int][bool]$AplTv

function Step([int]$n, [string]$txt) {
    Write-Host ""
    Write-Host "  [$n/$Total] $txt" -ForegroundColor Cyan
    Send-Gui "APL-STEP $n $Total $txt"
}
function Fail([string]$msg) {
    Write-Host ""
    Write-Host (Tr "  PROBLEM: $msg" "  PROBLÈME : $msg" "  PROBLEMA: $msg") -ForegroundColor Red
    if ($Quiet) { Send-Gui ("APL-RESULT fail " + ($msg -replace '\s*\r?\n\s*', ' ')) }
    exit 1
}

$tools = Join-Path $env:LOCALAPPDATA "APL-Launcher\platform-tools"
function Find-Adb {
    $list = @((Join-Path $tools "adb.exe"),
              "$env:LOCALAPPDATA\Android\Sdk\platform-tools\adb.exe",
              "$env:ANDROID_HOME\platform-tools\adb.exe", "$env:ANDROID_SDK_ROOT\platform-tools\adb.exe",
              "E:\Android\Sdk\platform-tools\adb.exe")
    foreach ($c in $list) { if ($c -and (Test-Path -LiteralPath $c)) { return $c } }
    $cmd = Get-Command adb.exe -ErrorAction SilentlyContinue
    if ($cmd) { return $cmd.Source }
    return $null
}
function Find-LocalApk([string]$prefix = "apl-launcher-v") {
    $dist = Join-Path $Root "dist"
    if (-not (Test-Path -LiteralPath $dist)) { return $null }
    $hit = Get-ChildItem -LiteralPath $dist -Filter "$prefix*android*.apk" -File -ErrorAction SilentlyContinue |
           Where-Object { $_.Name -notmatch 'testkey' } | Sort-Object LastWriteTime -Descending | Select-Object -First 1
    if ($hit) { return $hit.FullName }
    return $null
}

# A release's package (its versioned name, else its fixed name for Downloader), checked against SHA256SUMS-apk.txt
function Get-ReleaseApk($rel, [string]$pattern, [string]$fixed) {
    $asset = @($rel.assets) | Where-Object { $_.name -match $pattern -and $_.name -notmatch 'testkey' } | Select-Object -First 1
    if (-not $asset) { $asset = @($rel.assets) | Where-Object { $_.name -eq $fixed } | Select-Object -First 1 }
    if (-not $asset) { return $null }
    $file = Join-Path $env:LOCALAPPDATA ("APL-Launcher\" + $asset.name)
    Write-Host (Tr "        Downloading $($asset.name)…" "        Téléchargement de $($asset.name)…" "        Baixando $($asset.name)…")
    Invoke-WebRequest -UseBasicParsing -Uri $asset.browser_download_url -OutFile $file -TimeoutSec 300
    $sums = @($rel.assets) | Where-Object { $_.name -match '^SHA256SUMS' -and $_.name -match 'apk' } | Select-Object -First 1
    if ($sums) {
        $txt = (Invoke-WebRequest -UseBasicParsing -Uri $sums.browser_download_url -TimeoutSec 60).Content
        if ($txt -is [byte[]]) { $txt = [Text.Encoding]::ASCII.GetString($txt) }
        $want = ([regex]::Match($txt, '([0-9a-fA-F]{64})\s+\*?' + [regex]::Escape($asset.name))).Groups[1].Value.ToLowerInvariant()
        $got = (Get-FileHash -LiteralPath $file -Algorithm SHA256).Hash.ToLowerInvariant()
        if ($want -and $want -ne $got) { Remove-Item -LiteralPath $file -Force; throw (Tr "The download is damaged (SHA256 differs). Try again." "Le téléchargement est abîmé (SHA256 différent). Réessaie." "O download está corrompido (SHA256 diferente). Tente novamente.") }
    }
    return $file
}

if ($CheckOnly) {
    $check = [ordered]@{ adb = (Find-Adb); apk = $(if ($Apk) { $Apk } else { Find-LocalApk }); module = (Find-LocalApk "apl-launcher-home-button-v") }
    Send-Gui ("APL-CHECK " + ($check | ConvertTo-Json -Compress))
    if (-not $script:Gui) { $check | Format-List }
    exit 0
}
try { Test-TvIp $TvIp } catch { Fail $_.Exception.Message }
try { [Net.ServicePointManager]::SecurityProtocol = [Net.ServicePointManager]::SecurityProtocol -bor [Net.SecurityProtocolType]::Tls12 } catch {}

Write-Host ""
Write-Host "  ==============================================" -ForegroundColor White
Write-Host (Tr "        Aurora - install on Android TV" "        Aurora - installation sur Android TV" "        Aurora - instalação na Android TV") -ForegroundColor White
Write-Host "  ==============================================" -ForegroundColor White

# ---------- 1. adb ----------
Step 1 (Tr "Looking for adb on this PC…" "Recherche d'adb sur ce PC…" "Procurando o adb neste PC…")
$adb = Find-Adb
if (-not $adb) {
    Write-Host (Tr "        Downloading Android's platform-tools from Google (about 7 MB)…" "        Téléchargement des platform-tools d'Android chez Google (7 Mo environ)…" "        Baixando as platform-tools do Android no Google (cerca de 7 MB)…")
    $zip = Join-Path $env:TEMP "apl-platform-tools.zip"
    try { Invoke-WebRequest -UseBasicParsing -Uri "https://dl.google.com/android/repository/platform-tools-latest-windows.zip" -OutFile $zip -TimeoutSec 300 }
    catch { Fail (Tr "platform-tools could not be downloaded: $($_.Exception.Message)" "Les platform-tools n'ont pas pu être téléchargés : $($_.Exception.Message)" "Não foi possível baixar as platform-tools: $($_.Exception.Message)") }
    Add-Type -AssemblyName System.IO.Compression.FileSystem
    $parent = Split-Path $tools -Parent
    New-Item -ItemType Directory -Force -Path $parent | Out-Null
    if (Test-Path -LiteralPath $tools) { Remove-Item -LiteralPath $tools -Recurse -Force }
    [IO.Compression.ZipFile]::ExtractToDirectory($zip, $parent)    # the zip holds a platform-tools\ folder
    Remove-Item -LiteralPath $zip -Force -ErrorAction SilentlyContinue
    $adb = Find-Adb
    if (-not $adb) { Fail (Tr "adb.exe is missing from the download." "adb.exe manque dans le téléchargement." "O adb.exe está ausente do download.") }
}
Write-Host "        adb: $adb" -ForegroundColor Green
function Adb([string[]]$a) { Invoke-Native $adb $a }
Adb @('start-server') | Out-Null

# ---------- 2. the package ----------
Step 2 (Tr "Getting Aurora for Android…" "Récupération d'Aurora pour Android…" "Obtendo o Aurora para Android…")
if (-not $Apk) { $Apk = Find-LocalApk }
$ModuleApk = if ($NoHomeService) { $null } else { Find-LocalApk "apl-launcher-home-button-v" }
if (-not $Apk -or (-not $NoHomeService -and -not $ModuleApk)) {
    $api = "https://api.github.com/repos/$Repo/releases/latest"
    try { $rel = Invoke-RestMethod -UseBasicParsing -Uri $api -Headers @{ 'User-Agent' = 'Aurora-Setup' } -TimeoutSec 60 }
    catch { Fail (Tr "Could not reach GitHub ($api): $($_.Exception.Message)" "GitHub injoignable ($api) : $($_.Exception.Message)" "Não foi possível acessar o GitHub ($api): $($_.Exception.Message)") }
    if (-not $Apk) {
        try { $Apk = Get-ReleaseApk $rel '^apl-launcher-v.*-android\.apk$' 'apl-launcher-android.apk' } catch { Fail $_.Exception.Message }
        if (-not $Apk) { Fail (Tr "This release ($($rel.tag_name)) has no Android package yet." "Cette version ($($rel.tag_name)) n'a pas encore de paquet Android." "Esta versão ($($rel.tag_name)) ainda não tem pacote Android.") }
    }
    if (-not $NoHomeService -and -not $ModuleApk) {
        # Releases up to 1.1.3 have none: the launcher then had the service itself
        try { $ModuleApk = Get-ReleaseApk $rel '^apl-launcher-home-button-v.*-android\.apk$' 'apl-launcher-home-button.apk' } catch { Write-Host "        $($_.Exception.Message)" -ForegroundColor Yellow }
    }
}
if (-not (Test-Path -LiteralPath $Apk)) { Fail (Tr "Package not found: $Apk" "Paquet introuvable : $Apk" "Pacote não encontrado: $Apk") }
Write-Host "        $(Split-Path $Apk -Leaf)" -ForegroundColor Green
if ($ModuleApk) { Write-Host "        $(Split-Path $ModuleApk -Leaf)" -ForegroundColor Green }

# ---------- 3. connect ----------
Step 3 (Tr "Connecting to the TV ($TvIp)… Allow this PC on the TV if it asks." "Connexion à la TV ($TvIp)… Autorise ce PC sur la TV si elle le demande." "Conectando à TV ($TvIp)… Permita este PC na TV se ela pedir.")
if ($PairPort -and $PairCode) {
    $r = Adb @('pair', "${TvIp}:$PairPort", $PairCode)
    Write-Host "        $($r.Output.Trim())"
    if ($r.Output -notmatch 'Successfully paired') { Fail (Tr "Pairing refused: check the pairing port and code shown by the TV (Wireless debugging › Pair device with pairing code)." "Appairage refusé : vérifie le port et le code d'appairage affichés par la TV (Débogage sans fil › Associer l'appareil avec un code)." "Pareamento recusado: confira a porta e o código de pareamento mostrados pela TV (Depuração sem fio › Parear dispositivo com código de pareamento).") }
}
$serial = "${TvIp}:$Port"
$state = ""
for ($i = 0; $i -lt 45; $i++) {
    $r = Adb @('connect', $serial)
    $st = (Adb @('-s', $serial, 'get-state')).Output.Trim()
    if ($st -eq 'device') { $state = 'device'; break }
    if ($i -eq 0) { Write-Host "        $($r.Output.Trim())" }
    if ($st -match 'unauthorized') {
        if ($state -ne 'unauthorized') { Write-Host (Tr "        On the TV: allow debugging from this PC (tick Always allow)." "        Sur la TV : autorise le débogage depuis ce PC (coche Toujours autoriser)." "        Na TV: permita a depuração a partir deste PC (marque Sempre permitir).") -ForegroundColor Yellow }
        $state = 'unauthorized'
    }
    Start-Sleep -Seconds 2
}
if ($state -ne 'device') {
    if ($state -eq 'unauthorized') { Fail (Tr "The TV did not allow this PC. Accept the debugging question on the TV, then try again." "La TV n'a pas autorisé ce PC. Accepte la question de débogage sur la TV, puis réessaie." "A TV não autorizou este PC. Aceite a pergunta de depuração na TV e tente novamente.") }
    Fail (Tr "No adb answer from $serial. Turn on USB debugging (or Network debugging) in the TV's Developer options." "Pas de réponse adb de $serial. Active le débogage USB (ou réseau) dans les Options pour les développeurs de la TV." "Sem resposta do adb em $serial. Ative a depuração USB (ou a depuração de rede) nas Opções do desenvolvedor da TV.")
}
Save-TvIp $TvIp -Name "android-ip.txt"
$model = (Adb @('-s', $serial, 'shell', 'getprop', 'ro.product.model')).Output.Trim()
$sdk = (Adb @('-s', $serial, 'shell', 'getprop', 'ro.build.version.sdk')).Output.Trim()
Write-Host (Tr "        Connected: $model (Android API $sdk)" "        Connecté : $model (API Android $sdk)" "        Conectado: $model (Android API $sdk)") -ForegroundColor Green

# ---------- 4. install, Home, open ----------
Step 4 (Tr "Installing Aurora on the TV…" "Installation d'Aurora sur la TV…" "Instalando o Aurora na TV…")
$r = Adb @('-s', $serial, 'install', '-r', $Apk)
Write-Host "        $($r.Output.Trim())"
if ($r.Output -notmatch 'Success') {
    if ($r.Output -match 'INSTALL_FAILED_UPDATE_INCOMPATIBLE') { Fail (Tr "Another Aurora (signed with another key) is installed: uninstall it on the TV first." "Un autre Aurora (signé avec une autre clé) est installé : désinstalle-le d'abord sur la TV." "Outro Aurora (assinado com outra chave) está instalado: desinstale-o na TV primeiro.") }
    Fail (Tr "The TV did not install the package: $($r.Output.Trim())" "La TV n'a pas installé le paquet : $($r.Output.Trim())" "A TV não instalou o pacote: $($r.Output.Trim())")
}
if ($ModuleApk) {
    # Home opens Aurora: APL Launcher Home Button and its accessibility service (docs/android.md, way A), added to
    # the services already on, without the launcher's own one of 1.1.3 and before
    $r = Adb @('-s', $serial, 'install', '-r', $ModuleApk)
    Write-Host "        $($r.Output.Trim())"
    if ($r.Output -notmatch 'Success') {
        Write-Host (Tr "        APL Launcher Home Button could not be installed: Home keeps the TV's own launcher. Aurora shows how to get it (Settings › Android TV)." "        APL Launcher Home Button n'a pas pu être installé : Home garde le launcher de la TV. Aurora explique comment l'obtenir (Réglages › Android TV)." "        Não foi possível instalar o APL Launcher Home Button: o Home mantém o launcher da própria TV. O Aurora mostra como obtê-lo (Ajustes › Android TV).") -ForegroundColor Yellow
    } else {
        $cur = (Adb @('-s', $serial, 'shell', 'settings', 'get', 'secure', 'enabled_accessibility_services')).Output.Trim()
        if ($cur -eq 'null') { $cur = '' }
        $list = @(@($cur -split ':') | Where-Object { $_ -and $_ -ne $OldService -and $_ -ne $KeyService }) + $KeyService
        Adb @('-s', $serial, 'shell', 'settings', 'put', 'secure', 'enabled_accessibility_services', ($list -join ':')) | Out-Null
        Adb @('-s', $serial, 'shell', 'settings', 'put', 'secure', 'accessibility_enabled', '1') | Out-Null
        $now = (Adb @('-s', $serial, 'shell', 'settings', 'get', 'secure', 'enabled_accessibility_services')).Output
        if ($now -match [regex]::Escape($KeyService)) { Write-Host (Tr "        Remote buttons on: Home opens Aurora." "        Boutons de la télécommande activés : Home ouvre Aurora." "        Botões do controle ativados: Home abre o Aurora.") -ForegroundColor Green }
        else { Write-Host (Tr "        The remote buttons service could not be turned on: Aurora will offer it at its first start." "        Le service des boutons n'a pas pu être activé : Aurora le proposera à son premier démarrage." "        Não foi possível ativar o serviço dos botões do controle: o Aurora o oferecerá na primeira inicialização.") -ForegroundColor Yellow }
    }
    # Its Control Center over the app in front: "draw over other apps" (also in the TV's Settings › Apps › Special app access)
    Adb @('-s', $serial, 'shell', 'appops', 'set', $AppId, 'SYSTEM_ALERT_WINDOW', 'allow') | Out-Null
}
# What You're Watching: the apps' Watch Next row (Nuvio's Continue Watching…), Android 11+; else Android asks once
Adb @('-s', $serial, 'shell', 'pm', 'grant', $AppId, 'android.permission.READ_TV_LISTINGS') | Out-Null
# The API keys: the published .apk has none and can't be changed here (it is signed with Aurora's key), so
# they go to the app itself (KeysReceiver.kt, which only adb and the system may call). Never written to the log.
$keyArgs = @()
$keyNames = @('tmdb', 'youtube', 'fanart', 'trakt', 'traktsecret', 'football', 'spotify', 'omdb', 'anilist', 'opensubtitles')
$given = @('Tmdb', 'YouTube', 'Fanart', 'Trakt', 'TraktSecret', 'Football', 'Spotify', 'Omdb', 'AniList', 'OpenSubtitles') |
    Where-Object { $PSBoundParameters.ContainsKey($_) }
$k = @{ tmdb = $Tmdb; youtube = $YouTube; fanart = $Fanart; trakt = $Trakt; traktsecret = $TraktSecret
        football = $Football; spotify = $Spotify; omdb = $Omdb; anilist = $AniList; opensubtitles = $OpenSubtitles }
$keysSaved = Join-Path $env:APPDATA "APL-Launcher\keys.local.js"
if (-not $given -and (Test-Path -LiteralPath $keysSaved)) {
    $txt = [IO.File]::ReadAllText($keysSaved)
    foreach ($n in $keyNames) { $m = [regex]::Match($txt, "\b$n\s*:\s*`"([A-Za-z0-9._-]+)`""); if ($m.Success) { $k[$n] = $m.Groups[1].Value } }
}
foreach ($n in $keyNames) {
    $v = ("" + $k[$n]) -replace '[^A-Za-z0-9._-]', ''
    if ($v.Length -ge 8) { $keyArgs += @('--es', $n, $v) }
}
if ($given) {
    # The Setup's saved copy (%APPDATA%\APL-Launcher, the old folder name kept for compatibility):
    # written from what was given, so the next install prefills every key. Sites are Samsung/LG only.
    $clean = { param($v) ("" + $v) -replace '[^A-Za-z0-9._-]', '' }
    $sites = '[]'   # websites as apps are Samsung/LG only: keep the ones a previous install saved
    if (Test-Path -LiteralPath $keysSaved) {
        $m = [regex]::Match([IO.File]::ReadAllText($keysSaved), 'webApps\s*:\s*(\[.*?\])', 'Singleline')
        if ($m.Success) { $sites = $m.Groups[1].Value }
    }
    $saved = "window.APL_KEYS = {`r`n" + (($keyNames | ForEach-Object { "    $_`: `"$(& $clean $k[$_])`"" }) -join ",`r`n") + ",`r`n    webApps: $sites`r`n};`r`n"
    New-Item -ItemType Directory -Force -Path (Split-Path $keysSaved -Parent) | Out-Null
    [IO.File]::WriteAllText($keysSaved, $saved, (New-Object Text.UTF8Encoding($false)))
}
if ($keyArgs.Count) {
    $r = Adb (@('-s', $serial, 'shell', 'am', 'broadcast', '-a', 'com.knikt.apllauncher.SET_KEYS', '-n', "$AppId/.KeysReceiver") + $keyArgs)
    $n = $keyArgs.Count / 3
    if ($r.Output -match 'result=1') { Write-Host (Tr "        $n key(s) given to Aurora (Top Shelf)." "        $n clé(s) donnée(s) à Aurora (Top Shelf)." "        $n chave(s) entregue(s) ao Aurora (Top Shelf).") -ForegroundColor Green }
    else { Write-Host (Tr "        The keys could not be given to Aurora: type them on the TV, Settings › Appearance › Top Shelf › Online Services." "        Les clés n'ont pas pu être données à Aurora : tape-les sur la TV, Réglages › Apparence › Top Shelf › Services en ligne." "        Não foi possível entregar as chaves ao Aurora: digite-as na TV, Ajustes › Aparência › Top Shelf › Serviços online.") -ForegroundColor Yellow }
}

# ---------- APL TV (optional: never stops the install) ----------
if ($AplTv) {
    Step 5 (Tr "Installing APL TV…" "Installation d'APL TV…" "Instalando o APL TV…")
    try {
        $rel = Invoke-RestMethod -UseBasicParsing -Uri "https://api.github.com/repos/$AplTvRepo/releases/latest" -Headers @{ 'User-Agent' = 'Aurora-Setup' } -TimeoutSec 60
        $asset = @($rel.assets) | Where-Object { $_.name -match '^apl-tv-v.*-android\.apk$' } | Select-Object -First 1
        if (-not $asset) { $asset = @($rel.assets) | Where-Object { $_.name -eq 'apl-tv-android.apk' } | Select-Object -First 1 }
        if (-not $asset) { throw (Tr "APL TV $($rel.tag_name) has no Android package" "APL TV $($rel.tag_name) n'a pas de paquet Android" "O APL TV $($rel.tag_name) não tem pacote Android") }
        $tvApk = Join-Path $env:LOCALAPPDATA ("APL-Launcher\" + $asset.name)
        Invoke-WebRequest -UseBasicParsing -Uri $asset.browser_download_url -OutFile $tvApk -TimeoutSec 300
        $sums = @($rel.assets) | Where-Object { $_.name -eq 'SHA256SUMS-apk.txt' } | Select-Object -First 1
        if ($sums) {
            $txt = (Invoke-WebRequest -UseBasicParsing -Uri $sums.browser_download_url -TimeoutSec 60).Content
            if ($txt -is [byte[]]) { $txt = [Text.Encoding]::ASCII.GetString($txt) }
            $want = ([regex]::Match($txt, '([0-9a-fA-F]{64})\s+\*?' + [regex]::Escape($asset.name))).Groups[1].Value.ToLowerInvariant()
            if ($want -and $want -ne (Get-FileHash -LiteralPath $tvApk -Algorithm SHA256).Hash.ToLowerInvariant()) { throw (Tr "the download is damaged (SHA256)" "le téléchargement est abîmé (SHA256)" "o download está corrompido (SHA256)") }
        }
        $r = Adb @('-s', $serial, 'install', '-r', $tvApk)
        if ($r.Output -notmatch 'Success') { throw $r.Output.Trim() }
        Write-Host (Tr "        APL TV installed ($($asset.name))." "        APL TV installé ($($asset.name))." "        APL TV instalado ($($asset.name)).") -ForegroundColor Green
    } catch {
        Write-Host (Tr "        APL TV could not be installed ($($_.Exception.Message)). Aurora is fine; APL TV can be installed later from its releases." "        APL TV n'a pas pu être installé ($($_.Exception.Message)). Aurora est bien installé ; APL TV peut s'installer plus tard depuis ses versions." "        Não foi possível instalar o APL TV ($($_.Exception.Message)). O Aurora está bem; o APL TV pode ser instalado depois a partir das versões dele.") -ForegroundColor Yellow
    }
}
Adb @('-s', $serial, 'shell', 'am', 'start', '-n', "$AppId/.MainActivity") | Out-Null
Write-Host ""
Write-Host (Tr "  Done: Aurora is on the TV." "  Terminé : Aurora est sur la TV." "  Concluído: o Aurora está na TV.") -ForegroundColor Green
if ($Quiet) { Send-Gui "APL-RESULT ok" }
exit 0
