/*
  chess.js: as regras do xadrez, sem desenho nenhum (navegador + Node).

  Representação: um array de 64 casas, índice = fileira × 8 + coluna,
  com a1 = 0, h1 = 7, a8 = 56 e h8 = 63. Cada casa guarda uma letra da
  notação FEN ("P N B R Q K" para as brancas, minúsculas para as pretas)
  ou null. Motores fortes usam bitboards (um inteiro de 64 bits por tipo
  de peça) para ganhar velocidade; aqui o array é mais fácil de ler, e
  para ensinar e para um adversário fraco de propósito ele basta.

  Uma posição é um objeto simples e imutável: play() devolve uma cópia.
    { board, turn: "w"|"b", castling: "KQkq", ep: casa|-1, half, full }
  ep = casa de en passant (a casa "pulada" pelo peão que andou duas).

  Lance: { from, to, piece, captured, promotion, flag }
  flag: "" normal · "d" peão andou duas · "e" en passant ·
        "k" roque pequeno · "q" roque grande.
*/
(() => {
  const START = "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1";
  const FILES = "abcdefgh";

  const fileOf = (sq) => sq & 7;
  const rankOf = (sq) => sq >> 3;
  const squareName = (sq) => FILES[fileOf(sq)] + (rankOf(sq) + 1);
  function squareIndex(name) {
    const f = FILES.indexOf(name[0]);
    const r = Number(name[1]) - 1;
    return f < 0 || !(r >= 0 && r < 8) || name.length !== 2 ? -1 : r * 8 + f;
  }

  const colorOf = (p) => (p === p.toUpperCase() ? "w" : "b");
  const typeOf = (p) => p.toUpperCase();
  const other = (c) => (c === "w" ? "b" : "w");

  // ---------- FEN ----------

  /*
    FEN (Forsyth-Edwards Notation): uma linha de texto descreve a
    posição inteira — peças da 8ª fileira para a 1ª (números = casas
    vazias), de quem é a vez, roques possíveis, casa de en passant e
    os dois relógios de lances. É o "formato de arquivo" do xadrez.
  */
  function parseFEN(fen) {
    const [rows, turn = "w", castling = "-", ep = "-", half, full] = fen
      .trim()
      .split(/\s+/);
    const board = new Array(64).fill(null);
    const ranks = rows.split("/");
    if (ranks.length !== 8) throw new Error(`FEN inválido: ${fen}`);
    ranks.forEach((row, i) => {
      let f = 0;
      for (const ch of row) {
        if (/\d/.test(ch)) f += Number(ch);
        else if (/[pnbrqk]/i.test(ch)) board[(7 - i) * 8 + f++] = ch;
        else throw new Error(`FEN inválido: ${fen}`);
      }
      if (f !== 8) throw new Error(`FEN inválido: ${fen}`);
    });
    return {
      board,
      turn,
      castling: castling === "-" ? "" : castling,
      ep: ep === "-" ? -1 : squareIndex(ep),
      half: Number(half) || 0,
      full: Number(full) || 1,
    };
  }

  function toFEN(pos) {
    const rows = [];
    for (let r = 7; r >= 0; r--) {
      let row = "";
      let empty = 0;
      for (let f = 0; f < 8; f++) {
        const p = pos.board[r * 8 + f];
        if (!p) empty++;
        else {
          if (empty) row += empty;
          row += p;
          empty = 0;
        }
      }
      rows.push(row + (empty || ""));
    }
    return [
      rows.join("/"),
      pos.turn,
      pos.castling || "-",
      pos.ep < 0 ? "-" : squareName(pos.ep),
      pos.half,
      pos.full,
    ].join(" ");
  }

  // A posição sem os relógios: duas posições "iguais" para a repetição.
  const keyOf = (pos) => toFEN(pos).split(" ").slice(0, 4).join(" ");

  // ---------- Ataques ----------

  // Direções como [coluna, fileira]: andar por coordenadas evita que um
  // lance "dê a volta" da coluna h para a coluna a da fileira de cima.
  const ROOK_DIRS = [
    [1, 0],
    [-1, 0],
    [0, 1],
    [0, -1],
  ];
  const BISHOP_DIRS = [
    [1, 1],
    [1, -1],
    [-1, 1],
    [-1, -1],
  ];
  const KING_DIRS = [...ROOK_DIRS, ...BISHOP_DIRS];
  const KNIGHT_JUMPS = [
    [1, 2],
    [2, 1],
    [2, -1],
    [1, -2],
    [-1, -2],
    [-2, -1],
    [-2, 1],
    [-1, 2],
  ];

  // A casa a (df, dr) de sq, ou -1 se sair do tabuleiro.
  function step(sq, df, dr) {
    const f = fileOf(sq) + df;
    const r = rankOf(sq) + dr;
    return f < 0 || f > 7 || r < 0 || r > 7 ? -1 : r * 8 + f;
  }

  /*
    A casa sq é atacada pela cor `by`? Em vez de gerar os lances de
    todas as peças inimigas, olhamos "de dentro para fora": de sq
    saímos como um cavalo, um bispo, uma torre... e vemos se a peça
    que encontramos é justamente desse tipo. Bem mais barato.
  */
  function attacked(board, sq, by) {
    const own = (p, type) => p && colorOf(p) === by && typeOf(p) === type;
    // Peão branco ataca para cima: está uma fileira ABAIXO da casa.
    const pawnDr = by === "w" ? -1 : 1;
    for (const df of [-1, 1]) {
      const s = step(sq, df, pawnDr);
      if (s >= 0 && own(board[s], "P")) return true;
    }
    for (const [df, dr] of KNIGHT_JUMPS) {
      const s = step(sq, df, dr);
      if (s >= 0 && own(board[s], "N")) return true;
    }
    for (const [df, dr] of KING_DIRS) {
      const s = step(sq, df, dr);
      if (s >= 0 && own(board[s], "K")) return true;
    }
    const slide = (dirs, types) =>
      dirs.some(([df, dr]) => {
        for (let s = step(sq, df, dr); s >= 0; s = step(s, df, dr)) {
          const p = board[s];
          if (!p) continue;
          return colorOf(p) === by && types.includes(typeOf(p));
        }
        return false;
      });
    return slide(ROOK_DIRS, "RQ") || slide(BISHOP_DIRS, "BQ");
  }

  const kingSquare = (board, color) => board.indexOf(color === "w" ? "K" : "k");

  function inCheck(pos, color = pos.turn) {
    const k = kingSquare(pos.board, color);
    return k >= 0 && attacked(pos.board, k, other(color));
  }

  // ---------- Geração de lances ----------

  /*
    Primeiro os lances "pseudolegais" (como a peça anda, sem olhar o
    próprio rei); depois jogamos cada um e descartamos os que deixam o
    rei em xeque. Assim cravadas, xeques descobertos e en passant
    perigosos ficam certos sem nenhuma regra especial.
  */
  function pseudoMoves(pos) {
    const { board, turn } = pos;
    const list = [];
    const add = (from, to, flag = "", promotion = null) =>
      list.push({
        from,
        to,
        piece: board[from],
        captured: flag === "e" ? (turn === "w" ? "p" : "P") : board[to],
        promotion,
        flag,
      });

    for (let from = 0; from < 64; from++) {
      const p = board[from];
      if (!p || colorOf(p) !== turn) continue;
      const type = typeOf(p);
      const enemy = (s) => board[s] && colorOf(board[s]) !== turn;

      if (type === "P") {
        const dr = turn === "w" ? 1 : -1;
        const startRank = turn === "w" ? 1 : 6;
        const lastRank = turn === "w" ? 7 : 0;
        // Chegou à última fileira: um lance para cada peça possível.
        const pawnTo = (to, flag = "") => {
          if (rankOf(to) === lastRank)
            for (const promo of "QRBN")
              add(from, to, flag, turn === "w" ? promo : promo.toLowerCase());
          else add(from, to, flag);
        };
        const one = step(from, 0, dr);
        if (one >= 0 && !board[one]) {
          pawnTo(one);
          const two = step(one, 0, dr);
          if (rankOf(from) === startRank && !board[two]) add(from, two, "d");
        }
        for (const df of [-1, 1]) {
          const to = step(from, df, dr);
          if (to < 0) continue;
          if (enemy(to)) pawnTo(to);
          else if (to === pos.ep) add(from, to, "e");
        }
      } else if (type === "N" || type === "K") {
        for (const [df, dr] of type === "N" ? KNIGHT_JUMPS : KING_DIRS) {
          const to = step(from, df, dr);
          if (to >= 0 && (!board[to] || enemy(to))) add(from, to);
        }
      } else {
        const dirs =
          type === "R"
            ? ROOK_DIRS
            : type === "B"
              ? BISHOP_DIRS
              : [...ROOK_DIRS, ...BISHOP_DIRS];
        for (const [df, dr] of dirs)
          for (let to = step(from, df, dr); to >= 0; to = step(to, df, dr)) {
            if (board[to]) {
              if (enemy(to)) add(from, to);
              break;
            }
            add(from, to);
          }
      }
    }

    /*
      Roque: o rei anda duas casas em direção à torre e ela pula para o
      outro lado. Só vale se nenhum dos dois andou (o direito em
      `castling`), se as casas entre eles estão vazias e se o rei não
      está, não passa e não chega em casa atacada.
    */
    const home = turn === "w" ? 0 : 56;
    const enemyColor = other(turn);
    const rights =
      turn === "w"
        ? pos.castling.replace(/[a-z]/g, "")
        : pos.castling.replace(/[A-Z]/g, "").toUpperCase();
    const free = (...files) => files.every((f) => !board[home + f]);
    const safe = (...files) =>
      files.every((f) => !attacked(board, home + f, enemyColor));
    if (board[home + 4] === (turn === "w" ? "K" : "k")) {
      if (rights.includes("K") && free(5, 6) && safe(4, 5, 6))
        add(home + 4, home + 6, "k");
      if (rights.includes("Q") && free(1, 2, 3) && safe(4, 3, 2))
        add(home + 4, home + 2, "q");
    }
    return list;
  }

  function moves(pos) {
    return pseudoMoves(pos).filter((m) => !inCheck(play(pos, m), pos.turn));
  }

  // ---------- Jogar um lance ----------

  // Casas que, se uma peça sai ou é capturada nelas, tiram um direito de roque.
  const CASTLE_LOSS = { 0: "Q", 4: "KQ", 7: "K", 56: "q", 60: "kq", 63: "k" };

  function play(pos, m) {
    const board = pos.board.slice();
    board[m.to] = m.promotion || board[m.from];
    board[m.from] = null;
    if (m.flag === "e") board[m.to + (pos.turn === "w" ? -8 : 8)] = null;
    if (m.flag === "k") {
      board[m.to - 1] = board[m.to + 1];
      board[m.to + 1] = null;
    }
    if (m.flag === "q") {
      board[m.to + 1] = board[m.to - 2];
      board[m.to - 2] = null;
    }
    let castling = pos.castling;
    for (const sq of [m.from, m.to])
      for (const ch of CASTLE_LOSS[sq] || "")
        castling = castling.replace(ch, "");
    const reset = typeOf(m.piece) === "P" || m.captured;
    return {
      board,
      turn: other(pos.turn),
      castling,
      ep: m.flag === "d" ? (m.from + m.to) / 2 : -1,
      half: reset ? 0 : pos.half + 1,
      full: pos.full + (pos.turn === "b" ? 1 : 0),
    };
  }

  // ---------- Fim de jogo ----------

  /*
    Material insuficiente: nenhum lance pode dar mate. Rei contra rei,
    rei e uma peça menor contra rei, ou bispos só de uma cor de casa.
  */
  function insufficient(board) {
    const rest = [];
    board.forEach((p, sq) => p && typeOf(p) !== "K" && rest.push([p, sq]));
    if (rest.some(([p]) => "PRQ".includes(typeOf(p)))) return false;
    if (rest.length <= 1) return true;
    const shade = (sq) => (fileOf(sq) + rankOf(sq)) % 2;
    return (
      rest.every(([p]) => typeOf(p) === "B") &&
      rest.every(([, sq]) => shade(sq) === shade(rest[0][1]))
    );
  }

  /*
    Como a partida está: "checkmate", "stalemate" (afogado: sem lances
    e sem xeque = empate), "fifty" (50 lances de cada lado sem peão
    andar nem captura), "insufficient", "repetition" (a mesma posição
    pela 3ª vez; `keys` = keyOf() das posições anteriores), "check" ou
    null (jogo segue normal).
  */
  function status(pos, keys = []) {
    const check = inCheck(pos);
    if (!moves(pos).length) return check ? "checkmate" : "stalemate";
    if (pos.half >= 100) return "fifty";
    if (insufficient(pos.board)) return "insufficient";
    const key = keyOf(pos);
    if (keys.filter((k) => k === key).length >= 2) return "repetition";
    return check ? "check" : null;
  }

  // ---------- Notação algébrica (SAN) ----------

  /*
    SAN: letra da peça (peão não tem), casa de destino, "x" quando
    captura, "+" xeque, "#" mate, "=D" promoção, O-O / O-O-O roques.
    Se duas peças iguais podem ir à mesma casa, entra a coluna (ou a
    fileira) de onde saiu: Cbd2. As letras mudam com o idioma
    (inglês K Q R B N, português R D T B C): `letters` = "KQRBN" traduzido.
  */
  function letterOf(type, letters) {
    return letters["KQRBN".indexOf(type)];
  }

  function san(pos, m, letters = "KQRBN") {
    let text;
    if (m.flag === "k") text = "O-O";
    else if (m.flag === "q") text = "O-O-O";
    else {
      const type = typeOf(m.piece);
      const capture = m.captured ? "x" : "";
      if (type === "P") {
        text = (capture ? FILES[fileOf(m.from)] + "x" : "") + squareName(m.to);
        if (m.promotion) text += "=" + letterOf(typeOf(m.promotion), letters);
      } else {
        const rivals = moves(pos).filter(
          (o) => o.piece === m.piece && o.to === m.to && o.from !== m.from,
        );
        let from = "";
        if (rivals.length) {
          if (rivals.every((o) => fileOf(o.from) !== fileOf(m.from)))
            from = FILES[fileOf(m.from)];
          else if (rivals.every((o) => rankOf(o.from) !== rankOf(m.from)))
            from = String(rankOf(m.from) + 1);
          else from = squareName(m.from);
        }
        text = letterOf(type, letters) + from + capture + squareName(m.to);
      }
    }
    const after = play(pos, m);
    if (inCheck(after)) text += moves(after).length ? "+" : "#";
    return text;
  }

  // Lê um lance escrito (com ou sem +, #, "=", aceitando 0-0): o lance ou null.
  function parseSAN(pos, text, letters = "KQRBN") {
    const clean = (s) =>
      s
        .trim()
        .replace(/[+#!?]/g, "")
        .replace(/0/g, "O")
        .replace(/=/g, "")
        .replace(/[–—]/g, "-");
    const wanted = clean(text);
    return (
      moves(pos).find((m) => clean(san(pos, m, letters)) === wanted) || null
    );
  }

  // ---------- perft ----------

  /*
    perft ("performance test"): conta todas as sequências de lances
    legais até certa profundidade. Os números certos de várias posições
    são conhecidos; se o nosso gerador bate com eles, roque, en passant,
    promoção e cravadas estão certos. É o teste clássico de todo motor.
  */
  function perft(pos, depth) {
    if (depth === 0) return 1;
    const list = moves(pos);
    if (depth === 1) return list.length;
    let total = 0;
    for (const m of list) total += perft(play(pos, m), depth - 1);
    return total;
  }

  const Chess = {
    START,
    FILES,
    fileOf,
    rankOf,
    squareName,
    squareIndex,
    colorOf,
    typeOf,
    other,
    parseFEN,
    toFEN,
    keyOf,
    attacked,
    inCheck,
    moves,
    play,
    status,
    insufficient,
    san,
    parseSAN,
    perft,
  };

  if (typeof module === "object" && module.exports) module.exports = Chess;
  else globalThis.Chess = Chess;
})();
