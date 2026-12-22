# Apps2Samsung — preparo (não publicado)

> Estado: **preparação apenas**. Nada foi enviado ao catálogo do Apps2Samsung,
> nenhum PR foi aberto e nenhuma release foi publicada por este documento.
> A publicação é uma decisão separada, depois do teste zero abaixo.

## O que já existe neste repositório

- `packaging/apps2samsung/Knikt__APL-Launcher.json` — a entrada do projeto
  original (APL Launcher, do Knikt), no formato do catálogo
  [Apps2Samsung/tizen-community-packages](https://github.com/Apps2Samsung/tizen-community-packages).
- `tools/aurora/overlay/packaging/apps2samsung/tolfo97__Aurora.json` — a
  entrada da Aurora já preparada nesse mesmo formato (nome e repositório da
  Aurora; o resto herdado da entrada original), com o `README.md` ao lado
  explicando a origem.
- `tools/make-package.sh` — gera os `.wgt` que a entrada referencia
  (`aurora-full-v<versão>.wgt` para Tizen 7+ com Overlay,
  `aurora-v<versão>.wgt` só o launcher para Tizen 6), com
  `js/keys.local.js` vazio para o `user_settings` preencher TMDB/YouTube/
  Fanart.tv na instalação. Os `find` do JSON (`tmdb: "",` etc.) precisam
  continuar casando com `launcher/js/keys.example.js` — mudar os dois juntos.

## Repo e template

- Catálogo alvo: `Apps2Samsung/tizen-community-packages` (fork + PR com um
  arquivo JSON por app, nomeado `<dono>__<repo>.json`:
  `tolfo97__Aurora.json`).
- App que instala: [Apps2Samsung/Apps2Samsung](https://github.com/Apps2Samsung/Apps2Samsung)
  — ele baixa o asset da release, pede as chaves opcionais do
  `user_settings`, **re-assina o pacote para a TV do usuário** (certificado
  dele, com o DUID dele) e instala pela rede. É por isso que o `.wgt` da
  release não precisa — e não deve — carregar certificado nem chave de
  ninguém.
- Campos da entrada preparada: `name`, `description`, `category: tools`,
  `repo: tolfo97/Aurora`, `source: release`, `branch: main`, `assets`
  (dois `match`/`variant`/`output_name`), `cert_level: partner` e
  `user_settings` (arquivo `res/wgt/js/keys.local.js`, campos opcionais
  TMDB/YouTube/Fanart.tv com `pattern` e `find`/`replace`).
- Antes de abrir o PR, conferir o template vigente no catálogo (campos
  novos, `cert_level` aceitos, regras de `description`): o formato é deles
  e pode ter mudado desde que a entrada foi preparada. Não assumir que o
  JSON atual passa na validação deles sem rodar o que eles pedirem.

## Licença e crédito ao Knikt

- O código é do **APL Launcher, de Knikt (Gero Corp.)**, licença **MIT**
  (`LICENSE` na raiz, com o copyright dele). A Aurora é um fork/evolução
  pessoal mantida por tolfo97; o que é do original continua sendo dele.
- A `description` da entrada já credita: *"based on APL Launcher by
  Knikt"*. Manter esse crédito em qualquer revisão da descrição, no
  README da release e onde mais a entrada aparecer. Não apresentar a
  Aurora como obra original nem remover avisos de copyright/licença.
- Logotipos e artes de terceiros (`launcher/images`, `tools/art/logos`)
  pertencem aos donos e **não** estão cobertos pela MIT (ressalva no fim
  do `LICENSE`). Se o catálogo questionar tiles de marcas, a resposta é
  essa ressalva + uso nominativo para identificar os apps — não alegar
  licença sobre as marcas.
- Se um dia a entrada do original (`Knikt__APL-Launcher.json`) e a da
  Aurora coexistirem no catálogo, deixar claro na descrição que são
  projetos distintos (fork), para não confundir suporte: problema da
  Aurora é no repo da Aurora, não no do Knikt.

## Passos para publicar (quando for decidido)

1. Fechar uma release da Aurora com os dois assets nomeados exatamente
   como os `match` esperam (`aurora-full-v<versão>.wgt`,
   `aurora-v<versão>.wgt`) e conferir que o workflow
   (`.github/workflows/setup.yml`) os anexou.
2. Rodar o **teste zero** abaixo com o `.wgt` dessa release, via
   instalação personalizada (custom install) do Apps2Samsung — sem
   depender do catálogo.
3. Fork de `Apps2Samsung/tizen-community-packages`, adicionar
   `tolfo97__Aurora.json` (cópia da entrada preparada, revisada contra o
   template vigente), PR descrevendo o app, o crédito ao Knikt e o teste
   feito. Responder à revisão deles sem prometer o que a TV não testou.
4. Depois do merge, instalar **pelo catálogo** numa TV e repetir o teste
   zero; só então anunciar. Se o catálogo recusar, a instalação
   personalizada com o `.wgt` continua sendo o caminho documentado.

## Teste zero (antes de qualquer publicação)

Numa Samsung real (a de referência é a UN50CU7700, Tizen 7), a partir do
zero — sem Aurora instalada, ou desinstalada antes:

1. Developer Mode ligado na TV, Apps2Samsung no PC com certificado criado
   para o DUID dessa TV.
2. Instalação personalizada com `aurora-full-v<versão>.wgt`; preencher
   uma chave opcional (ex.: TMDB) e deixar as outras vazias.
3. Confirmar: instala sem erro 1010; abre; a chave preenchida valeu
   (Top Shelf ao vivo) e as vazias não quebraram nada; Home/Control
   Center depois de *Ajustes › Controle Remoto e Dispositivos ›
   Configurar os Botões do Controle*.
4. Reinstalar por cima (mesma versão ou a seguinte) e confirmar que os
   ajustes na TV sobrevivem.
5. Registrar o resultado (modelo, Tizen, versão, o que falhou) no PR ou
   na issue da release. Sem esse registro, não publicar: entrada no
   catálogo sem teste zero é promessa sem prova.
6. Variante Tizen 6 (`aurora-v<versão>.wgt`, só launcher): testar numa
   TV Tizen 6 real ou declarar na descrição/PR que ela não foi testada
   em hardware — não inventar compatibilidade.
