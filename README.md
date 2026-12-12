<div align="center">

# APL Launcher · fork do tolfo97

**Uma tela inicial no estilo Apple TV para a sua TV.**
Samsung (Tizen) · LG (webOS) · Android TV e Google TV

Projeto original de **Knikt (Gero Corp.)**: [Knikt/APL-Launcher](https://github.com/Knikt/APL-Launcher)

![Tela de início: relógio grande de vidro com data e clima, e o dock](docs/images/fork-home.jpg)

<sub>Pré-visualização no PC, com o papel de parede "Noturno" do próprio launcher.</sub>

[O que muda](#o-que-este-fork-acrescenta) · [Instalar](#instalar-e-atualizar) · [Chaves de API](#chaves-de-api) · [Como o fork é mantido](#como-o-fork-é-mantido) · [Novidades](CHANGELOG.md) · [Créditos](#créditos-e-licença) · [README original](README.upstream.md)

</div>

---

## Sobre este fork

Este repositório é um fork pessoal do [APL Launcher](https://github.com/Knikt/APL-Launcher), mantido por tolfo97 para uso próprio e testado numa **Samsung UN50CU7700 (Tizen 7)** com [Vetro](https://github.com/andrearicci93/vetro) e [Apps2Samsung](https://github.com/Apps2Samsung/Apps2Samsung). O código parte do original (base: 1.3.11) e as melhorias ficam aqui, sem voltar para ele.

- **Quer o APL Launcher para qualquer TV, com o suporte do autor?** Use o [projeto original](https://github.com/Knikt/APL-Launcher).
- **Quer o que está aqui?** É a lista logo abaixo. O que este fork não mexeu (LG, Android TV, APL Overlay, debloat) continua sendo o código do original, sem testes novos.
- As versões são **1.99.x**, sempre acima das do original (1.3.x): assim a atualização automática dele nunca troca esta compilação.
- A **[Aurora](https://github.com/tolfo97/Aurora)** é a versão publicada daqui, com nome, versões (2.x.y), logo e abertura próprios e o crédito ao original: só recebe o que foi aprovado. Este repositório é o laboratório onde as novidades são feitas e testadas; o script que monta a Aurora está em [`tools/aurora/`](tools/aurora/README.md).

## O que este fork acrescenta

- **Visual tvOS 27 (Liquid Glass)**: vidro translúcido assado (sem blur ao vivo, para a TV não filtrar a cada movimento), borda especular, cantos bem arredondados e foco que cresce com sombra suave — na Tela de Início, no dock, no Top Shelf, na Central de Controle, na Busca, na grade e nos *Ajustes*. Os *Ajustes* seguem o esqueleto do tvOS: **Geral** primeiro (Aparência, Tela de Início com Widgets e Top Shelf, Clima dentro), **Vídeo e Áudio** juntos (com Jogos e HDMI), **AirPlay e Dispositivos**, **Aplicativos** (chaves de API num lugar só), **Rede**, **Acessibilidade**, **Protetores de Tela** e **Sistema** (Dormir Agora, atualização, sobre e suporte). Onde o conteúdo é visual — papel de parede, tipo e temas/lugares do protetor, apps com ícone — a escolha é uma grade visual com prévia, como no menu de Widgets; tema e idioma são lista simples, como no tvOS, e o resto continua lista tvOS. Nenhuma função nem preferência salva se perdeu na reorganização.
- **Experiência tvOS**: foco, troca de fileira, *Ajustes* e Central de Controle com física de mola; parallax e brilho especular acompanhando a direção do foco no dock, nas fileiras e nos cartões, como nos ícones do tvOS; e Top Shelf cinematográfico, com título maior, degradê para leitura e a sinopse no próprio Top Shelf (sem chamada de rede nova). Tudo só com `transform`/`opacity`, e *Reduzir movimento* desliga mola, parallax e brilho.
- **Português do Brasil** por padrão, no launcher e no Aurora Setup (o instalador do Windows). "Ajustes" no lugar de "Configurações".
- **Top Shelf com o Smart Hub da Samsung**: "Continuar assistindo" e os destaques de apps como HBO Max, Disney+ e Spotify, com imagens melhores (fundo e logotipo do TMDB quando o título confere, tamanho maior pedido ao servidor, imagem pequena nítida sobre uma cópia desfocada). O **diagnóstico do Smart Hub** (no Aurora Setup, desde a 1.99.61) mostra o que cada app publica: títulos, imagens e links.
- **Busca com filmes e séries** do TMDB, em alta quando está vazia. O OK num título abre o app de streaming que o tem.
- **YouTube (TizenTube)**: o Top Shelf mostra os vídeos mais novos dos **seus canais**, listados no Aurora Setup (desde a 1.99.61; na TV, só ligar/desligar).
- **Widgets** na tela inicial (*Ajustes › Geral › Tela de Início › Widgets*), com dígitos de vidro: um menu visual como o do celular (prévia ao vivo e abas Layout, Fonte, Cor e Opções, com os relógios em miniatura), orientação horizontal, vertical ou diagonal em cascata (hora em cima à esquerda, minutos embaixo à direita), dez temas (vidro, moldura, sublinhado, duas linhas, contorno e cinco analógicos), fonte, tamanho, alinhamento, posição vertical (no topo ou no lugar de sempre), opacidade e cores, mais data, clima, previsão e um **cartão do clima** (hora a hora, ou os próximos dias com a qualidade do ar). O clima pode ficar embaixo da hora ou ao lado dela. A cor **Automática** escurece o vidro sobre imagens claras. A **tela de descanso** tem o mesmo relógio, personalizável.
- **Ajustes no Aurora Setup (1.99.62)**: página **Ajustes** do Setup com tudo que saiu da TV enxuta — cidade do clima, onde assistir, canais do YouTube, papel de parede, temas/lugares do Aéreo, Aleatório, álbum de fotos, imagem/som finos (ler e aplicar na TV pelo Vetro), perfis, botões do controle (checar, devolver o Home, Alexa no microfone, botão de atalho para o aplicativo escolhido), Home Assistant, arte, aplicativos instalados e diagnóstico. Os valores ficam salvos no PC no formato que a TV salva ([docs/ajustes-setup.md](docs/ajustes-setup.md)).
- **Pacote de configuração (1.99.63, Fase 1)**: um código AURB1 só, três portas. O cartão **Pacote de configuração** da página Ajustes do Setup gera o código com tudo que foi editado lá (cidade, canais, temas, álbum, perfis, imagem/som finos, botões, endereço do Home Assistant), em partes com QR ou para copiar; na TV, *Ajustes › Sistema › Backup dos Ajustes › Restaurar ou aplicar um código* mostra o resumo (quantas chaves/canais/perfis e o que muda) e só aplica com confirmação, mesclando sem tocar no que o pacote não menciona — layout e aplicativos ocultos de cada perfil ficam. Chaves de API e o token do Home Assistant só vão na variante avisada, para guardar como senha; o token do AniList nunca viaja e contas sempre conectam na TV. O Setup também importa um código gerado na TV para editar, e o backup antigo continua restaurando como sempre. Sem rede nova: a descoberta na rede local é a Fase 2.
- **Chaves de API definidas no Aurora Setup** (TMDB, YouTube, Fanart.tv, Trakt, football-data.org, Spotify, OMDb, AniList e OpenSubtitles); na TV, cada uma só aparece como **"Configurada ✓"** ou "Ausente" (TV enxuta, 1.99.61). Login de conta continua na TV, por código/QR.
- **APIs do Brasil**: **Trakt** (Continuar Assistindo, Lista para Assistir Depois e recomendações, com login por código no celular), **onde assistir no Brasil** (Globoplay, Netflix, Prime Video, Disney+, Max, Crunchyroll… com logo no Top Shelf e na Busca, pelo TMDB) e **Brasileirão** pelo football-data.org (próximo jogo do seu time, últimos resultados e tabela; no plano gratuito, placares atrasados). Sem as suas chaves, nada disso aparece.
- **APIs parte 2**: **Spotify** (tocando agora, controles e suas playlists; controlar precisa de Premium), **AniList** (anime em alta e busca sem conta; sua lista Assistindo com progresso, com token), **OMDb** (notas IMDb, Rotten Tomatoes e Metascore junto do onde assistir) e **manchetes do g1 e do ge** pelos feeds RSS públicos (resumo na TV, matéria completa no celular). Spotify e OMDb usam suas chaves; AniList e manchetes são opções de ligar/desligar em *Ajustes*.
- **Revisão 1.99.45**: correções da revisão das 1.99.41–1.99.44 — Android na árvore tvOS 27, QR do Spotify até a versão 15, tokens que não caem offline, cache que não envenena, painéis que respeitam o Cancelar e os ajustes de geometria do Top Shelf (detalhes no [CHANGELOG](CHANGELOG.md)).
- **Protetor, volume e EyeComfort (1.99.52)**: as fotos do protetor de tela agora resolvem pelo mesmo caminho das outras imagens locais (numa atualização baixada sobre pacote antigo elas não existiam e sobrava só o relógio), com uma base desenhada embaixo de tudo e o motivo da última queda dito na linha **Mostrando**; ajuste da TV confirmado na releitura mostra confirmação curta ("Volume Automático: Normal"); e a Proteção Ocular, se recusada com o Modo Inteligente desligado, liga a Imagem Adaptativa e tenta de novo, avisando (detalhes no [CHANGELOG](CHANGELOG.md)).
- **Backup dos Ajustes (1.99.51)**: em *Ajustes › Sistema › Backup dos Ajustes*, os ajustes e perfis viram um código para guardar (QR codes parte a parte, ou o código completo para copiar) e restaurar colando de volta — nesta ou em outra tela. Contas e tokens nunca vão no código; chaves de API só na opção separada, para guardar como senha. Nada sai da TV sozinho (detalhes no [CHANGELOG](CHANGELOG.md)).
- **Volume, Proteção Ocular e protetor (1.99.50)**: o Volume Automático era bug nosso (a substituição do valor trocava o V de *Volume* no comando; nenhum outro ajuste tinha o defeito) e nenhuma mensagem crua de terminal/D-Bus aparece mais na tela; a Proteção Ocular, se a TV não aceitar por aqui, aponta o EyeComfort nas configurações da Samsung; o protetor de tela mostra uma foto desde o primeiro segundo enquanto o Aerial carrega e, se o vídeo não vier, cai nas fotos **dizendo o motivo** — nunca só o relógio em silêncio (detalhes no [CHANGELOG](CHANGELOG.md)).
- **Widgets, Linha no topo (1.99.49)**: hora, data, previsão e cartão do clima um do lado do outro no topo (Layout › Posição › Disposição), borda liga/desliga de cada elemento, cartão que não repete temperatura e cidade quando já aparecem separados, e o círculo Escuro da Cor sem borda branca (anel translúcido + ✓ no selecionado) (detalhes no [CHANGELOG](CHANGELOG.md)).
- **Correções do teste na TV (1.99.48)**: tema/idioma em lista tvOS, prévia de cor dos Widgets fiel, Posição dentro do Layout, Meus canais rolável com confirmação, setinha padronizada (› abre outra tela; ◀ ▶ ajusta na linha), Voltar um nível sempre, Serviços Online agrupados, Aplicativos instalados navegável, logotipos buscados na loja do país da tela, Volume Automático com explicação honesta quando a TV recusa, diálogo dos Botões do Controle sem texto sobre texto e nome Aurora fora de Sobre/Apoiar (detalhes no [CHANGELOG](CHANGELOG.md)).
- **OpenSubtitles (1.99.47)**: selo "Legenda em português (Brasil)" (ou "Legenda em português", quando só há pt-PT) junto do onde assistir e das notas no Top Shelf, na Busca e no painel do Trakt, quando o título tem legenda em português. Só disponibilidade — nada é baixado. Com a sua Api-Key gratuita definida no Aurora Setup; sem chave, nada aparece.
- **Protetor de tela Aleatório e Fotos (1.99.46)**: como no tvOS 27.2, o **Aleatório** mistura vídeos aéreos, arte dos aplicativos e fotos, embaralhado e sem repetir; **Fotos** mostra os papéis de parede do launcher e um álbum seu por endereço (imagem ou lista JSON, sem conta — Google Fotos/Immich ainda não). Em *Ajustes › Protetores de Tela*.
- **Aparência**: tema claro legível, tema automático que segue a cidade do clima, Tamanho do Texto e Logotipo Grande com bordas limpas.
- **Brasil**: todos os fusos horários, HBO Max como provedor, Brasileirão e Libertadores.
- **Atualização automática e instalador apontam para este repositório**. O CI roda as verificações a cada envio e só publica uma release quando se pede, para a página de versões não virar uma enchente.
- Correções do original trazidas uma a uma (o vidro do dock durante a rotação do Top Shelf; limpeza de imagens antigas em `/tmp`).

Versão por versão: [CHANGELOG.md](CHANGELOG.md).

## Instalar e atualizar

**Primeira instalação** (Samsung, o caso testado):

1. Baixe na [release mais recente](https://github.com/tolfo97/APL-Launcher/releases/latest) o pacote `aurora-full-vX.Y.Z.wgt` (Tizen 7 ou mais novo; no Tizen 6, o par `tizen60` ou `tizen65`).
2. Instale com o [Apps2Samsung](https://github.com/Apps2Samsung/Apps2Samsung), que assina o pacote para a sua TV. Ou use o **Aurora Setup** (`Aurora-Setup.exe`, na mesma release): ele faz tudo no Windows e fala português. Se o Windows avisar que o app não é assinado: *Mais informações › Executar assim mesmo*.
3. Abra o APL Launcher e, com o Vetro, vá em *Ajustes › AirPlay e Dispositivos › Configurar os Botões do Controle*.

LG e Android TV: o código é o do [original](README.upstream.md), que explica a instalação. Lá os links de download são do repositório do Knikt; aqui, use as releases deste. O instalador também continua apontando quem tem LG para o repositório do original (Homebrew Channel e script de root): este fork não publica uma versão webOS, então apontar para cá daria 404 em vez de instalar.

**Depois disso, a TV se atualiza sozinha.** Ao abrir, o launcher consulta `launcher/version.json` na branch do canal atual deste repositório e baixa a versão nova se ela for maior que a instalada. Aqui no laboratório só existe o canal Estável (branch `main`); na Aurora há também o canal Teste (branch `teste`), com as versões ainda em teste antes de serem aprovadas — troque de canal em *Ajustes › Sistema › Atualização do launcher*, onde ele existir. Se a versão baixada travar ou não mostrar nada em 15 segundos, ela é descartada e a instalada volta. Mudanças nas permissões (`config.xml`) ou no loader (`boot.js`) não chegam pela rede: a TV avisa que é preciso instalar de novo com o Aurora Setup.

## Chaves de API

O Top Shelf ao vivo, a Busca e os logotipos usam chaves gratuitas: **TMDB** (filmes, séries, trailers e onde assistir no Brasil), **YouTube Data API** (vídeos e canais), **Fanart.tv** (artes), **Trakt** (o Client ID e o Client Secret do seu próprio aplicativo, em trakt.tv/oauth/applications; depois conecte a conta com o código em trakt.tv/activate), **football-data.org** (token gratuito para o Brasileirão; no plano gratuito, os placares são atrasados), **Spotify** (o Client ID do seu próprio aplicativo, em developer.spotify.com/dashboard, com a URI de redirecionamento `http://127.0.0.1:8888/callback`; controlar a reprodução precisa de Premium), **OMDb** (chave gratuita em omdbapi.com/apikey.aspx, 1.000 chamadas por dia, para as notas IMDb/Rotten Tomatoes/Metascore), **OpenSubtitles** (Api-Key gratuita em opensubtitles.com/consumers, para o selo de legenda em português; só disponibilidade, nada é baixado) e **AniList** (token opcional do seu cliente em anilist.co/settings/developer, para a lista Assistindo; em alta e busca não precisam). Manchetes do g1/ge usam os feeds RSS públicos, sem chave — é só ligar em *Ajustes › Aplicativos › Serviços Online*.

Informe-as no **Aurora Setup**, que mostra o link oficial de cada serviço e testa as que dá para testar antes de instalar. Na TV (desde a 1.99.61), *Ajustes › Aplicativos › Serviços Online* só mostra cada chave como **"Configurada ✓"** ou "Ausente" — nada se digita no controle. As contas (Trakt, Spotify, AniList) continuam conectando na TV, por código/QR.

As chaves ficam na TV e em `launcher/js/keys.local.js`, que o Git ignora. Nunca as coloque no repositório.

## Como o fork é mantido

| Branch | Para quê |
|---|---|
| `main` | **Estável.** A TV baixa as atualizações daqui. Um commit por versão; o CI só publica uma release quando se pede (abaixo). |
| `local-testes` | Onde o trabalho é feito e testado, com o histórico detalhado. |
| `add-brazilian-portuguese` | Histórica: onde nasceu a tradução para o português. |

**Uma versão nova:**

1. Mude o código em `local-testes` e teste no PC (abaixo).
2. Suba a versão na linha 2 de `launcher/config.xml` (`version="1.99.N"`). Toda mudança em `launcher/` pede isso, senão a TV não recebe.
3. Rode `python3 tools/make-build.py` (refaz `launcher/js/build.js` e `launcher/version.json`) e `python3 tools/check.py`, que precisa passar.
4. Envie para `local-testes`. A mesma árvore vira um commit novo na `main`, e a TV já recebe a versão. O CI só publica a release `v1.99.N` (Setup e pacotes `.wgt`) quando a mensagem desse commit tem o marcador `[release]`, quando se envia uma tag `v*` ou quando o workflow é rodado à mão. As outras versões ficam só na `main`. Não escreva esse marcador em outras mensagens.

**Testar no PC:**

```sh
cd launcher
python3 -m http.server 8765
# abra http://localhost:8765/index.html
```

Use as setas, Enter (segure para o menu do app), Esc e C. A prévia não abre apps e usa filmes de demonstração.

**O original:** a base é a 1.3.11 (conferido até a 1.3.11; o `CHANGELOG.upstream.md` termina nela). O histórico do fork não tem commits em comum com o dele, então o que ele publica entra **por patch, escolhido a dedo** (`git show <commit> -- <arquivos> | git apply`). Já vieram o `cce2464` e o `9d91e5e`. O remoto é `git remote add upstream https://github.com/Knikt/APL-Launcher`.

**Regras do fork:**

- O texto da interface fica em inglês no código, com `APL.t("...")`, e a tradução em `launcher/js/lang-pt.js`.
- "Ajustes", nunca "Configurações". "Top Shelf" não se traduz.
- **Leve**: sem blur nem filtros ao vivo e sem consultas frequentes. A TV é modesta.
- Mudanças pequenas e testáveis, sem refatorações amplas.
- Commits e PRs em inglês, como no original. Nada de chaves, certificados `*.p12` ou senhas no Git.

## Documentação

Os guias em [`docs/`](docs) (instalação, compatibilidade, guia do usuário, solução de problemas, desenvolvimento) são do original, em inglês. Quase tudo vale para o fork, mas os links de download e as URLs de atualização que eles citam são do repositório do Knikt.

## Créditos e licença

O APL Launcher foi criado por **Knikt (Gero Corp.)**, e este fork só existe graças a esse trabalho. Se gostou, apoie o autor original no [Ko-fi](https://ko-fi.com/knikt).

O código é distribuído sob a [Licença MIT](LICENSE), Copyright (c) 2026 Knikt (Gero Corp.). As alterações deste fork seguem a mesma licença. Logotipos, ícones e artes de terceiros não são cobertos por ela, como diz o próprio arquivo.

O APL Launcher é um projeto independente: não tem afiliação, apoio nem patrocínio de Apple, Samsung, LG, Google, Amazon ou dos serviços que mostra. As marcas e os logotipos pertencem aos seus donos e aparecem só para identificá-los.

Dados e artes: filmes e séries do [TMDB](https://www.themoviedb.org) (*this product uses the TMDB API but is not endorsed or certified by TMDB*), onde assistir do [JustWatch](https://www.justwatch.com), via TMDB, listas do [Trakt](https://trakt.tv), Brasileirão do [football-data.org](https://www.football-data.org), música do [Spotify](https://developer.spotify.com/documentation/web-api), anime do [AniList](https://anilist.co), notas do [OMDb](https://www.omdbapi.com), disponibilidade de legendas do [OpenSubtitles](https://www.opensubtitles.com) e manchetes do [g1](https://g1.globo.com) e do [ge](https://ge.globo.com), artes do [Fanart.tv](https://fanart.tv), clima e qualidade do ar do [Open-Meteo](https://open-meteo.com) (a qualidade do ar usa dados do CAMS ENSEMBLE, do programa Copernicus) e vídeos da YouTube Data API. A lista completa de créditos (Vetro, TizenBrew e TizenTube, Homebrew Channel, ícones, fontes e outros) está no [README original](README.upstream.md#license-trademarks-and-credits).
