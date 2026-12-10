/*
  lessons.js: os níveis da jornada do xadrez.exe e as perguntas de
  cada um (navegador + Node, sem desenho nenhum).

  Toda pergunta é sorteada na hora a partir de `rng` (uma função que
  devolve um número entre 0 e 1): no site, Math.random; no teste
  (tools/xadrez/check.js), um gerador com semente, para dar sempre o
  mesmo resultado. Cada pergunta traz a própria solução, que serve à
  demonstração (▶ Mostrar) e ao teste.

  Tipos de pergunta (q.kind):
    square    clique na casa pedida (q.target)
    reach     colete as estrelas (q.stars) com uma peça só (q.from),
              em no máximo q.limit lances
    capture   capture uma peça sem perdê-la (ou ganhando na troca)
    check     dê xeque
    escape    saia do xeque do jeito pedido (q.way: king, block, capture)
    castle    faça o roque (q.side: k pequeno, q grande)
    enpassant capture en passant
    promote   promova o peão a q.promo (Q R B N)
    read      jogue o lance escrito em notação (q.answers[0])
  Nos de um lance só, q.answers lista os lances certos em "de-para"
  (e2e4, e7e8q): judge(q, uci) confere.

  Os ids dos níveis são guardados no progresso do navegador: nunca
  mude um id, só acrescente níveis novos.
*/
(() => {
  const Chess =
    typeof module === "object" && module.exports
      ? require("./chess.js")
      : window.Chess;
  const { squareName, fileOf, rankOf, typeOf, colorOf } = Chess;

  // ---------- Os níveis ----------

  const LEVELS = [
    // O tabuleiro: os nomes das casas (coluna a–h + fileira 1–8).
    { id: "board-1", group: "board", kind: "square", size: 10, coords: true },
    { id: "board-2", group: "board", kind: "square", size: 10 },
    { id: "board-3", group: "board", kind: "square", size: 10, flip: true },
    // Como cada peça anda: colete as estrelas.
    { id: "rook-1", group: "pieces", kind: "reach", piece: "R", stars: 1 },
    { id: "rook-2", group: "pieces", kind: "reach", piece: "R", stars: 3 },
    { id: "bishop-1", group: "pieces", kind: "reach", piece: "B", stars: 1 },
    { id: "bishop-2", group: "pieces", kind: "reach", piece: "B", stars: 3 },
    { id: "queen-1", group: "pieces", kind: "reach", piece: "Q", stars: 3 },
    { id: "knight-1", group: "pieces", kind: "reach", piece: "N", stars: 1 },
    { id: "knight-2", group: "pieces", kind: "reach", piece: "N", stars: 2 },
    { id: "king-1", group: "pieces", kind: "reach", piece: "K", stars: 2 },
    { id: "pawn-1", group: "pieces", kind: "reach", piece: "P", stars: 1 },
    {
      id: "pieces:review",
      group: "pieces",
      kind: "reach",
      piece: "RBQNK",
      stars: 3,
      blockers: 3,
      review: true,
    },
    // As regras: captura, xeque e os lances especiais.
    { id: "capture-1", group: "rules", kind: "capture" },
    { id: "check-1", group: "rules", kind: "check" },
    { id: "check-2", group: "rules", kind: "escape" },
    { id: "castle-1", group: "rules", kind: "castle" },
    { id: "enpassant-1", group: "rules", kind: "enpassant" },
    { id: "promote-1", group: "rules", kind: "promote" },
    {
      id: "rules:review",
      group: "rules",
      kind: ["capture", "check", "escape", "castle", "enpassant", "promote"],
      review: true,
    },
    // A notação: ler um lance escrito e jogá-lo.
    { id: "read-1", group: "notation", kind: "read", plies: [2, 12] },
    { id: "read-2", group: "notation", kind: "read", plies: [12, 40] },
  ].map((level) => ({ size: level.kind === "reach" ? 6 : 8, ...level }));

  const GROUPS = [...new Set(LEVELS.map((level) => level.group))];

  // ---------- Ajudantes ----------

  const pick = (rng, list) => list[Math.floor(rng() * list.length)];
  const VALUE = { P: 1, N: 3, B: 3, R: 5, Q: 9, K: 100 };
  const uciOf = (m) =>
    squareName(m.from) +
    squareName(m.to) +
    (m.promotion ? m.promotion.toLowerCase() : "");

  const emptyPos = () => ({
    board: new Array(64).fill(null),
    turn: "w",
    castling: "",
    ep: -1,
    half: 0,
    full: 1,
  });

  // Uma casa vazia ao acaso (com filtro opcional).
  function freeSquare(rng, pos, ok = () => true) {
    for (let tries = 0; tries < 200; tries++) {
      const sq = Math.floor(rng() * 64);
      if (!pos.board[sq] && ok(sq)) return sq;
    }
    return -1;
  }

  // Peões nunca na 1ª nem na 8ª fileira (lá eles já teriam sido promovidos).
  const pawnOk = (sq) => rankOf(sq) > 0 && rankOf(sq) < 7;
  const near = (a, b) =>
    Math.abs(fileOf(a) - fileOf(b)) <= 1 &&
    Math.abs(rankOf(a) - rankOf(b)) <= 1;

  /*
    Uma posição ao acaso com as peças pedidas ("QR" = dama e torre
    brancas, "rn" = torre e cavalo pretos), sempre com os dois reis
    longe um do outro e as pretas fora de xeque (a vez é das brancas).
  */
  function randomPos(rng, white, black) {
    for (;;) {
      const pos = emptyPos();
      const wk = freeSquare(rng, pos);
      pos.board[wk] = "K";
      const bk = freeSquare(rng, pos, (sq) => !near(sq, wk));
      pos.board[bk] = "k";
      for (const p of white + black) {
        const sq = freeSquare(rng, pos, typeOf(p) === "P" ? pawnOk : undefined);
        pos.board[sq] = p;
      }
      if (!Chess.inCheck(pos, "b")) return pos;
    }
  }

  // ---------- reach: colete as estrelas ----------

  /*
    Só a peça da pergunta anda, e a vez continua sempre das brancas:
    as pretas (quando há) ficam paradas, como alvos.
  */
  function reachMoves(pos, from) {
    return Chess.moves({ ...pos, turn: "w", ep: -1 }).filter(
      (m) => m.from === from,
    );
  }

  // Um passo: joga o lance e recolhe a estrela da casa de chegada.
  function reachStep(state, move) {
    const pos = { ...Chess.play(state.pos, move), turn: "w", ep: -1 };
    return {
      pos,
      from: move.to,
      stars: state.stars.filter((sq) => sq !== move.to),
      moves: state.moves + 1,
    };
  }

  /*
    Busca em largura (BFS): a partir da posição, todas as sequências de
    1 lance, depois de 2, de 3... A primeira que recolhe todas as
    estrelas é a mais curta possível. Posições repetidas (mesma casa e
    mesmas estrelas) são puladas, senão a busca explode.
  */
  function shortestPath(state, maxDepth = 6) {
    let layer = [{ state, path: [] }];
    const seen = new Set();
    for (let depth = 0; depth < maxDepth; depth++) {
      const nextLayer = [];
      for (const { state: s, path } of layer)
        for (const m of reachMoves(s.pos, s.from)) {
          const n = reachStep(s, m);
          const p = [...path, uciOf(m)];
          if (!n.stars.length) return p;
          const key =
            n.from + "|" + n.stars.join(",") + "|" + Chess.keyOf(n.pos);
          if (seen.has(key)) continue;
          seen.add(key);
          nextLayer.push({ state: n, path: p });
        }
      layer = nextLayer;
    }
    return null;
  }

  // Quantos lances o mínimo pode ter: com 1 estrela, nem sempre é 1.
  const REACH_MAX = { R: 2, B: 2, Q: 2, N: 3, K: 4, P: 3 };

  function makeReach(level, rng) {
    for (;;) {
      const type = pick(rng, level.piece.split(""));
      const pos = emptyPos();
      const from =
        type === "P"
          ? freeSquare(rng, pos, (sq) => rankOf(sq) >= 1 && rankOf(sq) <= 4)
          : freeSquare(rng, pos);
      pos.board[from] = type;
      const stars = [];
      if (type === "P") {
        // Peão: estrelas à frente; às vezes num peão preto (só pega capturando).
        const ahead = (sq) =>
          rankOf(sq) > rankOf(from) &&
          rankOf(sq) <= rankOf(from) + 2 &&
          Math.abs(fileOf(sq) - fileOf(from)) <= 1;
        if (rng() < 0.6) {
          const enemy = freeSquare(rng, pos, ahead);
          if (enemy >= 0) pos.board[enemy] = "p";
        }
        const star = freeSquare(rng, pos, ahead);
        if (star < 0) continue;
        stars.push(star);
        const targets = pos.board
          .map((p, sq) => (p === "p" && rng() < 0.5 ? sq : -1))
          .filter((sq) => sq >= 0);
        if (targets.length) stars.splice(0, 1, targets[0]);
      } else {
        for (let i = 0; i < (level.blockers ?? 0); i++)
          pos.board[freeSquare(rng, pos, pawnOk)] = "P";
        // Bispo nunca muda a cor da casa: estrela de outra cor seria impossível.
        const shade = (sq) => (fileOf(sq) + rankOf(sq)) % 2;
        while (stars.length < level.stars) {
          const sq = freeSquare(
            rng,
            pos,
            (s) =>
              !stars.includes(s) && (type !== "B" || shade(s) === shade(from)),
          );
          stars.push(sq);
        }
      }
      const path = shortestPath({ pos, from, stars, moves: 0 });
      if (!path) continue;
      const max = REACH_MAX[type] + level.stars - 1;
      // Uma estrela pega de primeira não ensina nada com cavalo e rei.
      const min = "NK".includes(type) && level.stars === 1 ? 2 : level.stars;
      if (path.length < min || path.length > max) continue;
      // Com várias estrelas, um lance de folga; com uma, tem que ser o caminho mais curto.
      const limit = path.length + (stars.length > 1 ? 1 : 0);
      return {
        kind: "reach",
        fen: Chess.toFEN(pos),
        piece: type,
        from,
        stars,
        limit,
        solution: path,
      };
    }
  }

  // ---------- Perguntas de um lance ----------

  /*
    Captura "boa": a peça capturada não está defendida (a nossa não
    pode ser tomada de volta) ou vale mais do que a que captura.
    A pergunta só vale se há pelo menos uma boa e uma ruim.
  */
  function makeCapture(rng) {
    for (;;) {
      const pos = randomPos(
        rng,
        pick(rng, ["QN", "RB", "RN", "BN", "QB"]),
        pick(rng, ["rnp", "bpp", "nbp", "rbp"]),
      );
      if (Chess.inCheck(pos)) continue;
      const captures = Chess.moves(pos).filter((m) => m.captured);
      const good = captures.filter((m) => {
        const after = Chess.play(pos, m);
        return (
          !Chess.attacked(after.board, m.to, "b") ||
          VALUE[typeOf(m.captured)] > VALUE[typeOf(m.piece)]
        );
      });
      if (!good.length || good.length === captures.length) continue;
      return single("capture", pos, good);
    }
  }

  // Xeque: só vale se nem todo lance der xeque (precisa procurar).
  function makeCheck(rng) {
    for (;;) {
      const pos = randomPos(
        rng,
        pick(rng, ["Q", "R", "RB", "BN", "RN"]),
        pick(rng, ["", "p", "pp"]),
      );
      if (Chess.inCheck(pos)) continue;
      const checks = Chess.moves(pos).filter((m) =>
        Chess.inCheck(Chess.play(pos, m)),
      );
      if (checks.length < 1 || checks.length > 3) continue;
      return single("check", pos, checks);
    }
  }

  /*
    Sair do xeque: há três jeitos — fugir com o rei, pôr uma peça na
    frente (bloquear) ou capturar quem dá o xeque. A pergunta pede um
    jeito que existe, numa posição com pelo menos dois jeitos.
  */
  function escapeWay(pos, m, checker) {
    if (m.to === checker) return "capture";
    return typeOf(m.piece) === "K" ? "king" : "block";
  }

  function makeEscape(rng) {
    for (;;) {
      const pos = randomPos(
        rng,
        pick(rng, ["RB", "NB", "RN", "Q"]),
        pick(rng, ["r", "b", "q"]),
      );
      // O xeque é das pretas: trocamos a vez e conferimos de novo.
      const king = pos.board.indexOf("K");
      const checkers = pos.board
        .map((p, sq) => sq)
        .filter((sq) => {
          const p = pos.board[sq];
          if (!p || colorOf(p) !== "b" || typeOf(p) === "K") return false;
          const only = emptyPos();
          only.board = pos.board.map((x, s) =>
            s === sq || s === king || (x && colorOf(x) === "w") ? x : null,
          );
          return Chess.attacked(only.board, king, "b");
        });
      if (checkers.length !== 1 || !Chess.inCheck(pos)) continue;
      const list = Chess.moves(pos);
      const ways = {};
      for (const m of list)
        (ways[escapeWay(pos, m, checkers[0])] ??= []).push(m);
      const names = Object.keys(ways);
      if (names.length < 2) continue;
      const way = pick(rng, names);
      return { ...single("escape", pos, ways[way]), way };
    }
  }

  // Roque: rei e torres em casa e algumas peças pelo caminho.
  function makeCastle(rng) {
    for (;;) {
      const pos = emptyPos();
      pos.board[4] = "K";
      pos.board[0] = "R";
      pos.board[7] = "R";
      pos.castling = "KQ";
      for (const f of [8, 9, 10, 13, 14, 15])
        if (rng() < 0.8) pos.board[f] = "P";
      pos.board[freeSquare(rng, pos, (sq) => rankOf(sq) >= 5 && sq !== 60)] =
        "k";
      for (const p of pick(rng, ["b", "r", "n", "q", "bn"]))
        pos.board[freeSquare(rng, pos, (sq) => rankOf(sq) >= 2)] = p;
      // Uma peça branca às vezes atrapalha um dos lados.
      if (rng() < 0.4)
        pos.board[pick(rng, [1, 2, 3, 5, 6])] = pick(rng, ["N", "B"]);
      if (Chess.inCheck(pos) || Chess.inCheck(pos, "b")) continue;
      const castles = Chess.moves(pos).filter((m) =>
        "kq".includes(m.flag || "x"),
      );
      if (!castles.length) continue;
      const side = pick(rng, castles).flag;
      return {
        ...single(
          "castle",
          pos,
          castles.filter((m) => m.flag === side),
        ),
        side,
      };
    }
  }

  /*
    En passant: um peão preto acabou de andar duas casas e parou ao
    lado do nosso. Só neste lance dá para capturá-lo como se ele
    tivesse andado uma. q.last = o lance das pretas, para destacar.
  */
  function makeEnPassant(rng) {
    for (;;) {
      const pos = randomPos(
        rng,
        pick(rng, ["", "N", "B"]),
        pick(rng, ["", "n", "p"]),
      );
      const f = Math.floor(rng() * 8);
      const side = pick(rng, [-1, 1]);
      if (f + side < 0 || f + side > 7) continue;
      const mine = 32 + f; // 5ª fileira
      const theirs = 32 + f + side;
      if (
        pos.board[mine] ||
        pos.board[theirs] ||
        pos.board[theirs + 8] ||
        pos.board[theirs + 16]
      )
        continue;
      pos.board[mine] = "P";
      pos.board[theirs] = "p";
      pos.ep = theirs + 8;
      if (Chess.inCheck(pos) || Chess.inCheck(pos, "b")) continue;
      const answers = Chess.moves(pos).filter((m) => m.flag === "e");
      if (!answers.length) continue;
      return {
        ...single("enpassant", pos, answers),
        last: { from: theirs + 16, to: theirs },
      };
    }
  }

  // Promoção: o peão chega à última fileira e vira a peça pedida.
  function makePromote(rng) {
    for (;;) {
      const pos = randomPos(
        rng,
        pick(rng, ["", "N", "R"]),
        pick(rng, ["", "n", "r"]),
      );
      const sq = freeSquare(rng, pos, (s) => rankOf(s) === 6);
      pos.board[sq] = "P";
      if (Chess.inCheck(pos) || Chess.inCheck(pos, "b")) continue;
      const promo = pick(rng, ["Q", "Q", "R", "B", "N"]);
      const answers = Chess.moves(pos).filter(
        (m) => m.promotion && typeOf(m.promotion) === promo,
      );
      if (!answers.length) continue;
      return { ...single("promote", pos, answers), promo };
    }
  }

  /*
    Ler a notação: uma partida sorteada (lances ao acaso a partir da
    posição inicial) e um lance dela escrito em SAN para o jogador
    achar no tabuleiro. Preferimos lances de peças, que têm letra.
  */
  function makeRead(level, rng) {
    for (;;) {
      let pos = Chess.parseFEN(Chess.START);
      const [lo, hi] = level.plies;
      const plies = lo + Math.floor(rng() * (hi - lo));
      for (let i = 0; i < plies; i++) {
        const list = Chess.moves(pos);
        if (!list.length) break;
        pos = Chess.play(pos, pick(rng, list));
      }
      const list = Chess.moves(pos);
      if (!list.length || pos.turn !== "w") continue;
      const pieces = list.filter((m) => typeOf(m.piece) !== "P");
      const move = pick(rng, pieces.length && rng() < 0.75 ? pieces : list);
      return single("read", pos, [move]);
    }
  }

  function single(kind, pos, answers) {
    return {
      kind,
      fen: Chess.toFEN(pos),
      answers: answers.map(uciOf),
      solution: [uciOf(answers[0])],
    };
  }

  // ---------- square: o nome das casas ----------

  function makeSquare(level, rng) {
    const target = Math.floor(rng() * 64);
    return {
      kind: "square",
      fen: Chess.START,
      target,
      coords: !!level.coords,
      flip: !!level.flip,
    };
  }

  // ---------- Sorteio e correção ----------

  function makeQuestion(level, rng = Math.random) {
    const kind = Array.isArray(level.kind) ? pick(rng, level.kind) : level.kind;
    switch (kind) {
      case "square":
        return makeSquare(level, rng);
      case "reach":
        return makeReach(level, rng);
      case "capture":
        return makeCapture(rng);
      case "check":
        return makeCheck(rng);
      case "escape":
        return makeEscape(rng);
      case "castle":
        return makeCastle(rng);
      case "enpassant":
        return makeEnPassant(rng);
      case "promote":
        return makePromote(rng);
      case "read":
        return makeRead(level, rng);
    }
    throw new Error(`tipo desconhecido: ${kind}`);
  }

  const judge = (q, uci) => q.answers.includes(uci);

  // Estado inicial de uma pergunta "reach" (a UI vai chamando reachStep).
  const reachStart = (q) => ({
    pos: Chess.parseFEN(q.fen),
    from: q.from,
    stars: q.stars.slice(),
    moves: 0,
  });

  // Estrelas: 100% = ★★★, 90% = ★★, 70% = ★ (libera o próximo nível).
  function rate(hits, total) {
    const ratio = total ? hits / total : 0;
    return ratio === 1 ? 3 : ratio >= 0.9 ? 2 : ratio >= 0.7 ? 1 : 0;
  }

  const Lessons = {
    LEVELS,
    GROUPS,
    makeQuestion,
    judge,
    reachStart,
    reachStep,
    reachMoves,
    shortestPath,
    uciOf,
    rate,
  };

  if (typeof module === "object" && module.exports) module.exports = Lessons;
  else window.Lessons = Lessons;
})();
