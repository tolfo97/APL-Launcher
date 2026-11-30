# 01-connect.ps1 — checks that the PC can see the TV in developer mode.
#
#   .\scripts\01-connect.ps1 -TvIp 192.168.1.50
#
param(
    [Parameter(Mandatory = $true)][string]$TvIp,
    [string]$Sdb
)
. "$PSScriptRoot\lib.ps1"

$sdbPath = Find-Sdb $Sdb
Write-Title (Tr "Connecting to the TV" "Connexion au téléviseur" "Conectando à TV")
& $sdbPath start-server | Out-Null
$serial = Connect-Tv -Sdb $sdbPath -Ip $TvIp

Write-Title (Tr "Detected devices" "Appareils détectés" "Dispositivos detectados")
& $sdbPath devices

# Model info (public API, read-only)
try {
    $info = Invoke-RestMethod -Uri "http://$TvIp`:8001/api/v2/" -TimeoutSec 4
    Write-Host ""
    Write-Host ((Tr "Model    : {0}" "Modèle   : {0}" "Modelo    : {0}") -f $info.device.modelName)
    Write-Host ((Tr "Name     : {0}" "Nom      : {0}" "Nome      : {0}") -f $info.device.name)
    Write-Host ("DevMode  : {0}" -f $info.device.developerMode)
} catch {
    Write-Host (Tr "Model info unavailable (harmless)." "Info modèle indisponible (sans gravité)." "Informações do modelo indisponíveis (sem problema).") -ForegroundColor DarkYellow
}

Write-Host ""
Write-Host (Tr "OK. You can now run the inventory (02) then the build (03)." "OK. Vous pouvez lancer l'inventaire (02) puis la compilation (03)." "OK. Agora você pode executar o inventário (02) e depois a compilação (03).") -ForegroundColor Green
