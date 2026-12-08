<div align="center">

<img src="docs/images/aurora-icon.png" width="132" alt="Aurora">

# Aurora

**Uma tela inicial no estilo Apple TV para a sua Samsung (Tizen).**

Baseada no [APL Launcher](https://github.com/Knikt/APL-Launcher), de **Knikt (Gero Corp.)**

![Tela de início: relógio grande de vidro com data e clima, e o dock](docs/images/fork-home.jpg)

<sub>Pré-visualização no PC, com o papel de parede "Noturno" do próprio launcher.</sub>

[O que tem](#o-que-a-aurora-tem) · [Instalar](#instalar) · [Atualizações e canais](#atualizações-e-canais) · [Versões e aprovação](#versões-e-aprovação) · [Catálogo](CATALOG.md) · [Novidades](CHANGELOG.md) · [Créditos](#créditos-e-licença)

</div>

---

## O que é a Aurora

A Aurora é a versão publicada de uma evolução pessoal do [APL Launcher](https://github.com/Knikt/APL-Launcher), mantida por tolfo97 e testada numa **Samsung UN50CU7700 (Tizen 7)** com [Vetro](https://github.com/andrearicci93/vetro) e [Apps2Samsung](https://github.com/Apps2Samsung/Apps2Samsung). O código parte do APL Launcher 1.3.11: **tudo o que é dele continua sendo dele**, com a licença MIT, e a Aurora acrescenta o que está no [catálogo](CATALOG.md).

- **Quer o APL Launcher para qualquer TV, com o suporte do autor?** Use o [projeto original](https://github.com/Knikt/APL-Launcher).
- **Quer o que está aqui?** É a lista logo abaixo. O que a Aurora não mexeu (LG, Android TV, APL Overlay, debloat) continua sendo o código do original, sem testes novos.
- **Aqui só entra o que foi aprovado.** Cada novidade é testada antes e tem uma linha no [catálogo](CATALOG.md); o [CHANGELOG](CHANGELOG.md) conta versão por versão.

## O que a Aurora tem

- **Português do Brasil** por padrão, no launcher e no APL Launcher Setup (o instalador do Windows). "Ajustes" no lugar de "Configurações".
- **Top Shelf com o Smart Hub da Samsung**: "Continuar assistindo" e os destaques de apps como HBO Max, Disney+ e Spotify, com imagens melhores. Em *Ajustes*, o **Diagnóstico do Smart Hub** mostra o que cada app publica.
- **Busca com filmes e séries** do TMDB, em alta quando está vazia. O OK num título abre o app de streaming que o tem.
- **YouTube (TizenTube)**: o Top Shelf mostra os vídeos mais novos dos **seus canais**, com um editor de canais em *Ajustes*.
- **Relógio grande** na tela inicial, com dígitos de vidro: orientação horizontal, vertical ou diagonal, dez temas, fonte, detalhe, tamanho, alinhamento, opacidade e cores, mais data, clima, previsão e um **cartão do clima** (hora a hora, ou os próximos dias com a qualidade do ar). A cor **Automática** escurece o vidro sobre imagens claras.
- **Tela de descanso** com o mesmo relógio, personalizável.
- **Chaves de API digitadas na própria TV** (TMDB, YouTube, Fanart.tv), com QR code para a página oficial de cada serviço.
- **Aparência**: tema claro legível, tema automático que segue a cidade do clima, Tamanho do Texto e Logotipo Grande com bordas limpas.
- **Brasil**: todos os fusos horários, HBO Max como provedor, Brasileirão e Libertadores.
- **Canal de teste** nos Ajustes, para experimentar uma novidade antes de ela ser aprovada.

## Instalar

**Primeira instalação** (Samsung, o caso testado):

1. Baixe na [release mais recente](https://github.com/tolfo97/Aurora/releases/latest) o pacote `apl-launcher-full-vX.Y.Z.wgt` (Tizen 7 ou mais novo; no Tizen 6, o par `tizen60` ou `tizen65`). Os nomes dos arquivos continuam os do original, para os instaladores o reconhecerem.
2. Instale com o [Apps2Samsung](https://github.com/Apps2Samsung/Apps2Samsung) (instalação personalizada com o arquivo `.wgt`), que assina o pacote para a sua TV. Ou use o **APL Launcher Setup** (`APL-Launcher-Setup.exe`, na mesma release): ele faz tudo no Windows e fala português. Se o Windows avisar que o app não é assinado: *Mais informações › Executar assim mesmo*.
3. Abra a Aurora e, com o Vetro, vá em *Ajustes › Controle e Dispositivos › Configurar os Botões do Controle*.

A Aurora usa o mesmo identificador de pacote do APL Launcher: instalá-la sobre ele o **substitui** (os dois não ficam lado a lado).

LG e Android TV: o código é o do [original](README.upstream.md), que explica a instalação. Lá os links de download são do repositório do Knikt.

## Atualizações e canais

**Depois da primeira instalação, a TV se atualiza sozinha.** Ao abrir, a Aurora consulta `launcher/version.json` na branch `main` deste repositório e baixa a versão nova se ela for maior que a instalada. Se a versão baixada travar ou não mostrar nada em 15 segundos, ela é descartada e a instalada volta. Mudanças nas permissões (`config.xml`) ou no carregador (`boot.js`) não chegam pela rede: a TV avisa que é preciso instalar de novo.

| Canal | Branch | Para quê |
|---|---|---|
| **Estável** (padrão) | `main` | As versões aprovadas. |
| **Teste** | `teste` | Novidades para experimentar antes da aprovação. Podem ter defeitos. |

Para trocar: *Ajustes › Suporte › Atualização do launcher › Mudar para o canal de teste*. A Aurora reinicia e passa a buscar na outra branch; *Voltar ao canal estável* desfaz.

## Versões e aprovação

- As versões da Aurora são **2.x.y**, acima das do fork de testes (1.99.x) e das do original (1.3.x), para a atualização automática de um nunca trocar a compilação do outro.
- Uma novidade passa por: **ideia → em teste** (branch `teste`) **→ aprovada → publicada** (branch `main` e linha no CHANGELOG). Quem decide a aprovação é o dono do repositório. O [catálogo](CATALOG.md) mostra em que fase cada uma está.
- A página de [Releases](https://github.com/tolfo97/Aurora/releases) fica **curta de propósito**: só ganha uma release quando é preciso instalar de novo (pacote ou carregador novos) ou quando o dono pede. As outras versões chegam pela atualização automática, sem nada para baixar.

## Chaves de API

O Top Shelf ao vivo, a Busca e os logotipos usam chaves gratuitas: **TMDB** (filmes, séries, trailers), **YouTube Data API** (vídeos e canais) e **Fanart.tv** (artes). Digite-as na TV em *Ajustes › Aparência › Top Shelf › Serviços Online › Chaves de API*: a janela mostra o QR code da página oficial de cada serviço e testa a chave antes de guardá-la. As chaves ficam na TV, nunca no repositório.

## Documentação

Os guias em [`docs/`](docs) (instalação, compatibilidade, guia do usuário, solução de problemas, desenvolvimento) são do original, em inglês. Quase tudo vale para a Aurora, mas os links de download e as URLs de atualização que eles citam são do repositório do Knikt.

## Créditos e licença

O **APL Launcher** foi criado por **Knikt (Gero Corp.)**, e a Aurora só existe graças a esse trabalho. Se gostou, apoie o autor original no [Ko-fi](https://ko-fi.com/knikt). O README e o histórico do original estão em [README.upstream.md](README.upstream.md) e [CHANGELOG.upstream.md](CHANGELOG.upstream.md).

O código é distribuído sob a [Licença MIT](LICENSE): Copyright (c) 2026 Knikt (Gero Corp.) e (c) 2026 tolfo97 (as mudanças da Aurora). Logotipos, ícones e artes de terceiros não são cobertos por ela, como diz o próprio arquivo.

A Aurora é um projeto independente: não tem afiliação, apoio nem patrocínio de Apple, Samsung, LG, Google, Amazon ou dos serviços que mostra. As marcas e os logotipos pertencem aos seus donos e aparecem só para identificá-los.

Dados e artes: filmes e séries do [TMDB](https://www.themoviedb.org) (*this product uses the TMDB API but is not endorsed or certified by TMDB*), onde assistir do [JustWatch](https://www.justwatch.com), artes do [Fanart.tv](https://fanart.tv), clima e qualidade do ar do [Open-Meteo](https://open-meteo.com) (a qualidade do ar usa dados do CAMS ENSEMBLE, do programa Copernicus) e vídeos da YouTube Data API. A lista completa de créditos (Vetro, TizenBrew e TizenTube, Homebrew Channel, ícones, fontes e outros) está no [README original](README.upstream.md#license-trademarks-and-credits).
