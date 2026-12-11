/*
  xadrez.exe: aprender xadrez.

  As regras ficam todas no chess.js e as lições no lessons.js (os dois
  não sabem nada de tela); aqui só desenhamos e transformamos cliques,
  arrastos e teclas em lances. Um tabuleiro só serve a tudo: no menu
  ele é a partida livre (dois jogadores no mesmo aparelho); numa lição,
  mostra a pergunta da vez.
*/

// Atalho para os textos: t("check") lê "xadrez.check" do site/i18n/<idioma>.json.
const t = (key, vars) => i18n.t(`xadrez.${key}`, vars);
const $ = (selector) => document.querySelector(selector);

// ---------- Progresso e preferências (localStorage) ----------

/*
  Um objeto só, salvo como JSON. try/catch: em aba anônima ou com o
  armazenamento cheio, o localStorage pode falhar — a página segue
  funcionando, só não lembra de nada.
  A partida livre é salva como lances "de-para" (e2e4, e7e8q): o
  formato não depende do idioma, ao contrário da notação com letras.
*/
const STORE_KEY = "xadrez:progress";
let store = {
  journey: {}, // id do nível → estrelas (0 a 3)
  best: {}, // assuntos do modo livre ("board+pieces") → { timed, streak }
  game: [], // lances da partida livre, em "de-para"
  // Adversário da partida: "human" (alguém do lado) ou o nível do computador.
  vs: { opponent: "human", color: "w" },
  score: {}, // nível do computador → { win, draw, loss }
  settings: { flipped: false },
};

try {
  const saved = JSON.parse(localStorage.getItem(STORE_KEY));
  if (saved)
    store = {
      ...store,
      ...saved,
      vs: { ...store.vs, ...saved.vs },
      settings: { ...store.settings, ...saved.settings },
    };
} catch {
  // Sem armazenamento: vale só até fechar a página.
}

function save() {
  try {
    localStorage.setItem(STORE_KEY, JSON.stringify(store));
  } catch {
    // Idem.
  }
}

const { squareName, colorOf, typeOf } = Chess;
const { LEVELS, uciOf } = Lessons;

const fromUci = (pos, text) => Chess.moves(pos).find((m) => uciOf(m) === text);

// Nome falado de uma peça ("cavalo branco"): chaves pieces.wN etc.
const pieceName = (p) => t(`pieces.${colorOf(p)}${typeOf(p)}`);
// Só o tipo, sem a cor ("cavalo"): chaves names.N etc.
const typeName = (p) => t(`names.${typeOf(p)}`);

// Fora das perguntas (lição, resultado), as peças do exemplo ficam paradas.
const inGame = () => screen === "game";

// ---------- O tabuleiro (componente reutilizável) ----------

/*
  createBoard monta as 64 casas dentro de `el` e devolve funções para
  mostrar uma posição. Quem usa decide o que fazer com a resposta:
    onMove(move)  → um lance legal foi escolhido (clique, arrasto, teclado)
    onPick(sq)    → no modo "pick", uma casa foi clicada
  Cada set() diz o que vale naquela hora: canMove(pos, from) decide
  se a peça de uma casa pode ser pega; stars, hint e coords são marcas.
*/
function createBoard(el, promoEl, { onMove, onPick }) {
  const squares = [];
  let pos = null;
  let flipped = false;
  let selected = -1;
  let targets = [];
  let view = {};
  let focusSq = 12; // e2: onde o foco do teclado começa

  for (let i = 0; i < 64; i++) {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "square";
    squares.push(button);
  }

  /*
    A ordem dos botões no HTML é a ordem visual (de cima para baixo),
    então virar o tabuleiro = reordenar. Cada botão lembra a sua casa
    em data-sq; a cor (clara/escura) depende só da casa.
  */
  function layout() {
    const order = [];
    for (let row = 0; row < 8; row++)
      for (let col = 0; col < 8; col++)
        order.push(flipped ? row * 8 + (7 - col) : (7 - row) * 8 + col);
    el.replaceChildren(
      ...order.map((sq, i) => {
        const button = squares[sq];
        button.dataset.sq = sq;
        button.classList.toggle(
          "is-dark",
          (Chess.fileOf(sq) + Chess.rankOf(sq)) % 2 === 0,
        );
        button.dataset.col = i % 8;
        button.dataset.row = Math.floor(i / 8);
        return button;
      }),
    );
    draw();
  }

  const isMark = (move, sq) => !!move && (move.from === sq || move.to === sq);

  function draw() {
    if (!pos) return;
    const targetSet = new Set(targets.map((m) => m.to));
    const stars = new Set(view.stars);
    el.classList.toggle("no-coords", view.coords === false);
    squares.forEach((button, sq) => {
      const p = pos.board[sq];
      const col = Number(button.dataset.col);
      const row = Number(button.dataset.row);
      // Coordenadas só na borda: números à esquerda, letras embaixo.
      let html = p ? Pieces.svg(p) : "";
      if (stars.has(sq))
        html += `<span class="star" aria-hidden="true">★</span>`;
      if (col === 0)
        html += `<span class="coord coord-rank">${Chess.rankOf(sq) + 1}</span>`;
      if (row === 7)
        html += `<span class="coord coord-file">${Chess.FILES[Chess.fileOf(sq)]}</span>`;
      button.innerHTML = html;
      button.classList.toggle("has-piece", !!p);
      button.classList.toggle("is-selected", sq === selected);
      button.classList.toggle("is-target", targetSet.has(sq));
      button.classList.toggle("is-last", isMark(view.last, sq));
      button.classList.toggle("is-hint", isMark(view.hint, sq));
      button.classList.toggle("is-check", sq === view.check);
      button.setAttribute(
        "aria-label",
        squareName(sq) +
          (p ? `, ${pieceName(p)}` : "") +
          (stars.has(sq) ? `, ${t("starLabel")}` : ""),
      );
      // "Tabindex móvel": só uma casa entra no Tab; as setas andam entre elas.
      button.tabIndex = sq === focusSq ? 0 : -1;
    });
  }

  function select(sq) {
    selected = sq;
    targets = sq < 0 ? [] : Chess.moves(pos).filter((m) => m.from === sq);
    draw();
  }

  const pickable = (sq) =>
    !view.pick &&
    !!pos.board[sq] &&
    colorOf(pos.board[sq]) === pos.turn &&
    view.canMove(pos, sq);

  /*
    Tenta ir da casa escolhida para `to`. Promoção: há quatro lances
    com o mesmo de-para (D, T, B, C), então perguntamos qual.
  */
  function tryMove(to) {
    const options = targets.filter((m) => m.to === to);
    if (!options.length) return false;
    if (options.length === 1) {
      select(-1);
      onMove(options[0]);
    } else askPromotion(options);
    return true;
  }

  function askPromotion(options) {
    promoEl.replaceChildren(
      ...options.map((m) => {
        const button = document.createElement("button");
        button.type = "button";
        button.className = "btn";
        button.innerHTML = Pieces.svg(m.promotion);
        button.setAttribute("aria-label", pieceName(m.promotion));
        button.addEventListener("click", () => {
          promoEl.hidden = true;
          select(-1);
          onMove(m);
        });
        return button;
      }),
    );
    promoEl.hidden = false;
    promoEl.querySelector("button").focus();
  }

  promoEl.addEventListener("keydown", (event) => {
    if (event.key !== "Escape") return;
    event.stopPropagation();
    promoEl.hidden = true;
    select(-1);
    squares[focusSq].focus();
  });

  // Clique (ou Enter/Espaço, que viram clique num <button>).
  function activate(sq) {
    if (view.pick) return onPick(sq);
    if (selected >= 0 && tryMove(sq)) return;
    select(sq !== selected && pickable(sq) ? sq : -1);
  }

  /*
    Arrastar com Pointer Events: mouse, caneta e dedo pelo mesmo código.
    No pointerdown a peça é escolhida; só depois de mexer uns pixels
    vira arrasto (senão é um clique comum). A "peça na mão" é uma cópia
    com position: fixed que segue o ponteiro; ao soltar, a casa sob o
    ponteiro é calculada pelo retângulo do tabuleiro.
  */
  let drag = null;

  function squareAt(x, y) {
    const r = el.getBoundingClientRect();
    const col = Math.floor(((x - r.left) / r.width) * 8);
    const row = Math.floor(((y - r.top) / r.height) * 8);
    if (col < 0 || col > 7 || row < 0 || row > 7) return -1;
    return flipped ? row * 8 + (7 - col) : (7 - row) * 8 + col;
  }

  el.addEventListener("pointerdown", (event) => {
    const button = event.target.closest(".square");
    if (!button || event.button !== 0 || !promoEl.hidden) return;
    const sq = Number(button.dataset.sq);
    focusSq = sq;
    if (!pickable(sq)) return; // o "click" cuida de destinos e casas vazias
    event.preventDefault();
    drag = {
      sq,
      x: event.clientX,
      y: event.clientY,
      ghost: null,
      id: event.pointerId,
    };
    el.setPointerCapture(event.pointerId);
  });

  el.addEventListener("pointermove", (event) => {
    if (!drag || event.pointerId !== drag.id) return;
    if (!drag.ghost) {
      if (Math.hypot(event.clientX - drag.x, event.clientY - drag.y) < 5)
        return;
      if (selected !== drag.sq) select(drag.sq);
      const size = squares[drag.sq].offsetWidth;
      drag.ghost = document.createElement("div");
      drag.ghost.className = "drag-ghost";
      drag.ghost.style.width = drag.ghost.style.height = `${size}px`;
      drag.ghost.innerHTML = Pieces.svg(pos.board[drag.sq]);
      document.body.append(drag.ghost);
      squares[drag.sq].classList.add("is-dragging");
    }
    drag.ghost.style.left = `${event.clientX}px`;
    drag.ghost.style.top = `${event.clientY}px`;
  });

  function endDrag(event, cancel) {
    if (!drag || event.pointerId !== drag.id) return;
    const { sq, ghost } = drag;
    drag = null;
    if (!ghost) {
      activate(sq); // não arrastou: foi um clique
      return;
    }
    ghost.remove();
    squares[sq].classList.remove("is-dragging");
    const to = cancel ? -1 : squareAt(event.clientX, event.clientY);
    // Soltou fora ou na própria casa: a peça continua escolhida.
    if (to < 0 || to === sq || !tryMove(to)) draw();
  }

  el.addEventListener("pointerup", (event) => endDrag(event, false));
  el.addEventListener("pointercancel", (event) => endDrag(event, true));

  // O pointerdown já tratou as peças pegáveis; o click fica com o resto.
  el.addEventListener("click", (event) => {
    const button = event.target.closest(".square");
    if (!button) return;
    const sq = Number(button.dataset.sq);
    // event.detail === 0: veio do teclado (Enter/Espaço), sem ponteiro.
    if (event.detail === 0 || !pickable(sq)) activate(sq);
  });

  // A casa que recebeu o foco (Tab, clique) vira o ponto de partida das setas.
  el.addEventListener("focusin", (event) => {
    const button = event.target.closest(".square");
    if (button) focusSq = Number(button.dataset.sq);
  });

  // Setas: andam entre as casas na direção em que o tabuleiro aparece.
  el.addEventListener("keydown", (event) => {
    const arrows = {
      ArrowUp: [0, 1],
      ArrowDown: [0, -1],
      ArrowLeft: [-1, 0],
      ArrowRight: [1, 0],
    };
    if (event.key === "Escape" && selected >= 0) {
      event.stopPropagation(); // o Esc só solta a peça, não sai da lição
      return select(-1);
    }
    if (!arrows[event.key]) return;
    event.preventDefault();
    let [df, dr] = arrows[event.key];
    if (flipped) [df, dr] = [-df, -dr];
    const f = Chess.fileOf(focusSq) + df;
    const r = Chess.rankOf(focusSq) + dr;
    if (f < 0 || f > 7 || r < 0 || r > 7) return;
    focusSq = r * 8 + f;
    draw();
    squares[focusSq].focus();
  });

  return {
    /*
      Mostra uma posição. Opções: last (último lance, destacado), hint
      (lance-resposta, em verde), stars (casas com ★), coords (false
      esconde as coordenadas), pick (cliques escolhem casas, não peças)
      e canMove (quem pode ser pego).
    */
    set(newPos, options = {}) {
      pos = newPos;
      // Sem canMove, nenhuma peça pode ser pega (exemplos, respostas).
      view = {
        canMove: () => false,
        ...options,
        check: Chess.inCheck(pos)
          ? pos.board.indexOf(pos.turn === "w" ? "K" : "k")
          : -1,
      };
      promoEl.hidden = true;
      selected = -1;
      targets = [];
      draw();
    },
    // Pisca uma casa: "is-hit" (acerto) ou "is-miss" (erro).
    flash(sq, cls) {
      const button = squares[sq];
      button.classList.remove("is-hit", "is-miss");
      void button.offsetWidth; // reinicia a animação se a classe já estava lá
      button.classList.add(cls);
      setTimeout(() => button.classList.remove(cls), 700);
    },
    flip(value = !flipped) {
      flipped = value;
      layout();
    },
    get flipped() {
      return flipped;
    },
  };
}

const board = createBoard($(".board"), $(".promo"), {
  // Na lição e no resultado, o tabuleiro é da pergunta; no menu, da partida.
  onMove: (move) => {
    if (screen === "game") onLessonMove(move);
    else if (screen === "menu") playFree(move);
  },
  onPick: (sq) => screen === "game" && onLessonPick(sq),
});

// ---------- A partida livre ----------

const statusEl = $(".board-status");
const moveListEl = $(".move-list");

/*
  O estado da partida é só a lista de lances; as posições saem de
  jogá-los a partir do início. Desfazer = tirar o último da lista.
*/
let history = []; // [{ pos (antes do lance), move, san }]
let current = Chess.parseFEN(Chess.START);

const gameStatus = (pos) =>
  Chess.status(
    pos,
    history.map((h) => Chess.keyOf(h.pos)),
  );

const OVER = ["checkmate", "stalemate", "fifty", "insufficient", "repetition"];

// ---------- O computador como adversário ----------

/*
  Os níveis: quantos lances o motor olha à frente (depth) e quanto
  pior que o melhor um lance pode ser para entrar no sorteio (noise,
  em centésimos de peão). Fraco de propósito: o iniciante entrega
  peças, o médio já pune descuidos.
*/
const LEVELS_AI = {
  1: { depth: 1, noise: 200 },
  2: { depth: 2, noise: 80 },
  3: { depth: 3, noise: 25 },
};

const vsComputer = () => store.vs.opponent !== "human";
const computerTurn = () =>
  vsComputer() &&
  current.turn !== store.vs.color &&
  !OVER.includes(gameStatus(current));

/*
  O Worker pensa fora da tela. Sem Worker (arquivo aberto direto do
  disco, por exemplo), o motor roda aqui mesmo — a página só congela
  um pouco enquanto ele pensa.
*/
let worker = null;
try {
  worker = new Worker("engine-worker.js");
} catch {
  worker = null;
}

// Cada pedido tem um número: resposta de um pedido velho (desfeito, nova partida) é ignorada.
let thinkId = 0;
let thinking = false;

function think() {
  if (!computerTurn()) return;
  const id = ++thinkId;
  const fen = Chess.toFEN(current);
  const { depth, noise } = LEVELS_AI[store.vs.opponent];
  thinking = true;
  renderFree();
  const started = performance.now();
  const reply = ({ from, to, promotion }) => {
    if (id !== thinkId || Chess.toFEN(current) !== fen) return;
    // Uma pausa mínima: resposta instantânea parece que nem pensou.
    const wait = Math.max(0, 450 - (performance.now() - started));
    setTimeout(() => {
      if (id !== thinkId) return;
      thinking = false;
      const move = Chess.moves(current).find(
        (m) => m.from === from && m.to === to && m.promotion === promotion,
      );
      if (move) playFree(move);
      else renderFree();
    }, wait);
  };
  if (worker) {
    worker.onmessage = ({ data }) => data.id === id && reply(data);
    worker.postMessage({ id, fen, depth, noise });
  } else {
    setTimeout(() => {
      const best = Engine.bestMove(current, { depth, noise });
      reply(best ? best.move : {});
    }, 50);
  }
}

function stopThinking() {
  thinkId++;
  thinking = false;
}

// Joga um lance na partida (de quem for a vez) e chama o computador, se for o caso.
function playFree(move) {
  history.push({
    pos: current,
    move,
    san: Chess.san(current, move, t("letters")),
  });
  current = Chess.play(current, move);
  store.game = history.map((h) => uciOf(h.move));
  recordResult();
  save();
  renderFree();
  think();
}

/*
  Placar contra o computador, por nível. A partida conta uma vez só:
  store.counted guarda quantos lances ela tinha quando foi contada.
*/
function recordResult() {
  const state = gameStatus(current);
  if (!vsComputer() || !OVER.includes(state)) return;
  if (store.counted === history.length) return;
  store.counted = history.length;
  const level = store.vs.opponent;
  const score = (store.score[level] ??= { win: 0, draw: 0, loss: 0 });
  if (state !== "checkmate") score.draw++;
  else if (current.turn === store.vs.color) score.loss++;
  else score.win++;
  renderMatch();
}

function renderFree() {
  const last = history.at(-1);
  // Só desenha se o tabuleiro for da partida (numa lição, ele é da pergunta).
  if (screen !== "menu") return;
  board.set(current, {
    last: last?.move,
    // Contra o computador, só as suas peças, e só enquanto ele não pensa.
    canMove: (pos) =>
      !OVER.includes(gameStatus(pos)) &&
      !thinking &&
      (!vsComputer() || pos.turn === store.vs.color),
  });

  // Status: de quem é a vez, xeque, ou como a partida terminou.
  const side = t(current.turn === "w" ? "white" : "black");
  const winner = t(current.turn === "w" ? "black" : "white");
  const state = gameStatus(current);
  // Contra o computador, o mate diz quem ganhou: você ou ele.
  const mine = vsComputer() && current.turn !== store.vs.color;
  statusEl.textContent = thinking
    ? t("thinking")
    : state === "checkmate"
      ? vsComputer()
        ? t(mine ? "youWin" : "youLose")
        : t("checkmate", { winner })
      : state && state !== "check"
        ? t(`draw.${state}`)
        : t(state === "check" ? "turnCheck" : "turn", { side });

  // Lances em pares: um <li> por lance completo (brancas + pretas).
  const items = [];
  history.forEach((h, i) => {
    if (h.pos.turn === "w" || i === 0) items.push([]);
    const pair = items.at(-1);
    // Partida começando nas pretas: a casa das brancas fica com "…".
    if (h.pos.turn === "b" && !pair.length) pair.push(null);
    pair.push(h);
  });
  moveListEl.replaceChildren(
    ...items.map((pair, i) => {
      const li = document.createElement("li");
      pair.forEach((h, j) => {
        const span = document.createElement("span");
        span.className = "move";
        /*
          Cada lance: o desenho da peça que andou, a notação e o nome
          da peça por extenso (o peão não tem letra na notação, então
          "e4" sozinho não diz quem andou).
        */
        if (h) {
          span.innerHTML = Pieces.svg(h.move.piece);
          const san = document.createElement("b");
          san.textContent = h.san;
          const name = document.createElement("small");
          // No roque andam rei e torre: o nome do lance diz mais que o da peça.
          name.textContent = "kq".includes(h.move.flag || "-")
            ? t("kinds.castle")
            : typeName(h.move.piece);
          span.append(san, name);
        } else span.textContent = "…";
        span.classList.toggle(
          "is-current",
          i === items.length - 1 && j === pair.length - 1,
        );
        li.append(span);
      });
      return li;
    }),
  );
  moveListEl.scrollTop = moveListEl.scrollHeight;

  // Capturadas: as peças tiradas do tabuleiro, de cada cor.
  const all = { w: [], b: [] };
  for (const h of history)
    if (h.move.captured) all[colorOf(h.move.captured)].push(h.move.captured);
  for (const color of ["w", "b"])
    $(`.captured-${color}`).innerHTML = all[color]
      .map((p) => Pieces.svg(p))
      .join("");
}

/*
  Jogar digitando: primeiro a leitura exata do parseSAN (chess.js), com
  as letras do idioma. Se não bater, uma leitura tolerante: sem "x",
  "+", "#" e "=" dos dois lados, "Ce4" e "xCe4" viram o mesmo que
  "Cxe4". Só vale se sobrar UM lance com esse sentido — na dúvida, nada
  é jogado. A lista mostra sempre a forma certa, e quem errou aprende.
*/
const loose = (text) => text.replace(/[x+#=!?\s]/g, "").replace(/0/g, "O");

function readTyped(pos, text) {
  const letters = t("letters");
  const exact = Chess.parseSAN(pos, text, letters);
  if (exact) return exact;
  // Primeira letra maiúscula também vale ("cf3" → "Cf3"), para quem digita sem Shift.
  const wanted = [loose(text), loose(text[0].toUpperCase() + text.slice(1))];
  const found = Chess.moves(pos).filter((m) =>
    wanted.includes(loose(Chess.san(pos, m, letters))),
  );
  // Peão e peça com a mesma leitura ("bc3": peão b ou bispo?): prefere a forma exata digitada.
  const exactCase = found.filter(
    (m) => loose(Chess.san(pos, m, letters)) === wanted[0],
  );
  if (exactCase.length === 1) return exactCase[0];
  return found.length === 1 ? found[0] : null;
}

$(".san-form").addEventListener("submit", (event) => {
  event.preventDefault();
  const input = $(".san-input");
  const text = input.value.trim();
  if (!text) return;
  // Contra o computador, só na sua vez (e não enquanto ele pensa).
  const myTurn =
    !thinking && (!vsComputer() || current.turn === store.vs.color);
  const move =
    myTurn && !OVER.includes(gameStatus(current)) && readTyped(current, text);
  const message = $(".san-message");
  if (!move) {
    message.textContent = t("sanInvalid", { text });
    input.select();
    return;
  }
  message.textContent = "";
  input.value = "";
  playFree(move);
});

/*
  Nova partida com o adversário e a cor escolhidos no menu. Contra o
  computador, o tabuleiro vira para o seu lado; se ele joga de
  brancas, já começa pensando.
*/
function newGame() {
  stopThinking();
  const form = $(".match");
  const opponent = form.elements.opponent.value;
  let color = form.elements.color.value;
  if (color === "random") color = Math.random() < 0.5 ? "w" : "b";
  store.vs = { opponent, color };
  history = [];
  current = Chess.parseFEN(Chess.START);
  store.game = [];
  store.counted = null;
  if (opponent !== "human") {
    store.settings.flipped = color === "b";
    board.flip(store.settings.flipped);
  }
  save();
  renderMatch();
  renderFree();
  think();
}

$("[data-action=new]").addEventListener("click", newGame);
$(".match").addEventListener("submit", (event) => {
  event.preventDefault();
  newGame();
  $(".win-board").scrollIntoView({ block: "nearest", behavior: "smooth" });
});

/*
  Desfazer: contra o computador, volta até ser a sua vez de novo (o
  lance dele e o seu); se ele está pensando, só o seu.
*/
$("[data-action=undo]").addEventListener("click", () => {
  stopThinking();
  do {
    const last = history.pop();
    if (!last) break;
    current = last.pos;
  } while (vsComputer() && current.turn !== store.vs.color);
  store.game = history.map((h) => uciOf(h.move));
  store.counted = null;
  save();
  renderFree();
});

// O quadro "Partida" do menu: as escolhas atuais e o placar do nível.
function renderMatch() {
  const form = $(".match");
  form.elements.opponent.value = store.vs.opponent;
  const level = form.elements.opponent.value;
  const score = store.score[level];
  $(".match-score").textContent =
    level === "human"
      ? t("matchHuman")
      : t("matchScore", score ?? { win: 0, draw: 0, loss: 0 });
}

$(".match").elements.opponent.addEventListener("change", () => {
  const level = $(".match").elements.opponent.value;
  const score = store.score[level];
  $(".match-score").textContent =
    level === "human"
      ? t("matchHuman")
      : t("matchScore", score ?? { win: 0, draw: 0, loss: 0 });
});

$("[data-action=flip]").addEventListener("click", () => {
  board.flip();
  store.settings.flipped = board.flipped;
  save();
});

// ---------- Telas do jogo ----------

const screens = {
  menu: $(".screen-menu"),
  intro: $(".screen-intro"),
  game: $(".screen-game"),
  end: $(".screen-end"),
};
let screen = "menu";

/*
  Troca de tela. No menu o tabuleiro volta a ser a partida livre (com
  os botões e a lista de lances); nas lições, ele é da pergunta.
*/
function show(name) {
  screen = name;
  for (const [key, el] of Object.entries(screens)) el.hidden = key !== name;
  const lesson = name !== "menu";
  document.documentElement.classList.toggle("is-lesson", lesson);
  document.documentElement.classList.toggle("is-playing", name === "game");
  $(".win-moves").hidden = lesson;
  demoId++; // qualquer troca de tela interrompe a demonstração
  if (!lesson) {
    board.flip(store.settings.flipped);
    renderFree();
  }
}

const starsOf = (index) => store.journey[LEVELS[index].id] ?? 0;
// Um nível abre quando o anterior tem pelo menos 1 estrela.
const isUnlocked = (index) => index === 0 || starsOf(index - 1) > 0;
const starText = (stars) => "★".repeat(stars) + "☆".repeat(3 - stars);
const levelName = (level) =>
  level.review ? t("review") : t(`levels.${level.id}`);
const levelTitle = (index) =>
  `${t("level")} ${index + 1} · ${levelName(LEVELS[index])}`;

// O primeiro nível ainda sem estrela (ou o último, se todos têm).
function currentLevel() {
  const index = LEVELS.findIndex((_, i) => !starsOf(i));
  return index === -1 ? LEVELS.length - 1 : index;
}

let session = null;

// Abre a lição do nível: dica e um exemplo no tabuleiro, antes das perguntas.
function openLevel(index) {
  const level = LEVELS[index];
  session = { index, level };
  $(".intro-title").textContent = levelTitle(index);
  $(".tip").innerHTML = t(`tips.${level.id}`);
  show("intro");
  session.example = Lessons.makeQuestion(level);
  showQuestion(session.example);
  $(".win-game").scrollIntoView({ block: "nearest", behavior: "smooth" });
}

/*
  Demonstração: a solução do exemplo é jogada sozinha, um lance a cada
  0,8 s. setTimeout em sequência; "demoId" cancela uma demonstração
  antiga (botão apertado de novo, ou troca de tela).
*/
let demoId = 0;
function demo() {
  const id = ++demoId;
  const q = session.example;
  showQuestion(q);
  if (q.kind === "square") {
    const flashIt = (n) => {
      if (id !== demoId || !n) return;
      board.flash(q.target, "is-hit");
      setTimeout(() => flashIt(n - 1), 800);
    };
    return flashIt(3);
  }
  // Mates e táticas: a linha inteira (com as respostas do computador).
  q.solution ??= Lessons.puzzleLine(q);
  let state = q.kind === "reach" ? Lessons.reachStart(q) : null;
  let pos = Chess.parseFEN(q.fen);
  q.solution.forEach((uci, i) =>
    setTimeout(
      () => {
        if (id !== demoId) return;
        if (state) {
          const move = Lessons.reachMoves(state.pos, state.from).find(
            (m) => uciOf(m) === uci,
          );
          state = Lessons.reachStep(state, move);
          board.set(state.pos, {
            last: move,
            stars: state.stars,
          });
        } else {
          const move = fromUci(pos, uci);
          pos = Chess.play(pos, move);
          board.set(pos, { last: move });
        }
      },
      800 * (i + 1),
    ),
  );
}

// ---------- As perguntas ----------

const TIMED_MS = 60_000;
const PENALTY_MS = 3_000;

function begin(mode = "journey", groups = []) {
  const { index, level } = session ?? {};
  session = {
    mode,
    groups,
    index,
    level,
    asked: 0,
    hits: 0,
    total: 0,
    score: 0,
    streak: 0,
    maxStreak: 0,
    missed: new Set(),
    seen: new Set(), // posições já perguntadas nesta sessão
    question: null,
    locked: false,
    misses: 0, // erros já cobrados (Contra o tempo: cada um custa 3 s)
    endsAt: performance.now() + TIMED_MS,
  };
  $(".game-level").textContent =
    mode === "journey"
      ? levelTitle(index)
      : `${t(mode)} · ${groups.map((g) => t(`groups.${g}`)).join(", ")}`;
  $(".hud-mode-label").textContent = t(
    { journey: "question", timed: "time", endless: "streak" }[mode],
  );
  $(".timebar").hidden = mode !== "timed";
  show("game");
  ask();
  if (mode === "timed") requestAnimationFrame(tick);
}

/*
  O relógio usa requestAnimationFrame (roda a cada quadro de tela) e
  compara com performance.now(): a conta é pela hora real, então o
  tempo não "atrasa" se o navegador pular quadros.
*/
function tick(now) {
  if (screen !== "game" || session.mode !== "timed") return;
  const left = Math.max(0, session.endsAt - now);
  $(".progress").value = Math.ceil(left / 1000);
  $(".timebar-fill").style.transform = `scaleX(${left / TIMED_MS})`;
  if (left === 0) finish();
  else requestAnimationFrame(tick);
}

// Um nível liberado ao acaso, entre os dos assuntos marcados.
function freeLevel() {
  const options = LEVELS.filter(
    (level, i) => session.groups.includes(level.group) && isUnlocked(i),
  );
  return options[Math.floor(Math.random() * options.length)];
}

// Lances escritos sempre com as letras do idioma da página.
const sanOf = (pos, uci) => Chess.san(pos, fromUci(pos, uci), t("letters"));

/*
  Mostra uma pergunta no tabuleiro e no quadro do pedido. Só a peça
  certa pode ser pega: nas estrelas, a peça da pergunta; nos outros,
  qualquer peça branca (o chess.js só deixa lances legais).
*/
function showQuestion(q) {
  const pos = Chess.parseFEN(q.fen);
  board.flip(!!q.flip);
  let text = t(`prompt.${q.kind}`);
  let note = t(`note.${q.kind}`);
  let big = false;
  if (q.kind === "square") {
    board.set(pos, { pick: true, coords: q.coords });
    text = squareName(q.target);
    big = true;
  } else if (q.kind === "reach") {
    session.reach = Lessons.reachStart(q);
    board.set(pos, {
      stars: q.stars,
      canMove: (_, from) => inGame() && from === session.reach.from,
    });
    note = t("note.reach", { n: q.limit });
  } else if (q.kind === "mate" || q.kind === "tactic") {
    // Exercício em passos: guardamos a posição da vez e o passo.
    session.puzzle = { pos, step: 0 };
    board.set(pos, { canMove: inGame });
    // Na revisão o tema não aparece: descobrir qual é faz parte do exercício.
    const hide = session.level?.review && session.mode === "journey";
    text = hide
      ? t("prompt.tactic")
      : t(q.kind === "mate" ? `prompt.mate${q.n}` : `prompt.${q.motif}`);
    note = t(q.kind === "mate" ? `note.mate${q.n}` : "note.tactic");
  } else {
    board.set(pos, { last: q.last, canMove: inGame });
    if (q.kind === "escape") text = t(`prompt.escape.${q.way}`);
    if (q.kind === "castle") text = t(`prompt.castle.${q.side}`);
    if (q.kind === "promote")
      text = t("prompt.promote", { piece: typeName(q.promo) });
    if (q.kind === "read") {
      text = sanOf(pos, q.answers[0]);
      big = true;
    }
  }
  $(".prompt-text").textContent = text;
  $(".prompt-text").classList.toggle("is-big", big);
  $(".prompt-note").textContent = note;
}

function ask() {
  const level = session.mode === "journey" ? session.level : freeLevel();
  // Sorteia de novo (até 10 vezes) se a posição já apareceu nesta sessão.
  let q = Lessons.makeQuestion(level);
  for (let i = 0; i < 10 && session.seen.has(q.fen + q.target); i++)
    q = Lessons.makeQuestion(level);
  session.seen.add(q.fen + q.target);
  session.question = q;
  session.locked = false;
  $(".feedback").textContent = "";
  $(".feedback").className = "feedback";
  showQuestion(q);
  updateHud();
}

// Combo: a cada 5 acertos seguidos, os pontos valem mais (até ×5).
const combo = () => 1 + Math.min(4, Math.floor(session.streak / 5));

function updateHud() {
  $(".score").value = session.score;
  $(".combo").value = `×${combo()}`;
  if (session.mode === "journey") {
    $(".progress").value = `${session.asked + 1}/${session.level.size}`;
  } else if (session.mode === "endless") {
    $(".progress").value = session.streak;
  }
}

// O que entra em "Para revisar" quando uma pergunta é errada.
function missLabel(q) {
  if (q.kind === "square") return squareName(q.target);
  if (q.kind === "read") return sanOf(Chess.parseFEN(q.fen), q.answers[0]);
  if (q.kind === "reach") return typeName(q.piece);
  if (q.kind === "mate") return t(`kinds.mate${q.n}`);
  if (q.kind === "tactic") return t(`kinds.${q.motif}`);
  return t(`kinds.${q.kind}`);
}

/*
  Fim de uma pergunta: conta os pontos, mostra o resultado e passa à
  próxima. No erro, a espera é maior, para dar tempo de ver a resposta
  certa (destacada em verde no tabuleiro).
*/
function answer(ok) {
  const q = session.question;
  session.locked = true;
  session.total++;
  if (ok) {
    session.hits++;
    session.streak++;
    session.maxStreak = Math.max(session.maxStreak, session.streak);
    session.score += 10 * combo();
  } else {
    session.streak = 0;
    session.missed.add(missLabel(q));
  }
  const feedback = $(".feedback");
  feedback.textContent = ok ? t("hit") : t("miss");
  feedback.className = `feedback ${ok ? "is-hit" : "is-miss"}`;
  updateHud();
  // Só avança se ainda for a mesma sessão (o jogador pode ter saído e voltado).
  const mine = session;
  setTimeout(() => session === mine && next(), ok ? 700 : 1800);
}

/*
  Mates e táticas: cada lance do jogador é conferido pelo lessons.js
  (que pergunta ao motor). Certo e ainda não acabou: o computador
  responde depois de uma pausa, para dar tempo de ver o lance.
*/
function onPuzzleMove(q, move) {
  const { pos, step } = session.puzzle;
  const good = Lessons.goodMoves(q, pos, step);
  const ok = good.some((m) => uciOf(m) === uciOf(move));
  if (!ok) {
    board.set(pos, { hint: good[0] });
    board.flash(move.to, "is-miss");
    return answer(false);
  }
  const after = Chess.play(pos, move);
  board.set(after, { last: move });
  board.flash(move.to, "is-hit");
  if (step + 1 >= Lessons.stepsOf(q)) return answer(true);
  session.locked = true;
  setTimeout(() => {
    if (screen !== "game" || session.question !== q) return;
    const reply = Lessons.replyTo(q, after);
    const next = Chess.play(after, reply);
    session.puzzle = { pos: next, step: step + 1 };
    session.locked = false;
    board.set(next, { last: reply, canMove: inGame });
    $(".prompt-note").textContent = t(
      q.kind === "mate" ? "note.mateNow" : "note.tacticNow",
    );
  }, 700);
}

// Resposta de um lance (ou um passo das estrelas).
function onLessonMove(move) {
  const q = session.question;
  if (session.locked) return;
  if (q.kind === "mate" || q.kind === "tactic") return onPuzzleMove(q, move);
  if (q.kind === "reach") {
    const state = Lessons.reachStep(session.reach, move);
    session.reach = state;
    board.set(state.pos, {
      last: move,
      stars: state.stars,
      canMove: (_, from) => inGame() && from === state.from,
    });
    if (!state.stars.length) {
      board.flash(move.to, "is-hit");
      return answer(true);
    }
    $(".prompt-note").textContent = t("note.reachLeft", {
      n: q.limit - state.moves,
    });
    if (state.moves >= q.limit) {
      // Acabaram os lances: mostra o caminho mais curto do começo.
      board.set(Chess.parseFEN(q.fen), { stars: q.stars });
      demoPath(q);
      answer(false);
    }
    return;
  }
  const ok = Lessons.judge(q, uciOf(move));
  const pos = Chess.parseFEN(q.fen);
  if (ok) {
    board.set(Chess.play(pos, move), { last: move });
    board.flash(move.to, "is-hit");
  } else {
    // Errou: volta a posição e mostra o lance certo em verde.
    const right = fromUci(pos, q.answers[0]);
    board.set(pos, { last: q.last, hint: right });
    board.flash(move.to, "is-miss");
  }
  answer(ok);
}

// Mostra a solução das estrelas, um lance por vez, depois de um erro.
function demoPath(q) {
  let state = Lessons.reachStart(q);
  q.solution.forEach((uci, i) =>
    setTimeout(
      () => {
        if (screen !== "game" || session.question !== q) return;
        const move = Lessons.reachMoves(state.pos, state.from).find(
          (m) => uciOf(m) === uci,
        );
        state = Lessons.reachStep(state, move);
        board.set(state.pos, { hint: move, stars: state.stars });
      },
      (1600 / (q.solution.length + 1)) * (i + 1),
    ),
  );
}

// Resposta das perguntas de casa: o clique numa casa.
function onLessonPick(sq) {
  const q = session.question;
  if (session.locked || q.kind !== "square") return;
  const ok = sq === q.target;
  board.flash(sq, ok ? "is-hit" : "is-miss");
  if (!ok) board.flash(q.target, "is-hit");
  answer(ok);
}

function next() {
  if (screen !== "game") return;
  session.asked++;
  const misses = session.total - session.hits;
  if (session.mode === "timed" && misses > session.misses) {
    session.endsAt -= PENALTY_MS * (misses - session.misses);
  }
  session.misses = misses;
  if (session.mode === "endless" && misses) finish();
  else if (session.mode === "journey" && session.asked >= session.level.size)
    finish();
  else ask();
}

function showResults() {
  $("[data-result='score']").textContent = session.score;
  $("[data-result='hits']").textContent = `${session.hits} / ${session.total}`;
  $("[data-result='streak']").textContent = session.maxStreak;
  $(".missed").textContent = session.missed.size
    ? [...session.missed].join(" · ")
    : t("noneMissed");
  show("end");
}

function finish() {
  if (session.mode !== "journey") return finishFree();
  const { index, hits, total, level } = session;
  const stars = Lessons.rate(hits, total);
  const wasLocked = index + 1 < LEVELS.length && !isUnlocked(index + 1);
  // Guarda só a melhor nota: jogar de novo nunca piora o progresso.
  store.journey[level.id] = Math.max(starsOf(index), stars);
  save();

  let note = "";
  if (stars && index + 1 === LEVELS.length) note = t("journeyDone");
  else if (stars && wasLocked) note = t("unlocked");
  $(".end-title").textContent = stars ? t("levelDone") : t("levelFail");
  $(".end-stars").hidden = false;
  $(".end-stars").textContent = starText(stars);
  $(".end-stars").ariaLabel = `${stars} ${t("starsOf")}`;
  $(".end-note").textContent = note;
  $(".end-note").hidden = !note;
  $("[data-action='next-level']").hidden = !(
    stars && index + 1 < LEVELS.length
  );
  showResults();
  renderJourney();
}

/*
  Fim de um modo livre: sem estrelas — vale o recorde. Contra o tempo
  guarda os pontos; Sem fim, a maior sequência.
*/
function finishFree() {
  const { mode, groups } = session;
  const key = recordKey(groups);
  const best = store.best[key] ?? {};
  const value = mode === "timed" ? session.score : session.maxStreak;
  const field = mode === "timed" ? "timed" : "streak";
  const record = value > 0 && value > (best[field] ?? 0);
  if (record) {
    store.best[key] = { ...best, [field]: value };
    save();
  }
  $(".end-title").textContent = t(mode === "timed" ? "timeUp" : "streakOver");
  $(".end-stars").hidden = true;
  $(".end-note").textContent = t("newRecord");
  $(".end-note").hidden = !record;
  $("[data-action='next-level']").hidden = true;
  showResults();
  showRecords();
}

// ---------- Modos livres ----------

/*
  Os assuntos do modo livre são os grupos da jornada; cada um só entra
  depois que o primeiro nível dele é liberado.
*/
const groupUnlocked = (group) =>
  isUnlocked(LEVELS.findIndex((level) => level.group === group));

// Cada combinação de assuntos tem seus próprios recordes.
const recordKey = (groups) => [...groups].sort().join("+");

function renderFreeGroups() {
  const box = $(".free-groups");
  const checked = new Set(
    [...box.querySelectorAll("input:checked")].map((input) => input.value),
  );
  const first = !box.children.length;
  box.replaceChildren(
    ...Lessons.GROUPS.map((group) => {
      const label = document.createElement("label");
      const input = document.createElement("input");
      input.type = "checkbox";
      input.name = "groups";
      input.value = group;
      input.disabled = !groupUnlocked(group);
      // Na primeira vez, já vem marcado o primeiro assunto.
      input.checked =
        !input.disabled &&
        (first ? group === Lessons.GROUPS[0] : checked.has(group));
      label.append(
        input,
        ` ${t(`groups.${group}`)}${input.disabled ? " 🔒" : ""}`,
      );
      return label;
    }),
  );
  showRecords();
}

const freeGroups = () =>
  [...$(".free-groups").querySelectorAll("input:checked")].map(
    (input) => input.value,
  );

// Sem recorde ainda: um "—" apagado em vez de um 0.
function showRecords() {
  const best = store.best[recordKey(freeGroups())] ?? {};
  for (const name of ["timed", "streak"]) {
    const cell = $(`[data-best='${name}']`);
    cell.textContent = best[name] ?? "—";
    cell.classList.toggle("is-empty", best[name] === undefined);
  }
  const none = !freeGroups().length;
  for (const button of $(".free").querySelectorAll(".mode")) {
    button.disabled = none;
  }
}

$(".free").addEventListener("change", showRecords);
$(".free").addEventListener("submit", (event) => {
  // preventDefault: o formulário não recarrega a página.
  event.preventDefault();
  const groups = freeGroups();
  if (groups.length) begin(event.submitter.value, groups);
});

// ---------- Mapa da jornada ----------

function span(className, text) {
  const el = document.createElement("span");
  el.className = className;
  el.textContent = text;
  return el;
}

function renderJourney() {
  const sections = [];
  let list;
  LEVELS.forEach((level, i) => {
    // Um título e uma lista numerada a cada grupo.
    if (level.group !== LEVELS[i - 1]?.group) {
      const section = document.createElement("section");
      const title = document.createElement("h3");
      title.textContent = t(`groups.${level.group}`);
      list = document.createElement("ol");
      list.className = "levels";
      section.append(title, list);
      sections.push(section);
    }
    const stars = starsOf(i);
    const unlocked = isUnlocked(i);
    const button = document.createElement("button");
    button.type = "button";
    button.className = "btn level";
    button.disabled = !unlocked;
    button.dataset.level = i;
    button.classList.toggle("is-review", !!level.review);
    button.classList.toggle("is-current", i === currentLevel());
    button.ariaLabel = `${t("level")} ${i + 1}: ${levelName(level)}, ${
      unlocked ? `${stars} ${t("starsOf")}` : t("locked")
    }`;
    button.append(
      span("level-number", i + 1),
      span("level-name", (level.review ? "📖 " : "") + levelName(level)),
      span("level-stars", unlocked ? starText(stars) : "🔒"),
    );
    const item = document.createElement("li");
    item.append(button);
    list.append(item);
  });
  $(".level-map").replaceChildren(...sections);

  const passed = LEVELS.filter((_, i) => starsOf(i) > 0).length;
  const total = LEVELS.reduce((sum, _, i) => sum + starsOf(i), 0);
  $(".journey-summary").textContent =
    `${t("levelsPassed")}: ${passed} ${t("of")} ${LEVELS.length} · ` +
    `${t("stars")}: ${total} ${t("of")} ${LEVELS.length * 3}`;
  $(".journey-next").textContent = levelTitle(currentLevel());
  // Um nível novo pode ter liberado um assunto do modo livre.
  renderFreeGroups();
}

$(".level-map").addEventListener("click", (event) => {
  const button = event.target.closest(".level");
  if (button) openLevel(Number(button.dataset.level));
});

// Um listener só para todos os botões com data-action da janela do jogo.
$(".win-game").addEventListener("click", (event) => {
  const action = event.target.closest("[data-action]")?.dataset.action;
  if (!action) return;
  if (action === "journey") openLevel(currentLevel());
  else if (action === "demo") demo();
  else if (action === "start") begin();
  else if (action === "quit" || action === "menu") show("menu");
  else if (action === "again" && session.mode !== "journey")
    begin(session.mode, session.groups);
  else if (action === "again") openLevel(session.index);
  else if (action === "next-level") openLevel(session.index + 1);
});

// Enter começa a lição; Esc volta (sem salvar, se for no meio do nível).
document.addEventListener("keydown", (event) => {
  if (event.key === "Enter" && screen === "intro") {
    event.preventDefault();
    begin();
  } else if (event.key === "Escape" && screen !== "menu") {
    show("menu");
  }
});

// Os nomes das peças e as letras da notação vêm do idioma: só depois do i18n.
i18n.ready.then(() => {
  // Retoma a partida salva; um lance inválido (dado velho) encerra a leitura.
  for (const text of store.game) {
    const move = fromUci(current, text);
    if (!move) break;
    history.push({
      pos: current,
      move,
      san: Chess.san(current, move, t("letters")),
    });
    current = Chess.play(current, move);
  }
  $(".match").elements.color.value = store.vs.color;
  renderMatch();
  renderJourney();
  show("menu");
  think(); // partida salva na vez do computador: ele retoma
});
