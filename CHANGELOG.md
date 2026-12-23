# Changelog

O que muda no site a cada versão. A numeração segue o [SemVer](https://semver.org/lang/pt-BR/) adaptado a um site:
patch (0.2.1) = correções; minor (0.3.0) = projeto novo ou funcionalidade grande; major = mudança que quebra algo
(URLs, dados salvos no navegador). A série 0.x é o site em desenvolvimento, ainda não divulgado; a 1.0.0 será o lançamento.

## 0.12.0 — 2026-12-23

### Novo

- **d&d.exe**: caixa **Em combate** na ficha, que abre e fecha (fica fechada até a luta começar). Mostra o que o
  personagem pode fazer em cada parte do turno: **Ação** (Atacar com cada arma, já contando o Ataque Extra, as ações
  comuns e as magias de ação), **Ação Bônus**, **Reação** (com o momento em que cada uma pode ser usada, incluindo o
  Ataque de Oportunidade) e **Movimento** (metros restantes e Correr). Tudo com ⓘ para ler a regra.
- **d&d.exe**: controle do turno: marque o que já gastou (Ação, Ação Bônus, Reação), ande de 1,5 em 1,5 m e comece um
  novo turno com um clique. Opções que gastam recurso (Fúria, Pontos de Foco, Canalizar Divindade…) mostram quantos usos
  restam e gastam direto dali.

### Corrigido

- **d&d.exe**: o descanso curto agora devolve o Surto de Ação e, a partir do 5º nível, a Inspiração de Bardo.

## 0.11.0 — 2026-12-23

### Novo

- **coreano.exe**: página nova para aprender o alfabeto coreano (hangul), no mesmo jeito do kana.exe. A Jornada tem 29
  níveis com estrelas: vogais, consoantes, sílabas, vogais compostas, letra final (batchim) e palavras e expressões do dia
  a dia, com o significado e o "lê-se" quando a fala muda a escrita. No Modo livre, ⏱ contra o tempo e ∞ sem fim, com
  recordes; nas perguntas de leitura dá para digitar a resposta.
- **coreano.exe**: tabela de letras com o som de cada uma e um montador de blocos: escolha a inicial, a vogal e a final
  e veja a sílaba, a romanização e como o Unicode a calcula. Também lê palavras inteiras com a pronúncia.

## 0.10.1 — 2026-12-23

### Corrigido

- **d&d.exe**: magias que vêm de características de classe e subclasse, invocações, espécies (linhagens de elfo, gnomo e
  tiferino, Aasimar) e talentos (Telepático, Telecinético, Tocado por Fadas, Tocado pelas Sombras) agora aparecem na
  etapa Magias e na ficha, sem contar no limite de magias preparadas.
- **d&d.exe**: Tocado por Fadas, Tocado pelas Sombras e Conjurador Ritualista deixam escolher a magia de 1º círculo
  certa (da escola indicada ou de ritual).
- **d&d.exe**: quando o livro manda escolher instrumentos musicais ou kits de jogos sem listar os tipos (Bardo, Artista,
  Músico, Guarda, Nobre, Soldado, Monge), agora você digita cada um; os de várias origens ficam num quadro só, e o
  aviso de pendência some quando estão preenchidos.

### Novo

- **d&d.exe**: quarto método de atributos, "Manual", para digitar os valores livremente (começa com os do método
  anterior).

## 0.10.0 — 2026-12-10

### Novo

- **xadrez.exe**: página nova para aprender xadrez, no mesmo jeito do kana.exe e do teclado.exe. A Jornada tem 29 níveis
  com estrelas: o tabuleiro e o nome das casas, como cada peça anda, as regras (xeque, roque, en passant, promoção), a
  notação, mates em 1 e em 2 e táticas (garfo, cravada, espeto e ataque descoberto). Mates e táticas são posições
  compostas à mão, conferidas pelo motor. No Modo livre, ⏱ contra o tempo e ∞ sem fim, com recordes.
- **xadrez.exe**: partida no tabuleiro contra alguém do seu lado ou contra o computador, em três níveis (iniciante, fácil
  e médio), escolhendo a cor das suas peças. O placar de cada nível e a partida em andamento ficam salvos no navegador.
- **xadrez.exe**: a lista de lances mostra a peça e o nome dela, e dá para jogar digitando o lance na notação (aceita
  "Ce4" no lugar de "Cxe4").

## 0.9.0 — 2026-12-09

### Novo

- **d&d.exe**: a ficha de jogo ganhou uma janela só dela. Ao chegar na Ficha, o livro e o criador são minimizados na
  barra de tarefas; o botão "✎ Editar personagem" volta ao criador.
- **d&d.exe**: 6 estilos medievais para a ficha, escolhidos no seletor "Estilo": Pergaminho iluminado, Tomo de couro,
  Brasão e estandarte, Quadro da taverna, Grimório arcano (escuro) e Vitral da catedral. A escolha fica salva no
  navegador.

### Mudou

- **d&d.exe**: a janela de informações (ⓘ) abre colada no botão clicado, sempre por cima das outras janelas, também no
  celular e no tablet. Aberta pela ficha, ela usa o mesmo estilo da ficha.

### Corrigido

- **d&d.exe**: o livro não carregava quando a página era aberta pelo endereço de rede (sem HTTPS), como num tablet na
  mesma rede.
- No celular, um botão que abre outra janela não a deixa mais por baixo da janela onde ele está.

## 0.8.0 — 2026-12-08

### Novo

- **bola.exe**: três classes novas, cada uma com dois ataques especiais.
  - Monge: soca quando as bolas se chocam, persegue o alvo e guarda ki a cada quique na parede (o próximo soco fica
    mais forte). Especiais: rajada de golpes ou passo do vento (mais rápido e os projéteis atravessam).
  - Ladino: adagas de alcance curto que causam mais dano pelas costas. Especiais: passo das sombras (surge atrás do
    alvo e golpeia) ou lâmina envenenada. A cura do sacerdote tira o veneno.
  - Bruxo: rajada mística que empurra o alvo. Especiais: maldição (o alvo leva mais dano e o escudo do mago não segura)
    ou familiar, um bichinho que persegue e morde.
- **bola.exe**: modo escolha. Um botão troca a janela de apostas por uma mini janela onde você escolhe os dois
  lutadores; essa luta é só para assistir, sem aposta.

### Mudou

- **bola.exe**: as vantagens viraram um torneio: cada classe castiga 3 e apanha de 3 (a legenda mostra a lista). O dano
  extra da vantagem caiu e alguns números das classes antigas foram ajustados.
- **bola.exe**: apostar em quem tem vantagem e acertar paga a aposta + 60% (os outros continuam + 75%). Cada botão de
  aposta mostra quanto paga.

## 0.7.0 — 2026-12-06

### Novo

- **bola.exe**: duas bolas lutam sozinhas numa arena e você aposta em quem vence.
  - Quatro classes: guerreiro (espada girando em volta da bola), mago (magia que persegue o alvo), arqueiro (flechas em
    linha reta) e sacerdote (feixe de luz). Cada uma tem dois ataques especiais, sorteados quando o anel de carga enche:
    investida ou rebater, esfera arcana ou escudo, chuva de flechas ou tiro rápido, raio sagrado ou cura.
  - Ciclo de vantagens: guerreiro › arqueiro › mago › sacerdote › guerreiro. Quem tem vantagem vence mais, mas não
    sempre.
  - Quique estilo Pong: no centro da parede a bola reflete certinho; perto das pontas, o ângulo abre. Depois de 15 s a
    arena encolhe (morte súbita).
  - Apostas: acertou, recebe a aposta + 75%; errou, perde tudo; empate devolve. Moedas salvas no navegador e, se zerar,
    empréstimo de 100 pago com 10% de cada prêmio.
  - Velocidade 2×, contagem antes da luta e coroa no vencedor.

## 0.6.0 — 2026-12-06

### Novo

- **teclado.exe**: aprenda a tocar teclado num piano virtual, com o mouse, o dedo (vários ao mesmo tempo no tablet) ou o
  teclado do computador. O som é sintetizado na hora, sem arquivos de áudio.
  - Modo livre para tocar à vontade: piano, órgão ou synth, troca de oitava, volume, pedal e o nome do acorde que você
    está tocando aparecendo ao vivo.
  - Jornada com estrelas e progresso salvo no navegador, em 8 grupos: teclas brancas, teclas pretas, escalas com
    dedilhado, acordes (maiores, menores, com sétima e invertidos), leitura na pauta (claves de sol e de fá), acordes na
    pauta, treino de ouvido e músicas de domínio público no modo "siga as teclas" — as últimas com acordes na mão
    esquerda, terminando na Ode à Alegria completa.
  - Contra o tempo e Sem fim, com recordes para cada combinação de assuntos.
  - Janela acordes.txt: tabela de consulta que toca e mostra cada acorde.

## 0.5.0 — 2026-12-01

### Novo

- **d&d.exe — ficha de jogo**: a última etapa deixa de ser a ficha para imprimir e vira o painel da mesa, salvo no
  navegador a cada clique:
  - Vida: dano (os PV temporários absorvem antes), cura, PV temporários, dados de vida e testes contra a morte, com morte
    instantânea por dano maciço.
  - Espaços de magia por círculo (o Pacto do Bruxo à parte) e o botão 🪄 nas magias, que conjura e já marca o menor
    espaço livre (e a concentração, se a magia pedir).
  - Recursos da classe (Fúrias, Canalizar Divindade, Pontos de Foco, Inspiração de Bardo, Mãos Consagradas…), cada um
    voltando no descanso certo.
  - Descanso curto e descanso longo pelas regras de 2024.
  - Estado: Inspiração Heroica, concentração (com a CD do teste ao levar dano), exaustão com as penalidades e as
    condições.
  - Inventário com quantidades, itens novos do catálogo ou com texto livre, vestir armadura e escudo (a CA acompanha),
    moedas PC/PP/PE/PO/PL e notas da sessão.
  - Referência rápida: CA, iniciativa, deslocamento e demais números numa linha, atributos, perícias, ataques e magias,
    características e talentos com o ⓘ.
- d&d.exe: exportar e importar o personagem em JSON ficam no resumo e levam junto o estado do jogo.

### Removido

- d&d.exe: a impressão da ficha.

## 0.4.1 — 2026-12-01

### Corrigido

- d&d.exe: a área da etapa e o resumo não mudam mais de largura ao trocar de classe.
- d&d.exe: a escolha de opção de um traço de espécie (como a Ancestralidade Gigante do Golias) fica na linha de baixo do
  nome do traço.
- d&d.exe, kana.exe e libras.exe: o espaço da barra de rolagem fica reservado, então o conteúdo não se desloca quando ela
  aparece.

## 0.4.0 — 2026-12-01

### Novo

- **d&d.exe — Guia do Mestre**: além do Livro do Jogador, o seu PDF do Guia do Mestre (2014) pode ser carregado junto.
  Ele acrescenta duas subclasses (Clérigo: Domínio da Morte; Paladino: Quebrador de Juramento) e 15 dádivas épicas novas,
  adaptadas às regras de 2024: subclasse a partir do 3º nível (o nível original aparece ao lado), e nas dádivas que
  existem nos dois livros vale a versão de 2024. As opções do Guia aparecem com a etiqueta 📕 Guia do Mestre.

## 0.3.0 — 2026-11-22

### Novo

- **kana.exe — modo ✍ Desenho**: aparece a leitura e você escreve o kana com caneta (ou dedo); o jogo confere forma,
  posição, direção e ordem dos traços, com o kana de referência ao lado e a animação da ordem dos traços. Fácil confere
  traço a traço (com dica após 3 erros); difícil confere o kana inteiro no fim. Funciona com os combinados (きゃ) e com
  dakuten. Ordem dos traços do [KanjiVG](https://kanjivg.tagaini.net/) (CC BY-SA 3.0).
- **kana.exe**: grupo "Liberados na jornada" no modo livre, para treinar só os kana que você já abriu no mapa.
- **kana.exe**: clicar num kana das tabelas abre a ordem dos traços numa janela.
- **kana.exe**: recordes numa tabela, com o recorde do desenho por dificuldade.

### Corrigido

- kana.exe e libras.exe: durante a partida as janelas das tabelas continuam podendo ser arrastadas e minimizadas.
- libras.exe: a janela alfabeto.txt ganhou o botão de minimizar.

## 0.2.0 — 2026-11-20

### Novo

- **d&d.exe**: criador de personagem de D&D 2024 que lê o seu PDF do Livro do Jogador direto no navegador (nada é enviado
  nem guardado no repositório). Classe, origem, atributos, níveis 1–20, magias, equipamento, detalhes e ficha para imprimir;
  vários personagens salvos no navegador, com exportar e importar em JSON.
- Páginas podem fixar um idioma (`data-lang` no `i18n.js`); o d&d.exe fica só em português, como o livro.

## 0.1.0 — 2026-11-20

### Novo

- Página inicial como um desktop Win98/vaporwave, com janelas, ícones, barra de tarefas e um carro 3D na estrada.
- Céu que acompanha a hora do dia (sol, lua e faróis) e troca suave entre páginas.
- **kana.exe**: jogo para aprender hiragana e katakana, com tabelas.
- **libras.exe**: jogo de Libras com os sinais do VLibras.
- Tradução por JSON (português e inglês).
