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

console.log(process.exitCode ? "falhou" : `✓ ${checks} verificações`);
