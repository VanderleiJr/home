# home

Minha página inicial e vitrine de pequenos projetos de aprendizado, feitos só com **HTML, CSS e JavaScript puro**, sem frameworks, bibliotecas ou etapa de build.

🌐 https://vanderleijr.github.io/home/ · [English](https://vanderleijr.github.io/home/?lang=en)

## Para quem quer aprender

O código é aberto e foi escrito para ser lido: cada projeto traz comentários explicando o _porquê_ das técnicas usadas. Abra a pasta do projeto em [`site/projects/`](site/projects/) ou use "Exibir código-fonte" no navegador.

## Projetos

- [🎴 kana.exe](https://vanderleijr.github.io/home/projects/kana/): flashcards de hiragana e katakana: jornada por níveis com estrelas (salva no `localStorage`), desafio contra o tempo, modo infinito e modo desenho para tablet/caneta, que confere forma, direção e ordem dos traços ([código](site/projects/kana/)).
- [🤟 libras.exe](https://vanderleijr.github.io/home/projects/libras/): flashcards do alfabeto manual e dos números da Libras, feitos por um personagem 3D (WebGL puro, feminino ou masculino) com mão articulada; sinais e movimentos medidos das animações do [VLibras](https://www.vlibras.gov.br/): jornada por níveis, contra o tempo e infinito ([código](site/projects/libras/)).
- [🎹 teclado.exe](https://vanderleijr.github.io/home/projects/teclado/): aprenda a tocar teclado num piano virtual (toque, mouse ou teclado do computador) com som sintetizado na hora pela Web Audio API, sem arquivos de áudio: modo livre com timbres, pedal e o acorde reconhecido ao vivo; jornada por teclas brancas e pretas, escalas com dedilhado, acordes, leitura na pauta (SVG próprio), treino de ouvido e músicas de domínio público no modo "siga as teclas"; contra o tempo e sem fim ([código](site/projects/teclado/)).
- [⚔ bola.exe](https://vanderleijr.github.io/home/projects/bola/): duas bolas lutam sozinhas numa arena (guerreiro com espada giratória, mago com magia teleguiada, arqueiro com flechas, sacerdote com feixes de luz e cura, monge que soca no choque e junta ki nos quiques, ladino com adagas pelas costas e veneno, bruxo com rajada que empurra, maldição e familiar) e você aposta em quem vence (ou escolhe a luta só para assistir); quique estilo Pong, ataques especiais, vantagens entre classes, arena que encolhe na morte súbita e carteira salva no navegador, com empréstimo ([código](site/projects/bola/)).
- [한 coreano.exe](https://vanderleijr.github.io/home/projects/coreano/): aprenda o hangul, o alfabeto coreano: tabela das letras com o som no começo e no final da sílaba, montador de blocos (inicial + vogal + final, com o desenho das posições e a conta do Unicode que acha o bloco) e um leitor que mostra pronúncia e romanização; jornada por níveis com estrelas (vogais, consoantes, sílabas, letras compostas, batchim e palavras com as regras de som), contra o tempo e infinito, com perguntas de ler, achar o hangul, desmontar e montar o bloco ([código](site/projects/coreano/)).
- [♞ xadrez.exe](https://vanderleijr.github.io/home/projects/xadrez/): aprenda xadrez num tabuleiro de verdade (clique, arraste ou use o teclado), com peças desenhadas à mão em SVG e todas as regras (roque, en passant, promoção, xeque-mate, afogado e empates) num módulo próprio testado por perft; jornada por níveis com estrelas (nomes das casas, como cada peça anda colecionando estrelas, capturas, xeque, roque, en passant, promoção leitura da notação, mates em 1 e em 2 e as táticas garfo, cravada, espeto e ataque descoberto, com o computador respondendo), contra o tempo e sem fim; um motor de xadrez próprio (alfa-beta) confere os exercícios; partida contra alguém do seu lado ou contra o computador (três níveis fracos de propósito, com o motor pensando num Web Worker e placar salvo), com a notação algébrica no idioma da página ([código](site/projects/xadrez/)).

## Estrutura

```
site/                     ← única pasta publicada
├── index.html            página inicial
├── assets/               base compartilhada (scene.*, i18n.js, win98.css, desktop.js) + CSS/JS da página inicial
├── i18n/                 textos de cada idioma (pt-BR.json, en.json…) e languages.json
└── projects/<projeto>/   cada projeto: HTML + CSS + JS
tools/vlibras/            gerador dos sinais do libras.exe (fora do site)
tools/kanjivg/            gerador dos traços do kana.exe (fora do site)
tools/dnd/                diagnóstico e conferência do extrator do d&d.exe (fora do site)
tools/teclado/            testes da teoria musical e das lições do teclado.exe (fora do site)
tools/bola/               simulação de lutas e testes das apostas do bola.exe (fora do site)
tools/xadrez/             testes das regras e das lições do xadrez.exe (fora do site)
tools/coreano/            testes do hangul, das palavras e das lições do coreano.exe (fora do site)
```

## d&d.exe

Criador de personagem de D&D 2024 que lê o **seu** PDF do Livro do Jogador direto no navegador: nenhum conteúdo dos livros fica no repositório nem é enviado a lugar nenhum. `pdf.js` é um leitor de PDF próprio (sem bibliotecas), `extract.js` reúne ferramentas genéricas de extração e cada livro suportado é uma fonte em `sources/` (reconhecida pelo SHA-256 do arquivo). Além do Livro do Jogador (2024), aceita o Guia do Mestre (2014) como livro extra: as subclasses vilanescas e as dádivas épicas entram como opções a mais, adaptadas à regra de 2024 (subclasse a partir do 3º nível; em item repetido vale a edição mais nova). Os dados extraídos ficam guardados só no navegador (IndexedDB, `store.js`), com botão para esquecê-los. `rules.js` faz só a matemática das regras (modificadores, PV, CA, magias) sobre esses dados. O assistente (`wizard.js`) leva da classe ao equipamento, níveis 1–20, com um resumo que mostra PV, CA e o que falta escolher, e termina na ficha de jogo: o painel da mesa, com PV, dados de vida, testes contra a morte, espaços de magia, recursos da classe, descansos, uma caixa "Em combate" (o que dá para fazer com a Ação, a Ação Bônus e a Reação, com o gatilho de cada reação, o recurso que gasta e o controle do turno e do movimento), condições, exaustão, concentração, inventário, moedas e notas. A ficha abre numa janela própria (o livro e o criador se minimizam), com 6 estilos medievais à escolha (`sheet-themes.css`, só CSS), e os textos ⓘ aparecem junto do botão clicado. Vários personagens ficam salvos no navegador e podem ser exportados e importados em JSON (só escolhas e o estado do jogo, nunca texto do livro). A página é só em português, como o livro. Com o PDF em `tools/dnd/livros/` (ignorado pelo git), `npm run dnd:check` confere a extração e testa as regras (e também o Guia do Mestre, se ele estiver lá).

## Traduções

As páginas existem uma vez só; os textos ficam em [`site/i18n/`](site/i18n/). Para um idioma novo, copie `en.json`, traduza os valores (as chaves ficam iguais) e acrescente o idioma em `languages.json`. O d&d.exe fica de fora: é travado em português (`data-lang` no `i18n.js`).

## Desenvolvimento

Requer Node.js apenas para as ferramentas de qualidade:

```sh
npm install
npm run lint     # valida o HTML (html-validate)
npm run format   # formata com Prettier
npm run vlibras  # regera os sinais do libras.exe a partir do VLibras (precisa do comando xz)
npm run kanjivg  # regera os traços do kana.exe a partir do KanjiVG
npm run kana:check  # testa o reconhecedor de escrita do kana.exe
npm run teclado:check  # testa a teoria musical e as lições do teclado.exe
npm run bola:check     # simula lutas (balanceamento) e testa as apostas do bola.exe
npm run coreano:check  # testa montar/desmontar as 11.172 sílabas, a romanização, as palavras e as lições do coreano.exe
npm run xadrez:check   # testa as regras (perft, FEN, notação, finais), o motor, o banco de mates e táticas e as lições do xadrez.exe
```

O céu segue a hora local (sol de dia; lua, céu escuro e faróis à noite); para ver outro horário, use `?hora=21:30` na URL.

Os sinais do libras.exe vêm do dicionário público do [VLibras](https://www.vlibras.gov.br/) (suíte do Governo Federal, software livre sob LGPL-3.0): `tools/vlibras/` lê os pacotes do Unity, calcula a posição dos ossos e reescreve a tabela de `signs.js`.

Os traços do kana.exe (forma e ordem de escrita) vêm do [KanjiVG](https://kanjivg.tagaini.net/), de Ulrich Apel (CC BY-SA 3.0): `tools/kanjivg/` baixa os SVGs e reescreve `strokes.js`; `draw.js` compara cada traço desenhado com o esperado (posição, forma, direção e ordem, calibrando pelo jeito da mão).

O deploy no GitHub Pages roda via GitHub Actions a cada push na `main`. Cada página nova nasce numa branch `feature/<slug>` (features novas de uma página existente: `feature/<slug>NNN`, como `feature/kana001`) e só é mesclada na `main` quando está pronta.
