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
  - "step":   idem, meio tom acima ou abaixo da tecla marcada.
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
    Os níveis, em ordem. "group" junta os níveis de um mesmo assunto, e
    cada grupo fecha com uma revisão (review) de tudo o que veio antes
    nele. O "id" é estável e é a chave do progresso salvo: mudar a ordem
    ou acrescentar níveis não embaralha as estrelas de ninguém.
    - pool: as notas (classes de altura) que podem ser pedidas;
    - kinds: os tipos de pergunta sorteados;
    - names: "sharp" (Dó♯), "flat" (Ré♭) ou "mixed" (sorteia o nome).
  */
  const LEVELS = [
    { id: "white-c", group: "white", pool: [0], kinds: ["find"], tip: "c" },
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
  ].map((level) => ({
    ...level,
    review: level.id.endsWith(":review"),
    // Revisões são mais longas: é onde a memória se firma. Com 10
    // perguntas, um erro ainda dá ★★ (90%); com 20, dois erros.
    size: level.id.endsWith(":review") ? 20 : 10,
  }));

  const GROUPS = [...new Set(LEVELS.map((level) => level.group))];

  const pick = (list, random) => list[Math.floor(random() * list.length)];

  /*
    Sorteia uma pergunta do nível. "range" é o trecho visível do teclado
    ({ from, to } em MIDI): as perguntas com tecla marcada escolhem
    marca e resposta dentro dele, senão o aluno não teria onde tocar.
    "previous" evita repetir a mesma pergunta duas vezes seguidas.
    random: função como Math.random (os testes usam uma com semente).
  */
  function makeQuestion(level, range, random = Math.random, previous = null) {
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

  const Lessons = { LEVELS, GROUPS, makeQuestion, judge, answerKey, rate };

  if (typeof module === "object" && module.exports) module.exports = Lessons;
  else window.Lessons = Lessons;
})();
