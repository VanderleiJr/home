/*
  check.js: testa o bola.exe sem navegador.

  uso: node tools/bola/check.js   (ou: npm run bola:check)

  - balanceamento: centenas de lutas com semente para cada confronto.
    Espelho (mesma classe) fica perto de 50%; quem tem vantagem de
    classe vence mais, mas não sempre — senão apostar não teria graça;
  - física: nenhuma bola sai da arena e quase nenhuma luta vai ao tempo;
  - apostas: pagamento e empréstimo (bets.js).

  "--tabela" só imprime as porcentagens (para ajustar os números).
*/
const assert = require("node:assert/strict");
const Arena = require("../../site/projects/bola/arena.js");
const Bets = require("../../site/projects/bola/bets.js");

const FIGHTS = 400;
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

// Taxa de vitória de A contra B, tempo médio e lutas que foram ao tempo.
function matchup(classA, classB) {
  let wins = 0;
  let draws = 0;
  let time = 0;
  let timeouts = 0;
  for (let seed = 1; seed <= FIGHTS; seed++) {
    const end = Arena.simulate(classA, classB, seed * 7919);
    if (end.winner === "a") wins++;
    if (end.winner === "draw") draws++;
    time += end.time;
    if (end.time >= Arena.TIME_LIMIT) timeouts++;
  }
  const decided = FIGHTS - draws;
  return {
    rate: wins / decided,
    time: time / FIGHTS,
    timeouts: timeouts / FIGHTS,
  };
}

const ids = Arena.CLASS_IDS;
const table = [];
for (const a of ids) {
  for (const b of ids) {
    const r = matchup(a, b);
    table.push({ a, b, ...r });
    const pct = (x) => `${(x * 100).toFixed(0)}%`;
    if (process.argv.includes("--tabela"))
      console.log(
        `${a.padEnd(8)} × ${b.padEnd(8)} ${pct(r.rate).padStart(4)}  ${r.time.toFixed(1)}s  tempo esgotado ${pct(r.timeouts)}`,
      );
  }
}

for (const r of table) {
  const name = `${r.a} × ${r.b}`;
  if (r.a === r.b)
    check(`espelho equilibrado: ${name}`, () =>
      assert.ok(r.rate > 0.4 && r.rate < 0.6, `${(r.rate * 100).toFixed(0)}%`),
    );
  else if (Arena.BEATS[r.a] === r.b)
    check(`vantagem pesa, sem decidir: ${name}`, () =>
      assert.ok(
        r.rate > 0.58 && r.rate < 0.78,
        `${(r.rate * 100).toFixed(0)}%`,
      ),
    );
  check(`luta acaba antes do tempo: ${name}`, () =>
    assert.ok(r.timeouts < 0.1, `${(r.timeouts * 100).toFixed(0)}% no tempo`),
  );
  check(`luta nem rápida nem longa demais: ${name}`, () =>
    assert.ok(r.time > 8 && r.time < 50, `${r.time.toFixed(1)}s`),
  );
}

// Bolas sempre dentro da arena, passo a passo.
check("bolas dentro da arena", () => {
  for (let seed = 1; seed <= 50; seed++) {
    const state = Arena.create("warrior", "warrior", seed);
    while (!state.over) {
      Arena.step(state);
      for (const b of state.balls) {
        assert.ok(b.x >= b.r - 0.5 && b.x <= Arena.SIZE - b.r + 0.5);
        assert.ok(b.y >= b.r - 0.5 && b.y <= Arena.SIZE - b.r + 0.5);
      }
    }
  }
});

// Mesma semente, mesma luta.
check("luta determinística", () => {
  const x = Arena.simulate("mage", "archer", 123);
  const y = Arena.simulate("mage", "archer", 123);
  assert.equal(x.time, y.time);
  assert.equal(x.winner, y.winner);
});

// ---------- Apostas ----------

check("acertar paga +75%", () => {
  const w = Bets.place({ coins: 100, debt: 0 }, 40);
  assert.deepEqual(w, { coins: 60, debt: 0 });
  const r = Bets.settle(w, 40, "win");
  assert.equal(r.prize, 70);
  assert.deepEqual(r.wallet, { coins: 130, debt: 0 });
});

check("errar perde tudo; empate devolve", () => {
  assert.deepEqual(Bets.settle({ coins: 60, debt: 0 }, 40, "lose").wallet, {
    coins: 60,
    debt: 0,
  });
  assert.deepEqual(Bets.settle({ coins: 60, debt: 0 }, 40, "tie").wallet, {
    coins: 100,
    debt: 0,
  });
});

check("aposta só inteira, de 1 até o saldo", () => {
  const w = { coins: 10, debt: 0 };
  assert.ok(Bets.canBet(w, 1) && Bets.canBet(w, 10));
  assert.ok(!Bets.canBet(w, 0) && !Bets.canBet(w, 11) && !Bets.canBet(w, 2.5));
  assert.throws(() => Bets.place(w, 11));
});

check("empréstimo só zerado; 10% de cada prêmio paga a dívida", () => {
  assert.ok(!Bets.canBorrow({ coins: 1, debt: 0 }));
  let w = Bets.borrow({ coins: 0, debt: 0 });
  assert.deepEqual(w, { coins: 100, debt: 100 });
  w = Bets.place(w, 100);
  const r = Bets.settle(w, 100, "win"); // prêmio 175 → 18 para a dívida
  assert.equal(r.toDebt, 18);
  assert.deepEqual(r.wallet, { coins: 157, debt: 82 });
  // Dívida pequena: paga só o que falta.
  const last = Bets.settle({ coins: 0, debt: 3 }, 100, "win");
  assert.deepEqual(last.wallet, { coins: 172, debt: 0 });
});

check("carteira salva estranha recomeça", () => {
  assert.deepEqual(Bets.normalize(null), Bets.fresh());
  assert.deepEqual(Bets.normalize({ coins: -5, debt: 0 }), Bets.fresh());
  assert.deepEqual(Bets.normalize({ coins: 7, debt: 2 }), {
    coins: 7,
    debt: 2,
  });
});

console.log(process.exitCode ? "falhou" : `✓ ${checks} verificações`);
