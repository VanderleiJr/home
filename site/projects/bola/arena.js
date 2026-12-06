/*
  arena.js: a física e o combate do bola.exe, sem nada de tela.

  Por ser "pura" (só números entram e saem), roda igual no navegador e
  no Node — é assim que o tools/bola/check.js simula milhares de lutas
  para conferir o balanceamento sem abrir página nenhuma.

  A luta avança em passos fixos de tempo (DT). A tela só desenha o
  estado depois de cada passo; por isso a mesma semente dá sempre a
  mesma luta, num celular lento ou num PC rápido.
*/

// IIFE: os nomes daqui de dentro não vazam para os outros scripts.
(() => {
  const SIZE = 600; // lado da arena quadrada, em unidades lógicas
  const DT = 1 / 120; // um passo da simulação, em segundos
  const RADIUS = 28; // raio das bolas

  /*
    Quique "Pong": no Pong do Atari, onde a bola bate na raquete decide
    o ângulo de volta. Aqui a "raquete" é a parede inteira: perto do
    centro dela a bola reflete certinho (ângulo de saída = de entrada);
    quanto mais perto da ponta, mais o ângulo abre (se afasta da reta
    perpendicular à parede), até no máximo MAX_ANGLE — nunca rente à
    parede, senão a bola ficaria deslizando nela.
  */
  const EXTRA_ANGLE = (50 * Math.PI) / 180;
  const MAX_ANGLE = (75 * Math.PI) / 180;

  // As classes. "color" pinta a bola; "speed" em unidades por segundo.
  const CLASSES = {
    warrior: { color: "#ff5a7a", speed: 210 },
    mage: { color: "#9b6bff", speed: 200 },
    archer: { color: "#3fd98a", speed: 220 },
  };
  const CLASS_IDS = Object.keys(CLASSES);

  // Aleatório com semente (gerador de Park–Miller): mesma semente,
  // mesmos números — a luta pode ser repetida e testada.
  function makeRandom(seed) {
    let s = seed % 2147483647 || 1;
    if (s < 0) s += 2147483646;
    return () => ((s = (s * 16807) % 2147483647) - 1) / 2147483646;
  }

  /*
    Cria uma luta: duas bolas em cantos opostos, cada uma saindo numa
    direção sorteada. Ninguém controla nada: o resto é física.
  */
  function create(classA, classB, seed = Date.now()) {
    const random = makeRandom(seed);
    const ball = (cls, side) => {
      const angle = random() * Math.PI * 2;
      const { speed } = CLASSES[cls];
      return {
        side, // "a" ou "b": em quem o usuário aposta
        cls,
        x: side === "a" ? SIZE * 0.25 : SIZE * 0.75,
        y: SIZE * (0.3 + random() * 0.4),
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed,
        r: RADIUS,
        speed,
      };
    };
    return { time: 0, random, balls: [ball(classA, "a"), ball(classB, "b")] };
  }

  /*
    Quique numa parede. "normal" aponta da parede para dentro da arena
    (ex.: parede da esquerda → (1, 0)); "along" é a posição do contato
    ao longo da parede (0..SIZE).

    Decompomos a velocidade em duas partes: a que vai contra a parede
    (normal) e a que corre ao longo dela (tangente). Refletir = inverter
    a parte normal. O ângulo θ entre a velocidade e a normal decide o
    quão "aberta" é a saída; abrimos θ conforme a distância do centro.
  */
  function bounceWall(b, nx, ny, along) {
    const tx = -ny; // tangente: a normal girada 90°
    const ty = nx;
    const vn = Math.abs(b.vx * nx + b.vy * ny); // refletida: sempre para dentro
    const vt = b.vx * tx + b.vy * ty;
    let theta = Math.atan2(vt, vn); // 0 = reto para dentro; ±90° = rente

    // -1 numa ponta da parede, 0 no centro, +1 na outra ponta.
    const offset = Math.max(-1, Math.min(1, (along - SIZE / 2) / (SIZE / 2)));
    // Sem componente lateral (bateu reto), abre para o lado do contato.
    const sign = Math.abs(theta) > 1e-6 ? Math.sign(theta) : Math.sign(offset);
    theta =
      sign *
      Math.min(MAX_ANGLE, Math.abs(theta) + Math.abs(offset) * EXTRA_ANGLE);

    // Velocidade constante: só a direção muda.
    b.vx = (Math.cos(theta) * nx + Math.sin(theta) * tx) * b.speed;
    b.vy = (Math.cos(theta) * ny + Math.sin(theta) * ty) * b.speed;
  }

  function walls(b) {
    // Só quica se estiver indo contra a parede (evita quicar duas vezes).
    if (b.x - b.r < 0 && b.vx < 0) ((b.x = b.r), bounceWall(b, 1, 0, b.y));
    if (b.x + b.r > SIZE && b.vx > 0)
      ((b.x = SIZE - b.r), bounceWall(b, -1, 0, b.y));
    if (b.y - b.r < 0 && b.vy < 0) ((b.y = b.r), bounceWall(b, 0, 1, b.x));
    if (b.y + b.r > SIZE && b.vy > 0)
      ((b.y = SIZE - b.r), bounceWall(b, 0, -1, b.x));
  }

  /*
    Choque entre bolas, como no bilhar: com massas iguais, num choque
    elástico as bolas trocam entre si a parte da velocidade que aponta
    de um centro ao outro (a "normal" do choque); a parte de lado fica.
    Depois cada uma volta à sua velocidade fixa, só com a nova direção.
  */
  function collide(a, b) {
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const dist = Math.hypot(dx, dy) || 1e-6;
    const overlap = a.r + b.r - dist;
    if (overlap <= 0) return;
    const nx = dx / dist;
    const ny = dy / dist;
    // Desgruda: cada uma recua metade da sobreposição.
    a.x -= (nx * overlap) / 2;
    a.y -= (ny * overlap) / 2;
    b.x += (nx * overlap) / 2;
    b.y += (ny * overlap) / 2;
    // Só troca se estão se aproximando (senão já estão se afastando).
    const approach = (a.vx - b.vx) * nx + (a.vy - b.vy) * ny;
    if (approach <= 0) return;
    a.vx -= approach * nx;
    a.vy -= approach * ny;
    b.vx += approach * nx;
    b.vy += approach * ny;
    for (const ball of [a, b]) {
      const v = Math.hypot(ball.vx, ball.vy) || 1;
      ball.vx = (ball.vx / v) * ball.speed;
      ball.vy = (ball.vy / v) * ball.speed;
    }
  }

  // Um passo de DT segundos.
  function step(state) {
    state.time += DT;
    for (const b of state.balls) {
      b.x += b.vx * DT;
      b.y += b.vy * DT;
      walls(b);
    }
    collide(state.balls[0], state.balls[1]);
  }

  const Arena = { SIZE, DT, CLASSES, CLASS_IDS, makeRandom, create, step };

  // Node (testes) ou navegador (variável global window.Arena).
  if (typeof module === "object" && module.exports) module.exports = Arena;
  else window.Arena = Arena;
})();
