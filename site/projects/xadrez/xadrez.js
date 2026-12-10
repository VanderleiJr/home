/*
  xadrez.exe: aprender xadrez.

  Nesta etapa: o tabuleiro livre para dois jogadores no mesmo aparelho.
  As regras ficam todas no chess.js (que não sabe nada de tela); aqui
  só desenhamos a posição e transformamos cliques, arrastos e teclas em
  lances. A mesma peça de tabuleiro vai servir às lições depois.
*/

// Atalho para os textos: t("check") lê "xadrez.check" do site/i18n/<idioma>.json.
const t = (key, vars) => i18n.t(`xadrez.${key}`, vars);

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
  game: [], // lances da partida livre, em "de-para"
  settings: { flipped: false },
};

try {
  const saved = JSON.parse(localStorage.getItem(STORE_KEY));
  if (saved)
    store = {
      ...store,
      ...saved,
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

// "e2e4" / "e7e8q" ↔ lance legal da posição.
const uciOf = (m) =>
  squareName(m.from) +
  squareName(m.to) +
  (m.promotion ? m.promotion.toLowerCase() : "");
const fromUci = (pos, text) => Chess.moves(pos).find((m) => uciOf(m) === text);

// Nome falado de uma peça ("cavalo branco"): chaves pieces.wN etc.
const pieceName = (p) => t(`pieces.${colorOf(p)}${typeOf(p)}`);

// ---------- O tabuleiro (componente reutilizável) ----------

/*
  createBoard monta as 64 casas dentro de `el` e devolve funções para
  mostrar uma posição. Quem usa decide o que fazer com o lance:
    onMove(move)        → chamado com um lance legal escolhido
    canMove(pos, from)  → a peça desta casa pode ser pega agora?
*/
function createBoard(el, promoEl, { onMove, canMove }) {
  const squares = [];
  let pos = null;
  let flipped = false;
  let selected = -1;
  let targets = [];
  let marks = { last: null, check: -1 };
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

  function draw() {
    if (!pos) return;
    const targetSet = new Set(targets.map((m) => m.to));
    squares.forEach((button, sq) => {
      const p = pos.board[sq];
      const col = Number(button.dataset.col);
      const row = Number(button.dataset.row);
      // Coordenadas só na borda: números à esquerda, letras embaixo.
      let html = p ? Pieces.svg(p) : "";
      if (col === 0)
        html += `<span class="coord coord-rank">${Chess.rankOf(sq) + 1}</span>`;
      if (row === 7)
        html += `<span class="coord coord-file">${Chess.FILES[Chess.fileOf(sq)]}</span>`;
      button.innerHTML = html;
      button.classList.toggle("has-piece", !!p);
      button.classList.toggle("is-selected", sq === selected);
      button.classList.toggle("is-target", targetSet.has(sq));
      button.classList.toggle(
        "is-last",
        !!marks.last && (marks.last.from === sq || marks.last.to === sq),
      );
      button.classList.toggle("is-check", sq === marks.check);
      button.setAttribute(
        "aria-label",
        squareName(sq) + (p ? `, ${pieceName(p)}` : ""),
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
    pos.board[sq] && colorOf(pos.board[sq]) === pos.turn && canMove(pos, sq);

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
    promoEl.hidden = true;
    select(-1);
    squares[focusSq].focus();
  });

  // Clique (ou Enter/Espaço, que viram clique num <button>).
  function activate(sq) {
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
    const moves = {
      ArrowUp: [0, 1],
      ArrowDown: [0, -1],
      ArrowLeft: [-1, 0],
      ArrowRight: [1, 0],
    };
    if (event.key === "Escape") return select(-1);
    if (!moves[event.key]) return;
    event.preventDefault();
    let [df, dr] = moves[event.key];
    if (flipped) [df, dr] = [-df, -dr];
    const f = Chess.fileOf(focusSq) + df;
    const r = Chess.rankOf(focusSq) + dr;
    if (f < 0 || f > 7 || r < 0 || r > 7) return;
    focusSq = r * 8 + f;
    draw();
    squares[focusSq].focus();
  });

  return {
    // Mostra uma posição; `last` = último lance (destacado).
    set(newPos, { last = null } = {}) {
      pos = newPos;
      const inCheck = Chess.inCheck(pos);
      marks = {
        last,
        check: inCheck ? pos.board.indexOf(pos.turn === "w" ? "K" : "k") : -1,
      };
      promoEl.hidden = true;
      selected = -1;
      targets = [];
      draw();
    },
    flip(value = !flipped) {
      flipped = value;
      layout();
    },
    get flipped() {
      return flipped;
    },
    layout,
  };
}

// ---------- A partida livre ----------

const boardEl = document.querySelector(".board");
const statusEl = document.querySelector(".board-status");
const moveListEl = document.querySelector(".move-list");
const capturedEl = {
  w: document.querySelector(".captured-w"),
  b: document.querySelector(".captured-b"),
};

/*
  O estado da partida é só a lista de lances; as posições saem de
  jogá-los a partir do início. Desfazer = tirar o último da lista.
*/
let history = []; // [{ pos (antes do lance), move, san }]
let current = Chess.parseFEN(Chess.START);

const board = createBoard(boardEl, document.querySelector(".promo"), {
  onMove: (move) => {
    history.push({
      pos: current,
      move,
      san: Chess.san(current, move, t("letters")),
    });
    current = Chess.play(current, move);
    store.game = history.map((h) => uciOf(h.move));
    save();
    render();
  },
  canMove: (pos) =>
    !["checkmate", "stalemate", "fifty", "insufficient", "repetition"].includes(
      gameStatus(pos),
    ),
});

const gameStatus = (pos) =>
  Chess.status(
    pos,
    history.map((h) => Chess.keyOf(h.pos)),
  );

function render() {
  const last = history.at(-1);
  board.set(current, { last: last?.move });

  // Status: de quem é a vez, xeque, ou como a partida terminou.
  const side = t(current.turn === "w" ? "white" : "black");
  const winner = t(current.turn === "w" ? "black" : "white");
  const state = gameStatus(current);
  statusEl.textContent =
    state === "checkmate"
      ? t("checkmate", { winner })
      : state && state !== "check"
        ? t(`draw.${state}`)
        : t(state === "check" ? "turnCheck" : "turn", { side });

  // Lances em pares: um <li> por lance completo (brancas + pretas).
  const items = [];
  history.forEach((h, i) => {
    if (h.pos.turn === "w" || i === 0) items.push([]);
    const pair = items.at(-1);
    // Partida começando nas pretas: a casa das brancas fica com "…".
    if (h.pos.turn === "b" && !pair.length) pair.push("…");
    pair.push(h.san);
  });
  moveListEl.replaceChildren(
    ...items.map((pair, i) => {
      const li = document.createElement("li");
      pair.forEach((text, j) => {
        const span = document.createElement("span");
        span.textContent = text;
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

  // Capturadas: as peças que faltam, comparando com a contagem inicial.
  const all = { w: [], b: [] };
  for (const h of history)
    if (h.move.captured) all[colorOf(h.move.captured)].push(h.move.captured);
  for (const color of ["w", "b"])
    capturedEl[color].innerHTML = all[color].map((p) => Pieces.svg(p)).join("");
}

function newGame() {
  history = [];
  current = Chess.parseFEN(Chess.START);
  store.game = [];
  save();
  render();
}

function undo() {
  const last = history.pop();
  if (!last) return;
  current = last.pos;
  store.game = history.map((h) => uciOf(h.move));
  save();
  render();
}

document.querySelector("[data-action=new]").addEventListener("click", newGame);
document.querySelector("[data-action=undo]").addEventListener("click", undo);
document.querySelector("[data-action=flip]").addEventListener("click", () => {
  board.flip();
  store.settings.flipped = board.flipped;
  save();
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
  board.flip(store.settings.flipped);
  render();
});
