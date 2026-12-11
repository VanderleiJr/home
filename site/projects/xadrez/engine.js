/*
  engine.js: um motor de xadrez pequeno (navegador + Node).

  Serve a duas coisas: conferir os exercícios de mate e tática (o teste
  e as respostas do jogador) e, mais tarde, jogar contra você — fraco
  de propósito. Tudo em cima das regras do chess.js.

  As ideias, das mais simples às mais espertas:
  - avaliação: soma o valor das peças (peão 100, cavalo 320...) e um
    bônus pela casa (cavalo no centro vale mais que no canto);
  - negamax: "o melhor para mim é o pior para você". Uma função só,
    trocando o sinal a cada lance, serve aos dois lados;
  - poda alfa-beta: se um lance já é pior do que outro que o
    adversário tinha, não adianta ver o resto dele — corta;
  - quiescência: no fim da busca, continua só com capturas, para não
    parar no meio de uma troca ("ganhei a dama!"... e ela é retomada);
  - ordem dos lances: capturas de peça grande com peça pequena
    primeiro (MVV-LVA), o que faz a poda cortar muito mais cedo.
*/
(() => {
  const Chess =
    typeof module === "object" && module.exports
      ? require("./chess.js")
      : globalThis.Chess;
  const { fileOf, rankOf, typeOf, colorOf } = Chess;

  const VALUE = { P: 100, N: 320, B: 330, R: 500, Q: 900, K: 0 };
  const MATE = 100000;

  // Distância ao centro: 0 nas 4 casas centrais, 3 nas bordas.
  const edge = (sq) =>
    Math.max(Math.abs(fileOf(sq) - 3.5), Math.abs(rankOf(sq) - 3.5)) - 0.5;

  /*
    Bônus por casa, em centésimos de peão. Pequenos de propósito: o
    material manda; a casa só desempata entre lances parecidos.
  */
  function placeBonus(p, sq, endgame) {
    const type = typeOf(p);
    const ahead = colorOf(p) === "w" ? rankOf(sq) : 7 - rankOf(sq);
    if (type === "P") return ahead * ahead * 2 + (edge(sq) < 1 ? 10 : 0);
    if (type === "N") return 15 - edge(sq) * 12;
    if (type === "B" || type === "Q") return 8 - edge(sq) * 4;
    if (type === "R") return ahead === 6 ? 20 : 0;
    // Rei: escondido no começo, ativo no final.
    if (type === "K")
      return endgame ? 20 - edge(sq) * 10 : ahead === 0 ? 10 : -20;
    return 0;
  }

  // Avaliação do ponto de vista de quem joga (positivo = bom para ele).
  function evaluate(pos) {
    let queens = 0;
    for (const p of pos.board) if (p && typeOf(p) === "Q") queens++;
    const endgame = queens === 0;
    let score = 0;
    pos.board.forEach((p, sq) => {
      if (!p) return;
      const v = VALUE[typeOf(p)] + placeBonus(p, sq, endgame);
      score += colorOf(p) === "w" ? v : -v;
    });
    return pos.turn === "w" ? score : -score;
  }

  // MVV-LVA: vítima mais valiosa, atacante menos valioso, primeiro.
  function order(list) {
    const key = (m) =>
      (m.captured
        ? 10 * VALUE[typeOf(m.captured)] - VALUE[typeOf(m.piece)]
        : -10000) + (m.promotion ? VALUE[typeOf(m.promotion)] : 0);
    return list.sort((a, b) => key(b) - key(a));
  }

  // Contador de posições visitadas: o limite evita travar o navegador.
  let nodes = 0;

  function quiesce(pos, alpha, beta, ply) {
    nodes++;
    const stand = evaluate(pos);
    if (stand >= beta) return beta;
    if (stand > alpha) alpha = stand;
    if (ply > 8) return alpha;
    for (const m of order(
      Chess.moves(pos).filter((x) => x.captured || x.promotion),
    )) {
      const score = -quiesce(Chess.play(pos, m), -beta, -alpha, ply + 1);
      if (score >= beta) return beta;
      if (score > alpha) alpha = score;
    }
    return alpha;
  }

  function negamax(pos, depth, alpha, beta, ply) {
    nodes++;
    const list = Chess.moves(pos);
    if (!list.length) return Chess.inCheck(pos) ? -(MATE - ply) : 0;
    if (pos.half >= 100) return 0;
    if (depth <= 0) return quiesce(pos, alpha, beta, ply);
    for (const m of order(list)) {
      const score = -negamax(
        Chess.play(pos, m),
        depth - 1,
        -beta,
        -alpha,
        ply + 1,
      );
      if (score >= beta) return beta;
      if (score > alpha) alpha = score;
    }
    return alpha;
  }

  /*
    A nota de cada lance da posição, buscando `depth` lances à frente.
    Janela cheia (sem poda entre os lances da raiz): precisamos da nota
    exata de todos para comparar e, nos níveis fáceis, sortear entre
    os parecidos.
  */
  function scoreMoves(pos, depth) {
    nodes = 0;
    return order(Chess.moves(pos))
      .map((move) => ({
        move,
        score: -negamax(
          Chess.play(pos, move),
          depth - 1,
          -Infinity,
          Infinity,
          1,
        ),
      }))
      .sort((a, b) => b.score - a.score);
  }

  /*
    Escolhe um lance. `noise` (em centésimos de peão) deixa o motor
    sortear entre os lances quase tão bons quanto o melhor: é o que
    faz um nível "fácil" errar como gente.
  */
  function bestMove(pos, { depth = 2, noise = 0, rng = Math.random } = {}) {
    nodes = 0;
    /*
      Janela na raiz: só interessam os lances a até `noise` do melhor.
      Cada lance é buscado com alfa = (melhor até agora − noise): os
      piores "falham por baixo" logo, e a poda corta quase tudo deles.
    */
    let best = -Infinity;
    const near = [];
    for (const move of order(Chess.moves(pos))) {
      const alpha = best - noise - 1;
      const score = -negamax(
        Chess.play(pos, move),
        depth - 1,
        -Infinity,
        -alpha,
        1,
      );
      if (score <= alpha) continue;
      near.push({ move, score });
      best = Math.max(best, score);
    }
    if (!near.length) return null;
    const good = near.filter((s) => s.score >= best - noise);
    return good[Math.floor(rng() * good.length)];
  }

  /*
    Mate forçado em n: quem joga dá mate em até n lances seus, faça o
    adversário o que fizer? Busca exata (sem avaliação nenhuma): um
    lance serve se dá mate já, ou se TODAS as respostas deixam mate em
    n - 1. Devolve os primeiros lances que funcionam.
  */
  function matesIn(pos, n) {
    return Chess.moves(pos).filter((m) => forcesMate(Chess.play(pos, m), n));
  }

  // Depois do nosso lance (vez do adversário): ainda é mate em até n?
  function forcesMate(after, n) {
    const replies = Chess.moves(after);
    if (!replies.length) return Chess.inCheck(after);
    if (n <= 1) return false;
    return replies.every(
      (r) => matesIn(Chess.play(after, r), n - 1).length > 0,
    );
  }

  /*
    A melhor defesa contra um mate: a resposta que adia o mate o máximo
    (ou que escapa, se o lance do jogador não forçava nada).
  */
  function bestDefense(after, n) {
    const replies = Chess.moves(after);
    let best = null;
    let longest = -1;
    for (const r of replies) {
      const next = Chess.play(after, r);
      let k = 1;
      while (k <= n && !matesIn(next, k).length) k++;
      if (k > longest) {
        longest = k;
        best = r;
      }
    }
    return best;
  }

  const Engine = {
    VALUE,
    MATE,
    evaluate,
    scoreMoves,
    bestMove,
    matesIn,
    forcesMate,
    bestDefense,
    get nodes() {
      return nodes;
    },
  };

  // globalThis: a mesma linha serve à página (window) e ao Web Worker (self).
  if (typeof module === "object" && module.exports) module.exports = Engine;
  else globalThis.Engine = Engine;
})();
