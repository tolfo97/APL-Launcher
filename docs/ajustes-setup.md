# Ajustes no Aurora Setup — estado local e pacote de configuração

Desde a TV enxuta (1.99.61), o que se digita ou escolhe uma vez só é editado na
página **Ajustes** do Aurora Setup (1.99.62). Este documento define onde esses
valores ficam no PC e como a 1.99.63 os empacota para a TV.

## Arquivos no PC

Em `%APPDATA%\APL-Launcher\` (a pasta mantém o nome antigo de propósito):

- **`setup-settings.json`** — os valores editados, em JSON legível, **sem nenhum
  segredo**. Escrito de forma atômica (arquivo temporário + troca).
- **`setup-secrets.dat`** — só o token do Home Assistant, criptografado para o
  usuário do Windows (DPAPI, como as chaves de pareamento do Vetro). Nunca vai
  para log, nunca entra no JSON.
- As **chaves de API** continuam onde já estavam (`keys.local.js`, escrito pelos
  scripts de instalação com a limpeza/validação da 1.99.59); não são duplicadas
  aqui.

## Formato do `setup-settings.json`

```json
{
  "format": "aurora-setup-settings",
  "version": 1,
  "updatedAt": "2026-12-12T19:00:00Z",
  "app": "1.99.62",
  "data": {
    "apl.prefs": {
      "weather": true,
      "weatherPlace": { "name": "Ivinhema", "region": "Mato Grosso do Sul, Brasil",
                        "cc": "BR", "lat": -22.3, "lon": -53.8 },
      "watchRegion": "BR",
      "shelfArt": "wall", "shelfWall": "pic:dusk",
      "ytChannels": ["canaltech"], "ytMine": true,
      "autoArt": true, "homeReturn": false
    },
    "apl.profiles": { "current": "p1",
                      "list": [ { "id": "p1", "name": "Gustavo", "color": "#0a84ff" } ] },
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
e valores de preferência que a TV salva. A 1.99.63 empacota esse mapa num código
AURB1 como ele está — nenhuma tradução de formato.

Regras:

- **Só o que foi editado entra.** Preferência ausente = manter o valor da TV.
  Salvar sem mexer numa seção não escreve os padrões dela por cima da TV.
- Temas/lugares do Aéreo, fontes do Aleatório e álbum são **por perfil**
  (`apl.prefs.<id>`), como na TV; clima, região, canais e papel de parede são
  globais (`apl.prefs`).
- `weather`/`weatherPlace` entraram nos padrões da TV na 1.99.62 justamente
  para o AURB1 não descartá-los na restauração (antes não estavam em
  `DEFAULTS` e o `cleanPrefs` os ignorava).
- Ao aplicar, a TV mostra o resumo e pede confirmação, como o backup já faz.
  Perfis removidos aqui somem lá com suas preferências (o restore já faz isso);
  layout e aplicativos ocultos de cada perfil **não** são tocados pelo Setup.

### `native` — imagem/som finos

Valores dos ajustes da própria TV (`sys.native`: `tint`, `shadow`, `gamma`,
`blur`, `judder`, `contrastUp`, `colorSpace`, `colorTone`, `clarity`,
`balance`, `eq0`–`eq4`, `delay`, `earc`, `feedback`), nas faixas que a TV
aceita. Não são preferências e **não entram no AURB1 v1**; a 1.99.63 os aplica
na TV depois da restauração, um a um, avisando o que a TV recusar. No Setup,
eles também podem ser lidos da TV e aplicados na hora pelo Vetro.

### `requests` — pedidos e estado desejado

O que não é preferência:

- `haUrl` — endereço do Home Assistant (não é segredo). O token fica no
  `setup-secrets.dat` e, na 1.99.63, só viaja na **variante avisada** do
  pacote, como as chaves de API. O token do AniList nunca viaja.
- `artworkSearchAt` — pedido de buscar arte de novo; a busca roda na TV ao
  aplicar o pacote (limpa a arte encontrada e busca para todos os aplicativos).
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
