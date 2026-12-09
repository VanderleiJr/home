/*
  bola.js: a tela do bola.exe. A física e o combate ficam no arena.js;
  aqui só sorteamos a luta, rodamos o relógio e desenhamos o estado.
*/

const t = (key, vars) => i18n.t(`bola.${key}`, vars);

const canvas = document.querySelector(".arena");
const ctx = canvas.getContext("2d");
const status = document.querySelector(".status");
const fighterEls = {
  a: document.querySelector(".fighter-a"),
  b: document.querySelector(".fighter-b"),
};

const form = document.querySelector(".bet-form");
const stakeInput = form.elements.stake;
const result = document.querySelector(".result");
const nextButton = document.querySelector("[data-action=next]");
const borrowButton = document.querySelector("[data-action=borrow]");
const loanHint = document.querySelector(".loan-hint");
const pickForm = document.querySelector(".pick-form");
const betWin = document.querySelector(".win-bet");
const pickWin = document.querySelector(".win-pick");
const modeButton = document.querySelector("[data-action=mode]");
/*
  Dois modos: "bet" (luta sorteada, com aposta) e "pick" (o usuário
  escolhe os lutadores e só assiste). Cada modo tem a sua janela.
*/
let mode = "bet";

let fight = null; // estado da luta (arena.js)
let popups = []; // números de dano subindo na tela
/*
  A rodada tem quatro fases: "betting" (luta sorteada, parada,
  esperando a aposta), "countdown" (3, 2, 1), "fighting" (o relógio
  roda) e "done" (resultado na tela).
*/
let phase = "betting";
let countdown = 0; // segundos da contagem "3, 2, 1" antes da luta
const flash = { a: 0, b: 0 }; // segundos de "piscar branco" após levar dano
let shake = 0; // segundos de tremida da arena (golpes com vantagem)
let bet = null; // { side, stake } ou null (só assistindo)

// ---------- Carteira ----------

/*
  A carteira fica no localStorage: sobrevive a recarregar a página.
  O try/catch cobre navegadores que bloqueiam o armazenamento (aba
  anônima de alguns): aí o jogo funciona, só não guarda.
*/
const STORE = "bola:wallet";
let wallet = Bets.fresh();
try {
  wallet = Bets.normalize(JSON.parse(localStorage.getItem(STORE)));
} catch {}
function saveWallet() {
  try {
    localStorage.setItem(STORE, JSON.stringify(wallet));
  } catch {}
}

function renderWallet() {
  document.querySelector(".coins").textContent = t("coinsValue", {
    n: wallet.coins,
  });
  document.querySelector(".debt").textContent = t("coinsValue", {
    n: wallet.debt,
  });
  const broke = Bets.canBorrow(wallet) && phase !== "fighting";
  borrowButton.hidden = !broke;
  loanHint.hidden = !broke && wallet.debt === 0;
  stakeInput.max = Math.max(1, wallet.coins);
}

// Liga/desliga o formulário inteiro (durante a luta, nada de apostar
// nem de escolher outra luta).
function lockForm(locked) {
  for (const el of [...form.elements, ...pickForm.elements, modeButton])
    el.disabled = locked;
  if (!locked && wallet.coins === 0)
    for (const el of form.querySelectorAll(".bet-on, [data-stake], .stake"))
      el.disabled = true;
}

// ---------- Sorteio ----------

// A bola do lado dado tem vantagem de classe sobre a outra?
function favored(side) {
  const [a, b] = fight.balls;
  const [ball, enemy] = side === "a" ? [a, b] : [b, a];
  return Arena.BEATS[ball.cls].includes(enemy.cls);
}

// Prepara uma luta parada entre as duas classes (semente sorteada).
function setupFight(classA, classB) {
  fight = Arena.create(classA, classB, Math.floor(Math.random() * 2 ** 31));
  popups = [];
  phase = "betting";
  bet = null;
  for (const ball of fight.balls) renderFighter(ball);
  // Os botões de aposta dizem em quem: "Apostar no A · Mago".
  // E quanto pagam: quem tem vantagem paga menos (bets.js).
  for (const button of form.querySelectorAll(".bet-on")) {
    const ball = fight.balls.find((b) => b.side === button.value);
    button.querySelector(".bet-label").textContent = t("betOn", {
      name: fighterName(ball),
      pct: Math.round(Bets.bonus(favored(ball.side)) * 100),
    });
  }
  stakeInput.value = Math.min(Number(stakeInput.value) || 10, wallet.coins);
  result.textContent = "";
  nextButton.hidden = true;
  lockForm(false);
  renderWallet();
  status.textContent =
    mode === "pick"
      ? t("pickReady")
      : t(wallet.coins ? "placeBet" : "brokeBet");
}

// Sorteia as duas classes (pode sair espelho: guerreiro × guerreiro).
function drawFight() {
  const pick = () =>
    Arena.CLASS_IDS[Math.floor(Math.random() * Arena.CLASS_IDS.length)];
  setupFight(pick(), pick());
}

/*
  Luta escolhida: o usuário monta o confronto, então não vale apostar
  (seria fácil escolher uma luta "certa"). Os <select> vêm do
  CLASS_IDS; trocar um deles já mostra a luta parada na arena.
*/
function renderPicker() {
  for (const select of pickForm.querySelectorAll("select")) {
    const chosen = select.value;
    select.replaceChildren(
      ...Arena.CLASS_IDS.map((cls) => new Option(t(`class.${cls}`), cls)),
    );
    if (chosen) select.value = chosen;
  }
}

function showPicked() {
  const { a, b } = pickForm.elements;
  // A bolinha ao lado de cada <select> mostra a cor da classe.
  for (const select of [a, b])
    select
      .closest(".pick-side")
      .querySelector(".fighter-dot")
      .style.setProperty("--color", Arena.CLASSES[select.value].color);
  setupFight(a.value, b.value);
}

pickForm.addEventListener("change", showPicked);
pickForm.addEventListener("submit", (event) => {
  event.preventDefault();
  showPicked(); // luta nova (semente nova), mesmo repetindo o confronto
  start(null);
});

/*
  Troca de modo: esconde uma janela e mostra a outra (atributo hidden)
  e prepara a luta do novo modo. aria-pressed diz ao leitor de tela se
  o modo escolha está ligado.
*/
function setMode(next) {
  mode = next;
  betWin.hidden = mode === "pick";
  pickWin.hidden = mode !== "pick";
  modeButton.setAttribute("aria-pressed", String(mode === "pick"));
  modeButton.querySelector("span").textContent = t(
    mode === "pick" ? "modeBet" : "modePick",
  );
  if (mode === "pick") showPicked();
  else drawFight();
}

modeButton.addEventListener("click", () =>
  setMode(mode === "pick" ? "bet" : "pick"),
);

const fighterName = (ball) =>
  `${ball.side.toUpperCase()} · ${t(`class.${ball.cls}`)}`;

const COUNTDOWN = 1.8; // três números de 0,6 s

function start(newBet) {
  bet = newBet;
  phase = "countdown";
  countdown = COUNTDOWN;
  lockForm(true);
  renderWallet();
  status.textContent = bet
    ? t("betPlaced", {
        n: bet.stake,
        name: fighterName(fight.balls[bet.side === "a" ? 0 : 1]),
      })
    : t("fighting");
}

/*
  Cartão do lutador: bolinha, nome, aviso de vantagem e barra de vida.
  A barra é um <progress>: o elemento nativo para "quanto de um total",
  que leitores de tela já anunciam como porcentagem.
*/
function renderFighter(ball) {
  const enemy = fight.balls.find((other) => other !== ball);
  const dot = dotFor(ball.cls);
  // Duas linhas fixas (nome | barra): as barras de A e B ficam alinhadas.
  const head = document.createElement("span");
  head.className = "fighter-head";
  const name = document.createElement("b");
  name.textContent = fighterName(ball);
  head.append(name);
  if (Arena.BEATS[ball.cls].includes(enemy.cls)) {
    const edge = document.createElement("small");
    edge.className = "edge";
    edge.textContent = t("advantage");
    head.append(edge);
  }
  const bar = document.createElement("progress");
  bar.className = "hp";
  bar.max = ball.maxHp;
  bar.setAttribute("aria-label", t("hp", { name: name.textContent }));
  const number = document.createElement("span");
  number.className = "hp-number";
  const life = document.createElement("span");
  life.className = "fighter-life";
  life.append(bar, number);
  const info = document.createElement("span");
  info.className = "fighter-info";
  info.append(head, life);
  fighterEls[ball.side].replaceChildren(dot, info);
}

function updateBars() {
  for (const ball of fight.balls) {
    const el = fighterEls[ball.side];
    el.querySelector(".hp").value = ball.hp;
    // Meio ponto de vida aparece como 1 até zerar de verdade.
    el.querySelector(".hp-number").textContent = Math.ceil(ball.hp);
  }
}

/*
  Legenda das vantagens, montada a partir do BEATS: uma linha por
  classe, "classe › as que ela castiga". Os nomes vêm do i18n e são
  juntados com Intl.ListFormat, que põe vírgulas e o "e" do idioma.
*/
function dotFor(cls) {
  const dot = document.createElement("span");
  dot.className = "fighter-dot";
  dot.style.setProperty("--color", Arena.CLASSES[cls].color);
  return dot;
}

function renderCycle() {
  const list = document.querySelector(".cycle");
  const join = new Intl.ListFormat(i18n.lang, {
    type: "conjunction",
  });
  const items = Arena.CLASS_IDS.map((cls) => {
    const item = document.createElement("li");
    const who = document.createElement("b");
    who.append(dotFor(cls), t(`class.${cls}`));
    const beaten = Arena.BEATS[cls].map((other) => t(`class.${other}`));
    item.append(who, " › ", join.format(beaten));
    return item;
  });
  list.replaceChildren(...items);
}

function announce() {
  phase = "done";
  const winner = fight.balls.find((ball) => ball.side === fight.winner);
  status.textContent = winner
    ? t("winner", { name: fighterName(winner) })
    : t("tie");
  if (bet) {
    const outcome = !winner ? "tie" : winner.side === bet.side ? "win" : "lose";
    const settled = Bets.settle(wallet, bet.stake, outcome, bet.favored);
    wallet = settled.wallet;
    saveWallet();
    let text = t(`result.${outcome}`, { n: settled.prize, stake: bet.stake });
    if (settled.toDebt) text += " " + t("paidDebt", { n: settled.toDebt });
    result.textContent = text;
  }
  renderWallet();
  // No modo escolha o botão "Lutar!" (de novo) já está na mini janela.
  if (mode === "pick") {
    lockForm(false);
    pickForm.querySelector("button").focus();
  } else {
    nextButton.hidden = false;
    nextButton.focus();
  }
}

// ---------- Relógio ----------

/*
  Passo fixo: o requestAnimationFrame chama a cada quadro da tela (60,
  120, 144 Hz…), mas a simulação sempre avança de Arena.DT em Arena.DT.
  O tempo que sobra fica guardado em "pending" para o próximo quadro.
  Limitar o atraso (0,25 s) evita uma avalanche de passos quando a aba
  volta de segundo plano.
*/
let last = 0;
let pending = 0;
let speed = 1; // 2 = o relógio da luta anda duas vezes mais rápido
function frame(now) {
  const elapsed = Math.min(0.25, (now - last) / 1000 || 0);
  last = now;
  // Acelerar = dar mais tempo de simulação por quadro: a luta é a mesma.
  pending += elapsed * speed;
  if (phase === "countdown") {
    countdown -= elapsed;
    if (countdown <= 0) phase = "fighting";
  }
  if (phase !== "fighting") pending = 0;
  if (fight) {
    while (pending >= Arena.DT) {
      Arena.step(fight);
      pending -= Arena.DT;
    }
    // Os acertos do arena.js viram números flutuantes na tela.
    for (const event of fight.events) {
      popups.push({ ...event, age: 0 });
      if (event.amount) flash[event.side] = 0.15;
      if (event.strong) shake = 0.18;
    }
    fight.events.length = 0;
    updateBars();
    if (fight.over && phase === "fighting") announce();
  }
  for (const popup of popups) popup.age += elapsed;
  flash.a = Math.max(0, flash.a - elapsed);
  flash.b = Math.max(0, flash.b - elapsed);
  shake = Math.max(0, shake - elapsed);
  popups = popups.filter((popup) => popup.age < 0.9);
  paint();
  requestAnimationFrame(frame);
}

// ---------- Desenho ----------

/*
  Pixels nítidos: o canvas ganha tantos pixels internos quanto o
  tamanho na tela × devicePixelRatio (2 ou 3 em celulares), e o
  setTransform faz o desenho continuar em unidades da arena (0..600).
*/
function fitCanvas() {
  const size = Math.round(canvas.clientWidth * (devicePixelRatio || 1));
  if (size && canvas.width !== size) canvas.width = canvas.height = size;
  const scale = canvas.width / Arena.SIZE;
  ctx.setTransform(scale, 0, 0, scale, 0, 0);
}
new ResizeObserver(fitCanvas).observe(canvas);

function paint() {
  fitCanvas();
  const S = Arena.SIZE;
  const inset = fight ? fight.inset : 0;
  // Chão vaporwave: fundo roxo com grade, como o cenário do site.
  ctx.fillStyle = "#1a0b2e";
  ctx.fillRect(0, 0, S, S);
  ctx.strokeStyle = "rgb(255 113 206 / 0.18)";
  ctx.lineWidth = 1;
  ctx.beginPath();
  for (let i = 50; i < S; i += 50) {
    ctx.moveTo(i, 0);
    ctx.lineTo(i, S);
    ctx.moveTo(0, i);
    ctx.lineTo(S, i);
  }
  ctx.stroke();

  // Morte súbita: o que ficou fora das paredes escurece.
  if (inset > 0) {
    ctx.fillStyle = "rgb(0 0 0 / 0.6)";
    ctx.fillRect(0, 0, S, inset);
    ctx.fillRect(0, S - inset, S, inset);
    ctx.fillRect(0, inset, inset, S - 2 * inset);
    ctx.fillRect(S - inset, inset, inset, S - 2 * inset);
    ctx.strokeStyle = "#ff71ce";
    ctx.lineWidth = 3;
    ctx.strokeRect(inset, inset, S - 2 * inset, S - 2 * inset);
  }

  // Marca o centro de cada parede: ali o quique é um reflexo perfeito.
  ctx.fillStyle = "rgb(1 205 254 / 0.7)";
  const lo = inset;
  const hi = S - inset;
  for (const [x, y, w, h] of [
    [S / 2 - 20, lo, 40, 4],
    [S / 2 - 20, hi - 4, 40, 4],
    [lo, S / 2 - 20, 4, 40],
    [hi - 4, S / 2 - 20, 4, 40],
  ])
    ctx.fillRect(x, y, w, h);

  if (!fight) return;
  /*
    Tremida: desloca o desenho todo uns pixels ao acaso por alguns
    quadros. save/restore desfaz o deslocamento no fim.
  */
  ctx.save();
  if (shake > 0) {
    const power = (shake / 0.18) * 6;
    ctx.translate((Math.random() - 0.5) * power, (Math.random() - 0.5) * power);
  }
  // No fim, os projéteis no ar somem: a arena fica limpa para o resultado.
  if (!fight.over) for (const shot of fight.shots) paintShot(shot);
  const [a, b] = fight.balls;
  paintWeapon(a, b);
  paintWeapon(b, a);
  for (const ball of fight.balls) paintBall(ball);
  for (const popup of popups) paintPopup(popup);
  ctx.restore();
  if (phase === "countdown") paintCountdown();
  if (fight.over) paintResult();
}

// "3, 2, 1": o número cresce e some dentro de cada 0,6 s.
function paintCountdown() {
  const S = Arena.SIZE;
  const step = COUNTDOWN / 3;
  const n = Math.ceil(countdown / step);
  const k = 1 - (countdown % step) / step; // 0 → 1 dentro do número
  ctx.globalAlpha = 1 - k * 0.8;
  ctx.fillStyle = "#fff";
  ctx.font = `bold ${90 + k * 60}px sans-serif`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(String(n), S / 2, S / 2);
  ctx.globalAlpha = 1;
}

function paintBall(ball) {
  // Bola derrotada fica cinza e meio transparente.
  const alpha = ball.hp > 0 ? 1 : 0.4;
  ctx.globalAlpha = alpha;
  // Dash: três "fantasmas" atrás da bola, cada vez mais apagados.
  if (ball.dash > 0) {
    const v = Math.hypot(ball.vx, ball.vy) || 1;
    for (let i = 1; i <= 3; i++) {
      ctx.globalAlpha = 0.35 - i * 0.1;
      // No passo do vento os rastros são brancos, como ar cortado.
      ctx.fillStyle = ball.wind > 0 ? "#e8f4ff" : Arena.CLASSES[ball.cls].color;
      ctx.beginPath();
      ctx.arc(
        ball.x - (ball.vx / v) * i * 18,
        ball.y - (ball.vy / v) * i * 18,
        ball.r,
        0,
        Math.PI * 2,
      );
      ctx.fill();
    }
    ctx.globalAlpha = alpha;
  }
  // Um brilho no alto à esquerda: o gradiente radial dá volume à bola.
  const g = ctx.createRadialGradient(
    ball.x - ball.r * 0.35,
    ball.y - ball.r * 0.35,
    ball.r * 0.1,
    ball.x,
    ball.y,
    ball.r,
  );
  g.addColorStop(0, "#fff");
  g.addColorStop(0.25, ball.hp > 0 ? Arena.CLASSES[ball.cls].color : "#888");
  g.addColorStop(1, "#000");
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(ball.x, ball.y, ball.r, 0, Math.PI * 2);
  ctx.fill();
  // Levou dano: um véu branco por um instante (o "piscar" dos jogos).
  if (flash[ball.side] > 0) {
    ctx.fillStyle = `rgb(255 255 255 / ${flash[ball.side] / 0.15})`;
    ctx.beginPath();
    ctx.arc(ball.x, ball.y, ball.r, 0, Math.PI * 2);
    ctx.fill();
  }
  // A letra do lado (A ou B): no espelho, é ela que diz quem é quem.
  ctx.fillStyle = "#fff";
  ctx.font = "bold 26px sans-serif";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(ball.side.toUpperCase(), ball.x, ball.y + 1);
  if (fight.over && fight.winner === ball.side) paintCrown(ball);
  /*
    Anel de carga do especial: um arco que cresce de 0 a 360° conforme
    o relógio do especial anda (começa no topo: -π/2).
  */
  if (ball.hp > 0) {
    const every = Arena.CLASSES[ball.cls].every;
    const charge = 1 - Math.max(0, ball.special) / every;
    ctx.strokeStyle = "rgb(255 255 255 / 0.75)";
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(
      ball.x,
      ball.y,
      ball.r + 5,
      -Math.PI / 2,
      -Math.PI / 2 + charge * Math.PI * 2,
    );
    ctx.stroke();
  }
  /*
    Ki do monge: uma bolinha por quique guardado, em volta da bola (o
    ângulo de cada uma divide a volta em partes iguais).
  */
  if (ball.cls === "monk" && ball.hp > 0) {
    ctx.fillStyle = "#fff4b0";
    for (let i = 0; i < ball.ki; i++) {
      const angle = (i / Arena.CLASSES.monk.ki.max) * Math.PI * 2;
      ctx.beginPath();
      ctx.arc(
        ball.x + Math.cos(angle) * (ball.r - 9),
        ball.y + Math.sin(angle) * (ball.r - 9),
        3.5,
        0,
        Math.PI * 2,
      );
      ctx.fill();
    }
  }
  /*
    Envenenado: bolhas verdes subindo. Cada bolha usa o tempo da luta
    com uma defasagem diferente, e o "% 1" faz o ciclo recomeçar.
  */
  if (ball.poisoned > 0 && ball.hp > 0) {
    ctx.fillStyle = "rgb(125 255 90 / 0.8)";
    for (let i = 0; i < 3; i++) {
      const k = (fight.time * 0.8 + i / 3) % 1;
      ctx.beginPath();
      ctx.arc(
        ball.x + (i - 1) * 14,
        ball.y - ball.r * 0.3 - k * ball.r * 1.4,
        3 + k * 2,
        0,
        Math.PI * 2,
      );
      ctx.fill();
    }
  }
  /*
    Maldição: um anel tracejado roxo girando em volta da bola.
    lineDashOffset anda com o tempo, o que faz o tracejado "correr".
  */
  if (ball.hexed > 0 && ball.hp > 0) {
    ctx.save();
    ctx.strokeStyle = "#b46bff";
    ctx.lineWidth = 3;
    ctx.setLineDash([6, 8]);
    ctx.lineDashOffset = -fight.time * 40;
    ctx.beginPath();
    ctx.arc(ball.x, ball.y, ball.r + 10, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }
  // Escudo do mago: uma bolha translúcida que pisca no último segundo.
  if (ball.shield > 0 && (ball.shield > 1 || Math.floor(ball.shield * 8) % 2)) {
    ctx.fillStyle = "rgb(1 205 254 / 0.18)";
    ctx.strokeStyle = "#01cdfe";
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(ball.x, ball.y, ball.r + 14, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  }
  ctx.globalAlpha = 1;
}

/*
  As armas são desenhadas num sistema de coordenadas girado: translate
  leva a origem ao centro da bola e rotate aponta o eixo x para onde a
  arma aponta. Assim cada arma é desenhada "deitada para a direita".
*/
function paintWeapon(ball, enemy) {
  if (ball.hp <= 0) return;
  const angle =
    ball.cls === "warrior"
      ? ball.angle
      : Math.atan2(enemy.y - ball.y, enemy.x - ball.x);
  ctx.save();
  ctx.translate(ball.x, ball.y);
  ctx.rotate(angle);
  ctx.lineCap = "round";
  if (ball.cls === "warrior") {
    const reach = Arena.CLASSES.warrior.reach;
    // Lâmina: do fim da guarda até a ponta (o mesmo segmento do arena.blade).
    // Rebater ligado: a lâmina brilha em ciano (shadowBlur = brilho).
    if (ball.repel > 0) {
      ctx.shadowColor = "#01cdfe";
      ctx.shadowBlur = 18;
    }
    ctx.strokeStyle = ball.repel > 0 ? "#bff6ff" : "#e8f4ff";
    ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.moveTo(ball.r + 4, 0);
    ctx.lineTo(ball.r + reach, 0);
    ctx.stroke();
    // Guarda dourada, atravessada.
    ctx.strokeStyle = "#ffd34d";
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.moveTo(ball.r + 4, -10);
    ctx.lineTo(ball.r + 4, 10);
    ctx.stroke();
  } else if (ball.cls === "priest") {
    // Símbolo sagrado: um cabo dourado com uma cruz na ponta.
    ctx.strokeStyle = "#ffcf4a";
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(ball.r - 4, 0);
    ctx.lineTo(ball.r + 26, 0);
    ctx.moveTo(ball.r + 18, -8);
    ctx.lineTo(ball.r + 18, 8);
    ctx.stroke();
  } else if (ball.cls === "mage") {
    // Cajado com a ponta brilhando.
    ctx.strokeStyle = "#a0703a";
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.moveTo(ball.r - 6, 0);
    ctx.lineTo(ball.r + 22, 0);
    ctx.stroke();
    ctx.fillStyle = "#e0c8ff";
    ctx.beginPath();
    ctx.arc(ball.r + 26, 0, 6, 0, Math.PI * 2);
    ctx.fill();
  } else if (ball.cls === "warlock") {
    /*
      Grimório: um retângulo (livro) com uma runa que pulsa. O pulso é
      o seno do tempo da luta levado para 0..1 e usado como opacidade.
    */
    ctx.fillStyle = "#2b2f5e";
    ctx.strokeStyle = "#9fb0ff";
    ctx.lineWidth = 2;
    ctx.fillRect(ball.r + 2, -11, 18, 22);
    ctx.strokeRect(ball.r + 2, -11, 18, 22);
    ctx.globalAlpha *= 0.5 + 0.5 * Math.sin(fight.time * 6);
    ctx.fillStyle = "#b8c6ff";
    ctx.beginPath();
    ctx.arc(ball.r + 11, 0, 4, 0, Math.PI * 2);
    ctx.fill();
  } else if (ball.cls === "rogue") {
    /*
      Adaga: lâmina triangular curta. Com o veneno pronto ela fica
      verde e pinga (o brilho verde é o shadowBlur).
    */
    if (ball.poison > 0) {
      ctx.shadowColor = "#7dff5a";
      ctx.shadowBlur = 14;
    }
    ctx.fillStyle = ball.poison > 0 ? "#b8ff9e" : "#dfe6f0";
    ctx.beginPath();
    ctx.moveTo(ball.r + 4, -4);
    ctx.lineTo(ball.r + 26, 0);
    ctx.lineTo(ball.r + 4, 4);
    ctx.fill();
    ctx.strokeStyle = "#5b4a3a";
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(ball.r - 4, 0);
    ctx.lineTo(ball.r + 4, 0);
    ctx.stroke();
  } else if (ball.cls === "monk") {
    /*
      Punhos enfaixados: dois círculos à frente, um de cada lado. Na
      rajada de golpes eles brilham e "vibram" (o seno do tempo da luta
      empurra cada punho para frente e para trás, em fases opostas).
    */
    const shake = ball.flurry > 0 ? Math.sin(fight.time * 40) * 5 : 0;
    if (ball.flurry > 0) {
      ctx.shadowColor = "#ff8c3a";
      ctx.shadowBlur = 16;
    }
    ctx.fillStyle = ball.flurry > 0 ? "#ffe2c4" : "#f3e6d3";
    ctx.strokeStyle = "#a0703a";
    ctx.lineWidth = 2;
    for (const [side, push] of [
      [-1, shake],
      [1, -shake],
    ]) {
      ctx.beginPath();
      ctx.arc(ball.r + 6 + push, side * 13, 7, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }
  } else {
    // Arco: meia-lua com a corda.
    // Tiro rápido: o arco brilha em amarelo.
    if (ball.rapid > 0) {
      ctx.shadowColor = "#ffd34d";
      ctx.shadowBlur = 16;
    }
    ctx.strokeStyle = ball.rapid > 0 ? "#ffd34d" : "#c8873a";
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.arc(ball.r - 4, 0, 22, -Math.PI / 2.4, Math.PI / 2.4);
    ctx.stroke();
    ctx.strokeStyle = "#fff";
    ctx.lineWidth = 1;
    const tip = 22 * Math.sin(Math.PI / 2.4);
    const back = ball.r - 4 + 22 * Math.cos(Math.PI / 2.4);
    ctx.beginPath();
    ctx.moveTo(back, -tip);
    ctx.lineTo(back, tip);
    ctx.stroke();
  }
  ctx.restore();
}

function paintShot(shot) {
  if (shot.kind === "mage") {
    // shadowBlur faz o brilho da energia.
    ctx.save();
    // A magia especial (big) brilha mais e tem um núcleo mais quente.
    ctx.shadowColor = shot.big ? "#ff71ce" : "#c9a6ff";
    ctx.shadowBlur = shot.big ? 30 : 16;
    ctx.fillStyle = shot.big ? "#ffd6f5" : "#e9dcff";
    ctx.beginPath();
    ctx.arc(shot.x, shot.y, shot.r, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
    return;
  }
  if (shot.kind === "priest") {
    // Feixe de luz: um traço comprido na direção do voo, com brilho.
    const angle = Math.atan2(shot.vy, shot.vx);
    ctx.save();
    ctx.translate(shot.x, shot.y);
    ctx.rotate(angle);
    ctx.shadowColor = "#ffcf4a";
    ctx.shadowBlur = shot.big ? 26 : 14;
    ctx.strokeStyle = shot.big ? "#fffbe0" : "#ffe58a";
    ctx.lineWidth = shot.r * 1.4;
    ctx.lineCap = "round";
    ctx.beginPath();
    // Só a ponta acerta (o círculo do arena.js); o resto é o rastro.
    ctx.moveTo(shot.big ? -110 : -60, 0);
    ctx.lineTo(0, 0);
    ctx.stroke();
    ctx.restore();
    return;
  }
  if (shot.kind === "warlock") {
    // Rajada mística: bola azul com um anel em volta que brilha.
    ctx.save();
    ctx.shadowColor = "#5c7cff";
    ctx.shadowBlur = 18;
    ctx.fillStyle = "#dfe5ff";
    ctx.beginPath();
    ctx.arc(shot.x, shot.y, shot.r * 0.6, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = "#7d95ff";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(shot.x, shot.y, shot.r, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
    return;
  }
  if (shot.kind === "familiar") {
    /*
      Familiar: um bichinho escuro com olhos e asas que batem (o seno
      do tempo abre e fecha as asas). Desenhado virado para onde voa.
    */
    const flap = Math.sin(fight.time * 30) * 5;
    ctx.save();
    ctx.translate(shot.x, shot.y);
    ctx.rotate(Math.atan2(shot.vy, shot.vx));
    ctx.fillStyle = "#8f6fe0";
    for (const side of [-1, 1]) {
      ctx.beginPath();
      ctx.moveTo(-2, 0);
      ctx.lineTo(-10, side * (12 + flap));
      ctx.lineTo(2, side * 4);
      ctx.fill();
    }
    ctx.beginPath();
    ctx.arc(0, 0, shot.r, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#ffe14d";
    for (const side of [-1, 1]) {
      ctx.beginPath();
      ctx.arc(3, side * 3, 1.8, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
    return;
  }
  if (shot.kind === "rogue") {
    // Adaga girando no ar: o ângulo cresce com o tempo de voo.
    ctx.save();
    ctx.translate(shot.x, shot.y);
    ctx.rotate(fight.time * 25);
    ctx.fillStyle = "#dfe6f0";
    ctx.beginPath();
    ctx.moveTo(-6, -3);
    ctx.lineTo(9, 0);
    ctx.lineTo(-6, 3);
    ctx.fill();
    ctx.restore();
    return;
  }
  // Flecha: uma linha na direção do voo, com ponta.
  const angle = Math.atan2(shot.vy, shot.vx);
  ctx.save();
  ctx.translate(shot.x, shot.y);
  ctx.rotate(angle);
  ctx.strokeStyle = "#f5e6c8";
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(-22, 0);
  ctx.lineTo(0, 0);
  ctx.stroke();
  ctx.fillStyle = "#ddd";
  ctx.beginPath();
  ctx.moveTo(4, 0);
  ctx.lineTo(-4, -4);
  ctx.lineTo(-4, 4);
  ctx.fill();
  ctx.restore();
}

// Número de dano que sobe e some; flecha bloqueada vira um faísca.
function paintPopup(popup) {
  const k = popup.age / 0.9;
  ctx.globalAlpha = 1 - k;
  if (popup.special) {
    // Especial: uma onda na cor da classe e o nome do golpe.
    const ball = fight.balls.find((b) => b.side === popup.side);
    ctx.strokeStyle = Arena.CLASSES[popup.cls].color;
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.arc(ball.x, ball.y, ball.r + k * 40, 0, Math.PI * 2);
    ctx.stroke();
    ctx.fillStyle = "#fff";
    ctx.font = "bold 20px sans-serif";
    ctx.textAlign = "center";
    ctx.fillText(t(`special.${popup.special}`), ball.x, ball.y - ball.r - 14);
  } else if (popup.heal !== undefined) {
    ctx.fillStyle = "#3fd98a";
    ctx.font = "bold 22px sans-serif";
    ctx.textAlign = "center";
    ctx.fillText(`+${Math.round(popup.heal)}`, popup.x, popup.y - 40 - k * 30);
  } else if (popup.smoke) {
    // Passo das sombras: nuvem cinza que se espalha e some.
    ctx.fillStyle = "rgb(140 150 170 / 0.6)";
    for (let i = 0; i < 5; i++) {
      const angle = (i / 5) * Math.PI * 2;
      ctx.beginPath();
      ctx.arc(
        popup.x + Math.cos(angle) * k * 30,
        popup.y + Math.sin(angle) * k * 30,
        10 + k * 8,
        0,
        Math.PI * 2,
      );
      ctx.fill();
    }
  } else if (popup.blocked) {
    ctx.strokeStyle = "#fff";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(popup.x, popup.y, 4 + k * 14, 0, Math.PI * 2);
    ctx.stroke();
  } else {
    // Pelas costas: número lilás com uma adaga na frente.
    ctx.fillStyle = popup.sneak ? "#d6b8ff" : popup.strong ? "#ffd34d" : "#fff";
    ctx.font = `bold ${popup.strong || popup.sneak ? 24 : 18}px sans-serif`;
    ctx.textAlign = "center";
    ctx.fillText(
      `${popup.sneak ? "🗡" : ""}-${Math.round(popup.amount)}${popup.strong ? "!" : ""}`,
      popup.x,
      popup.y - 10 - k * 30,
    );
  }
  ctx.globalAlpha = 1;
}

// Coroa do vencedor: um polígono dourado de três pontas sobre a bola.
function paintCrown(ball) {
  const x = ball.x;
  const y = ball.y - ball.r - 14;
  ctx.fillStyle = "#ffd34d";
  ctx.strokeStyle = "#7a5a00";
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(x - 20, y + 10);
  ctx.lineTo(x - 20, y - 8);
  ctx.lineTo(x - 10, y + 1);
  ctx.lineTo(x, y - 14);
  ctx.lineTo(x + 10, y + 1);
  ctx.lineTo(x + 20, y - 8);
  ctx.lineTo(x + 20, y + 10);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
}

// Faixa do resultado na metade oposta à do vencedor, sem cobrir a coroa.
function paintResult() {
  const S = Arena.SIZE;
  const winner = fight.balls.find((ball) => ball.side === fight.winner);
  const y = winner && winner.y < S / 2 ? S * 0.78 : S * 0.22;
  ctx.fillStyle = "rgb(0 0 0 / 0.55)";
  ctx.fillRect(0, y - 40, S, 80);
  ctx.fillStyle = "#fff";
  ctx.font = "bold 34px sans-serif";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(status.textContent, S / 2, y);
}

// ---------- Botões ----------

// submitter = o botão que enviou o formulário (A ou B).
form.addEventListener("submit", (event) => {
  event.preventDefault();
  const stake = Number(stakeInput.value);
  if (!Bets.canBet(wallet, stake)) {
    result.textContent = t("badStake", { max: wallet.coins });
    stakeInput.focus();
    return;
  }
  wallet = Bets.place(wallet, stake);
  saveWallet(); // salvo já: recarregar no meio da luta não devolve a aposta
  const side = event.submitter?.value || "a";
  start({ side, stake, favored: favored(side) });
});

document
  .querySelector("[data-action=watch]")
  .addEventListener("click", () => start(null));

// Atalhos de valor: fração do saldo, pelo menos 1.
for (const button of form.querySelectorAll("[data-stake]"))
  button.addEventListener("click", () => {
    stakeInput.value = Math.max(
      1,
      Math.floor(wallet.coins * Number(button.dataset.stake)),
    );
  });

nextButton.addEventListener("click", drawFight);

const speedButton = document.querySelector("[data-action=speed]");
speedButton.addEventListener("click", () => {
  speed = speed === 1 ? 2 : 1;
  speedButton.setAttribute("aria-pressed", String(speed === 2));
});

borrowButton.addEventListener("click", () => {
  wallet = Bets.borrow(wallet);
  saveWallet();
  result.textContent = t("borrowed", { n: Bets.LOAN });
  renderWallet();
  if (phase === "betting") {
    lockForm(false);
    status.textContent = t("placeBet");
  }
});

// ---------- Início ----------

i18n.ready.then(() => {
  renderCycle();
  renderPicker();
  drawFight();
  requestAnimationFrame(frame);
});
