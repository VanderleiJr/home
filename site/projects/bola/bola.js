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

let fight = null; // estado da luta (arena.js)

// ---------- Sorteio ----------

// Sorteia as duas classes (pode sair espelho: guerreiro × guerreiro).
function drawFight() {
  const pick = () =>
    Arena.CLASS_IDS[Math.floor(Math.random() * Arena.CLASS_IDS.length)];
  fight = Arena.create(pick(), pick(), Math.floor(Math.random() * 2 ** 31));
  for (const ball of fight.balls) renderFighter(ball);
  status.textContent = t("fighting");
}

function renderFighter(ball) {
  const el = fighterEls[ball.side];
  const dot = document.createElement("span");
  dot.className = "fighter-dot";
  dot.style.setProperty("--color", Arena.CLASSES[ball.cls].color);
  const name = document.createElement("b");
  name.textContent = `${ball.side.toUpperCase()} · ${t(`class.${ball.cls}`)}`;
  el.replaceChildren(dot, name);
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
function frame(now) {
  pending += Math.min(0.25, (now - last) / 1000 || 0);
  last = now;
  if (fight) {
    while (pending >= Arena.DT) {
      Arena.step(fight);
      pending -= Arena.DT;
    }
  }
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
  // Marca o centro de cada parede: ali o quique é um reflexo perfeito.
  ctx.fillStyle = "rgb(1 205 254 / 0.6)";
  for (const [x, y, w, h] of [
    [S / 2 - 20, 0, 40, 4],
    [S / 2 - 20, S - 4, 40, 4],
    [0, S / 2 - 20, 4, 40],
    [S - 4, S / 2 - 20, 4, 40],
  ])
    ctx.fillRect(x, y, w, h);

  if (!fight) return;
  for (const ball of fight.balls) paintBall(ball);
}

function paintBall(ball) {
  // Bola com um brilho no alto à esquerda: um gradiente radial dá volume.
  const g = ctx.createRadialGradient(
    ball.x - ball.r * 0.35,
    ball.y - ball.r * 0.35,
    ball.r * 0.1,
    ball.x,
    ball.y,
    ball.r,
  );
  g.addColorStop(0, "#fff");
  g.addColorStop(0.25, Arena.CLASSES[ball.cls].color);
  g.addColorStop(1, "#000");
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(ball.x, ball.y, ball.r, 0, Math.PI * 2);
  ctx.fill();
  // A letra do lado (A ou B): no espelho, é ela que diz quem é quem.
  ctx.fillStyle = "#fff";
  ctx.font = "bold 22px sans-serif";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(ball.side.toUpperCase(), ball.x, ball.y + 1);
}

// ---------- Início ----------

document
  .querySelector("[data-action=draw]")
  .addEventListener("click", drawFight);

i18n.ready.then(() => {
  drawFight();
  requestAnimationFrame(frame);
});
