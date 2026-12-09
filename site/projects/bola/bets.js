/*
  bets.js: as regras das apostas do bola.exe, sem nada de tela.

  A carteira é um objeto simples { coins, debt } (moedas e dívida do
  empréstimo). As funções não mudam a carteira recebida: devolvem uma
  nova. Assim a tela decide quando salvar, e o check testa fácil.

  Moedas são sempre inteiras: arredondamos para baixo o que for fração.
*/

// IIFE: os nomes daqui de dentro não vazam para os outros scripts.
(() => {
  const START = 100; // moedas de quem chega pela primeira vez
  const LOAN = 100; // valor do empréstimo
  const BONUS = 0.75; // acertou: recebe a aposta + 75% dela
  /*
    Apostar em quem tem vantagem de classe é mais seguro (ganha mais
    vezes), então paga menos: + 60%. É o mesmo raciocínio das casas de
    aposta: quanto mais provável o resultado, menor o prêmio.
  */
  const FAVORED_BONUS = 0.6;
  const DEBT_SHARE = 0.1; // parte de cada prêmio que paga a dívida

  const fresh = () => ({ coins: START, debt: 0 });

  // Aceita só o que foi salvo certinho; qualquer coisa estranha recomeça.
  function normalize(data) {
    const ok = (n) => Number.isInteger(n) && n >= 0;
    return data && ok(data.coins) && ok(data.debt)
      ? { coins: data.coins, debt: data.debt }
      : fresh();
  }

  // Aposta válida: inteira, pelo menos 1, no máximo o saldo.
  const canBet = (wallet, stake) =>
    Number.isInteger(stake) && stake >= 1 && stake <= wallet.coins;

  // O valor sai da carteira na hora de apostar (não dá para desistir).
  function place(wallet, stake) {
    if (!canBet(wallet, stake)) throw new RangeError("aposta inválida");
    return { ...wallet, coins: wallet.coins - stake };
  }

  /*
    Fim da luta. outcome: "win" (acertou), "lose" (errou) ou "tie"
    (empate: a aposta volta inteira); favored: a aposta foi em quem
    tinha vantagem (paga FAVORED_BONUS). Devolve a nova carteira e o
    detalhe para a tela: prize = o que voltou da aposta, toDebt = a
    parte do prêmio que foi para a dívida (10%, até quitar).
  */
  const bonus = (favored) => (favored ? FAVORED_BONUS : BONUS);

  function settle(wallet, stake, outcome, favored = false) {
    let prize = 0;
    let toDebt = 0;
    if (outcome === "tie") prize = stake;
    if (outcome === "win") {
      prize = stake + Math.floor(stake * bonus(favored));
      // Arredonda para cima: até um prêmio pequeno abate 1 moeda.
      toDebt = Math.min(wallet.debt, Math.ceil(prize * DEBT_SHARE));
    }
    return {
      wallet: {
        coins: wallet.coins + prize - toDebt,
        debt: wallet.debt - toDebt,
      },
      prize,
      toDebt,
    };
  }

  // Empréstimo: só para quem zerou. A dívida soma, sem juros.
  const canBorrow = (wallet) => wallet.coins === 0;
  function borrow(wallet) {
    if (!canBorrow(wallet)) throw new RangeError("ainda tem moedas");
    return { coins: LOAN, debt: wallet.debt + LOAN };
  }

  const Bets = {
    START,
    LOAN,
    BONUS,
    FAVORED_BONUS,
    bonus,
    DEBT_SHARE,
    fresh,
    normalize,
    canBet,
    place,
    settle,
    canBorrow,
    borrow,
  };

  // Node (testes) ou navegador (variável global window.Bets).
  if (typeof module === "object" && module.exports) module.exports = Bets;
  else window.Bets = Bets;
})();
