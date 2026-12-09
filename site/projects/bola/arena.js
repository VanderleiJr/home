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
  const RADIUS = 36; // raio das bolas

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
  /*
    Um tremidinho sorteado (±JITTER) em cada quique. Sem ele, a física
    é tão certinha que as bolas caem em rotas repetidas (ciclos) e às
    vezes nunca mais se encontram.
  */
  const JITTER = (6 * Math.PI) / 180;

  /*
    As classes. Os números foram ajustados com o tools/bola/check.js
    (milhares de lutas simuladas): mude-os só com o check passando.
    - hp: pontos de vida; speed: unidades por segundo;
    - damage: dano de cada acerto; cooldown: segundos entre ataques
      (na espada, entre dois golpes no mesmo alvo);
    - guerreiro: a espada gira em volta da bola (spin, rad/s) com a
      lâmina de "reach" unidades a partir da borda;
    - mago: a bola de energia persegue o alvo virando no máximo "turn"
      rad/s; dano menor que o das outras armas;
    - arqueiro: a flecha vai reto até acertar ou bater na parede;
    - sacerdote: feixe de luz reto, mais lento que a flecha;
    - monge: sem arma, soca quando as bolas se chocam (cooldown entre
      socos); vira na direção do alvo até "turn" rad/s; cada quique na
      parede guarda 1 de ki (até ki.max) e o próximo soco ganha
      ki.bonus de dano por ki;
    - ladino: adaga arremessada, rápida e de alcance curto (vida curta);
      acertar pelas costas (adaga indo no mesmo sentido do alvo)
      multiplica o dano por "backstab";
    - bruxo: rajada mística reta que, ao acertar, empurra o alvo
      "push" unidades para trás;
    - specials: os dois ataques especiais; a cada "every" segundos a
      bola sorteia um deles.
  */
  const CLASSES = {
    warrior: {
      color: "#ff5a7a",
      speed: 270,
      hp: 110,
      damage: 22,
      cooldown: 0.3,
      spin: 5,
      reach: 80,
      every: 6,
      specials: {
        // Investida: dispara na direção do alvo, "boost" × mais rápido.
        charge: { boost: 3, duration: 0.45 },
        // Rebater: a espada devolve flechas E magias ao dono.
        repel: { duration: 3 },
      },
    },
    mage: {
      color: "#9b6bff",
      speed: 200,
      hp: 115,
      damage: 5.3,
      cooldown: 1.4,
      shot: { speed: 220, radius: 9, turn: 1.8, life: 4 },
      every: 8,
      specials: {
        // Esfera arcana: magia grande e forte, mais lenta e que vira menos.
        orb: {
          damage: 12,
          shot: { speed: 170, radius: 18, turn: 1.3, life: 6 },
        },
        // Escudo: não leva dano nenhum por "duration" segundos.
        shield: { duration: 2.5 },
      },
    },
    archer: {
      color: "#3fd98a",
      speed: 230,
      hp: 100,
      damage: 8,
      cooldown: 0.8,
      shot: { speed: 430, radius: 4, life: 3 },
      every: 8,
      specials: {
        // Chuva de flechas: 5 de uma vez, em leque ("spread" rad entre elas).
        volley: { arrows: 5, spread: 0.22, damage: 7 },
        // Tiro rápido: recarga × "rate" por "duration" segundos.
        rapid: { rate: 0.4, duration: 2 },
      },
    },
    priest: {
      color: "#ffcf4a",
      speed: 210,
      hp: 110,
      damage: 7,
      cooldown: 1.0,
      // Feixe de luz: reto como a flecha, porém mais lento.
      shot: { speed: 300, radius: 6, life: 3 },
      every: 8,
      specials: {
        // Raio sagrado: feixe mais forte que quica na parede uma vez.
        beam: {
          damage: 16,
          bounces: 1,
          shot: { speed: 320, radius: 10, life: 4 },
        },
        // Cura: recupera "amount" de vida (sem passar do máximo).
        heal: { amount: 30 },
      },
    },
    warlock: {
      color: "#5c7cff",
      speed: 230,
      hp: 110,
      damage: 7.5,
      cooldown: 1,
      shot: { speed: 480, radius: 7, life: 3 },
      push: 20,
      every: 8,
      specials: {
        // Maldição: o alvo leva "bonus" a mais de todo dano por um tempo.
        hex: { bonus: 0.2, duration: 6 },
        // Familiar: bichinho que persegue e morde "bites" vezes.
        familiar: {
          damage: 4,
          bites: 3,
          shot: { speed: 260, radius: 8, turn: 3, life: 8 },
        },
      },
    },
    rogue: {
      color: "#a7b4c8",
      speed: 250,
      hp: 100,
      damage: 4.5,
      cooldown: 0.7,
      shot: { speed: 480, radius: 4, life: 0.6 },
      backstab: 1.7,
      every: 7,
      specials: {
        // Passo das sombras: surge atrás do alvo e já golpeia pelas costas.
        shadow: { damage: 8 },
        // Veneno: a próxima adaga envenena (dano "dps" por segundo).
        poison: { dps: 2.5, duration: 4 },
      },
    },
    monk: {
      color: "#ff8c3a",
      speed: 330,
      hp: 100,
      damage: 4.3,
      cooldown: 0.35,
      turn: 0.6,
      ki: { max: 4, bonus: 3 },
      every: 7,
      specials: {
        // Rajada de golpes: por "duration" segundos cada soco vale "hits".
        flurry: { hits: 3, duration: 3 },
        // Passo do vento: velocidade × "boost" e os projéteis atravessam.
        wind: { boost: 2, duration: 1.5 },
      },
    },
  };

  /*
    Vantagens em "torneio": com 7 classes, cada uma castiga 3 e apanha
    de 3 — ninguém fica neutro contra quase todo mundo, e cada par de
    classes tem exatamente um lado com vantagem.
    A tabela não é sorteada: medimos quem vence quem SEM vantagem e
    demos a vantagem a quem naturalmente sofre no confronto — ela
    compensa uma fraqueza em vez de somar a uma força. O ciclo antigo
    continua (guerreiro > arqueiro > mago > sacerdote > guerreiro), e
    as novas seguem "físicos × mágicos": ladino e monge castigam
    guerreiro e arqueiro e apanham de mago e sacerdote.
    BEATS[x] = lista das classes que x castiga; classes ainda não
    criadas ficam de fora.
  */
  const TOURNAMENT = {
    warrior: ["archer", "mage", "rogue"],
    archer: ["mage", "priest", "warlock"],
    mage: ["priest", "monk", "rogue"],
    priest: ["warrior", "monk", "rogue"],
    warlock: ["warrior", "mage", "priest"],
    rogue: ["archer", "warlock", "monk"],
    monk: ["warrior", "archer", "warlock"],
  };
  const BEATS = {};
  for (const cls of Object.keys(CLASSES))
    BEATS[cls] = TOURNAMENT[cls].filter((other) => CLASSES[other]);
  const ADVANTAGE = 1.3;

  /*
    Morte súbita: a partir de SHRINK_START segundos as paredes andam
    para dentro (SHRINK_SPEED por segundo, até sobrar um quadrado de
    lado SIZE - 2 × SHRINK_MAX). Menos espaço = mais encontros, então
    toda luta termina. TIME_LIMIT é só a rede de segurança: depois dele
    vence quem tiver mais vida (em %).
  */
  const SHRINK_START = 15;
  const SHRINK_SPEED = 5;
  const SHRINK_MAX = 180;
  const TIME_LIMIT = 90;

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
        hp: CLASSES[cls].hp,
        maxHp: CLASSES[cls].hp,
        reload: 0.5 + random() * 0.5, // primeiro tiro: daqui a pouco
        // Primeiro especial: entre metade e o tempo cheio da recarga.
        special: CLASSES[cls].every * (0.5 + random() * 0.5),
        // Efeitos com prazo: segundos que ainda faltam de cada um.
        dash: 0, // investida (guerreiro)
        repel: 0, // rebater (guerreiro)
        shield: 0, // escudo (mago)
        rapid: 0, // tiro rápido (arqueiro)
        flurry: 0, // rajada de golpes (monge)
        wind: 0, // passo do vento (monge)
        ki: 0, // energia guardada nos quiques (monge)
        poison: 0, // adaga envenenada pronta (ladino): 1 = sim
        poisoned: 0, // segundos de veneno que ainda faltam (no alvo)
        poisonTick: 0, // tempo até a próxima mordida do veneno
        hexed: 0, // segundos de maldição que ainda faltam (no alvo)
        angle: random() * Math.PI * 2, // da espada (guerreiro)
        spinDir: random() < 0.5 ? 1 : -1,
        lastHit: -Infinity, // quando a espada acertou pela última vez
        clash: -Infinity, // último choque de espadas
      };
    };
    return {
      time: 0,
      inset: 0, // quanto cada parede já andou para dentro
      random,
      balls: [ball(classA, "a"), ball(classB, "b")],
      shots: [], // projéteis no ar (magia e flechas)
      events: [], // acertos, para a tela mostrar os números de dano
      over: false,
      winner: null, // "a", "b" ou "draw"
    };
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
  function bounceWall(state, b, nx, ny, along) {
    const tx = -ny; // tangente: a normal girada 90°
    const ty = nx;
    const vn = Math.abs(b.vx * nx + b.vy * ny); // refletida: sempre para dentro
    const vt = b.vx * tx + b.vy * ty;
    let theta = Math.atan2(vt, vn); // 0 = reto para dentro; ±90° = rente

    // -1 numa ponta da parede, 0 no centro, +1 na outra ponta.
    const half = SIZE / 2 - state.inset;
    const offset = Math.max(-1, Math.min(1, (along - SIZE / 2) / half));
    // Sem componente lateral (bateu reto), abre para o lado do contato.
    const sign = Math.abs(theta) > 1e-6 ? Math.sign(theta) : Math.sign(offset);
    theta =
      sign *
      Math.min(MAX_ANGLE, Math.abs(theta) + Math.abs(offset) * EXTRA_ANGLE);
    theta += (state.random() * 2 - 1) * JITTER;
    theta = Math.max(-MAX_ANGLE, Math.min(MAX_ANGLE, theta));

    // Velocidade constante: só a direção muda.
    b.vx = (Math.cos(theta) * nx + Math.sin(theta) * tx) * b.speed;
    b.vy = (Math.cos(theta) * ny + Math.sin(theta) * ty) * b.speed;
    // O monge usa o impulso da parede: cada quique vira ki.
    if (b.cls === "monk") b.ki = Math.min(CLASSES.monk.ki.max, b.ki + 1);
  }

  // Paredes em "lo" e "hi" (encolhem na morte súbita).
  function walls(state, b) {
    const lo = state.inset;
    const hi = SIZE - state.inset;
    // Só quica se estiver indo contra a parede (evita quicar duas vezes).
    if (b.x - b.r < lo && b.vx < 0) {
      b.x = lo + b.r;
      bounceWall(state, b, 1, 0, b.y);
    }
    if (b.x + b.r > hi && b.vx > 0) {
      b.x = hi - b.r;
      bounceWall(state, b, -1, 0, b.y);
    }
    if (b.y - b.r < lo && b.vy < 0) {
      b.y = lo + b.r;
      bounceWall(state, b, 0, 1, b.x);
    }
    if (b.y + b.r > hi && b.vy > 0) {
      b.y = hi - b.r;
      bounceWall(state, b, 0, -1, b.x);
    }
    // Parede que avançou sobre uma bola parada no canto: empurra.
    b.x = Math.max(lo + b.r, Math.min(hi - b.r, b.x));
    b.y = Math.max(lo + b.r, Math.min(hi - b.r, b.y));
  }

  /*
    Choque entre bolas, como no bilhar: com massas iguais, num choque
    elástico as bolas trocam entre si a parte da velocidade que aponta
    de um centro ao outro (a "normal" do choque); a parte de lado fica.
    Depois cada uma volta à sua velocidade fixa, só com a nova direção.
    Devolve true quando houve choque de verdade (é aí que o monge soca).
  */
  function collide(a, b) {
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const dist = Math.hypot(dx, dy) || 1e-6;
    const overlap = a.r + b.r - dist;
    if (overlap <= 0) return false;
    const nx = dx / dist;
    const ny = dy / dist;
    // Desgruda: cada uma recua metade da sobreposição.
    a.x -= (nx * overlap) / 2;
    a.y -= (ny * overlap) / 2;
    b.x += (nx * overlap) / 2;
    b.y += (ny * overlap) / 2;
    // Só troca se estão se aproximando (senão já estão se afastando).
    const approach = (a.vx - b.vx) * nx + (a.vy - b.vy) * ny;
    if (approach <= 0) return false;
    a.vx -= approach * nx;
    a.vy -= approach * ny;
    b.vx += approach * nx;
    b.vy += approach * ny;
    for (const ball of [a, b]) {
      const v = Math.hypot(ball.vx, ball.vy) || 1;
      ball.vx = (ball.vx / v) * ball.speed;
      ball.vy = (ball.vy / v) * ball.speed;
    }
    return true;
  }

  // ---------- Combate ----------

  // Dano já com a vantagem de classe; registra o evento para a tela.
  function hurt(state, attacker, target, x, y, damage, sneak = false) {
    // Escudo do mago: o golpe bate e some, sem dano (amaldiçoado, o
    // escudo não segura nada).
    if (target.shield > 0 && !(target.hexed > 0)) {
      state.events.push({ x, y, blocked: true });
      return;
    }
    let amount = damage;
    const strong = BEATS[attacker.cls].includes(target.cls);
    if (strong) amount *= ADVANTAGE;
    // Maldição do bruxo: qualquer dano (de quem for) pesa mais.
    if (target.hexed > 0) amount *= 1 + CLASSES.warlock.specials.hex.bonus;
    target.hp = Math.max(0, target.hp - amount);
    // sneak: golpe pelas costas (a tela mostra diferente).
    state.events.push({ x, y, amount, strong, sneak, side: target.side });
  }

  // Ponta e base da lâmina: um segmento que gira em volta do dono.
  function blade(b) {
    const { reach } = CLASSES.warrior;
    const cos = Math.cos(b.angle);
    const sin = Math.sin(b.angle);
    return {
      x1: b.x + cos * (b.r + 4),
      y1: b.y + sin * (b.r + 4),
      x2: b.x + cos * (b.r + reach),
      y2: b.y + sin * (b.r + reach),
    };
  }

  /*
    Distância de um ponto a um segmento: projetamos o ponto na reta do
    segmento (produto escalar), prendemos a projeção entre as pontas
    (0..1) e medimos até ali. Se for menor que o raio, a lâmina toca a bola.
  */
  function segmentDistance(s, px, py) {
    const dx = s.x2 - s.x1;
    const dy = s.y2 - s.y1;
    const k = Math.max(
      0,
      Math.min(1, ((px - s.x1) * dx + (py - s.y1) * dy) / (dx * dx + dy * dy)),
    );
    return Math.hypot(px - (s.x1 + k * dx), py - (s.y1 + k * dy));
  }

  // Dois segmentos se cruzam? (sinais dos produtos vetoriais)
  function segmentsCross(p, q) {
    const cross = (ax, ay, bx, by, cx, cy) =>
      (bx - ax) * (cy - ay) - (by - ay) * (cx - ax);
    const d1 = cross(q.x1, q.y1, q.x2, q.y2, p.x1, p.y1);
    const d2 = cross(q.x1, q.y1, q.x2, q.y2, p.x2, p.y2);
    const d3 = cross(p.x1, p.y1, p.x2, p.y2, q.x1, q.y1);
    const d4 = cross(p.x1, p.y1, p.x2, p.y2, q.x2, q.y2);
    return d1 * d2 < 0 && d3 * d4 < 0;
  }

  function sword(state, b, enemy) {
    const cls = CLASSES.warrior;
    b.angle += cls.spin * b.spinDir * DT;
    const s = blade(b);
    if (
      state.time - b.lastHit >= cls.cooldown &&
      segmentDistance(s, enemy.x, enemy.y) < enemy.r
    ) {
      b.lastHit = state.time;
      hurt(state, b, enemy, enemy.x, enemy.y - enemy.r, cls.damage);
    }
  }

  /*
    Soco do monge: o choque das bolas é o golpe. O ki guardado nos
    quiques soma dano e se esvazia; na rajada, o mesmo choque vale
    vários socos (cada um com o seu número na tela).
  */
  function punch(state, b, enemy) {
    if (b.cls !== "monk") return;
    const cls = CLASSES.monk;
    if (state.time - b.lastHit < cls.cooldown) return;
    b.lastHit = state.time;
    const damage = cls.damage + b.ki * cls.ki.bonus;
    b.ki = 0;
    const hits = b.flurry > 0 ? cls.specials.flurry.hits : 1;
    const x = (b.x + enemy.x) / 2;
    const y = (b.y + enemy.y) / 2;
    for (let i = 0; i < hits; i++)
      hurt(state, b, enemy, x + (i - (hits - 1) / 2) * 22, y - enemy.r, damage);
  }

  /*
    Pelas costas? Comparamos a direção do golpe com a direção em que o
    alvo anda (produto escalar dos dois vetores, normalizado = cosseno
    do ângulo entre eles). Perto de 1, os dois vão para o mesmo lado:
    o golpe chegou por trás. Devolve o multiplicador de dano.
  */
  function backstab(hit, target) {
    const v = Math.hypot(hit.vx, hit.vy) * Math.hypot(target.vx, target.vy);
    const cos = v ? (hit.vx * target.vx + hit.vy * target.vy) / v : 0;
    return cos > 0.5 ? CLASSES.rogue.backstab : 1;
  }

  /*
    Passo das sombras: o ladino some e reaparece logo atrás do alvo
    (no sentido contrário ao que ele anda), dentro das paredes, e já
    golpeia pelas costas.
  */
  function shadowStep(state, b, enemy, spec) {
    const v = Math.hypot(enemy.vx, enemy.vy) || 1;
    const gap = b.r + enemy.r + 6;
    const lo = state.inset + b.r;
    const hi = SIZE - state.inset - b.r;
    state.events.push({ x: b.x, y: b.y, smoke: true });
    b.x = Math.max(lo, Math.min(hi, enemy.x - (enemy.vx / v) * gap));
    b.y = Math.max(lo, Math.min(hi, enemy.y - (enemy.vy / v) * gap));
    // Mantém a própria direção: se saísse andando atrás do alvo, toda
    // adaga seguinte também seria pelas costas.
    state.events.push({ x: b.x, y: b.y, smoke: true });
    // O golpe vem de trás: mesma direção do alvo (sempre "pelas costas").
    const mult = backstab({ vx: enemy.vx, vy: enemy.vy }, enemy);
    hurt(
      state,
      b,
      enemy,
      enemy.x,
      enemy.y - enemy.r,
      spec.damage * mult,
      mult > 1,
    );
  }

  // Veneno: morde a cada meio segundo enquanto durar (o ladino é o autor).
  function poisonBite(state, b, enemy) {
    if (b.poisoned <= 0) return;
    b.poisoned -= DT;
    b.poisonTick -= DT;
    if (b.poisonTick > 0) return;
    b.poisonTick = 0.5;
    const { dps } = CLASSES.rogue.specials.poison;
    hurt(state, enemy, b, b.x, b.y - b.r, dps * 0.5);
  }

  /*
    Empurrão da rajada mística: o alvo é deslocado "push" unidades na
    direção do tiro (vetor do tiro normalizado × distância). O rumo e a
    velocidade não mudam; se cair dentro da parede, walls() o devolve.
  */
  function push(target, shot) {
    const v = Math.hypot(shot.vx, shot.vy) || 1;
    target.x += (shot.vx / v) * CLASSES.warlock.push;
    target.y += (shot.vy / v) * CLASSES.warlock.push;
  }

  // Cria um projétil saindo da borda da bola, no ângulo dado.
  function fire(state, b, angle, spec, damage, big = false) {
    const shot = {
      kind: b.cls,
      side: b.side,
      big, // magia especial (a tela desenha maior)
      x: b.x + Math.cos(angle) * (b.r + spec.radius),
      y: b.y + Math.sin(angle) * (b.r + spec.radius),
      vx: Math.cos(angle) * spec.speed,
      vy: Math.sin(angle) * spec.speed,
      r: spec.radius,
      speed: spec.speed,
      turn: spec.turn || 0, // 0 = reto
      life: spec.life,
      damage,
      bounces: 0, // quantas vezes ainda pode quicar na parede
      rest: 0, // familiar: segundos até poder morder de novo
    };
    state.shots.push(shot);
    return shot;
  }

  // Mago, arqueiro e sacerdote: quando a recarga zera, atiram mirando o inimigo.
  function shoot(state, b, enemy) {
    b.reload -= DT;
    if (b.reload > 0) return;
    const cls = CLASSES[b.cls];
    b.reload = cls.cooldown * (b.rapid > 0 ? cls.specials.rapid.rate : 1);
    fire(state, b, aim(b, enemy), cls.shot, cls.damage);
  }

  const aim = (b, enemy) => Math.atan2(enemy.y - b.y, enemy.x - b.x);

  // ---------- Ataques especiais ----------

  /*
    Cada bola tem um segundo relógio, "special". Quando zera, sorteia um
    dos dois especiais da classe (com o aleatório da luta: mesma
    semente, mesmos sorteios) e o relógio recomeça de "every".
  */
  function special(state, b, enemy) {
    b.special -= DT;
    if (b.special > 0) return;
    const cls = CLASSES[b.cls];
    b.special = cls.every;
    const ids = Object.keys(cls.specials);
    const id = ids[Math.floor(state.random() * ids.length)];
    const spec = cls.specials[id];
    const angle = aim(b, enemy);
    state.events.push({ special: id, cls: b.cls, side: b.side });

    // Os especiais "com prazo" só ligam um relógio; o efeito fica
    // espalhado onde ele importa (hurt, shoot, moveShots).
    if (["shield", "rapid", "repel", "flurry"].includes(id)) {
      b[id] = spec.duration;
    } else if (id === "wind") {
      /*
        Passo do vento: usa o mesmo relógio do dash (endDash devolve a
        velocidade normal), mas sem mudar a direção; "wind" é o que faz
        os projéteis atravessarem (moveShots).
      */
      b.wind = b.dash = spec.duration;
      b.speed = cls.speed * spec.boost;
      const v = Math.hypot(b.vx, b.vy) || 1;
      b.vx = (b.vx / v) * b.speed;
      b.vy = (b.vy / v) * b.speed;
    } else if (id === "volley") {
      // Leque: as flechas saem de -2 a +2 "spread" em volta da mira,
      // então quanto mais perto, mais flechas acertam.
      const half = (spec.arrows - 1) / 2;
      for (let i = 0; i < spec.arrows; i++)
        fire(state, b, angle + (i - half) * spec.spread, cls.shot, spec.damage);
    } else if (id === "hex") {
      enemy.hexed = spec.duration;
    } else if (id === "familiar") {
      /*
        O familiar é um projétil diferente: persegue como a magia, quica
        nas paredes sem sumir e, em vez de acabar no primeiro acerto,
        morde "bites" vezes (com um respiro entre mordidas).
      */
      const pet = fire(state, b, angle, spec.shot, spec.damage, true);
      pet.kind = "familiar";
      pet.bites = spec.bites;
      pet.bounces = Infinity;
    } else if (id === "shadow") {
      shadowStep(state, b, enemy, spec);
    } else if (id === "poison") {
      b.poison = 1; // vale até a próxima adaga acertar
    } else if (id === "orb") {
      fire(state, b, angle, spec.shot, spec.damage, true);
    } else if (id === "beam") {
      fire(state, b, angle, spec.shot, spec.damage, true).bounces =
        spec.bounces;
    } else if (id === "heal") {
      // Na morte súbita a cura enfraquece até sumir (arena no mínimo):
      // senão dois sacerdotes se curariam para sempre.
      const amount = spec.amount * (1 - state.inset / SHRINK_MAX);
      const before = b.hp;
      b.hp = Math.min(b.maxHp, b.hp + amount);
      b.poisoned = 0; // a cura também tira o veneno
      state.events.push({ x: b.x, y: b.y, heal: b.hp - before });
    } else {
      /*
        Dash: a velocidade "de cruzeiro" (b.speed) sobe por um tempo e
        a bola aponta para o alvo. Como os quiques e choques sempre
        usam b.speed, a física continua valendo durante o dash.
      */
      b.dash = spec.duration;
      b.speed = cls.speed * spec.boost; // id === "charge"
      b.vx = Math.cos(angle) * b.speed;
      b.vy = Math.sin(angle) * b.speed;
    }
  }

  // Fim do dash: volta à velocidade normal, mantendo a direção.
  function endDash(b) {
    if (b.dash <= 0) return;
    b.dash -= DT;
    if (b.dash > 0) return;
    b.speed = CLASSES[b.cls].speed;
    const v = Math.hypot(b.vx, b.vy) || 1;
    b.vx = (b.vx / v) * b.speed;
    b.vy = (b.vy / v) * b.speed;
  }

  /*
    Teleguiado: a cada passo a magia gira um pouco em direção ao alvo,
    mas no máximo turn × DT radianos. Por isso ela faz curvas e uma
    bola rápida, mudando de rumo no quique, às vezes escapa.
    Serve também para o monge, que persegue o alvo do mesmo jeito.
  */
  function homing(shot, target, turn = shot.turn) {
    const { speed } = shot;
    const current = Math.atan2(shot.vy, shot.vx);
    const wanted = Math.atan2(target.y - shot.y, target.x - shot.x);
    // Diferença entre ângulos levada para -π..π (o caminho mais curto).
    let diff = wanted - current;
    diff = Math.atan2(Math.sin(diff), Math.cos(diff));
    const angle = current + Math.max(-turn * DT, Math.min(turn * DT, diff));
    shot.vx = Math.cos(angle) * speed;
    shot.vy = Math.sin(angle) * speed;
  }

  /*
    Luz contra magia: um feixe do sacerdote que encosta numa magia do
    outro lado anula os dois. É o que dá chance ao sacerdote contra o
    mago, cuja magia teleguiada quase sempre acertaria.
  */
  function dispel(state) {
    for (const light of state.shots) {
      if (light.kind !== "priest" || light.gone) continue;
      for (const magic of state.shots) {
        if (magic.kind !== "mage" || magic.gone || magic.side === light.side)
          continue;
        if (
          Math.hypot(light.x - magic.x, light.y - magic.y) <
          light.r + magic.r
        ) {
          light.gone = magic.gone = true;
          state.events.push({ x: magic.x, y: magic.y, blocked: true });
          break;
        }
      }
    }
    state.shots = state.shots.filter((shot) => !shot.gone);
  }

  function moveShots(state) {
    dispel(state);
    const [a, b] = state.balls;
    state.shots = state.shots.filter((shot) => {
      const owner = shot.side === "a" ? a : b;
      const target = shot.side === "a" ? b : a;
      if (shot.turn) homing(shot, target);
      shot.x += shot.vx * DT;
      shot.y += shot.vy * DT;
      shot.life -= DT;
      /*
        A espada bloqueia flechas (é por isso que o guerreiro vence o
        arqueiro), mas não magia nem luz: atravessam o metal. Com o
        "rebater" ligado, a espada devolve tudo: o projétil troca de
        lado (passa a ser do guerreiro) e volta reto, com metade do dano,
        na direção do dono.
      */
      const onBlade =
        target.cls === "warrior" &&
        segmentDistance(blade(target), shot.x, shot.y) < shot.r + 3;
      if (onBlade && target.repel > 0) {
        const angle = aim(shot, owner);
        shot.side = target.side;
        shot.turn = 0; // devolvida, a magia perde o rastreio: vai reto
        shot.damage /= 2; // e volta mais fraca
        shot.vx = Math.cos(angle) * shot.speed;
        shot.vy = Math.sin(angle) * shot.speed;
        shot.life = Math.max(shot.life, 2);
        state.events.push({ x: shot.x, y: shot.y, blocked: true });
        return true;
      }
      if (onBlade && shot.kind === "archer") {
        state.events.push({ x: shot.x, y: shot.y, blocked: true });
        return false;
      }
      // Passo do vento: o monge está rápido demais, o tiro passa reto.
      const dodged = target.wind > 0;
      // O familiar descansa um pouco entre uma mordida e outra.
      if (shot.rest > 0) shot.rest -= DT;
      if (
        !(shot.rest > 0) &&
        !dodged &&
        Math.hypot(shot.x - target.x, shot.y - target.y) < target.r + shot.r
      ) {
        const mult = shot.kind === "rogue" ? backstab(shot, target) : 1;
        hurt(
          state,
          owner,
          target,
          shot.x,
          shot.y,
          shot.damage * mult,
          mult > 1,
        );
        if (shot.kind === "familiar") {
          // Mordeu: recua (inverte o voo) e volta a perseguir.
          shot.bites--;
          shot.rest = 0.6;
          shot.vx = -shot.vx;
          shot.vy = -shot.vy;
          return shot.bites > 0;
        }
        if (shot.kind === "warlock") push(target, shot);
        // Adaga envenenada: o veneno fica no alvo, a adaga volta ao normal.
        if (shot.kind === "rogue" && owner.poison > 0) {
          owner.poison = 0;
          target.poisoned = CLASSES.rogue.specials.poison.duration;
          target.poisonTick = 0;
        }
        return false;
      }
      // Some ao tocar a parede ou quando o tempo de vida acaba…
      const lo = state.inset;
      const hi = SIZE - lo;
      const outX = shot.x < lo || shot.x > hi;
      const outY = shot.y < lo || shot.y > hi;
      if ((outX || outY) && shot.bounces > 0) {
        // …a não ser que ainda possa quicar: reflexo simples (espelho).
        shot.bounces--;
        if (outX) shot.vx = -shot.vx;
        if (outY) shot.vy = -shot.vy;
        shot.x = Math.max(lo, Math.min(hi, shot.x));
        shot.y = Math.max(lo, Math.min(hi, shot.y));
        return shot.life > 0;
      }
      return !outX && !outY && shot.life > 0;
    });
  }

  function attack(state, b, enemy) {
    if (b.hp <= 0) return;
    endDash(b);
    for (const timer of ["repel", "shield", "rapid", "flurry", "wind", "hexed"])
      b[timer] = Math.max(0, b[timer] - DT);
    special(state, b, enemy);
    poisonBite(state, b, enemy);
    if (b.cls === "warrior") sword(state, b, enemy);
    else if (b.cls === "monk") {
      homing(b, enemy, CLASSES.monk.turn);
    } else shoot(state, b, enemy);
  }

  /*
    Duas espadas que se cruzam (guerreiro × guerreiro) batem e invertem
    o giro — uma pequena pausa para não ficarem grudadas.
  */
  function clashSwords(state, a, b) {
    if (a.cls !== "warrior" || b.cls !== "warrior") return;
    if (state.time - a.clash < 0.25) return;
    if (!segmentsCross(blade(a), blade(b))) return;
    a.spinDir *= -1;
    b.spinDir *= -1;
    a.clash = b.clash = state.time;
  }

  function finish(state) {
    const [a, b] = state.balls;
    if (a.hp > 0 && b.hp > 0 && state.time < TIME_LIMIT) return;
    state.over = true;
    // No tempo esgotado (ou morte dupla), compara a vida em porcentagem.
    const pa = a.hp / a.maxHp;
    const pb = b.hp / b.maxHp;
    state.winner = pa > pb ? "a" : pb > pa ? "b" : "draw";
  }

  // Um passo de DT segundos.
  function step(state) {
    if (state.over) return;
    state.time += DT;
    state.inset = Math.min(
      SHRINK_MAX,
      Math.max(0, state.time - SHRINK_START) * SHRINK_SPEED,
    );
    const [a, b] = state.balls;
    for (const ball of state.balls) {
      ball.x += ball.vx * DT;
      ball.y += ball.vy * DT;
      walls(state, ball);
    }
    /*
      Num choque de dois monges os socos são simultâneos: quem está vivo
      é decidido antes, senão o lado A (que soca primeiro no código)
      sempre ganharia a troca final.
    */
    if (collide(a, b)) {
      const [aliveA, aliveB] = [a.hp > 0, b.hp > 0];
      if (aliveA) punch(state, a, b);
      if (aliveB) punch(state, b, a);
    }
    // O choque pode empurrar uma bola para dentro da parede: confere de novo.
    walls(state, a);
    walls(state, b);
    attack(state, a, b);
    attack(state, b, a);
    clashSwords(state, a, b);
    moveShots(state);
    finish(state);
  }

  // Roda uma luta inteira de uma vez (testes): devolve o estado final.
  function simulate(classA, classB, seed) {
    const state = create(classA, classB, seed);
    while (!state.over) {
      step(state);
      state.events.length = 0;
    }
    return state;
  }

  const Arena = {
    SIZE,
    DT,
    CLASSES,
    CLASS_IDS,
    BEATS,
    ADVANTAGE,
    TIME_LIMIT,
    SHRINK_START,
    makeRandom,
    create,
    step,
    simulate,
    blade,
  };

  // Node (testes) ou navegador (variável global window.Arena).
  if (typeof module === "object" && module.exports) module.exports = Arena;
  else window.Arena = Arena;
})();
