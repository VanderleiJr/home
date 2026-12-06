/*
  lessons.js: os níveis da jornada do teclado.exe e as perguntas de
  cada um — só dados e regras, sem tela nem som (roda no navegador e no
  Node, onde o tools/teclado/check.js sorteia milhares de perguntas e
  confere se todas têm resposta possível no teclado visível).

  Uma pergunta é um objeto simples, que a tela (teclado.js) só desenha:
    { kind, pc, flat, mark, target, direction }
  e judge(pergunta, nota) diz se a nota tocada responde a ela.

  Tipos de pergunta (kind):
  - "find":   toque esta nota (qualquer oitava): só importa a classe
              de altura (pc = 0 a 11, veja o music.js);
  - "octave": a tecla "mark" está marcada; toque a mesma nota uma
              oitava acima ou abaixo (a tecla exata, "target");
  - "step":   idem, meio tom acima ou abaixo da tecla marcada;
  - "scale":  uma escala inteira, nota a nota, com o número do dedo de
              cada uma (judgeStep confere uma posição da sequência).
*/

(() => {
  const Music =
    typeof module === "object" && module.exports
      ? require("./music.js")
      : window.Music;

  const WHITES = [0, 2, 4, 5, 7, 9, 11];
  const BLACKS = [1, 3, 6, 8, 10];
  const ALL = [...Array(12).keys()];

  /*
    Escalas: os degraus (em semitons a partir da tônica, a nota que dá
    nome à escala) e o dedilhado da mão direita — 1 = polegar, 5 =
    mindinho. Escala maior = tom tom semitom tom tom tom semitom; a menor
    natural começa no Lá e usa só teclas brancas, como a de Dó.
    O truque do dedilhado: depois do 3º (ou 4º) dedo, o polegar passa por
    baixo da mão e recomeça, e assim uma mão de 5 dedos toca 8 notas.
    flat: escala que se escreve com bemóis (Fá maior tem Si♭, não Lá♯).
  */
  const MAJOR = [0, 2, 4, 5, 7, 9, 11, 12];
  const MINOR = [0, 2, 3, 5, 7, 8, 10, 12];
  const SCALES = {
    c5: { tonic: 0, steps: [0, 2, 4, 5, 7], fingers: [1, 2, 3, 4, 5] },
    c: { tonic: 0, steps: MAJOR, fingers: [1, 2, 3, 1, 2, 3, 4, 5] },
    g: { tonic: 7, steps: MAJOR, fingers: [1, 2, 3, 1, 2, 3, 4, 5] },
    f: {
      tonic: 5,
      steps: MAJOR,
      fingers: [1, 2, 3, 4, 1, 2, 3, 4],
      flat: true,
    },
    am: { tonic: 9, steps: MINOR, fingers: [1, 2, 3, 1, 2, 3, 4, 5] },
  };

  /*
    Os níveis, em ordem. "group" junta os níveis de um mesmo assunto, e
    cada grupo fecha com uma revisão (review) de tudo o que veio antes
    nele. O "id" é estável e é a chave do progresso salvo: mudar a ordem
    ou acrescentar níveis não embaralha as estrelas de ninguém.
    - pool: as notas (classes de altura) que podem ser pedidas;
    - kinds: os tipos de pergunta sorteados;
    - names: "sharp" (Dó♯), "flat" (Ré♭) ou "mixed" (sorteia o nome).
  */
  const LEVELS = [
    { id: "white-c", group: "white", pool: [0], kinds: ["find"] },
    { id: "white-cde", group: "white", pool: [0, 2, 4], kinds: ["find"] },
    { id: "white-fgab", group: "white", pool: [5, 7, 9, 11], kinds: ["find"] },
    { id: "white-octave", group: "white", pool: WHITES, kinds: ["octave"] },
    {
      id: "white:review",
      group: "white",
      pool: WHITES,
      kinds: ["find", "octave"],
    },
    {
      id: "black-cd",
      group: "black",
      pool: [1, 3],
      kinds: ["find"],
      names: "sharp",
    },
    {
      id: "black-fga",
      group: "black",
      pool: [6, 8, 10],
      kinds: ["find"],
      names: "sharp",
    },
    {
      id: "black-flats",
      group: "black",
      pool: BLACKS,
      kinds: ["find"],
      names: "flat",
    },
    { id: "black-step", group: "black", pool: ALL, kinds: ["step"] },
    {
      id: "black:review",
      group: "black",
      pool: ALL,
      kinds: ["find", "step"],
      names: "mixed",
    },
    // Escalas: "pool" é a tônica de cada uma (o que a demonstração toca).
    { id: "scale-c5", group: "scales", kinds: ["scale"], scales: ["c5"] },
    { id: "scale-c", group: "scales", kinds: ["scale"], scales: ["c"] },
    { id: "scale-g", group: "scales", kinds: ["scale"], scales: ["g"] },
    { id: "scale-f", group: "scales", kinds: ["scale"], scales: ["f"] },
    { id: "scale-am", group: "scales", kinds: ["scale"], scales: ["am"] },
    {
      id: "scales:review",
      group: "scales",
      kinds: ["scale"],
      scales: ["c", "g", "f", "am"],
    },
  ].map((level) => {
    const review = level.id.endsWith(":review");
    const scales = level.kinds.includes("scale");
    return {
      ...level,
      pool: level.pool ?? level.scales.map((name) => SCALES[name].tonic),
      review,
      /*
        Revisões são mais longas: é onde a memória se firma. Com 10
        perguntas, um erro ainda dá ★★ (90%); com 20, dois erros.
        Nas escalas, cada pergunta é a escala inteira (e cada nota conta
        como um acerto ou erro): 4 vezes, subindo e descendo.
      */
      size: scales ? (review ? 6 : 4) : review ? 20 : 10,
    };
  });

  const GROUPS = [...new Set(LEVELS.map((level) => level.group))];

  const pick = (list, random) => list[Math.floor(random() * list.length)];

  /*
    Sorteia uma pergunta do nível. "range" é o trecho visível do teclado
    ({ from, to } em MIDI): as perguntas com tecla marcada escolhem
    marca e resposta dentro dele, senão o aluno não teria onde tocar.
    "previous" evita repetir a mesma pergunta duas vezes seguidas.
    random: função como Math.random (os testes usam uma com semente).
  */
  function makeQuestion(
    level,
    range,
    random = Math.random,
    previous = null,
    index = 0,
  ) {
    if (level.kinds.includes("scale")) return drawScale(level, random, index);
    for (let tries = 0; ; tries++) {
      const question = draw(level, range, random);
      if (!previous || tries > 20 || !same(question, previous)) return question;
    }
  }

  const same = (a, b) =>
    a.kind === b.kind &&
    a.pc === b.pc &&
    a.mark === b.mark &&
    a.flat === b.flat;

  function draw(level, range, random) {
    const kind = pick(level.kinds, random);
    const pc = pick(level.pool, random);
    const flat =
      Music.isBlack(pc) &&
      (level.names === "flat" || (level.names === "mixed" && random() < 0.5));
    if (kind === "find") return { kind, pc, flat };

    // Com marca: lista as teclas visíveis da nota cuja resposta também é visível.
    const distance = kind === "octave" ? 12 : 1;
    const options = [];
    for (let mark = range.from; mark <= range.to; mark++) {
      if (Music.pitchClass(mark) !== pc) continue;
      for (const direction of [1, -1]) {
        const target = mark + direction * distance;
        if (target >= range.from && target <= range.to) {
          options.push({ mark, target, direction });
        }
      }
    }
    // Teclado curto demais (1 oitava não tem duas Fás, por exemplo): vira "find".
    if (!options.length) return { kind: "find", pc, flat };
    return { kind, pc, flat, ...pick(options, random) };
  }

  /*
    Escala: nos níveis comuns, a ordem é fixa — subir com as teclas
    acendendo (guided), subir sozinho, descer com ajuda, descer sozinho.
    Na revisão, escala e direção são sorteadas, sem ajuda.
    Descendo, a sequência e os dedos simplesmente se invertem.
  */
  const RUNS = [
    [1, true],
    [1, false],
    [-1, true],
    [-1, false],
  ];

  function drawScale(level, random, index) {
    const name = pick(level.scales, random);
    const scale = SCALES[name];
    const [direction, guided] = level.review
      ? [random() < 0.5 ? 1 : -1, false]
      : RUNS[index % RUNS.length];
    const up = direction > 0;
    return {
      kind: "scale",
      scale: name,
      pc: scale.tonic,
      flat: Boolean(scale.flat),
      direction,
      guided,
      offsets: up ? scale.steps : [...scale.steps].reverse(),
      fingers: up ? scale.fingers : [...scale.fingers].reverse(),
    };
  }

  /*
    Onde a escala aparece no teclado visível: na tônica mais grave do
    trecho (subir mais só faria ela caber menos). Num teclado de 1
    oitava, a de Sol não cabe inteira — tudo bem: a resposta aceita
    qualquer oitava, e as setas de oitava mostram o resto.
  */
  function scaleBase(question, range) {
    return range.from + Music.pitchClass(question.pc - range.from);
  }

  // A nota tocada é a da posição "step" da escala (em qualquer oitava)?
  function judgeStep(question, step, midi) {
    return (
      Music.pitchClass(midi) ===
      Music.pitchClass(question.pc + question.offsets[step])
    );
  }

  // A nota tocada responde à pergunta?
  function judge(question, midi) {
    if (question.kind === "find") return Music.pitchClass(midi) === question.pc;
    return midi === question.target;
  }

  /*
    A tecla que mostra a resposta certa depois de um erro. Para "find",
    qualquer oitava serve: mostra a mais perto da nota que foi tocada.
  */
  function answerKey(question, played) {
    if (question.kind !== "find") return question.target;
    const offset = Music.pitchClass(question.pc - played);
    return offset <= 6 ? played + offset : played + offset - 12;
  }

  // Estrelas pela precisão: 70% = ★, 90% = ★★, sem erros = ★★★.
  function rate(hits, total) {
    const accuracy = total ? hits / total : 0;
    if (accuracy === 1) return 3;
    if (accuracy >= 0.9) return 2;
    if (accuracy >= 0.7) return 1;
    return 0;
  }

  const Lessons = {
    LEVELS,
    GROUPS,
    SCALES,
    makeQuestion,
    judge,
    judgeStep,
    scaleBase,
    answerKey,
    rate,
  };

  if (typeof module === "object" && module.exports) module.exports = Lessons;
  else window.Lessons = Lessons;
})();
