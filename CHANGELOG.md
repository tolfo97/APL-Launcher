# Novidades do fork

O que mudou neste fork ([tolfo97/APL-Launcher](https://github.com/tolfo97/APL-Launcher)) em relação ao [APL Launcher](https://github.com/Knikt/APL-Launcher) original. A série **1.99.x** é só do fork; o histórico do original (1.3.x e anteriores) está em [CHANGELOG.upstream.md](CHANGELOG.upstream.md). Os caminhos de menu usam os nomes da interface em português.

## Em andamento

- **Abrir direto no título.** Falta o formato do link do app da Netflix na TV (`org.tizen.netflix-app`, no Diagnóstico do Smart Hub) para o OK na Busca abrir direto no título. O passo de teste que mostrava o endereço do JustWatch saiu na 1.99.42, junto com a API não oficial do JustWatch.
- **HBO Max, "Continuar assistindo".** Um cartão que só traz o nome do episódio não casa com nenhuma série no TMDB: ele ganha a imagem maior e encaixada, mas não o logotipo nem a sinopse.

## 1.99.60 · 12/12/2026

- **Último canal com imagem de verdade no Top Shelf** (melhoria do original, ainda não na main do Knikt; implementada a partir da descrição, crédito a ele e ao APL-TV#109). Quando o APL TV manda `lastChannel.image` — a imagem do programa em exibição, vazia em notícia/esporte/sem título — o cartão do último canal vira **arte em tela cheia do cartão**, com o logo do canal pequeno por cima como selo, igual aos cartões de filme/série. Sem imagem, ou se ela falhar ao carregar, fica como antes: logo emoldurado e nome, sem cartão vazio. Não testado na TV ainda — depende também do APL TV atualizado mandando o campo novo.

- **Ao ligar: Aurora ou APL TV** (upstream PR #83, sobre o #82 "Home no APL TV", ainda abertos no Knikt; trazidos hand-picked com crédito). Em *Ajustes › Geral e Privacidade › Ao ligar*: **Aurora** (padrão, nada muda para quem não mexer) ou **APL TV** — só em partida completa, não depois do standby; o Aurora carrega primeiro e o APL TV abre por cima uma vez. Oculto em LG sem root. Junto veio o **Home no APL TV**: Home dentro do APL TV volta primeiro à página inicial dele, Home lá abre o Aurora. Samsung usa o overlay/boot, LG o serviço root, Android o app inicial — partes nativas compilam no Actions/Setup. Não testado em tela real ainda.

## 1.99.59 · 12/12/2026

- **Spotify "client_id: Invalid" com a chave certa: a chave chegava suja.** Colar com rótulo ("spotify: …", "Spotify Client ID: …"), aspas ou espaços fazia o valor salvo carregar o rótulo junto — no Setup, a limpeza antiga tirava a pontuação e **colava o rótulo na chave**; na TV, chave digitada antiga também vencia a do instalador. Agora toda chave é limpa ao salvar e ao carregar (TV, Setup, backup restaurado e `keys.local.js`): rótulo, aspas e espaços saem, e o formato conhecido é conferido antes (Spotify = 32 letras/números) com mensagem honesta sem mostrar a chave. A tela de conexão do Spotify mostra o diagnóstico mascarado (comprimento e pontas, ex. `32 · ab…yz`) e nem abre o QR se o formato estiver errado. Se a chave salva era a certa com sujeira, **só atualizar resolve**; se o diagnóstico mostrar comprimento diferente de 32, recolher o Client ID no campo Spotify. Não testado na TV ainda.

## 1.99.58 · 12/12/2026

- **Os quatro cartões cinza do dock ganham nome e cor, e saem da primeira fileira.** Eram os atalhos de serviço **Trakt (T), Brasileirão (⚽), Spotify (♫) e AniList (A)** — não são aplicativos instalados, são painéis do próprio launcher que aparecem quando a chave de cada serviço é configurada. Eles caíam no dock porque a ordem padrão punha os atalhos logo depois dos favoritos, e apareciam como cartões cinza vazios porque as classes de cor deles (`vtile--trakt` e companhia) nunca ganharam CSS: sobrava o cinza padrão do cartão, uma letra no meio e o nome escondido até o foco. Agora cada atalho tem a cor do serviço, o símbolo grande e o **nome no próprio cartão** (vale também para Manchetes, Fontes e Smart Hub), e a ordem padrão põe os atalhos de serviço **depois dos aplicativos e sites de verdade** — uma migração única tira os que a ordem antiga tinha estacionado na fileira do dock; depois disso, Editar Tela de Início decide, e mover um de volta para o dock fica.
- **Nenhum cartão cinza vazio**: aplicativo sem arte/ícone (ou com ícone que falha) e site como app ganham uma placa colorida estável (cor derivada do nome) com inicial e nome; site como app mostra o **favicon** do site quando ele serve um, com a inicial de reserva.
- Não testado na TV ainda: dock só com apps, atalhos nomeados na grade e o favicon do site cadastrado só o reteste na Samsung confirma.

## 1.99.57 · 12/12/2026

- **Protetor Aéreo: nunca mais só o relógio, e o motivo fica registrado** (teste da 1.99.56 na Samsung: tipo Aéreo, tela só com o relógio e a linha **Mostrando** dizendo só "Aéreo"). A causa: o vídeo entrava na tela só pelo evento de "tocando", como uma camada preta opaca sobre a foto e o degradê — um vídeo tocando **sem imagem** cobria tudo e deixava o relógio sozinho; e abrir o protetor apagava o motivo anterior, então sair cedo não deixava nada para fotografar. Agora a foto/degradê fica até haver **imagem de verdade** (quadro apresentado, tempo avançando ou tocando com tamanho de vídeo — qualquer um dos sinais basta, sem repetir o corte que parava vídeos bons na Samsung; preto só é declarado se tamanho, progresso e quadros faltarem todos após uma espera), o vídeo é transparente até confirmar, e se for preto/sem progresso tenta a outra fonte, outro vídeo e depois **fotos com o motivo dito**. O relógio de espera de cada fonte só começa quando o endereço é posto no vídeo: um relay lento não consome mais as fontes antes de tentar. A linha **Mostrando** em *Ajustes › Protetor de Tela* agora diz também **relay ligado/ausente** e o **último resultado** (tocou com imagem, tocou sem imagem, relay ausente…), guardado entre aberturas. O mesmo cuidado vale para o Aéreo atrás da Tela de Início. Bridge e Aurora Setup conferidos (pacote completo com o bridge .NET na Tizen 7, relay na porta 8771, endereços 1080p/4K aceitos): **não precisa reinstalar** — chega pela atualização automática; se a linha disser relay ausente, aí sim reinstalar pelo Aurora Setup.
- **Tipo do protetor no padrão tvOS: lista limpa, sem grade de cartões** (foto da 1.99.56: cartão de prévia grande vazio, texto cortado no canto e descrição truncada em "Sem …"). *Ajustes › Protetor de Tela › Tipo* agora abre a lista **Aéreo, Aleatório, Fotos** e, sob um título discreto **Mais tipos**, Arte dos aplicativos, Widgets sobre a arte e Relógio sobre fundo preto — cada um com descrição curta e inteira, ✓ no escolhido, OK marca e fica na lista, e **Prévia** mostra o tipo focado em **tela cheia** sem trocar o escolhido. Voltar volta um nível, como sempre.
- **Seletor visual (Papel de Parede, Tema, Idioma, Temas/Locais do Aéreo, aplicativos) ganha o CSS que faltava**: era a mesma raiz do cartão vazio — as classes `gpick__*` não tinham estilo nenhum. Prévia com a imagem ou o ícone grande no centro, rótulo dentro do cartão, arte preenchendo cada cartão, anel de escolhido sobre a arte e descrição inteira com quebra de linha.
- Não testado na TV ainda: se o Aéreo agora toca com imagem (ou cai em fotos dizendo o motivo), a linha Mostrando com relay/resultado e a lista Tipo com Prévia em tela cheia só o reteste na Samsung confirma. A limpeza geral das funções (o que fica na TV, o que vai para o Setup ou para o celular) **não** entra nesta versão: vira proposta separada, função a função, para aprovação antes de remover qualquer coisa.

## 1.99.56 · 11/12/2026

- **A TV vira Aurora de verdade.** O pacote que o Aurora Setup instala agora nasce Aurora: nome **Aurora** no Samsung (`config.xml`), LG (webOS) e Android, **Aurora Overlay**, **Aurora Bridge**, título Aurora e abertura com os **três arcos se formando** (sem barra; Reduzir Movimento mostra a imagem final). Ícone Arcos no pacote. Antes só o Setup e o export eram Aurora — instalar abria "APL Launcher". IDs (`APLauncher`, `APLauncher.Home`, `APLauncher.Bridge`, `apl.launcher.overlay`) e ajustes/chaves (`apl.prefs*`) não mudam: reinstalar por cima mantém tudo, sem refazer chaves. Crédito ao Knikt em Sobre/Apoiar/README; APL TV (app externo) fica. A versão continua na série 1.99.x e a atualização automática continua vindo do laboratório por enquanto — a Aurora 2.1.0 segue no canal de teste até ser aprovada na TV.

## 1.99.55 · 11/12/2026

- **Trakt sem Client Secret.** Aplicativo novo do Trakt entra com PKCE e não emite secret ("Not issued"), então o login por código passa a pedir só o **Client ID** — na TV, no Aurora Setup e nos textos; o campo do secret continua existindo como opcional, para aplicativo antigo, e é enviado quando preenchido. As rotas OAuth do Trakt vão para o host oficial `auth.trakt.tv` (a API continua em `api.trakt.tv`). Não testado com conta real ainda.

## 1.99.54 · 11/12/2026

- **Aurora Setup completo.** O instalador do Windows vira **Aurora Setup** (`Aurora-Setup.exe`, ícone Arcos): nome, janelas e textos dizem Aurora — com o crédito "Based on APL Launcher by Knikt" no Sobre — e os pacotes da release viram `aurora-*.wgt`/`aurora-overlay-*.tpk` (o Setup ainda aceita os nomes `apl-*` das releases antigas). IDs (`APLauncher` e família), a pasta `%APPDATA%\APL-Launcher` das chaves salvas e o namespace interno ficam como estão, para nada se perder.
- **Todas as chaves de API no Setup**: além de TMDB, YouTube e Fanart.tv, campos guiados para Trakt (Client ID e Secret), football-data.org, Spotify Client ID, OMDb, token do AniList e OpenSubtitles — nas três TVs (Samsung, LG, Android), cada um com link para a página oficial, gravados em `keys.local.js` (no Android, enviados ao app pelo adb, que agora aceita as dez chaves). TMDB, YouTube, Fanart.tv, football-data.org, OMDb e OpenSubtitles têm botão **Testar** (✓/✗ ao lado; sem rede, não bloqueia instalar); Trakt, Spotify e AniList avisam que o login é na TV, por código/QR/PIN. Nenhuma chave vai para o log.
- **O que fica na TV**: canais do YouTube, time do Brasileirão, álbum do protetor e backup dos ajustes (AURB1) continuam nos *Ajustes* da TV — o Setup não tem canal para enviá-los e reinstalar os mantém; o Setup e o README dizem isso.
- Não testado no Windows nem na TV ainda: compilar o `Aurora-Setup.exe`, testar chaves de verdade e instalar nas três TVs só a confirmação no PC/TV valida.

## 1.99.53 · 11/12/2026

- **Correções do original 1.3.12 e 1.3.13 trazidas a dedo** (Knikt, sem merge): relay do Aerial — a Apple só serve os vídeos por https com certificado próprio, e o serviço do launcher na tela busca conferindo o certificado e passa em 127.0.0.1, só vídeos Aerial da Apple (exige reinstalar o pacote pelo Setup para o bridge novo existir; sem ele, o protetor cai em foto e diz o motivo, como na 1.99.52); limpeza de memória e vidro do dock mantendo os panes; modo de imagem voltando após ligar; overlay com timeout no Vetro, log do motivo de parada e Home de entrada em Smart Monitors (exige reinstalar o overlay); Aerial atrás da Tela de Início, papel de parede de pen drive USB (últimas doze), Para toda a família por perfil e perfil infantil, Setup encontrando/pareando com o Vetro e avisando pastas do Tizen Studio travadas.
- Não testado na TV ainda.

## 1.99.52 · 11/12/2026

- **Protetor de tela: a causa do "ainda só o relógio"** (reteste da 1.99.51). As fotos do protetor eram o único lugar que **não passava pelo APL_ASSET**: numa tela rodando a atualização baixada sobre um pacote instalado mais antigo, `images/backdrops/*.jpg` simplesmente não existe no pacote, e toda foto local caía em 404 sobre a camada preta — relógio sozinho, mesmo com a correção da 1.99.50. Agora todo endereço local do protetor resolve pelo APL_ASSET como no resto do launcher (o que o pacote não tem vem do GitHub), há uma **base desenhada** (degradê, sem arquivo para falhar) embaixo de tudo desde o primeiro quadro, as camadas de foto são transparentes quando vazias em vez de pretas opacas, e a ordem das camadas é explícita (base, fotos, vídeo, sombra, relógio, rótulo). A linha **Mostrando** em *Ajustes › Protetor de Tela* agora diz também **por que** a última vez caiu em foto local — dá para fotografar e mandar.
- **Ajuste da TV confirmado diz que confirmou.** Volume Automático parou de mostrar mensagem e não dava para saber se tinha funcionado: toda escrita nativa confirmada na releitura mostra uma confirmação curta ("Volume Automático: Normal"), nos ajustes de lista, liga/desliga, sliders e ◀ ▶ de imagem — sem empilhar avisos, o toast se substitui. Se a releitura divergir, continua a mensagem honesta de recusa.
- **Proteção Ocular tenta de verdade.** O modelo consta com EyeComfort no e-Manual da linha, dentro do Modo Inteligente: se a escrita direta for recusada e a Imagem Adaptativa (o mesmo interruptor) estiver desligada, o launcher liga ela — legível, reversível — e tenta de novo, avisando no toast que o Modo Inteligente foi ligado para isso. Se ainda recusar, a Imagem Adaptativa volta como estava e a mensagem orienta ligar o Modo Inteligente e ajustar o relógio nas configurações da Samsung. Nada é prometido sem a releitura confirmar.
- Não testado na TV ainda: o protetor com foto de verdade, a confirmação do Volume Automático e se o EyeComfort aceita com o Modo Inteligente ligado, só o reteste na Samsung confirma.

## 1.99.51 · 11/12/2026

- **Backup dos Ajustes** em *Ajustes › Sistema › Backup dos Ajustes*: os ajustes viram um **código** para guardar — fotografando os QR codes parte a parte (Parte 1 de N, Anterior/Próxima) ou copiando o código completo do campo de texto — e **Restaurar de um código** aceita o código colado inteiro (com espaços/quebras) ou as partes coladas uma a uma, em qualquer ordem, dizendo quantas faltam. Antes de aplicar, um resumo mostra data, versão de origem, itens/perfis/canais e se inclui chaves; confirmar é destrutivo e explícito. Código danificado, de formato mais novo ou de launcher mais novo é recusado sem mudar nada.
- **O que entra**: preferências da tela e de **todos os perfis**, os perfis, cidade do clima, região, canal de atualização e layout/fundo do Home Assistant. **O que nunca entra**: contas e tokens (Trakt, Spotify, Home Assistant, token do controle, token do AniList), senhas e caches — reconecte as contas depois de restaurar. Estado do momento também fica fora (timer de dormir, histórico de aplicativos recentes, portas HDMI desta tela…). As **chaves de API** só entram na opção separada *Criar código com chaves de API*, com aviso de guardar como senha (e mesmo nela o token do AniList fica fora). Nada sai da TV sozinho: sem servidor, sem conta — o código só existe na tela até você levá-lo.
- Por dentro: formato versionado `AURB1` (JSON comprimido com um LZ próprio, base64url e CRC32 de conferência); restaurar só aceita chaves da lista branca e preferências conhecidas desta versão (desconhecidas são ignoradas e contadas no resumo), apaga perfis antigos que não estão no backup e marca a revisão para a cópia interna não desfazer a restauração.
- Não testado na TV ainda: fotografar as partes com o celular, colar de volta e o visual do painel só o teste na Samsung confirma.

## 1.99.50 · 11/12/2026

- **Volume Automático: era bug nosso, não recusa da TV** (foto do teste da 1.99.49: a mensagem trazia código de cor de terminal e `Failed to parse 'V' as unsigned 32bit integer`). A causa: o modelo do comando guarda o valor num `V` solto (`SetAutoVolume uu -- V 1`) e a substituição trocava o **primeiro V do texto** — o V de *Volume* — gerando um método que não existe e deixando o `V` do valor para o D-Bus tentar ler como número. Era o único ajuste com V maiúsculo no nome do método; conferidos todos os outros (imagem, som, energia, equalizador…), nenhum tinha o mesmo defeito. Agora só o token do valor é trocado, e só por número inteiro.
- **Nenhuma mensagem crua na tela.** A resposta das ferramentas da TV é limpa de códigos ANSI/controle na origem, o aviso (toast) tem uma última barreira contra erro cru de D-Bus/inglês técnico, e ajuste recusado vira frase clara com onde mudar nas configurações da Samsung — sem o vago "por enquanto" e sem despejar a saída da ferramenta.
- **Modo Proteção Ocular** não era o mesmo bug (o método não tem V maiúsculo; ligar seria `1 1` de qualquer jeito). Se a TV não aceita por aqui, a mensagem agora diz onde ele mora nesta Samsung — configurações da Samsung › Geral e Privacidade › Modo Inteligente › EyeComfort, com o relógio da TV ajustado — e que, se não estiver lá, o modelo não oferece. A descrição da linha diz o mesmo.
- **Protetor de tela nunca mais só o relógio em silêncio** ("só tá aparecendo o relógio" no teste). Uma foto/arte entra **desde o primeiro segundo**, por baixo do relógio, enquanto o vídeo Aerial carrega; as fontes do vídeo são tentadas em 1080p antes do 4K e https antes do http (o http só redireciona de volta para https no CDN da Apple, e a TV podia ficar pendurada no relógio preto), com espera curta por fonte. Se o Aerial não carregar, caem **fotos** (papéis de parede do próprio launcher, que sempre existem) e o rótulo na tela **diz o que aconteceu** e onde escolher outro tipo. O mesmo vale para Aleatório com todas as fontes desligadas, arte que não carrega e fotos quebradas: sempre uma imagem, sempre o motivo dito. Arte dos aplicativos agora usa o ícone/tile quando não há fundo. Em *Ajustes › Protetores de Tela*, a linha **Mostrando** diz o tipo ativo e, no Aleatório, as fontes ligadas.
- Não testado na TV ainda: se o Volume Automático agora muda de verdade, se o EyeComfort aceita, e se o Aerial toca ou cai nas fotos com o aviso, só o reteste na Samsung confirma.

## 1.99.49 · 11/12/2026

- **Widgets: Linha no topo, bordas por elemento e cartão sem repetição** (teste real da 1.99.48 na TV). Em *Widgets › Layout › Posição › Disposição*, além de **Empilhado** (como sempre, nada muda para quem não escolher), a **Linha no topo** põe hora, data, previsão e o cartão do clima **um do lado do outro, lá no topo** da Tela de Início; a linha inteira encolhe como uma peça só para caber na largura da tela, sem alcançar o dock nem o título do Top Shelf, e respeita tamanho e alinhamento. Na linha, o cartão fica **só com as previsões**, salvo se o conteúdo for posto em Completo.
- **Borda de cada elemento** em *Opções*: **Borda: hora**, **Borda: data**, **Borda: previsão** e **Borda: cartão do clima**, cada uma liga/desliga — a do cartão vem ligada, como ele sempre foi, e desligando ficam só as palavras, sem contorno. As outras vêm desligadas, como sempre foram.
- **Conteúdo do cartão do clima** em *Opções*: **Automático** (padrão), **Completo** ou **Só previsões**. No Automático, quando o clima ou a previsão já aparece separado, o cartão não repete temperatura e cidade — fica só com as previsões; sozinho, ele mostra completo. Completo mostra tudo sempre.
- **Cor, o Escuro sem borda branca — de verdade agora.** A causa era a própria correção da 1.99.48: ela uniformizou o anel tornando-o **branco sólido** em todas as cores; nos círculos claros o branco sumia e no Escuro, o único círculo escuro, virava a borda branca gritante. Agora o anel é **translúcido** em todas (foco = anel suave + escala; selecionado = o mesmo anel, halo mais largo e um **✓** no círculo), sem nenhum anel branco sólido. A prévia da Cor também não mostra mais a moldura do detalhe, que lia como caixa branca no tom escuro.
- **Personalizado (atual).** O quadradinho do Layout ganhou o nome claro: não é um modelo pronto — é a sua mistura de estilo, orientação, fonte e detalhe quando você muda algo na mão; selecionar não muda nada, só mantém como está. A preferência salva continua a mesma (`custom`).
- Não testado na TV ainda: a Linha no topo com os tamanhos grandes, o ✓ no círculo Escuro e o cartão só com previsões só o reteste confirma.
- **Painéis sem vão nem vazamento** (fotos da 1.99.48 na TV: Canais do YouTube e Chaves de API com um vão vazio enorme sob o título e linhas vazando por baixo do cartão, cortadas pela tela). A causa: a lista que recortava era a mesma que a rolagem transladava, e o cálculo subtraía `list.offsetTop` — depois do primeiro `translateY` a referência mudava e a lista inteira descia ~240px para fora do cartão. Agora o invólucro recorta e nunca se move, a lista dentro dele rola com o deslocamento limitado (primeira linha no topo, última encostada embaixo, foco sempre dentro do cartão). Vale para Canais, Chaves de API, Diagnóstico, busca de cidade e painéis dos serviços/Brasil.

## 1.99.48 · 11/12/2026

- **Correções do teste real na TV (1.99.41 publicada).** Nada de função nova; o que as fotos da TV mostraram, corrigido item a item. Tema e Idioma viram **lista estilo tvOS** (Geral › Aparência/Idioma), sem grade com prévia branca vazia; as grades visuais que fazem sentido (papel de parede, protetor, aplicativos) ficam.
- **Widgets.** A prévia da Cor mostra a cor focada de verdade (centrada, tamanho médio, opacidade cheia, sem cartão e sem o véu de "desligado" — o Escuro não lê mais como caixa branca vazia); o anel de foco/seleção é o mesmo em todas as cores (foco = anel sólido, selecionado = anel + halo), sem borda branca só no Escuro. **Posição** (tamanho, alinhamento, posição vertical e do clima) saiu de Opções e virou um quadradinho no **Layout**; Voltar de Posição volta à grade. A borda focada não é mais cortada: Opções, grade visual, lista dos Ajustes, painéis do Brasil e listas longas ganharam respiro lateral e margem de rolagem maior que a máscara de desvanecimento.
- **Meus canais navegável.** A lista de canais do YouTube (e Chaves de API, Diagnóstico e a busca de cidade) agora **rola dentro da caixa**, com o foco sempre visível, contagem no título e **remover com confirmação** — antes a lista estática vazava da tela. A confirmação fica sobre o painel (nunca embaixo dele).
- **Setinha padronizada.** Regra única: **› = OK abre outra tela** (submenu, lista, painel ou seletor); sem ›, o OK age na própria linha; **◀ ▶ ajusta o valor na linha** (slider, escolha e liga/desliga — agora também na lista principal dos Ajustes, como nos Widgets); ✓ é a opção escolhida; ↗ sai do launcher. Linhas que abrem painel (Canais, Chaves, Trakt, Brasileirão, Spotify, AniList, Manchetes, Diagnóstico, Cidade, Álbum, Home Assistant, Bluetooth/Saída de Som, AirPlay, Perfis, Central de Controle, Fontes, Apoiar) ganharam a setinha; as linhas de Opções/Posição dos Widgets perderam, porque o OK só gira o valor ali; slider com OK avisa "Use ◀ ▶ para ajustar".
- **Voltar um nível sempre.** Home Assistant, Prévia do protetor, Central de Controle, Perfis, AirPlay e Saída de Som/Bluetooth abrem **sobre** os Ajustes: Voltar revela o menu anterior, não a Tela de Início. (Alexa continua saindo, porque abre a tela da Samsung.)
- **Serviços Online agrupados.** Filmes e Séries (TMDB, Onde Assistir, Fanart, OMDb, OpenSubtitles) · YouTube (chave, Meus canais, canais) · Contas (Trakt, Spotify, AniList) · Brasil (Brasileirão, Manchetes) · Chaves de API. Cada serviço tem um lugar só; a linha da chave abre o editor daquela chave; **Chaves de API** continua sendo o lugar de colar várias/remover todas; o Diagnóstico do Smart Hub foi para **Sistema**. Nenhuma chave existente some e nenhuma preferência muda.
- **Aplicativos instalados** vira lista navegável (nome, OK abre o aplicativo, oculto marcado). **Logotipos online**: o launcher já buscava e usava (App Store, serviços do TMDB, dashboard-icons/selfhst, com cache e desenho de reserva) — a busca na App Store agora é na **loja do país da tela** (Brasil), não mais na francesa, onde aplicativo brasileiro não existe.
- **Volume Automático.** A escrita na TV descartava a resposta e relia na hora, então uma recusa da TV e um erro nosso pareciam iguais. Agora a resposta da escrita é guardada, há uma espera curta antes de reler e, se a TV mantiver o valor, a tela explica: nas Samsung recentes o Volume Automático é só ligado/desligado nas Configurações de Especialista e uma soundbar/Bluetooth pode travar — mude nas configurações da Samsung se continuar. (Normal/Noite continuam oferecidos porque a TV anuncia os três; se ela recusar, a mensagem diz o valor mantido.)
- **Botões do Controle e nome Aurora.** O diálogo ganhou cartão de vidro próprio sobre um véu mais forte — nada de texto sobre texto — e o aviso (toast) nunca fica sobre um diálogo. **Verificar os Botões do Controle** verifica e conserta as regras do Vetro (Home/⏯ no Aurora Overlay); trocar Samsung TV Plus/Globoplay por Apple TV/Spotify continua desejo futuro, sem promessa. Menções ao projeto original só em **Sobre** e **Apoiar o Autor Original** (o Gustavo é fã que modificou ao gosto dele; apoie o mestre Knikt no Ko-fi — mesmo destino). O resto vira Aurora/launcher; IDs internos, detecção e protocolo intactos.
- Não testado na TV ainda: esta versão entra na fila para testar/publicar **um de cada vez** (42–48), depois do reteste do Gustavo.

## 1.99.47 · 11/12/2026

- **OpenSubtitles: selo de legenda em português.** Com a sua **Api-Key gratuita** do OpenSubtitles (conta grátis em opensubtitles.com, chave em opensubtitles.com/consumers; digite em *Ajustes › Aplicativos › Serviços Online › Chaves de API*, onde ela é testada antes de guardar, e também pode ir no `keys.local.js` como `opensubtitles`), um selo discreto aparece junto do onde assistir e das notas — no **Top Shelf**, nos títulos da **Busca** e no painel do **Trakt** — quando o título tem legenda em português no OpenSubtitles: **"Legenda em português (Brasil)"** quando é pt-BR, **"Legenda em português"** quando só há pt-PT (a API distingue os dois; a contagem só aparece quando é o total de verdade, nunca o tamanho da página). Sem legenda, não aparece nada. O título é casado pelo IMDb id vindo do TMDB, como o OMDb.
- **É só disponibilidade**: nada é baixado, nenhum site é aberto e não há promessa de sincronizar. A busca usa só a Api-Key, sem login — o login do OpenSubtitles é para baixar, e baixar gasta a cota de downloads da conta, que aqui nunca é tocada. Limites de requisições podem existir (um 429 só esconde o selo); por isso a resposta fica em cache de **7 dias** por título, e o "não tem" só 5 minutos. Sem a chave, nada aparece e nenhuma chamada é feita; sem rede, vale o cache ou o selo some em silêncio.
- Não testado na TV nem contra a API ao vivo ainda: a chave real, os limites e o CORS da API só o teste confirma. Home Assistant continua fora, para quando houver servidor em casa para testar.

## 1.99.46 · 11/12/2026

- **Protetor de tela: Aleatório (Shuffle) e Fotos**, como no tvOS 27.2, em *Ajustes › Protetores de Tela › Tipo*. **Ninguém muda de tipo sozinho**: quem já tinha um escolhido continua nele; Aleatório e Fotos são opções novas na grade visual.
- **Aleatório** mistura as fontes que já existiam — um trecho de vídeo aéreo (respeitando temas e locais escolhidos), a arte dos aplicativos e as fotos — embaralhado, **nunca o mesmo item duas vezes seguidas**, com crossfade suave. Cada fonte liga/desliga em *Protetores de Tela › Aleatório*. Sem rede, os vídeos saem da mistura e o resto continua; o relógio e o clima seguem a preferência de sempre.
- **Fotos** no estilo Memórias: os papéis de parede do launcher e, se você colar em *Protetores de Tela › Fotos › Endereço do Álbum de Fotos*, um endereço de imagem ou de uma **lista JSON** de endereços de imagens (lista de endereços ou de `{url, title}`, até 60 fotos, guardada na TV por um dia). **Sem conta nova** — Google Fotos e Immich continuam fora, para um patch próprio com login de verdade. Endereço quebrado é pulado, nunca trava o protetor numa tela preta.
- **Tempo por foto** configurável (10/14/20/30 s, vale também para a arte e para as fotos do Aleatório). Uma imagem ou vídeo de cada vez, só a próxima foto é pré-carregada, todos os timers morrem ao sair e *Reduzir movimento* desliga o pan e encurta o crossfade.
- Não testado na TV ainda: fluidez do crossfade vídeo↔foto e o trecho aéreo de 45 s só o teste na Samsung confirma.

## 1.99.45 · 11/12/2026

- **Correções da revisão das 1.99.41–1.99.44** (quatro frentes, com harness de fetch simulado). Nada de função nova: o que a revisão achou quebrado, corrigido de forma mínima.
- **Android TV/Google TV na árvore nova.** O adaptador (`android/web/android.js`) ainda procurava os menus antigos no topo (Aparência, Tela de Início, Controle e Dispositivos, Imagem, Som, Conexões, Geral e Privacidade, Apoio), que deixaram de ser topo na 1.99.41 — os botões do Android não entravam e linhas da Samsung vazavam. Agora ele segue os caminhos novos (Geral › Aparência/Tela de Início, Vídeo e Áudio › Imagem/Som, AirPlay e Dispositivos, Aplicativos › Serviços Online, Rede, Sistema): as chaves digitáveis substituem as linhas de chave em Serviços Online (os painéis do Brasil — Trakt, Spotify, AniList, manchetes — ficam, porque funcionam no Android também), os botões do Android entram (Imagem/Som/Rede/Ajustes do Android, Gerenciar Aplicativos, Controles e Acessórios), **nada da Samsung vaza** (Serviços Samsung, Som Avançado, Link para o Vetro) e não há um segundo menu Imagem duplicado.
- **Ajustes: grade, slider e caminhos.** A grade visual rola a partir da própria moldura (`position: relative`), sem cortar a primeira fileira; voltar da grade atualiza todas as linhas (o Papel de Parede também muda o Fundo dos Aplicativos, que ficava velho); fechar os *Ajustes* cancela de verdade um slider pendente — o valor cancelado não é gravado nem ressuscita na próxima abertura; o endereço do papel de parede vai entre aspas escapadas; e os caminhos ditos ao usuário acompanham a árvore nova (AirPlay e Dispositivos, Sistema, Geral › Tela de Início), inclusive a descrição do webOS em português. Na Central de Controle, o caminho dentro dos ajustes da Samsung voltou a ser **Conexões**, não *Todos os Ajustes › Rede*.
- **Login por QR consertado.** O QR do Spotify (URL de ~354 caracteres) estourava o gerador (versões 1–10): o `qr.js` agora vai até a **versão 15** (tabelas padrão EC M/alinhamento) e, se um QR não puder ser desenhado, o endereço aparece como texto — nunca uma exceção no meio do login, nem no Trakt (o polling começa mesmo assim).
- **Tokens que sobrevivem a uma piscada de rede.** Renovar Trakt/Spotify é *single-flight* (uma chamada só, mesmo com várias prateleiras pedindo), só desconecta quando o serviço **recusa** a credencial (400/401/`invalid_grant`) — offline, timeout ou 5xx mantêm a conta — e a resposta sem `access_token` não substitui a autenticação boa. O timeout cobre também o corpo da resposta.
- **Cache que não envenena.** Erro de rede não grava vazio por cima do cache bom (o stale é servido); resposta vazia (`null`/`[]`, ex. OMDb sem nota) só fica num cache negativo de até 5 minutos, não 7 dias. Tocando Agora velho (mais de 1 hora) e manchetes velhas (mais de 6 horas) não são servidos como atuais, e notícia que não é de hoje mostra a data. Os cartões do Spotify relêem em 20 segundos e um vazio não prende os cartões por 10 minutos.
- **Conta antiga não fica na Tela de Início.** Desconectar, remover ou trocar a chave (Trakt, Spotify, football-data, AniList) apaga autenticação, cache das APIs, cartões e prateleira daquela conta. Tokens e o cache do Brasil também saíram da cópia em IndexedDB dos ajustes — restaurar ajustes não traz uma conta desconectada de volta.
- **Painéis que respeitam o Cancelar.** Cada tela assíncrona tem uma geração: cancelar/fechar durante uma busca não reabre o painel nem salva autenticação depois; o polling do Trakt continua em erro transitório até o prazo (429 espera mais); Voltar durante o *Carregando* volta à lista; o timer pós-controle do Spotify é guardado e limpo ao fechar. O **Atualizar** do Brasileirão não apaga o stale antes, reaproveita o resultado (3 chamadas no total, cliques repetidos compartilham a mesma leitura) e offline continua mostrando a última tabela.
- **Detalhes das APIs.** Onde assistir ordena streaming antes de aluguel/compra e só então corta (o streaming não é mais cortado fora); AniList desligado é desligado mesmo com token (salvar o token liga a opção; a instrução traz a URL de autorização PIN); o RSS decodifica entidades numéricas e nomeadas e aceita `media:thumbnail` e aspas simples na foto; marcar como assistido um episódio do Continuar Assistindo marca **o episódio**, não a série inteira, e sem ids não finge sucesso; um JWT colado sem nome não é adivinhado como TMDB (é ambíguo com o AniList); as notas do OMDb voltam a ser pedidas (`omdbConfigured()`).
- **Visual.** O brilho dos cartões de Fontes fica dentro do cartão (`overflow: hidden`); o bloco do Top Shelf em tela cheia ancora pela borda de baixo (sinopse, onde assistir e o OK nunca saem da tela) e, com sinopse/provedores, estreita para não cobrir a dica central; o parallax do tile cheio não deixa fresta (`scale` 1.07); o título do Top Shelf em texto Grande/Maior cresce de verdade a partir dos 56 px (64/73 px); *Reduzir movimento* zera também o atraso da lista de *Ajustes*; e a direção do foco é escrita também na borda, zerada no foco programático e só gravada quando muda.
- **webOS (LG)**: o parallax e o brilho novos ficam desligados também fora do dock (cartões de Continuar Assistindo, Fontes e Busca) e *Ajustes* abre sem a subida de entrada na LG — a regra de não repintar em 4K vale para tudo. Fica, de propósito, a camada de brilho compartilhada do dock (`.tfx`), que já existia e é uma imagem só composta.
- Não testado na TV ainda: login real do Trakt/Spotify com chaves de verdade, CORS dos feeds do g1/ge, a grade e o Top Shelf na tela. Fora, de propósito: traduções completas fr/pl/tr/ms, Spotify na Central de Controle e marcar progresso no AniList.

## 1.99.44 · 11/12/2026

- **Experiência tvOS: animações com física de mola.** O foco cresce com uma mola um pouco mais longa e legível (260 ms, com leve overshoot), a troca de fileira na Tela de Início desliza com mola suave, *Ajustes* abre com título, cartão e lista subindo em mola (a lista um instante depois), a Central de Controle entra com mola e os seus botões, as abas e os quadradinhos do menu de Widgets e os cartões de Fontes/Busca/Continuar Assistindo acompanham. Tudo só com `transform`/`opacity` (compositor) — nada de blur ao vivo, filtro por frame ou recálculo de vidro.
- **Parallax e brilho acompanhando o foco.** Como nos ícones do tvOS, o que está desenhado dentro do cartão focado (ícone, letra, arte) desliza alguns pixels na direção em que o foco andou, sobre o cartão que só cresce, e o brilho especular varre o cartão vindo do lado de onde o foco veio. Vale no dock e nas fileiras e, com a mesma direção, nos cartões de Continuar Assistindo (a imagem desliza sob o brilho), Fontes e Busca. Só o item focado se move; o gradiente do brilho é estático e só anda por `transform`. Na LG (webOS), onde um movimento não pode repintar nada em 4K, o parallax interno fica desligado e o brilho continua sendo a camada compartilhada de sempre.
- **Top Shelf cinematográfico.** Título e logotipo maiores, degradê mais forte do lado esquerdo e embaixo para leitura sobre qualquer arte, e a **sinopse agora aparece no próprio Top Shelf** (duas linhas; três em tela cheia, como antes), vinda da sinopse que os dados da prateleira já traziam — **nenhuma chamada de rede nova**. O bloco é ancorado pela borda de baixo, acima do dock, então a sinopse faz o bloco crescer para cima em vez de empurrar o ano, a nota, o onde assistir (Brasil) e as notas do OMDb para cima do dock. Tudo isso continua onde estava.
- **Reduzir movimento desliga tudo isso.** Com *Ajustes › Acessibilidade › Reduzir movimento* ligado, não há mola, parallax nem brilho viajando: o cartão focado mantém só o brilho estático de sempre, e painéis e título do Top Shelf ficam parados no lugar.
- Não testado na TV ainda: a fluidez de verdade (engasgo no dock/fileiras, brilho exagerado, sinopse cortada) só o teste na Samsung confirma. Fora deste patch, de propósito: ícones com moldura Liquid Glass nova, Shuffle do protetor de tela, perfis, backup e controle parental.

## 1.99.43 · 11/12/2026

- **APIs parte 2: Spotify, AniList, OMDb e g1/ge** (mesmo módulo `launcher/js/apis-brasil.js`, mesmo visual tvOS 27). Sem chave e sem ligar as opções, nada aparece e **nenhuma chamada de rede é feita**; toda chamada tem timeout de 8 s, cache na TV e volta silenciosa sem rede (cache velho é servido se a rede cair).
- **Spotify — tocando agora, controles e playlists.** Com o **Client ID** do seu próprio aplicativo (grátis em developer.spotify.com/dashboard; adicione a URI de redirecionamento `http://127.0.0.1:8888/callback` ao aplicativo), o bloco **Spotify** aparece na Tela de Início. Conectar é por QR code no celular (OAuth Authorization Code com PKCE, sem segredo em lugar nenhum): o Spotify não tem login por código de dispositivo e a TV não recebe o redirecionamento, então, depois de aprovar, o navegador cai no endereço acima (a página não carrega — é esperado) e você copia o código depois de `code=` e digita/cola na TV. O token fica só na TV e renova sozinho; dá para desconectar. Conectado: faixa, artista, capa e progresso no Top Shelf e em cartões, suas playlists (OK toca no aparelho ativo) e play/pause/próxima/anterior. **Controlar a reprodução é recurso Premium da API do Spotify** — está escrito na tela; ver o que está tocando e as playlists não precisa. Cache de 15 segundos para o "tocando agora" e de 30 minutos para as playlists.
- **AniList — anime em alta e sua lista Assistindo.** Ligando **Anime do AniList** em *Ajustes › Aplicativos › Serviços Online*, o bloco **AniList** mostra o que está em alta com capa e nota (API GraphQL pública, sem conta) e busca por nome dentro do painel. Com seu **token** do AniList nas Chaves de API (cliente próprio em anilist.co/settings/developer, redirecionamento PIN; o token dura cerca de um ano e fica só na TV), a lista **Assistindo** aparece com episódio e progresso. Cache de 6 horas (em alta) e 30 minutos (lista).
- **OMDb — notas IMDb, Rotten Tomatoes e Metascore.** Com sua chave gratuita do OMDb (omdbapi.com/apikey.aspx, 1.000 chamadas por dia) nas Chaves de API, as notas aparecem junto do "onde assistir" no Top Shelf, nos títulos da Busca e no painel do Trakt. O título é casado pelo IMDb id vindo do TMDB, então a nota é do título exato. Cache de 7 dias por título — a nota quase não muda e a cota fica folgada. Série pode não ter Rotten Tomatoes no OMDb; o que não vem, não aparece.
- **Manchetes do g1 e do ge (RSS público, sem chave).** Ligando **Manchetes do g1 e do ge** em *Ajustes › Aplicativos › Serviços Online*, o bloco **Manchetes** mostra as últimas do g1 e do ge com foto, fonte e horário; o OK abre título, resumo, fonte e horário no painel. **Não abre a matéria** — a TV não tem navegador útil para isso; a matéria completa fica no celular, e está escrito na tela. Cache de 30 minutos. Se o feed recusar a leitura direta da TV (CORS), o painel avisa e nada mais muda.
- As chaves novas também podem ir no `keys.local.js` (`spotify`, `omdb`, `anilist`), e a colagem de várias chaves na TV reconhece os nomes novos. Nenhuma chave, token ou segredo entra no repositório.

## 1.99.42 · 11/12/2026

- **APIs do Brasil, as três mais importantes** (`launcher/js/apis-brasil.js`). Sem chave, nada aparece e nada muda; com chave, cada uma ganha bloco na Tela de Início, Top Shelf e cartões, no visual tvOS 27. Toda chamada tem timeout de 8 s, cache na TV e volta silenciosa sem rede — a Tela de Início nunca trava por causa delas.
- **Trakt — Continuar Assistindo, Lista para Assistir Depois e recomendações.** Em *Ajustes › Aplicativos › Serviços Online › Chaves de API* entram o **Client ID** e o **Client Secret** do seu próprio aplicativo do Trakt (grátis em trakt.tv/oauth/applications, ficam só na TV, como as outras chaves); depois, em *Ajustes › Aplicativos › Serviços Online › Trakt* (ou no bloco Trakt da Tela de Início), **Conectar o Trakt** mostra um código e um QR para aprovar no celular em trakt.tv/activate (login OAuth por código de dispositivo, com polling e prazo; o token fica só na TV e renova sozinho, e dá para desconectar). Conectado, o Top Shelf do bloco Trakt mostra o que você estava assistindo e a sua lista, com arte do TMDB; os cartões mostram o progresso; e dentro do painel dá para abrir cada título (onde assistir no Brasil, adicionar/remover da lista, marcar como assistido). Cache de 15 minutos.
- **Onde assistir no Brasil.** Com a mesma chave do TMDB, os serviços que têm cada título (Globoplay, Netflix, Prime Video, Disney+, Max, Crunchyroll, Apple TV+, Paramount+…) aparecem com o logo embaixo do título no Top Shelf e nos títulos da Busca. A região é o **Brasil** por padrão e muda em *Ajustes › Aplicativos › Serviços Online › Onde Assistir*. Dados do JustWatch, via TMDB — creditado na tela e aqui; a API não oficial do JustWatch que a Busca usava para o endereço da Netflix foi removida. Cache de um dia por título.
- **Brasileirão pelo football-data.org.** Com o seu token gratuito (mesma tela de chaves), o bloco **Brasileirão** mostra o próximo jogo do time escolhido (escolha dentro do painel, lista da Série A vinda da API), os últimos resultados e a tabela resumida, no Top Shelf e em cartões com o escudo. **No plano gratuito os placares são atrasados** — está escrito na tela. Cache forte de 20 minutos (três chamadas por atualização, bem dentro das 10 por minuto do plano gratuito).
- As chaves novas também podem ir no `keys.local.js` (`trakt`, `traktsecret`, `football`), e a colagem de várias chaves na TV reconhece os nomes novos. Nenhuma chave, token ou segredo entra no repositório.

## 1.99.41 · 11/12/2026

- **Reformulação tvOS 27 completa (Liquid Glass), de uma vez.** Esqueleto do tvOS com a pele do tvOS 27, sem parecer Samsung/Android. **Visual:** um conjunto só de tokens de design (`--lg-*` em `launcher/css/launcher.css`, claro e escuro: tinta, preenchimento, painel, borda especular, reflexo diagonal, pílula de foco, sombras, raios e mola do foco) aplicado à interface inteira — Tela de Início, dock e fileira, Top Shelf, Central de Controle, *Ajustes*, menu visual de Widgets, protetor de tela, Busca, grade e cartões. Cantos mais redondos, borda de luz mais presente e foco estilo tvOS: cresce levemente, pílula clara, sombra suave, sem contorno duro. Sem blur ao vivo novo: os painéis que usavam `backdrop-filter` (fundo de *Ajustes*, Central de Controle, menu de app, alertas, Fontes, Busca) ganharam gradiente estático com reflexo — o vidro continua assado uma vez por imagem (`glass.js`/`glass.css`, brilho especular reforçado), para a TV não filtrar nada a cada movimento.
- ***Ajustes* na ordem do tvOS.** Oito menus: **Geral** primeiro (Aparência; Tela de Início com Widgets e Top Shelf dentro; Clima; Usuários e Contas; idioma, relógio de 24 horas e inicialização), **Vídeo e Áudio** juntos (Imagem, Som, Jogos e HDMI), **AirPlay e Dispositivos** (controle, Alexa, Bluetooth e AirPlay), **Aplicativos** (com Serviços Online e as chaves de API num lugar só), **Rede**, **Acessibilidade** (movimento e tamanho do texto), **Protetores de Tela** e **Sistema** (Central de Controle, Fontes, Dormir Agora, energia, atualização, sobre e suporte). Duplicatas removidas: chaves de API, endereço IP e resolução moram num lugar só; os dois "Ajustes Avançados" viraram **Imagem Avançada** e **Som Avançado**; "Caso contrário" virou **Fundo dos Aplicativos**. **Nenhuma função nem preferência salva se perdeu** — as linhas são as mesmas, só mudaram de lugar, e as chaves internas não mudaram. Todas as linhas agora têm descrição (faltavam 23).
- **Grades visuais onde o conteúdo é visual.** Papel de parede (com a imagem de verdade), tema, idioma, tipo do protetor de tela, temas e lugares do Aerial e Mostrar na Tela de Início (apps com ícone) abrem um seletor visual reusável, no espírito do menu de Widgets: prévia em cima, grade embaixo, foco mostra a prévia, OK aplica/mostra/oculta sem sair da tela, Voltar sai. O resto continua lista tvOS.
- **Central de Controle reorganizada** no espírito do tvOS 27: essenciais primeiro (Dormir, Wi-Fi, Não Perturbe, Áudio, Timer), depois os botões redondos, brilho, Protetor de Tela, Ajustes e Busca; o Wi-Fi abre *Ajustes › Rede* e a Acessibilidade abre *Ajustes › Acessibilidade*.
- **Últimos ajustes pendentes.** O `render()` de *Ajustes* ficou incremental (a linha já construída é reusada e só o valor é relido, em vez de reconstruir a lista inteira a cada entrada) e o estado do slider saiu do item da árvore para um mapa por id em `settings.js` (valor, passos acumulados e timer), com os timers limpos ao fechar. Fora, de propósito: estreitar o `MutationObserver` do `glass.js` — ele já filtra por alvo e debounce, e as superfícies de vidro podem estar em qualquer lugar da árvore; estreitar arriscaria vidro velho na tela por um ganho pequeno.

## 1.99.40 · 11/12/2026

- **`warmDock` duplicado corrigido (item alto da revisão da 1.99.31).** Havia duas funções com o mesmo nome em `launcher/js/launcher.js`: uma assa os painéis de vidro do dock inteiro logo na abertura (timers de 1,2 s a 12 s e `APL.warmGlass`), a outra aquece o cache de artes buscando a primeira imagem da prateleira de cada app do dock (chamada 900 ms depois de cada `render()`). Como em JavaScript a segunda definição vence, a do vidro nunca rodava: os timers de abertura e o `warmGlass` executavam a do cache de artes. A do vidro passou a se chamar `warmDockGlass()` e os chamadores dela apontam para o nome novo; a do cache de artes continua `warmDock()`. **Isso muda o comportamento na TV, para o que já era a intenção:** os painéis de vidro do dock passam a ser pré-assados na abertura, então a primeira passada pela fileira não espera o vidro assar app a app (antes só os vizinhos eram assados, pelo `warmNear`); em troca, o aquecimento do cache de artes não roda mais quatro vezes na abertura — ele continua rodando depois de cada `render()`, que é onde a fileira pode ter mudado.

## 1.99.39 · 11/12/2026

- **O relógio grande agora se chama Widgets e mora na Tela de Início.** Em *Ajustes › Tela de Início › Widgets* (antes, *Aparência › Relógio grande*): o menu mudou de lugar e de nome, e a opção de ligar passou a se chamar **Mostrar widgets**. As preferências já salvas continuam valendo — as chaves internas (`bigClock…`, `saverClock…`) não mudaram de nome de propósito, para nada se perder; só as palavras na tela mudaram. O tipo de tela de descanso "Relógio grande sobre a arte" passou a "Widgets sobre a arte".
- **Menu visual de Widgets, como no celular.** *Ajustes › Tela de Início › Widgets* (e o relógio da tela de descanso, com o mesmo menu) deixou de ser uma lista: agora é uma tela com a prévia ao vivo em cima e, embaixo, as abas **Layout | Fonte | Cor | Opções**, como na configuração do widget do celular. No Layout, uma grade com os relógios desenhados de verdade em miniatura (os dez temas, mais o Personalizado quando ele é o atual); focar um quadradinho mostra como ficaria na prévia, e o OK aplica sem sair da tela. Na Fonte, os números em cada fonte — ganhou a **Regular**, entre a Negrito e a Fina. Na Cor, as bolinhas dos nove tons, com o Automático meio branco, meio escuro. Nas Opções, as linhas de sempre (Mostrar widgets, tamanho, alinhamento, posição, opacidade, data, clima, previsão e cartão), mudadas com ◀ ▶ ou OK. Subir da primeira linha volta para as abas; Voltar sai. As preferências salvas continuam as mesmas.
- **Diagonal em cascata.** A diagonal é como o quadradinho "20/35" da grade do celular: a hora em cima à esquerda e os minutos embaixo à direita, sobrepostos na diagonal — não uma linha inclinada. Vale nos três alinhamentos e no tema Contorno, que usa a diagonal.
- **Clima ao lado e widgets no topo.** A linha do clima pode ficar **embaixo** da hora, como antes, ou **ao lado** dela (hora à esquerda, data, clima e previsão empilhados à direita; o cartão do clima continua embaixo de tudo). E há a **Posição vertical**: no topo (24 px do alto da tela) ou no lugar de sempre. As duas opções valem também para o relógio da tela de descanso, exceto que, nos tipos "Relógio sobre fundo preto" e "Widgets sobre a arte", ele continua centralizado. O encolhimento automático (quando o relógio chegaria no dock ou no título do Top Shelf) continua valendo.
- **Análise do desenvolvedor.** A prévia em *Ajustes* já refletia o relógio real e continua refletindo (a diagonal e o clima ao lado aparecem nela); o tom "claro" continua sem regra própria de propósito (as variáveis padrão já são o tom claro); o tema Contorno continua usando a diagonal, agora em cascata. Não aplicado: renomear as chaves internas e as classes `bigclock`/`bc-*` — seria uma troca em dezenas de arquivos sem ganho para quem usa, e arriscaria perder as preferências salvas.

## 1.99.38 · 11/12/2026

- **Limpeza da revisão da 1.99.31 (itens menores).** Os caches que cresciam sem limite agora têm teto: os logotipos de título (64), as imagens já vistas (64), o pré-aquecimento do dock (32), os ids de título pedidos (256) e as luminâncias do vidro (128, sem tocar o painel na tela). O aquecimento da prateleira para quando outra prateleira começa, e a rotação ao vivo para de vez em grade/tela cheia em vez de disparar a cada 20 s. O logotipo que não carrega volta a mostrar o nome em palavras; os endereços em `backgroundImage` têm as aspas escapadas; e os ids que vão para comandos do Vetro são validados. O deep link já não lança de forma síncrona (e não usa mais o `unescape` depreciado) e um erro ao verificar se um app está instalado é tratado como tentativa falhada, não como "ainda instalado". Na prateleira, o `loadSize` limpa o temporizador e solta a imagem, o banco de imagens descarta blobs acima de 2 MB e despeja os mais antigos além de 48, e as chaves de API vão codificadas em todas as URLs. Na Busca, o título casa primeiro pelo nome exato e só depois por parte dele, o fundo só aceita endereço `http(s)` e as teclas esperam 120 ms antes de remontar os apps. Na tela de descanso, os rótulos não escondem mais os novos, o relógio só se move com um intervalo válido e a lista de vídeos escondidos tem proteção. No vidro, o `draw()` morto foi removido e os endereços `data:` já não passam por `fetch`. Em *Ajustes*, a troca de idioma só reinicia se a tela ainda estiver aberta. E a atualização não troca de canal no meio de uma verificação nem tenta reiniciar para sempre (para após ~10 minutos).

## 1.99.37 · 11/12/2026

- **Só documentação, sem mudança no launcher.** Nada em `launcher/` foi tocado, então a versão em `launcher/config.xml` continua 1.99.36 (não há nada para a TV baixar) e o `tools/make-build.py` não foi rodado; a primeira alteração do launcher depois dela — este lote, abaixo — subiu a versão para 1.99.37. O que mudou: o `CONTRIBUTING.md` foi reescrito para o fork (interface em inglês no código com `APL.t()`, pt-BR como padrão, passo de build `tools/make-build.py` — que gera `launcher/js/build.js` e `launcher/version.json` —, fluxo `local-testes` → um commit por versão na `main` → marcador `[release]`, versões 1.99.x, sem chaves ou certificados no Git); o `README.md` corrigia a base do original para "conferido até a 1.3.12", mas o `CHANGELOG.upstream.md` termina na 1.3.11 e não há nenhuma evidência da 1.3.12 no repositório, então passou a "conferido até a 1.3.11"; e `docs/installation.md` e `docs/android.md` ganharam um aviso no topo de que, no fork, os downloads são das releases de `tolfo97/APL-Launcher` e as versões são 1.99.x.
- **Correções médias da revisão da 1.99.31 (lote build/CI e CSS).** O `tools/check.py` agora confere mais quatro coisas antes de cada release: que o loader (`LOADER`) é o mesmo em `js/boot.js`, `tools/make-build.py` e `version.json`; que o `CHANGELOG.md` tem uma entrada para a versão atual; que o `body` do `version.json` é o do `index.html` atual; e que os scripts do `js/build.js` são os mesmos do `version.json`. O CI (`.github/workflows/setup.yml`, job `build`) passa a rodar o `tools/check.py` antes do `installer/build.ps1`, para o artefato não ser gerado a partir de uma árvore quebrada. O instalador continua apontando quem tem LG para o repositório do original (Homebrew Channel e script de root) e a página Sobre para o GitHub do original — de propósito, porque este fork não publica uma versão webOS e o launcher é trabalho do Knikt — e isso agora está registrado em comentário no código (`installer/PlatformPage.cs`, `installer/ToolsPage.cs`) e no `README.md`. No tema claro, os tons coloridos do relógio grande (ciano, verde, amarelo, laranja, rosa, violeta) passam a ser escuros na tela inicial, em vidro e em 100% de opacidade, porque os tons claros não se liam sobre o fundo claro; na tela de descanso eles continuam claros, porque ela fica sobre vídeo escuro. E fica registrado em comentário que o tom "claro" (`BC_TONES`, em `weather.js`) não tem regra `.bc-tone-light` no CSS de propósito: as variáveis padrão do relógio já são o tom claro (dígitos brancos).
- **Pendência conhecida: as outras línguas estão incompletas.** Medido contra o pt-BR (1.011 chaves): faltam 178 no francês, 218 no polonês, 172 no turco e 332 no malaio; os textos sem tradução caem para o inglês. Traduzir todas é trabalho grande demais para um lote só, então fica registrado aqui e no `CONTRIBUTING.md`.

## 1.99.36 · 11/12/2026

- **Correções médias da revisão da 1.99.31 (lote JS).** A prateleira já não dispara dezenas de chamadas ao TMDB de uma vez: os títulos são decorados em lotes de 4 e a verificação de faixa etária (só LG) olha só os 8 mais populares, em lotes de 3 — antes eram 30 ao mesmo tempo — e um 429 do TMDB é lembrado por 5 minutos, para não insistir nem gastar a cota da chave. O token do Plex já não fica guardado: as listas com token não são cacheadas (são lidas de novo do banco local da TV), o `cachePut` tira qualquer token que chegue até ele, e as imagens com token não entram no banco de imagens nem no "primeira arte" do app. As chaves do instalador passam a ser lidas sem travar a abertura e uma chave só já não impede a leitura das outras duas. O cache agora leva em conta a região e o idioma (antes, trocar o idioma mantinha a lista antiga), e uma busca em andamento para a região ou o idioma antigo é descartada quando eles mudam. No Diagnóstico do Smart Hub, o nome do pacote é conferido antes de ir para o SQL, `'` vira `''`, e uma consulta com `"`, `$`, crase ou `\` é recusada em vez de ir para o shell; abrir um app no diagnóstico agora mostra "Voltar" quando a leitura falha, como a lista já fazia.

## 1.99.35 · 11/12/2026

- **Correções médias da revisão da 1.99.31 (primeiro lote).** O clima desiste em 15 segundos quando a rede não responde (antes a busca de cidade ficava em "Searching…" para sempre) e a busca avisa quando não há rede; o vidro desiste em 20 segundos quando uma imagem não assenta, e os dois downloads de imagem dele desistem em 10 segundos. A tela de descanso não quebra mais quando não há vídeo aéreo disponível. Em *Ajustes*, cada slider tem o seu próprio temporizador (ajustar um e logo outro já não cancelava o primeiro), os erros de tela aparecem com a mensagem em vez de quebrar, e os acessos a valores que podem não existir têm proteção. Na Busca, o temporizador de 6 segundos do Netflix é cancelado se a busca fechar ou outro título for escolhido. As chaves de API só trocam quando as duas conferem como válidas (antes, "sem resposta" passava). A atualização guarda a versão nova numa chave temporária antes de apagar a antiga, para não perder o retorno. E três erros de concordância em português foram corrigidos: "Ajustes da Samsung abertos", "Ajustes restaurados" e "Ajustes Avançados".

## 1.99.34 · 10/12/2026

- **Canal Teste só na Aurora.** O canal Teste apontava para a branch `teste`, que não existe neste laboratório — quem trocava para ele recebia 404. Agora os canais são definidos pelo repositório em `boot.js`: só a Aurora (`tolfo97/Aurora`, que tem a branch `teste`) oferece os dois canais; aqui no laboratório só o Estável (`main`) aparece em *Ajustes › Suporte › Atualização do launcher*, e uma tela que tinha o Teste guardado volta sozinha para o Estável (qualquer versão baixada do `teste` é descartada). O erro de 404 também não diz mais que o repositório é privado: um 404 não distingue branch inexistente de repositório privado, então a mensagem agora é só "a atualização não foi encontrada".

## 1.99.33 · 10/12/2026

- **Relógio com opacidade 100% agora é todo sólido.** Na 1.99.31 os dígitos e os textos ficaram sólidos, mas o cartão do clima, a borda, a sombra do texto, o mostrador analógico e a moldura ainda eram translúcidos; agora tudo fica opaco em 100%: o cartão ganha fundo e borda na cor cheia, o mostrador analógico e a moldura ganham o fundo do cartão, e a segunda linha do detalhe e a hora da atualização do cartão também ficam opacas. O texto secundário (data e clima) volta a ter um tom abaixo dos dígitos, como no vidro. Na tela de descanso, a cor automática continua branca por decisão: ler o brilho de um vídeo em movimento exigiria amostrar quadros, o que não é leve para a TV — a variante escura automática só vale na tela inicial.

## 1.99.32 · 10/12/2026

- **Correções de segurança e de travamento (revisão da 1.99.31).** A atualização agora valida o `version.json` antes de salvar ou rodar qualquer coisa (versão e caminhos de arquivos dentro de `launcher/`, sem `..`, caminho absoluto ou URL) e a verificação desiste em 20 segundos quando a rede não responde, avisando no modo manual. A prateleira (Top Shelf) também desiste em 8 segundos e volta a tentar na próxima vez, em vez de travar até reiniciar. As imagens guardadas liberam a memória ao serem descartadas e não são baixadas de novo quando já estão na tela. Em *Ajustes*, os valores que vêm de fora (nome da rede Wi-Fi, cidade, modelo da tela) agora são mostrados como texto, nunca como HTML.

## 1.99.31 · 10/12/2026

- **Relógio com opacidade 100% agora é cor sólida.** Antes, mesmo em 100% os números e os textos ainda eram um vidro levemente transparente; agora, em 100%, ficam na cor cheia, sem translucidez. Abaixo de 100% continua o efeito de vidro.

## 1.99.30 · 09/12/2026

- **Novo ícone e abertura animada.** A tela de início mostra o ícone novo subindo de um brilho suave, com um reflexo que passa uma vez e o nome embaixo. Usa só movimento e transparência (leve para a TV); com "reduzir movimento" ou uma abertura lenta aparece a imagem parada.

## 1.99.29 · 08/12/2026

- **Canais de atualização** em *Ajustes › Suporte › Atualização do launcher*: **Estável** (a branch `main`) e **Teste** (a branch `teste`), com um aviso antes de trocar. A versão baixada agora vale só para o repositório e o canal de onde veio, então trocar de canal, ou de repositório, nunca roda o código do outro. É o carregador (`boot.js`) que lê o canal: numa TV que ainda tem o carregador antigo a linha nem aparece.
- **O nome do app vem de um lugar só** (`config.xml`, que o `tools/make-build.py` copia para `js/build.js`). Um fork com outro nome mostra os dois créditos em *Sobre esta tela* e leva o apoio para o autor do original; com o nome de sempre, nada muda.
- **`tools/aurora/`**: o script e as peças que montam a Aurora, o repositório público das versões aprovadas, a partir deste (nome, versão 2.x.y, logo e abertura próprios, crédito ao Knikt). Veja `tools/aurora/README.md`.

## 1.99.28 · 05/12/2026

- **Cartão do clima** abaixo do relógio, na tela inicial (*Ajustes › Aparência › Relógio grande › Cartão do clima*) e na tela de descanso (*Protetor de Tela › Relógio › Cartão do clima*). **Por hora**: a cidade, o céu, a temperatura, a hora da última atualização e as próximas quatro horas com a chance de chuva, como o cartão do Bing. **Próximos dias**: a temperatura, o céu, a qualidade do ar (IQA) e os próximos cinco dias com máxima e mínima, como o widget da Motorola. O cartão usa a cor, a opacidade e o alinhamento do relógio, e a prévia dos Ajustes mostra como ele fica enquanto você passa pelas opções.
- **De onde vêm os dados.** Não achei uma API do clima do Bing que funcione sem conta e chave (a do Azure Maps pede uma chave da Azure); os dados são do Open-Meteo, que não pede nenhuma. É a mesma consulta de antes, que agora também traz as horas e os dias à frente (uma vez a cada meia hora). A qualidade do ar (também do Open-Meteo, com dados do CAMS) só é pedida enquanto algum cartão de **Próximos dias** estiver ligado.
- **O relógio com o cartão cabe na tela.** Na tela inicial, ele nunca passa do dock (à direita) nem do título do Top Shelf (à esquerda e no centro): se for alto demais para o espaço, é desenhado menor, a partir do canto onde está.

## 1.99.27 · 05/12/2026

- **Relógio grande com orientação e temas.** Em *Ajustes › Aparência › Relógio grande*: **Tema** (Vidro, Moldura, Sublinhado, Duas linhas, Contorno, Clássico, Pontos, Números, Romano, Liso) e, por baixo dele, cada peça separada: **Orientação** (horizontal, vertical ou diagonal, com os minutos deslocados para o lado), **Mostrador** do relógio analógico (marcas, pontos, números, algarismos romanos ou liso), **Fonte** (negrito, fina, contorno), **Detalhe** (sublinhado, duas linhas, moldura de vidro) e **Cor** (além de Automático, Claro e Escuro: ciano, verde, amarelo, laranja, rosa e violeta). Mexer em qualquer peça passa o tema para Personalizado. O cartão da esquerda mostra o relógio como ele vai ficar enquanto você passa pelas opções, sem aplicar nada antes do OK.
- **Relógio da tela de descanso personalizável**, com os mesmos itens, em *Ajustes › Protetor de Tela › Relógio*. Em Automático, o tamanho e o lado seguem o tipo do protetor: pequeno no canto sobre vídeos e imagens, grande no centro sobre preto. *Mover o Relógio* (telas OLED) continua valendo.
- **Correção: o relógio sumia sobre o TizenTube.** A cor Automática lia o fundo em degradê (o brilho colorido de apps sem imagem) sem contar a transparência e achava que ele era claro: com isso os dígitos ficavam escuros sobre um fundo quase preto. Agora a medida bate com o que aparece na tela.
- **Menos versões no GitHub.** O workflow só publica uma versão (*release*) quando se envia uma tag `v*`, quando é rodado à mão na `main` ou quando a mensagem do commit tem `[release]`. Os demais envios só rodam as verificações.
- Novo arquivo de fonte: *Inter Display Light* (19 KB, só letras e dígitos), usada nos dígitos finos.

## 1.99.26 · 04/12/2026

- **Limpeza do código, sem mudar o que a TV mostra.** No Smart Hub, a consulta ao banco da Samsung que lista os cartões de um app estava escrita duas vezes (Top Shelf e Diagnóstico), e a consulta que lista os apps também: agora cada uma existe uma vez só. O teste das capas maiores do Spotify passou a usar a mesma medição de imagens das demais. O relógio grande avisa o vidro por um único gancho (`onChange`), e o CSS do texto dele (data, clima e previsão) ficou agrupado.
- Saiu o que ninguém mais chamava: um caminho do `fitSmall` que media a imagem depois de carregada (a medição já é feita antes de mostrar, desde a 1.99.15), um marcador do editor de canais e 15 textos de tradução de telas que não existem mais.

## 1.99.25 · 03/12/2026

- **Relógio grande: a cor Automática acompanha a imagem.** O launcher mede o brilho da imagem atrás da hora, da data e do clima: sobre imagens claras o vidro escurece, sobre imagens escuras fica claro. Há uma margem entre os dois estados, para o relógio não ficar trocando de cor numa imagem no limite, e a troca é um fade curto. Se a imagem não puder ser lida (alguns servidores não deixam), vale o tema, como antes. *Ajustes › Aparência › Relógio grande › Cor* continua tendo Claro e Escuro para forçar.

## 1.99.24 · 02/12/2026

- **Menu do Relógio grande** em *Ajustes › Aparência › Relógio grande*: estilo (digital, hora sobre minutos ou analógico), tamanho (pequeno a extra grande), alinhamento (esquerda, centro, direita), opacidade, cor, e a data, o clima e a previsão do dia (máxima, mínima e chance de chuva, do Open-Meteo) como itens que se ligam e desligam.
- **Sem halo em volta dos dígitos**, que ficam mais claros no vidro. O relógio é redesenhado só uma vez por minuto, sem filtros nem blur: não pesa na TV.
- Com o relógio grande ligado, a hora e o clima da pílula de status somem, para não repetir. Ele também sai da frente na grade, em tela cheia e nos painéis (Central de Controle, Busca, Ajustes).

## 1.99.23 · 02/12/2026

- **Do original:** o vidro do dock mantém seus painéis durante a rotação do Top Shelf (`cce2464`).
- **Do original:** a cada início o launcher apaga as imagens que versões antigas deixaram em `/tmp`, e os painéis de vidro em blob são devolvidos (`9d91e5e`).

## 1.99.22 · 30/11/2026

- **Relógio grande com dígitos de vidro**: um degradê translúcido recortado nas letras.

## 1.99.21 · 30/11/2026

- **Relógio grande no estilo de vidro** da pílula de status.

## 1.99.20 · 30/11/2026

- **Relógio grande na Tela de Início**, com data e clima. Liga e desliga em Ajustes.

## 1.99.19 · 30/11/2026

- **Editor dos canais do YouTube** em *Ajustes › Aparência › Top Shelf › Canais do YouTube*: adicione e remova os canais cujos vídeos aparecem no Top Shelf do TizenTube.
- O workflow do Demo (GitHub Pages) só roda no repositório original.

## 1.99.18 · 30/11/2026

- **YouTube (TizenTube) com os seus canais.** O Top Shelf mostra os vídeos mais novos dos canais da lista, pela YouTube Data API, em vez dos vídeos em alta. Liga e desliga em *Ajustes › Aparência › Top Shelf › YouTube: Meus canais*. Precisa de uma chave do YouTube.

## 1.99.17 · 30/11/2026

- **Busca: endereço do título no JustWatch.** Passo de teste para abrir títulos direto na Netflix: o OK num título disponível lá mostra o endereço por alguns segundos.

## 1.99.16 · 30/11/2026

- **Busca com filmes e séries.** Os títulos do TMDB aparecem ao lado dos apps, e os que estão em alta quando a busca está vazia. O OK abre o app de streaming que tem o título na sua região.

## 1.99.15 · 30/11/2026

- **Imagens do Smart Hub medidas antes de aparecer**, para já entrarem encaixadas no primeiro quadro (sem piscar em tela cheia). Se o servidor recusar o tamanho maior, volta a imagem que o app publicou.

## 1.99.14 · 30/11/2026

- **Imagem pequena do Smart Hub nítida.** No Top Shelf ela aparece nas proporções dela sobre uma cópia desfocada, em vez de esticada.

## 1.99.13 · 30/11/2026

- **TMDB só com título exato.** Uma playlist ou um vídeo não ganha mais o fundo de um filme parecido.

## 1.99.12 · 30/11/2026

- **Capas maiores do Spotify.** Playlists e artistas usam a capa grande quando o servidor a entrega.

## 1.99.11 · 30/11/2026

- **Qualquer imagem do Smart Hub que traga o tamanho no endereço** (`w`, `width`, `h`, `height`) é pedida maior.

## 1.99.10 · 30/11/2026

- **HBO Max em 1080 px.** Os cartões chegavam a 250 px, e o launcher passa a pedir 1080 px à CDN deles.

## 1.99.9 · 30/11/2026

- **Diagnóstico do Smart Hub** em *Ajustes › Aparência › Top Shelf › Serviços Online*: mostra, app por app, o que ele publica na tela inicial da Samsung (títulos, imagens e links). Serve para achar por que uma imagem veio ruim ou um título não casou.

## 1.99.8 · 30/11/2026

- **Mais pistas para achar o título.** Para casar um bloco do Smart Hub com o TMDB, o launcher também tenta o subtítulo e o nome da série.

## 1.99.7 · 30/11/2026

- As linhas do Smart Hub guardadas em cache são descartadas (cache v10), para as correções aparecerem logo.

## 1.99.6 · 30/11/2026

- **Top Shelf com o Smart Hub**: os rótulos das seções passam a seguir o idioma da interface, e os blocos de streaming usam o fundo e o logotipo do TMDB.

## 1.99.5 · 30/11/2026

- A TV listava o Workspace duas vezes: agora é um bloco só.

## 1.99.4 · 30/11/2026

- **Setup:** a busca de arquivos não interrompe mais a verificação do PC quando encontra arquivos do OneDrive que só existem na nuvem.

## 1.99.3 · 30/11/2026

- CI com botão de execução manual. Versão feita só para disparar a primeira compilação.

## 1.99.2 · 30/11/2026

- **APL Launcher Setup em português do Brasil**, que é o padrão (`--lang en|fr|pt` troca): a interface e as 471 mensagens dos scripts. O launcher também passa a abrir em português.

## 1.99.1 · 29/11/2026

- **Compilação do fork.** A atualização automática do launcher e o Setup passam a ler deste repositório (`tolfo97/APL-Launcher`), e não do original.
- **CI do fork:** cada push na `main` publica a release da versão que está em `launcher/config.xml` (Setup e pacotes `.wgt`), e o Setup instala sempre a mais recente.

## 1.99.0 · 29/11/2026

Primeira versão do fork, sobre a 1.3.11 do original. A numeração 1.99.x fica sempre acima da dele (1.3.x), para a atualização automática do original nunca trocar esta compilação. Reúne o que foi feito desde 28/11:

- **Português do Brasil.** Tradução completa: 46 textos que faltavam, "Ajustes" no lugar de "Configurações", "Padrão" nos modos de imagem, "Início" no botão Home do controle e "Loja" no bloco da loja. O ícone de brilho não encolhe mais.
- **Tema claro legível**: menu de contexto, alertas e seletores. O tema Automático (escuro ao pôr do sol, claro ao nascer) segue a cidade escolhida no clima.
- **Tamanho do Texto** (Normal, Grande, Maior) em *Ajustes › Aparência*.
- **Logotipo Grande** com bordas recortadas limpas e variante para o tema claro. Os fundos vêm só do catálogo, o que corrige arquivos de fundo ausentes.
- **Arte nova** para Ajustes, App Store (Aplicativos) e Workspace.
- **Chaves de API na própria TV**: lista de serviços (TMDB, YouTube, Fanart.tv), digitar a chave e QR code para a página oficial. Aceita chaves soltas ou com aspas tipográficas, uma a uma ou todas juntas. A chave é testada antes de ser guardada, e as que vieram do instalador aparecem separadas.
- **Brasil**: todos os fusos horários, HBO Max como provedor, Brasileirão e Libertadores.
