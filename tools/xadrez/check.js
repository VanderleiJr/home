/*
  check.js: testa as regras do xadrez.exe (site/projects/xadrez/chess.js)
  sem navegador.

  uso: node tools/xadrez/check.js   (ou: npm run xadrez:check)

  - perft: o número de sequências de lances legais em posições famosas
    (valores publicados no Chess Programming Wiki). Bater esses números
    prova roque, en passant, promoção, cravadas e xeques descobertos;
  - FEN e SAN de ida e volta, e os finais de jogo (mate, afogado, empates);
  - motor: acha mates e não entrega peça de graça;
  - banco de mates e táticas: cada posição (e o espelho dela) conferida
    pelo motor — o mate existe e não há um mais curto; só os lances
    listados ganham material, e a linha inteira ganha mesmo;
  - lições: centenas de perguntas sorteadas por nível — a solução
    precisa ser legal e aceita, e um lance errado, recusado.
*/
const assert = require("node:assert/strict");
const Chess = require("../../site/projects/xadrez/chess.js");
const Lessons = require("../../site/projects/xadrez/lessons.js");
const Engine = require("../../site/projects/xadrez/engine.js");

let checks = 0;
function check(name, fn) {
  try {
    fn();
    checks++;
  } catch (error) {
    console.error(`✗ ${name}\n  ${error.message}`);
    process.exitCode = 1;
  }
}

// ---------- perft ----------

const PERFT = [
  ["inicial", Chess.START, [20, 400, 8902, 197281]],
  [
    "Kiwipete",
    "r3k2r/p1ppqpb1/bn2pnp1/3PN3/1p2P3/2N2Q1p/PPPBBPPP/R3K2R w KQkq - 0 1",
    [48, 2039, 97862],
  ],
  [
    "posição 3",
    "8/2p5/3p4/KP5r/1R3p1k/8/4P1P1/8 w - - 0 1",
    [14, 191, 2812, 43238],
  ],
  [
    "posição 4",
    "r3k2r/Pppp1ppp/1b3nbN/nP6/BBP1P3/q4N2/Pp1P2PP/R2Q1RK1 w kq - 0 1",
    [6, 264, 9467],
  ],
  [
    "posição 5",
    "rnbq1k1r/pp1Pbppp/2p5/8/2B5/8/PPP1NnPP/RNBQK2R w KQ - 1 8",
    [44, 1486, 62379],
  ],
];

for (const [name, fen, counts] of PERFT)
  check(`perft ${name}`, () => {
    const pos = Chess.parseFEN(fen);
    counts.forEach((n, i) =>
      assert.equal(Chess.perft(pos, i + 1), n, `profundidade ${i + 1}`),
    );
  });

// ---------- FEN e SAN ----------

check("FEN ida e volta", () => {
  for (const [, fen] of PERFT)
    assert.equal(Chess.toFEN(Chess.parseFEN(fen)), fen);
});

// Joga uma lista de lances em SAN e devolve a posição final.
function playAll(fen, list, letters) {
  let pos = Chess.parseFEN(fen);
  for (const text of list) {
    const m = Chess.parseSAN(pos, text, letters);
    assert.ok(m, `lance ${text} não reconhecido em ${Chess.toFEN(pos)}`);
    assert.equal(
      Chess.san(pos, m, letters).replace(/[+#]/g, ""),
      text.replace(/[+#]/g, ""),
    );
    pos = Chess.play(pos, m);
  }
  return pos;
}

check("mate do pastor", () => {
  const pos = playAll(Chess.START, [
    "e4",
    "e5",
    "Bc4",
    "Nc6",
    "Qh5",
    "Nf6",
    "Qxf7#",
  ]);
  assert.equal(Chess.status(pos), "checkmate");
});

check("notação em português", () => {
  const pos = playAll(
    Chess.START,
    ["e4", "e5", "Cf3", "Cc6", "Bb5", "a6", "O-O"],
    "RDTBC",
  );
  assert.equal(
    Chess.toFEN(pos).split(" ")[0],
    "r1bqkbnr/1ppp1ppp/p1n5/1B2p3/4P3/5N2/PPPP1PPP/RNBQ1RK1",
  );
});

check("desambiguação", () => {
  const pos = Chess.parseFEN("4k3/8/8/8/8/8/8/R4RK1 w - - 0 1");
  const m = Chess.moves(pos).find((x) => x.from === 0 && x.to === 3);
  assert.equal(Chess.san(pos, m), "Rad1");
  const knights = Chess.parseFEN("4k3/8/8/1N6/8/1N6/8/4K3 w - - 0 1");
  const n = Chess.moves(knights).find(
    (x) =>
      x.from === Chess.squareIndex("b5") && x.to === Chess.squareIndex("d4"),
  );
  assert.equal(Chess.san(knights, n), "N5d4");
});

check("en passant e promoção em SAN", () => {
  const pos = playAll("4k3/3p4/8/4P3/8/8/8/4K3 b - - 0 1", ["d5", "exd6"]);
  assert.equal(pos.board[Chess.squareIndex("d5")], null);
  playAll("8/P6k/8/8/8/8/8/4K3 w - - 0 1", ["a8=Q"]);
  playAll("8/P6k/8/8/8/8/8/4K3 w - - 0 1", ["a8=D"], "RDTBC");
});

// ---------- Fim de jogo ----------

check("afogado", () => {
  assert.equal(
    Chess.status(Chess.parseFEN("7k/5Q2/6K1/8/8/8/8/8 b - - 0 1")),
    "stalemate",
  );
});

check("material insuficiente", () => {
  assert.equal(
    Chess.status(Chess.parseFEN("8/8/4k3/8/8/3NK3/8/8 w - - 0 1")),
    "insufficient",
  );
  assert.equal(
    Chess.status(Chess.parseFEN("8/8/4k3/8/8/3RK3/8/8 w - - 0 1")),
    null,
  );
});

check("repetição", () => {
  let pos = Chess.parseFEN(Chess.START);
  const keys = [];
  for (const text of ["Nf3", "Nf6", "Ng1", "Ng8", "Nf3", "Nf6", "Ng1", "Ng8"]) {
    keys.push(Chess.keyOf(pos));
    pos = Chess.play(pos, Chess.parseSAN(pos, text));
  }
  assert.equal(Chess.status(pos, keys), "repetition");
});

// ---------- Lições ----------

// Aleatório com semente: o teste dá sempre o mesmo resultado.
let seed = 42;
const random = () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;

check("ids dos níveis únicos", () => {
  const ids = Lessons.LEVELS.map((level) => level.id);
  assert.equal(new Set(ids).size, ids.length);
});

for (const level of Lessons.LEVELS)
  check(`nível ${level.id}`, () => {
    for (
      let i = 0;
      i < (level.kind === "mate" || level.kind === "tactic" ? 20 : 120);
      i++
    ) {
      const q = Lessons.makeQuestion(level, random);
      const where = `${q.kind} ${q.fen}`;
      if (q.kind === "square") {
        assert.ok(q.target >= 0 && q.target < 64, where);
        continue;
      }
      const pos = Chess.parseFEN(q.fen);
      if (q.kind === "reach") {
        // A solução recolhe todas as estrelas dentro do limite de lances.
        let state = Lessons.reachStart(q);
        for (const uci of q.solution) {
          const m = Lessons.reachMoves(state.pos, state.from).find(
            (x) => Lessons.uciOf(x) === uci,
          );
          assert.ok(m, `${where}: lance ${uci} da solução não existe`);
          state = Lessons.reachStep(state, m);
        }
        assert.equal(state.stars.length, 0, where);
        assert.ok(state.moves <= q.limit, where);
        assert.ok(!q.stars.includes(q.from), where);
        continue;
      }
      if (q.kind === "mate" || q.kind === "tactic") {
        // A solução completa: cada lance do jogador está entre os bons.
        assert.ok(
          Lessons.puzzleLine(q).length === 2 * Lessons.stepsOf(q) - 1,
          where,
        );
        continue;
      }
      const legal = Chess.moves(pos).map(Lessons.uciOf);
      assert.equal(pos.turn, "w", where);
      assert.ok(q.answers.length, where);
      for (const uci of q.answers) {
        assert.ok(legal.includes(uci), `${where}: ${uci} ilegal`);
        assert.ok(Lessons.judge(q, uci), where);
      }
      // Sempre há um lance errado possível (senão a pergunta não pergunta nada).
      const wrong = legal.find((uci) => !q.answers.includes(uci));
      assert.ok(wrong, `${where}: todo lance é certo`);
      assert.ok(!Lessons.judge(q, wrong), where);
      // Conferências de cada tipo.
      const after = (uci) =>
        Chess.play(
          pos,
          Chess.moves(pos).find((m) => Lessons.uciOf(m) === uci),
        );
      if (q.kind === "check")
        for (const uci of q.answers)
          assert.ok(Chess.inCheck(after(uci)), where);
      if (q.kind === "escape") assert.ok(Chess.inCheck(pos), where);
      if (q.kind === "enpassant") assert.equal(pos.ep >= 0, true, where);
    }
  });

// ---------- Motor e banco de posições ----------

check("motor acha mate em 1 e em 2", () => {
  const pos = Chess.parseFEN("6k1/5ppp/8/8/8/8/8/R5K1 w - - 0 1");
  assert.equal(Chess.san(pos, Engine.bestMove(pos, { depth: 2 }).move), "Ra8#");
  const two = Chess.parseFEN("7k/8/8/8/8/8/R7/1R4K1 w - - 0 1");
  assert.deepEqual(Engine.matesIn(two, 1), []);
  assert.ok(Engine.matesIn(two, 2).length);
});

check("motor não entrega a dama", () => {
  // A dama preta ataca uma torre defendida: capturar seria perder a dama.
  const pos = Chess.parseFEN("4k3/8/8/8/1q6/8/1RP5/4K3 b - - 0 1");
  const { move } = Engine.bestMove(pos, { depth: 2 });
  assert.notEqual(Chess.squareName(move.to), "b2");
});

// Material de um lado, em centésimos (só as peças, sem bônus de casa).
const material = (pos, color) =>
  pos.board.reduce(
    (sum, p) =>
      p && Chess.colorOf(p) === color
        ? sum + Engine.VALUE[Chess.typeOf(p)]
        : sum,
    0,
  );

for (const motif of Object.keys(Lessons.PUZZLES))
  check(`banco: ${motif}`, () => {
    for (const { fen, answers } of Lessons.puzzlesOf(motif)) {
      const pos = Chess.parseFEN(fen);
      assert.equal(pos.turn, "w", fen);
      assert.ok(!Chess.inCheck(pos, "b"), `${fen}: pretas em xeque`);
      if (motif.startsWith("mate")) {
        const n = Number(motif.slice(4));
        assert.ok(Engine.matesIn(pos, n).length, `${fen}: sem mate em ${n}`);
        if (n > 1)
          assert.deepEqual(
            Engine.matesIn(pos, n - 1),
            [],
            `${fen}: mate mais curto`,
          );
        continue;
      }
      // Só os lances listados ganham: todos perto do melhor, os outros bem abaixo.
      const scored = Engine.scoreMoves(pos, 3);
      const good = scored.filter((s) =>
        answers.includes(Lessons.uciOf(s.move)),
      );
      const others = scored.filter(
        (s) => !answers.includes(Lessons.uciOf(s.move)),
      );
      assert.equal(good.length, answers.length, fen);
      assert.ok(
        good.every((s) => s.score >= scored[0].score - 60),
        `${fen}: resposta fraca`,
      );
      assert.ok(
        others[0].score <= good[0].score - 120,
        `${fen}: ${Chess.san(pos, others[0].move)} também ganha`,
      );
      // A linha inteira (jogador, motor, jogador) ganha pelo menos 2 peões de material.
      const q = { kind: "tactic", motif, fen, answers };
      let end = pos;
      for (const uci of Lessons.puzzleLine(q))
        end = Chess.play(
          end,
          Chess.moves(end).find((m) => Lessons.uciOf(m) === uci),
        );
      const gain =
        material(end, "w") -
        material(end, "b") -
        (material(pos, "w") - material(pos, "b"));
      assert.ok(gain >= 200, `${fen}: ganha só ${gain}`);
    }
  });

check("estrelas", () => {
  assert.equal(Lessons.rate(10, 10), 3);
  assert.equal(Lessons.rate(9, 10), 2);
  assert.equal(Lessons.rate(7, 10), 1);
  assert.equal(Lessons.rate(6, 10), 0);
});

console.log(process.exitCode ? "falhou" : `✓ ${checks} verificações`);
