# Arte brasileira — origem dos logotipos

Tiles de catálogo 500×300 refeitos a partir dos logotipos originais das marcas
(uso pessoal do Gustavo na própria TV; aprovado visualmente em 2026-12-22):

- Globoplay: Wikimedia Commons, `Globoplay2020_red.svg` (Grupo Globo, marca registrada).
- RecordPlus: Wikimedia Commons, `Recordplus.svg` (Grupo Record, marca registrada);
  texto escuro recolocado em branco para o tile escuro, como na variante oficial escura.
- +SBT: Wikimedia Commons, `+SBT 2024.svg` (SBT, marca registrada);
  texto #282828 recolocado em branco, como na variante oficial sobre fundo escuro.
- Bandplay: ícone oficial do app (loja de apps), símbolo B/play + wordmark.
- Mercado Play: arte oficial de divulgação do app nas TVs Samsung (amarelo + aperto de mãos).

Cuidado: são marcas registradas de terceiros. Para uso pessoal, identificar o app
instalado é o uso nominativo esperado; antes de distribuir o Aurora publicamente
em escala, revisar — o caminho seguro é manter wordmarks próprios ou pedir autorização.

Conferência contra fonte oficial vigente em 2026-12-22 (antes da aprovação):
Globoplay — ícone oficial na App Store/Google Play (variante empilhada branca
sobre vermelho) e identidade atualizada em jun/2025 com logotipo totalmente
vermelho; nosso tile usa a variante horizontal vermelha sobre preto.
RecordPlus — ícone oficial na App Store/Google Play (símbolo play rosa);
nosso tile junta o símbolo ao wordmark branco da variante escura.
+SBT — ícone oficial no Google Play (arco em degradê + "+sbt" branco).
Bandplay — ícone oficial no Google Play (símbolo B/play azul/verde sobre
azul-marinho #070d31); fundo do tile corrigido de cinza para esse azul-marinho.
Mercado Play — ícone oficial na loja Samsung TV (aperto de mãos + "mercado
play" azul-marinho sobre amarelo); nosso tile omite só o selo "GRATUITO".

Fontes do gerador: Bandplay e Mercado Play usam SVG com o tile oficial
embutido (knockout do fundo em tools/art/apps.json), para rodar
tools/art/make-art.mjs não reverter aos wordmarks antigos.
