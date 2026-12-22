# Ajustes no Aurora Setup — estado local e pacote de configuração

Desde a TV enxuta (1.99.61), o que se digita ou escolhe uma vez só é editado na
página **Ajustes** do Aurora Setup (1.99.62). Este documento define onde esses
valores ficam no PC e como o pacote de configuração (1.99.63) os leva para a TV.

## Arquivos no PC

Em `%APPDATA%\APL-Launcher\` (a pasta mantém o nome antigo de propósito):

- **`setup-settings.json`** — os valores editados, em JSON legível, **sem nenhum
  segredo**. Escrito de forma atômica (arquivo temporário + troca).
- **`setup-secrets.dat`** — só o token do Home Assistant, criptografado para o
  usuário do Windows (DPAPI, como as chaves de pareamento do Vetro). Nunca vai
  para log, nunca entra no JSON.
- **`setup-keys.dat`** — as **chaves de API** e os sites, criptografados para o
  usuário do Windows (DPAPI): o mesmo texto do antigo `keys.local.js`, que é
  migrado para cá e apagado na primeira leitura. Setup e scripts de instalação
  compartilham esse arquivo (limpeza/validação da 1.99.59); as chaves não são
  duplicadas no JSON.

## Formato do `setup-settings.json`

```json
{
  "format": "aurora-setup-settings",
  "version": 1,
  "updatedAt": "2026-12-12T19:00:00Z",
  "app": "1.99.63",
  "data": {
    "apl.prefs": {
      "weather": true,
      "weatherPlace": { "name": "Cidade Exemplo", "region": "Estado, Brasil",
                        "cc": "BR", "lat": -22.3, "lon": -53.8 },
      "watchRegion": "BR",
      "shelfArt": "wall", "shelfWall": "pic:dusk",
      "ytChannels": ["canaltech"], "ytMine": true,
      "autoArt": true, "homeReturn": false,
      "appIcons": { "org.tizen.youtube": "images/apps/youtube-tile.png",
                    "com.exemplo.app": "https://exemplo.com/icone.png" }
    },
    "apl.profiles": { "current": "p1",
                      "list": [ { "id": "p1", "name": "Eu", "color": "#0a84ff" } ] },
    "apl.prefs.p1": {
      "aerialHidden": ["space", "Dubai"],
      "saverShuffleAerial": true, "saverShuffleArt": true, "saverShufflePhotos": false,
      "saverPhotoUrl": "https://exemplo.com/album.json", "saverPhotoSecs": 14
    }
  },
  "native":   { "tint": 15, "eq0": 60 },
  "requests": { "haUrl": "http://homeassistant.local:8123",
                "artworkSearchAt": "2026-12-12T19:00:00Z",
                "remoteRules": [ { "code": 560, "appId": "…" } ],
                "giveHomeBack": true },
  "secrets":  { "haToken": true }
}
```

### `data` — exatamente o mapa do AURB1

`data` é o mesmo mapa que `launcher/js/backup.js` coleta e restaura: as chaves
`apl.prefs`, `apl.profiles` e `apl.prefs.<id>` (por perfil), com os mesmos nomes
e valores de preferência que a TV salva. O pacote empacota esse mapa num código
AURB1 como ele está — nenhuma tradução de formato.

Regras:

- **Só o que foi editado entra.** Preferência ausente = manter o valor da TV.
  Salvar sem mexer numa seção não escreve os padrões dela por cima da TV.
- `appIcons` (1.99.65) é global: `{ id do aplicativo: tile }`, tile do
  catálogo do Aurora (`images/apps/<nome>-tile.png`, `images/tile-<nome>.png`)
  ou endereço **https** de imagem — no máximo 64 ícones, id até 80
  caracteres, endereço até 512, sem credencial no endereço; a TV ainda
  confere o tile local contra o catálogo dela. Mapa vazio limpa todos os
  ícones escolhidos. **Muda só dentro do Aurora, não na tela inicial da
  Samsung** (o ícone do próprio Aurora na home da Samsung exigiria patch do
  `.wgt` + reassinar com o mesmo certificado + reinstalar: etapa seguinte,
  não implementada).
- Temas/lugares do Aéreo, fontes do Aleatório e álbum são **por perfil**
  (`apl.prefs.<id>`), como na TV; clima, região, canais e papel de parede são
  globais (`apl.prefs`).
- `weather`/`weatherPlace` entraram nos padrões da TV na 1.99.62 justamente
  para o AURB1 não descartá-los na restauração (antes não estavam em
  `DEFAULTS` e o `cleanPrefs` os ignorava).
- Ao aplicar, a TV mostra o resumo (quantas chaves/canais/perfis e o que muda)
  e pede confirmação destrutiva, como o backup já faz. Aplicar é **mesclar**:
  cada preferência do pacote entra por cima da sua, e o que o pacote não
  menciona mantém o valor da TV — diferente do backup v1, que substitui tudo.
  Perfis removidos aqui somem lá com suas preferências (o restore já faz isso);
  layout e aplicativos ocultos de cada perfil **não** são tocados pelo Setup.

### `native` — imagem/som finos

Valores dos ajustes da própria TV (`sys.native`: `tint`, `shadow`, `gamma`,
`blur`, `judder`, `contrastUp`, `colorSpace`, `colorTone`, `clarity`,
`balance`, `eq0`–`eq4`, `delay`, `earc`, `feedback`), nas faixas que a TV
aceita. Não são preferências e **não entram no backup v1**; no pacote vão em
`native` e a TV os aplica um a um (`native.set` escreve e relê), avisando o
que ela recusar. No Setup,
eles também podem ser lidos da TV e aplicados na hora pelo Vetro.

### `requests` — pedidos e estado desejado

O que não é preferência:

- `haUrl` — endereço do Home Assistant (não é segredo). O token fica no
  `setup-secrets.dat` e só viaja na **variante avisada** do
  pacote, como as chaves de API. O token do AniList nunca viaja.
- `artworkSearchAt` — pedido de buscar arte de novo; ao aplicar, a TV limpa a
  arte encontrada e a busca roda de novo para todos os aplicativos na
  reinicialização que segue a aplicação (com os ajustes novos).
- `remoteRules` — botões de atalho desejados (`code` físico do Vetro →
  `appId`). Também aplicáveis na hora pelo Setup. Home (63) e Play/Pause (244)
  não podem apontar para fora do Aurora; OK (28) nunca é atalho.
- `giveHomeBack` — devolver o Home para a Samsung: as regras do Vetro saem na
  hora pelo Setup; `homeReturn` vai em `data` e "Iniciar no Aurora" é desligado
  ao aplicar o pacote.

### `secrets` — só presença

`{ "haToken": true|false }`. O valor nunca aparece no JSON nem em log; a tela
mostra no máximo comprimento e pontas, como nas chaves de API.

## O que o PC alcança na TV (e o que não alcança)

Pelo Vetro, do PC: `/status`, `/apps` (aplicativos instalados), `/remap`
(botões), `/exec` (comandos de leitura e os `busctl` de imagem/som, o banco do
Smart Hub), `/quick` e `/components/action` (Alexa no microfone). Com
pareamento do Vetro ligado, a chave guardada é enviada como no resto do Setup.

Não alcança, e a tela diz isso em vez de inventar: nome/sinal do Wi-Fi (a TV só
informa aos menus dela), a imagem de papel de parede de pen drive (vive no
armazenamento da TV), layout/aplicativos ocultos por perfil, e em LG/Android
TV toda a parte que conversa com a TV pelo Vetro (os valores continuam salvos
para o pacote).

## O pacote de configuração (AURB1 v2, Fase 1)

Um pacote só, três portas — Setup do PC gera, Setup do celular gera, a TV
aplica. Fase 1: código/QR colado na TV. Fase 2 (1.99.67): o Setup envia o
mesmo pacote pela rede local para a caixa de entrada da Samsung (Vetro) e a
TV pergunta Aplicar ou Recusar lá — ver abaixo. O código tem o mesmo embrulho do backup
(`AURB1.<payload>.<crc32>`, LZ77 próprio + base64url, partes de até 360
caracteres para QR), com o corpo versionado:

```json
{ "v": 2, "kind": "package", "app": "1.99.63", "at": "2026-12-12T19:00:00Z",
  "data":     { "apl.prefs": {…}, "apl.profiles": {…}, "apl.prefs.p1": {…},
                "apl.keys": {…} },
  "native":   { "tint": 15 },
  "requests": { "haUrl": "…", "artworkSearchAt": "…",
                "remoteRules": [ { "code": 560, "appId": "…" } ],
                "giveHomeBack": true },
  "secrets":  { "haToken": "…" } }
```

- `data` é o mapa acima, parcial. `apl.keys` (chaves de API) e
  `secrets.haToken` (token do Home Assistant, tratado como chave) só entram na
  **variante avisada** — o botão "Gerar com chaves de API e token do Home
  Assistant", com o aviso "guarde como uma senha" no Setup e no resumo da TV.
  O token do AniList nunca viaja; contas (Trakt, Spotify, AniList) nunca
  viajam e sempre conectam na TV, por código/QR.
- No Setup, o cartão **Pacote de configuração** (primeiro da página Ajustes)
  gera o código (salvando antes), mostra as partes em QR uma a uma e copia o
  código inteiro. Na TV, *Ajustes › Sistema › Backup dos Ajustes › Restaurar ou
  aplicar um código* aceita o código colado ou as partes do QR uma a uma,
  mostra o resumo e só aplica com confirmação.
- Ao aplicar, a TV mescla `data` (preferência ausente mantém o valor dela;
  perfil removido no Setup some com suas preferências; layout e aplicativos
  ocultos de cada perfil não são tocados), grava endereço/token do Home
  Assistant em `apl.ha.conn`, e executa onde alcança: `native` um a um com
  releitura e recusa avisada, `remoteRules` pelas regras do Vetro,
  `giveHomeBack` pelo overlay e `artworkSearchAt` limpando a arte para buscar
  de novo na reinicialização. Depois mostra o resultado e reinicia o launcher.
- **Fase 2, rede local (1.99.67).** Nos dois Setups, **Enviar para a TV na
  rede local** (variante avisada em botão/interruptor próprio) encontra a
  Samsung escolhida pelo Vetro e escreve, pelo `/exec` dele, o envelope
  `{ "v": 1, "from": "Aurora Setup (PC|celular)", "at": "…", "code": "AURB1.…" }`
  em `/opt/usr/home/owner/share/aurora-package-inbox.json` (base64 em pedaços,
  decodificado e renomeado por cima — nunca um arquivo pela metade). O
  launcher verifica a caixa a cada 20 s enquanto está na frente (nunca com o
  protetor ativo ou outro alerta aberto) e em *Backup dos Ajustes › Verificar
  a Rede Local*; ao achar um pacote, mostra remetente + resumo com **Aplicar
  ou Recusar** (foco em Recusar). Aplicar ou recusar apaga o arquivo e guarda
  o CRC do código em `apl.inboxSeen`, para nunca perguntar duas vezes; arquivo
  danificado/estranho é apagado sem aplicar nada. Só pacote v2 entra pela
  rede — backup v1 continua colado. Segredos só na variante avisada, só pela
  rede local; AniList e contas nunca. **LG e Android TV não têm caixa de
  entrada** (sem Vetro): a tela diz isso e o código/QR continua valendo.
- **Whitelist dos dois lados.** Setup e TV só aceitam as listas conhecidas
  (buckets e preferências editáveis, nomes de chave sem `anilist`, ids/faixas
  de `native`, `requests` validados, token só no formato do Home Assistant);
  o resto é contado como ignorado no resumo. Um código malicioso não escreve
  fora dessas listas, e CRC errado não muda nada.
- **Compatibilidade:** o backup antigo da TV (v1) continua restaurando como
  sempre, substituindo os ajustes. Uma TV antiga (≤ 1.99.62) recusa o pacote
  v2 dizendo que o formato é mais novo. E o caminho de volta existe: o Setup
  importa um código gerado na TV (backup v1 ou pacote v2) para editar — só
  entra o que a página Ajustes edita (cidade, canais, temas, álbum, perfis,
  nativos, pedidos), chaves importadas são salvas como as da página Instalar
  (preservando sites e o token do AniList do PC) e o token do Home Assistant
  volta criptografado.
