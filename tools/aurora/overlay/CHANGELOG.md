# Novidades da Aurora

Só as versões que foram **aprovadas e publicadas**, da mais nova para a mais antiga. O que ainda está em teste ou em ideia fica no [catálogo](CATALOG.md). O histórico do APL Launcher original (1.3.x e anteriores) está em [CHANGELOG.upstream.md](CHANGELOG.upstream.md). Os caminhos de menu usam os nomes da interface em português.

## 2.2.0 · em teste

Reconcilia a Aurora com o laboratório até a 1.99.66 (a 2.1.0 parou na 1.99.53):

- **Aurora Setup.** Instalador com nome e ícone Arcos e os campos guiados de todas as chaves de API, com links oficiais e botões de teste onde é possível; as chaves ficam no computador/TV de quem instala, nunca no pacote. O Trakt aceita aplicativos novos sem Client Secret (PKCE).
- **Identidade no pacote.** O aplicativo instalado já se chama Aurora, com o ícone Arcos e a abertura com os arcos se formando, sem barra; reinstalar por cima mantém Ajustes, canais, perfis e chaves.
- **Protetor de tela e dock.** O Aéreo nunca fica só no relógio quando há imagem confirmada, e o tipo do protetor vira uma lista limpa (Aéreo, Aleatório, Fotos). Os atalhos dos serviços de API saem da linha do dock, com nome e cor próprios; sites como apps ganham o favicon do site.
- **Chaves conferidas.** As chaves de API são limpas e validadas ao salvar e ao carregar, na TV e no Setup, sem mostrar a chave; formato errado é avisado antes de abrir o QR.
- **Último canal e APL TV.** Cartão do último canal no Top Shelf com imagem do programa e selo do canal, ajuste *Ao ligar* (Aurora ou APL TV) e o botão Home dentro do APL TV volta primeiro à página inicial dele.
- **TV enxuta, personalização na TV.** O que é de uma vez só (chaves, rede, diagnósticos, botões do controle) fica no Aurora Setup, com linhas de leitura na TV apontando para ele; a personalização do dia a dia (papel de parede, cidade do clima, região, canais do YouTube, temas do Aéreo, álbum, ajustes finos e perfis) continua editável na TV, em *Ajustes*.
- **Pacote único.** Um só pacote de configuração (código/QR) leva os Ajustes entre TV, Setup do computador e Setup do celular, com resumo do que muda e confirmação na TV antes de aplicar; os ícones personalizados dos apps viajam no pacote. Chaves só vão na variante com aviso explícito, e tokens de conta nunca viajam.

## 2.1.0 · em teste

- **Identidade Arcos.** Ícone novo de três arcos de luz e abertura com os arcos se formando, sem barra. Traz também tudo do laboratório até a 1.99.56: correções do original 1.3.12/1.3.13 (relay do Aerial), Aurora Setup com todas as chaves de API e Trakt sem Client Secret.

## 2.0.0 · primeira versão da Aurora

A Aurora nasce do APL Launcher 1.3.11, de Knikt (Gero Corp.), com tudo o que o fork de testes de tolfo97 acrescentou até a 1.99.29, reunido numa versão só, e com identidade própria: nome, número de versão, logo e animação de abertura novos. O crédito ao original está no README, na licença e em *Ajustes › Suporte › Sobre esta tela*.

- **Identidade.** Nome **Aurora**; versões **2.x.y**; um "A" feito de faixas de aurora na logo e na abertura, que sobe em menos de um segundo e fica parada quando o *Reduzir Movimento* está ligado. O pacote tem o mesmo identificador do APL Launcher: instalar a Aurora o substitui.
- **Canais de atualização.** *Ajustes › Suporte › Atualização do launcher* mostra o canal (**Estável** ou **Teste**) e troca de um para o outro: o Estável recebe só as versões aprovadas; o Teste, as novidades ainda em experiência. Uma versão baixada vale só para o repositório e o canal de onde veio, então trocar de canal nunca roda o código do outro.
- **Apoio ao autor original.** Em *Ajustes › Suporte*, o apoio aponta para o Knikt, e o lembrete de apoio na inicialização vem desligado.
- **Português do Brasil** por padrão; "Ajustes" no lugar de "Configurações".
- **Top Shelf com o Smart Hub da Samsung**: "Continuar assistindo" e destaques de apps (HBO Max, Disney+, Spotify), com imagens melhores e o Diagnóstico do Smart Hub.
- **Busca** com filmes e séries do TMDB; **YouTube (TizenTube)** com os vídeos dos seus canais e editor de canais.
- **Relógio grande** com orientação (horizontal, vertical, diagonal), dez temas, fonte, detalhe, tamanho, alinhamento, opacidade, cores e cor Automática que acompanha a imagem; **tela de descanso** com o mesmo relógio, personalizável.
- **Cartão do clima** abaixo do relógio, **por hora** (com a chance de chuva) ou **próximos dias** (com a qualidade do ar), com dados do Open-Meteo.
- **Chaves de API digitadas na TV**, com QR code; **Aparência** (tema claro, tema automático pela cidade, tamanho do texto, logotipo grande); **Brasil** (fusos horários, HBO Max, Brasileirão e Libertadores).
