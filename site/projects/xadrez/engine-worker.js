/*
  engine-worker.js: o motor rodando num Web Worker.

  JavaScript na página roda numa linha só (a "thread principal"): se o
  motor pensa 1 segundo ali, a página congela 1 segundo — nada de
  clique, nada de animação. Um Worker é outra linha, sem acesso à tela:
  recebe a posição por mensagem (postMessage), pensa à vontade e
  devolve o lance. importScripts carrega os mesmos chess.js e engine.js
  da página (eles se registram em globalThis, que aqui é o Worker).
*/
importScripts("chess.js", "engine.js");

onmessage = ({ data }) => {
  const { id, fen, depth, noise } = data;
  const best = Engine.bestMove(Chess.parseFEN(fen), { depth, noise });
  const m = best?.move;
  postMessage({
    id,
    from: m?.from,
    to: m?.to,
    promotion: m?.promotion ?? null,
  });
};
