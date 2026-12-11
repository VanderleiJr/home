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
    mate      dê mate em q.n lances (1 ou 2); no mate em 2, o computador
              responde ao primeiro lance com a melhor defesa
    tactic    ganhe material com o tema q.motif (fork garfo, pin cravada,
              skewer espeto, discovered ataque descoberto): o lance certo,
              a resposta do computador e a captura que ganha
  Nos de um lance só, q.answers lista os lances certos em "de-para"
  (e2e4, e7e8q): judge(q, uci) confere.

  Os ids dos níveis são guardados no progresso do navegador: nunca
  mude um id, só acrescente níveis novos.
*/
(() => {
  const node = typeof module === "object" && module.exports;
  const Chess = node ? require("./chess.js") : window.Chess;
  const Engine = node ? require("./engine.js") : window.Engine;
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
    // Mates: as posições compostas do banco abaixo.
    { id: "mate-1", group: "mates", kind: "mate", n: 1 },
    { id: "mate-2", group: "mates", kind: "mate", n: 2, size: 6 },
    // Táticas: os golpes que ganham material.
    { id: "fork-1", group: "tactics", kind: "tactic", motif: "fork" },
    { id: "pin-1", group: "tactics", kind: "tactic", motif: "pin" },
    { id: "skewer-1", group: "tactics", kind: "tactic", motif: "skewer" },
    {
      id: "discovered-1",
      group: "tactics",
      kind: "tactic",
      motif: "discovered",
    },
    {
      id: "tactics:review",
      group: "tactics",
      kind: "tactic",
      motif: ["fork", "pin", "skewer", "discovered", "mate1", "mate2"],
      review: true,
    },
  ].map((level) => ({
    size: level.kind === "reach" ? 6 : level.kind === "tactic" ? 6 : 8,
    ...level,
  }));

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
      case "mate":
      case "tactic":
        return makePuzzle(level, rng);
    }
    throw new Error(`tipo desconhecido: ${kind}`);
  }

  // ---------- Mates e táticas: o banco de posições ----------

  /*
    Posições compostas à mão (FEN), sempre com as brancas jogando.
    Nas táticas, o(s) lance(s) certo(s) vão em notação inglesa. O teste
    (tools/xadrez/check.js) confere tudo com o motor: que o mate existe
    (e não há mate mais curto), e que só os lances listados ganham
    material — se um dia uma posição estiver errada, o teste avisa.
  */
  const PUZZLES = {
    mate1: [
      "6k1/5ppp/8/8/8/8/8/R5K1 w - - 0 1", // mate do corredor
      "6k1/5ppp/8/8/8/2Q5/5PPP/6K1 w - - 0 1", // corredor, com a dama
      "6rk/6pp/8/6N1/8/8/8/6K1 w - - 0 1", // mate sufocado
      "kr6/pp6/8/3N4/8/8/8/1Q4K1 w - - 0 1", // sufocado no outro canto
      "5r2/4Nppk/8/8/8/8/PP6/1K1R4 w - - 0 1", // mate de Anastácia
      "r1b2rk1/pppp1ppp/8/8/8/3B3Q/PPPP1PPP/R1B1K2R w KQ - 0 1", // dama e bispo em h7
      "6k1/5p1p/6pQ/8/8/2B5/8/6K1 w - - 0 1", // dama apoiada pelo bispo
      "r1bqkbnr/pppp1ppp/2n5/4p3/2B1P3/5Q2/PPPP1PPP/RNB1K1NR w KQkq - 0 1", // mate do pastor
      "6k1/R7/8/8/8/8/8/1R4K1 w - - 0 1", // escada de torres
      "k7/8/1K6/8/8/8/8/7R w - - 0 1", // rei e torre
      "5k2/8/5K2/8/8/8/8/7R w - - 0 1", // rei e torre, no meio da borda
      "6k1/5ppp/4N3/8/8/8/8/3Q2K1 w - - 0 1", // dama e cavalo
      "3rkr2/8/5Q2/8/8/8/8/4K3 w - - 0 1", // mate da dragona
      "7k/R7/5N2/8/8/8/8/6K1 w - - 0 1", // mate árabe: torre e cavalo
      "6k1/5p1p/5PpQ/8/8/8/8/6K1 w - - 0 1", // dama apoiada pelo peão
      "5rk1/5p1p/5BpQ/8/8/8/8/6K1 w - - 0 1", // dama e bispo em g7
      "k7/8/K7/8/8/8/8/7R w - - 0 1", // rei e torre, de frente
      "k7/2P5/1K6/8/8/8/8/8 w - - 0 1", // promoção com mate
      "6k1/5ppp/8/6N1/8/8/8/3Q2K1 w - - 0 1", // corredor: o cavalo cobre h7
    ],
    mate2: [
      "r6k/6pp/7N/8/8/1Q6/8/6K1 w - - 0 1", // sufocado de Philidor
      "7k/8/8/8/8/8/R7/1R4K1 w - - 0 1", // escada de torres
      "5r1k/4Nppp/8/8/7Q/4R3/8/6K1 w - - 0 1", // Anastácia com sacrifício
      "6k1/8/5K2/8/8/8/8/R7 w - - 0 1", // rei e torre: um lance de espera
      "7k/8/5K2/8/8/8/8/1Q6 w - - 0 1", // rei e dama
      "6k1/5p2/6p1/8/8/8/1B6/2Q3K1 w - - 0 1", // dama e bispo na diagonal
      "2k5/8/3K4/8/8/8/8/7R w - - 0 1", // rei e torre: espera de novo
      "7k/8/8/8/8/8/1R6/R5K1 w - - 0 1", // escada, com a torre de baixo
      "3r2k1/5ppp/8/1Q6/8/8/5PPP/4R1K1 w - - 0 1", // corredor: desvia a torre
      "4kb1r/p2n1ppp/4q3/4p1B1/4P3/1Q6/PPP2PPP/2KR4 w k - 0 16", // Morphy, Partida da Ópera (1858)
      "6rk/6pp/8/8/8/2B4Q/5PPP/6K1 w - - 0 1", // Qh6!!: se gxh6, Bf6#
      "6rk/4N1pp/8/8/R7/4B3/5PPP/6K1 w - - 0 1", // Ng6+!: hxg6 abre a coluna h
      "6k1/5ppp/7B/7Q/8/8/5PPP/6K1 w - - 0 1", // lance quieto: ameaça em g7
      "6k1/6pp/8/8/4R3/6Q1/5PPP/6K1 w - - 0 1", // lance quieto: a torre na 7ª
      "6rk/6pp/8/8/8/2Q3NR/5PPP/6K1 w - - 0 1", // lance quieto: duas ameaças
    ],
    fork: [
      ["r3k3/8/8/1N6/8/8/8/4K3 w - - 0 1", "Nc7+"],
      ["4k3/8/8/1q3N2/8/8/8/4K3 w - - 0 1", "Nd6+"],
      ["4k3/8/2r1n3/8/3P4/8/8/4K3 w - - 0 1", "d5"],
      ["4k3/8/8/1r6/8/8/8/2Q1K3 w - - 0 1", "Qc6+"],
      ["r3k3/8/8/8/8/8/8/2Q1K3 w - - 0 1", "Qc6+"],
      ["3k4/8/8/4q3/1N6/8/8/7K w - - 0 1", "Nc6+"],
    ],
    pin: [
      ["4k3/3q4/8/8/8/8/8/R2BK3 w - - 0 1", "Ba4"],
      ["4k3/1p6/2n5/1B6/3P4/8/8/4K3 w - - 0 1", "d5"],
      ["4k3/5p2/4n3/8/5P2/8/8/4RK2 w - - 0 1", "f5"],
      ["4k3/8/8/8/4q3/8/5PPP/R4K2 w - - 0 1", "Re1"],
      ["4k3/3r4/8/8/8/8/8/R2BK3 w - - 0 1", "Ba4"],
    ],
    skewer: [
      ["q3k3/8/8/8/8/8/8/4K2R w - - 0 1", "Rh8+"],
      ["7q/8/8/4k3/8/8/8/4B1K1 w - - 0 1", "Bc3+"],
      ["4q3/8/8/8/4k3/8/8/R5K1 w - - 0 1", "Re1+"],
      ["8/8/8/8/8/q3k3/8/4K2R w - - 0 1", "Rh3+"],
      ["7q/8/8/8/3k4/8/8/2Q1K3 w - - 0 1", "Qa1+ Qb2+"],
    ],
    discovered: [
      ["4k3/8/q7/8/4N3/8/8/4R1K1 w - - 0 1", "Nc5+"],
      ["4k3/8/8/8/q7/8/4B3/4R1K1 w - - 0 1", "Bb5+ Bd1+"],
      ["4k3/8/8/1q6/8/8/4N3/4R1K1 w - - 0 1", "Nc3+ Nd4+"],
      ["4k3/8/2R5/8/B6q/8/8/3K4 w - - 0 1", "Rc4+"],
      ["6k1/8/8/8/2q5/8/6B1/6RK w - - 0 1", "Bd5+ Bf1+"],
    ],
  };

  /*
    Espelho a↔h: a mesma ideia do outro lado do tabuleiro dobra o banco
    sem perder a correção (as regras são simétricas assim, menos o
    roque — por isso o espelho perde os direitos de roque).
  */
  const mirrorSquare = (name) =>
    Chess.FILES[7 - Chess.FILES.indexOf(name[0])] + name[1];
  function mirrorFEN(fen) {
    const [rows, turn] = fen.split(" ");
    const flipped = rows
      .split("/")
      .map((row) => [...row].reverse().join(""))
      .join("/");
    return `${flipped} ${turn} - - 0 1`;
  }
  const mirrorUci = (uci) =>
    mirrorSquare(uci.slice(0, 2)) +
    mirrorSquare(uci.slice(2, 4)) +
    uci.slice(4);

  // Todas as variações (original e espelhada) de um tema, com lances em "de-para".
  function puzzlesOf(motif) {
    const list = [];
    for (const item of PUZZLES[motif]) {
      const [fen, sans = ""] = Array.isArray(item) ? item : [item];
      const pos = Chess.parseFEN(fen);
      const answers = sans
        .split(" ")
        .filter(Boolean)
        .map((text) => {
          const m = Chess.parseSAN(pos, text);
          if (!m) throw new Error(`${motif}: ${text} não é lance em ${fen}`);
          return uciOf(m);
        });
      list.push({ fen, answers });
      list.push({ fen: mirrorFEN(fen), answers: answers.map(mirrorUci) });
    }
    return list;
  }

  function makePuzzle(level, rng) {
    const motif = Array.isArray(level.motif)
      ? pick(rng, level.motif)
      : (level.motif ?? `mate${level.n}`);
    const { fen, answers } = pick(rng, puzzlesOf(motif));
    if (motif.startsWith("mate"))
      return { kind: "mate", n: Number(motif.slice(4)), fen, answers: [] };
    return { kind: "tactic", motif, fen, answers };
  }

  /*
    Os lances bons numa posição do exercício, no passo `step` (0 = o
    primeiro lance do jogador, 1 = depois da resposta do computador):
    - mate: no passo 0, os que forçam mate em n; no 1, os que dão mate;
    - tática: no passo 0, os lances do banco; no 1, os que o motor acha
      tão bons quanto o melhor (em geral, a captura que ganha).
  */
  const TOLERANCE = 60; // centésimos de peão

  function goodMoves(q, pos, step) {
    const all = Chess.moves(pos);
    if (q.kind === "mate")
      return step === 0 ? Engine.matesIn(pos, q.n) : Engine.matesIn(pos, 1);
    if (step === 0) return all.filter((m) => q.answers.includes(uciOf(m)));
    const scored = Engine.scoreMoves(pos, 2);
    return scored
      .filter((s) => s.score >= scored[0].score - TOLERANCE)
      .map((s) => s.move);
  }

  // Quantos lances do jogador o exercício tem.
  const stepsOf = (q) => (q.kind === "mate" ? q.n : 2);

  // A resposta do computador depois de um lance certo do jogador.
  function replyTo(q, after) {
    if (q.kind === "mate") return Engine.bestDefense(after, q.n - 1);
    return Engine.bestMove(after, { depth: 3 }).move;
  }

  // A linha completa (para a demonstração e o teste): jogador, computador, jogador.
  function puzzleLine(q) {
    let pos = Chess.parseFEN(q.fen);
    const line = [];
    for (let step = 0; step < stepsOf(q); step++) {
      const move = goodMoves(q, pos, step)[0];
      line.push(uciOf(move));
      pos = Chess.play(pos, move);
      if (step + 1 < stepsOf(q)) {
        const reply = replyTo(q, pos);
        line.push(uciOf(reply));
        pos = Chess.play(pos, reply);
      }
    }
    return line;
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
    PUZZLES,
    puzzlesOf,
    goodMoves,
    stepsOf,
    replyTo,
    puzzleLine,
  };

  if (typeof module === "object" && module.exports) module.exports = Lessons;
  else window.Lessons = Lessons;
})();
