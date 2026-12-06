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
              cada uma (judgeStep confere uma posição da sequência);
  - "chord":  um acorde, pela cifra; as notas podem vir juntas ou uma a
              uma (judgeChord olha o conjunto tocado até agora);
  - "chord" com "midis": o acorde vem desenhado na pauta (as notas
              empilhadas), sem a cifra — é preciso ler para saber qual é;
  - "staff":  uma nota desenhada na pauta (midi + clave); vale como o
              "find": qualquer oitava serve, o que conta é ler o nome;
  - "song":   uma frase de música, nota a nota, como a escala (mesma
              judgeStep), com a duração de cada nota ("beats") para
              tocar no ritmo certo;
  - ouvido: "notes" são tocadas sem acender nada. Em "echo" a resposta
    vem do teclado (repetir a nota); nos outros, de botões: "choices"
    são as opções e "answer" a certa ("updown": mais aguda ou grave,
    "same": iguais ou não, "quality": acorde maior ou menor,
    "interval": a distância entre as duas notas).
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
    Músicas: só melodias de domínio público (ou do folclore), escritas
    em Dó maior, frase por frase. Cada nota é "letra + oitava + duração":
      - a letra é a nota (C = Dó … B = Si), na oitava do Dó central;
      - "," desce uma oitava e "'" sobe uma (G, = o Sol abaixo do Dó);
      - o número é a duração em tempos (sem número = 1; .5 = meio tempo).
    Parecido com a notação ABC, usada há décadas para escrever melodias
    em texto puro. Uma cifra entre colchetes ("[G7]") é um ACORDE: a mão
    esquerda toca o acorde no começo do compasso, e ele soa junto com as
    notas que vêm depois, até o próximo acorde.
  */
  const SONGS = {
    // Melodia francesa do séc. XVIII ("Ah! vous dirai-je, maman").
    twinkle: [
      "C C G G A A G2",
      "F F E E D D C2",
      "G G F F E E D2",
      "G G F F E E D2",
      "C C G G A A G2",
      "F F E E D D C2",
    ],
    // Canção americana de 1830.
    mary: ["E D C D E E E2", "D D D2 E G G2", "E D C D E E E E", "D D E D C4"],
    // Cantiga de roda francesa, cantada em cânone (as vozes entram em sequência).
    jacques: [
      "C D E C",
      "C D E C",
      "E F G2",
      "E F G2",
      "G.5 A.5 G.5 F.5 E C",
      "G.5 A.5 G.5 F.5 E C",
      "C G, C2",
      "C G, C2",
    ],
    // Beethoven, 9ª sinfonia (1824).
    ode: [
      "E E F G G F E D",
      "C C D E E1.5 D.5 D2",
      "E E F G G F E D",
      "C C D E D1.5 C.5 C2",
      "D D E C D E.5 F.5 E C",
      "D E.5 F.5 E D C D G,2",
      "E E F G G F E D",
      "C C D E D1.5 C.5 C2",
    ],
    // Melodia de 1893 (Mildred e Patty Hill), em domínio público.
    birthday: [
      "G,.75 G,.25 A, G, C B,2",
      "G,.75 G,.25 A, G, D C2",
      "G,.75 G,.25 G E C B, A,2",
      "F.75 F.25 E C D C2",
    ],
    /*
      As mesmas melodias com acordes: só C, F, G e G7 — os três acordes
      principais do tom de Dó (I, IV e V), que harmonizam um mundo de
      canções populares.
    */
    twinkleChords: [
      "[C] C C G G [F] A A [C] G2",
      "[F] F F [C] E E [G] D D [C] C2",
      "[C] G G [F] F F [C] E E [G] D2",
      "[C] G G [F] F F [C] E E [G] D2",
      "[C] C C G G [F] A A [C] G2",
      "[F] F F [C] E E [G] D D [C] C2",
    ],
    birthdayChords: [
      "G,.75 G,.25 [C] A, G, C [G7] B,2",
      "G,.75 G,.25 [G7] A, G, D [C] C2",
      "G,.75 G,.25 [C] G E C [F] B, A,2",
      "F.75 F.25 [C] E C [G7] D [C] C2",
    ],
    odeChords: [
      "[C] E E F G [G] G F E D",
      "[C] C C D E [G] E1.5 D.5 D2",
      "[C] E E F G [G] G F E D",
      "[C] C C D E [G] D1.5 C.5 [C] C2",
      "[G] D D E C [G] D E.5 F.5 E C",
      "[G] D E.5 F.5 E D [C] C D [G] G,2",
      "[C] E E F G [G] G F E D",
      "[C] C C D E [G] D1.5 C.5 [C] C2",
    ],
  };

  const NOTE_PC = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };

  /*
    "G,.75" → { offset: -5, beats: 0.75 } (offset em semitons a partir do
    Dó central). "[G7]" → { chord: "G7", offset: 7, beats: 0 }: o acorde
    não ocupa tempo próprio, soa junto com a nota seguinte.
  */
  function parseNote(token) {
    const symbol = /^\[(.+)\]$/.exec(token)?.[1];
    if (symbol) {
      return { chord: symbol, offset: Music.parseChord(symbol).root, beats: 0 };
    }
    const [, letter, marks, beats] = /^([A-G])([,']*)([\d.]*)$/.exec(token);
    let offset = NOTE_PC[letter];
    for (const mark of marks) offset += mark === "'" ? 12 : -12;
    return { offset, beats: Number(beats) || 1 };
  }

  const parsePhrase = (text) => text.split(" ").map(parseNote);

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
    /*
      Acordes: "chords" são cifras (veja Music.parseChord). Tríade =
      3 notas empilhadas de terça em terça: maior = 4 + 3 semitons,
      menor = 3 + 4. Com a sétima, 4 notas.
    */
    {
      id: "chord-major",
      group: "chords",
      kinds: ["chord"],
      chords: ["C", "F", "G"],
    },
    {
      id: "chord-minor",
      group: "chords",
      kinds: ["chord"],
      chords: ["Am", "Dm", "Em"],
    },
    {
      id: "chord-black",
      group: "chords",
      kinds: ["chord"],
      chords: ["D", "E", "A", "B♭", "Cm", "Gm"],
    },
    {
      id: "chord-7",
      group: "chords",
      kinds: ["chord"],
      chords: ["G7", "D7", "E7", "A7"],
    },
    {
      id: "chord-inv",
      group: "chords",
      kinds: ["chord"],
      chords: ["C/E", "C/G", "F/A", "F/C", "G/B", "G/D"],
    },
    {
      id: "chords:review",
      group: "chords",
      kinds: ["chord"],
      chords: [
        "C",
        "Dm",
        "Em",
        "F",
        "G",
        "Am",
        "D",
        "E",
        "A",
        "B♭",
        "G7",
        "C/E",
        "G/B",
      ],
    },
    /*
      Pauta: "staff" lista, por clave, as notas (MIDI) que podem
      aparecer. Começa perto do Dó central, que fica entre as duas
      claves, e vai se afastando dele.
    */
    {
      id: "staff-c",
      group: "staff",
      kinds: ["staff"],
      staff: { treble: [60, 62, 64, 65, 67] },
    },
    {
      id: "staff-treble",
      group: "staff",
      kinds: ["staff"],
      staff: { treble: [64, 65, 67, 69, 71, 72, 74, 76, 77] },
    },
    {
      id: "staff-ledger",
      group: "staff",
      kinds: ["staff"],
      staff: { treble: [57, 59, 60, 62, 77, 79, 81, 83, 84] },
    },
    {
      id: "staff-bass",
      group: "staff",
      kinds: ["staff"],
      staff: { bass: [48, 50, 52, 53, 55, 57, 59, 60] },
    },
    {
      id: "staff-bass-low",
      group: "staff",
      kinds: ["staff"],
      staff: { bass: [40, 41, 43, 45, 47, 48, 50, 52] },
    },
    {
      id: "staff-accidentals",
      group: "staff",
      kinds: ["staff"],
      staff: { treble: [61, 63, 66, 68, 70, 73, 75, 78] },
      names: "mixed",
    },
    {
      id: "staff:review",
      group: "staff",
      kinds: ["staff"],
      staff: {
        treble: [60, 62, 64, 65, 66, 67, 69, 70, 71, 72, 74, 76, 77, 79, 81],
        bass: [43, 45, 47, 48, 50, 52, 53, 54, 55, 57, 59, 60],
      },
      names: "mixed",
    },
    /*
      Acordes na pauta: "staffChords" lista, por clave, os acordes como
      notas MIDI, do grave para o agudo. A cifra sai do próprio desenho
      (Music.identifyChord): C/E é o Dó maior com o Mi embaixo.
      Só teclas brancas: aqui o desafio é ler a pilha de notas.
    */
    {
      id: "staff-chord-major",
      group: "staffChords",
      kinds: ["chord"],
      staffChords: {
        treble: [
          [60, 64, 67],
          [65, 69, 72],
          [67, 71, 74],
        ],
      },
    },
    {
      id: "staff-chord-minor",
      group: "staffChords",
      kinds: ["chord"],
      staffChords: {
        treble: [
          [69, 72, 76],
          [62, 65, 69],
          [64, 67, 71],
        ],
      },
    },
    {
      id: "staff-chord-7",
      group: "staffChords",
      kinds: ["chord"],
      staffChords: {
        treble: [
          [67, 71, 74, 77],
          [62, 65, 69, 72],
          [69, 72, 76, 79],
          [60, 64, 67, 71],
          [65, 69, 72, 76],
        ],
      },
    },
    {
      id: "staff-chord-inv",
      group: "staffChords",
      kinds: ["chord"],
      staffChords: {
        treble: [
          [64, 67, 72],
          [67, 72, 76],
          [69, 72, 77],
          [60, 65, 69],
          [59, 62, 67],
          [62, 67, 71],
        ],
      },
    },
    {
      id: "staff-chord-bass",
      group: "staffChords",
      kinds: ["chord"],
      staffChords: {
        bass: [
          [48, 52, 55],
          [41, 45, 48],
          [43, 47, 50],
          [45, 48, 52],
          [50, 53, 57],
          [40, 43, 47],
        ],
      },
    },
    {
      id: "staffChords:review",
      group: "staffChords",
      kinds: ["chord"],
      staffChords: {
        treble: [
          [60, 64, 67],
          [65, 69, 72],
          [69, 72, 76],
          [64, 67, 71],
          [67, 71, 74, 77],
          [62, 65, 69, 72],
          [64, 67, 72],
          [59, 62, 67],
        ],
        bass: [
          [48, 52, 55],
          [43, 47, 50],
          [45, 48, 52],
          [50, 53, 57],
        ],
      },
    },
    /*
      Ouvido: nada para ler, só escutar. As notas soam numa região
      média (Dó4 a Dó6), que qualquer caixa de som reproduz bem.
    */
    { id: "ear-updown", group: "ear", kinds: ["updown"] },
    { id: "ear-same", group: "ear", kinds: ["same"] },
    { id: "ear-echo", group: "ear", kinds: ["echo"], pool: [0, 2, 4, 5, 7] },
    { id: "ear-chord", group: "ear", kinds: ["quality"] },
    { id: "ear-interval", group: "ear", kinds: ["interval"] },
    {
      id: "ear:review",
      group: "ear",
      kinds: ["updown", "same", "echo", "quality", "interval"],
      pool: WHITES,
    },
    // Músicas: "siga as teclas" — a próxima tecla acende e o jogo espera.
    // As com acordes vêm depois das melodias; a Ode completa é o final.
    { id: "song-twinkle", group: "songs", kinds: ["song"], songs: ["twinkle"] },
    { id: "song-mary", group: "songs", kinds: ["song"], songs: ["mary"] },
    { id: "song-jacques", group: "songs", kinds: ["song"], songs: ["jacques"] },
    { id: "song-ode", group: "songs", kinds: ["song"], songs: ["ode"] },
    {
      id: "song-birthday",
      group: "songs",
      kinds: ["song"],
      songs: ["birthday"],
    },
    {
      id: "song-chords-twinkle",
      group: "songs",
      kinds: ["song"],
      songs: ["twinkleChords"],
    },
    {
      id: "song-chords-birthday",
      group: "songs",
      kinds: ["song"],
      songs: ["birthdayChords"],
    },
    {
      id: "song-chords-ode",
      group: "songs",
      kinds: ["song"],
      songs: ["odeChords"],
    },
    {
      id: "songs:review",
      group: "songs",
      kinds: ["song"],
      songs: [
        "twinkle",
        "mary",
        "jacques",
        "ode",
        "birthday",
        "twinkleChords",
        "birthdayChords",
        "odeChords",
      ],
    },
  ].map((level) => {
    const review = level.id.endsWith(":review");
    const scales = level.kinds.includes("scale");
    const songs = level.kinds.includes("song");
    return {
      ...level,
      pool:
        level.pool ??
        level.scales?.map((name) => SCALES[name].tonic) ??
        level.chords?.map((symbol) => Music.parseChord(symbol).root) ??
        (level.staff
          ? [
              ...new Set(
                Object.values(level.staff).flat().map(Music.pitchClass),
              ),
            ]
          : ALL),
      review,
      /*
        Revisões são mais longas: é onde a memória se firma. Com 10
        perguntas, um erro ainda dá ★★ (90%); com 20, dois erros.
        Nas escalas, cada pergunta é a escala inteira (e cada nota conta
        como um acerto ou erro): 4 vezes, subindo e descendo.
      */
      size: scales
        ? review
          ? 6
          : 4
        : songs
          ? review
            ? 8
            : SONGS[level.songs[0]].length // uma pergunta por frase
          : review
            ? 20
            : 10,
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
    if (level.songs) return drawSong(level, random, index);
    for (let tries = 0; ; tries++) {
      const question = level.chords
        ? { kind: "chord", ...Music.parseChord(pick(level.chords, random)) }
        : level.staffChords
          ? drawStaffChord(level, random)
          : level.staff
            ? drawStaff(level, random)
            : level.group === "ear"
              ? drawEar(level, random)
              : draw(level, range, random);
      if (!previous || tries > 20 || !same(question, previous)) return question;
    }
  }

  const same = (a, b) =>
    a.kind === b.kind &&
    a.pc === b.pc &&
    a.mark === b.mark &&
    a.flat === b.flat &&
    a.midi === b.midi &&
    String(a.notes) === String(b.notes) &&
    a.symbol === b.symbol;

  // Acorde na pauta: sorteia a clave e o acorde; a cifra vem das notas.
  function drawStaffChord(level, random) {
    const clef = pick(Object.keys(level.staffChords), random);
    const midis = pick(level.staffChords[clef], random);
    const { symbol } = Music.identifyChord(midis);
    return { kind: "chord", ...Music.parseChord(symbol), clef, midis };
  }

  // Pauta: sorteia a clave e a nota; uma preta pode vir com ♯ ou ♭.
  function drawStaff(level, random) {
    const clef = pick(Object.keys(level.staff), random);
    const midi = pick(level.staff[clef], random);
    const flat =
      Music.isBlack(midi) && level.names === "mixed" && random() < 0.5;
    return { kind: "staff", clef, midi, pc: Music.pitchClass(midi), flat };
  }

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
    Intervalo = a distância entre duas notas, contada em notas da escala
    (Dó→Mi = 3ª, porque Dó Ré Mi são 3 notas). A chave é o tamanho em
    semitons: 2 = 2ª maior (1 tom), 4 = 3ª maior, 7 = 5ª justa, 12 = 8ª.
  */
  const INTERVALS = ["2", "4", "7", "12"];

  // Uma nota de Dó4 (60) até "span" semitons acima.
  const tone = (random, span = 12) => 60 + Math.floor(random() * span);

  function drawEar(level, random) {
    const kind = pick(level.kinds, random);
    if (kind === "updown") {
      // De 2 a 9 semitons: perto o bastante para exigir atenção.
      const first = tone(random);
      const up = random() < 0.5;
      const distance = 2 + Math.floor(random() * 8);
      return {
        kind,
        notes: [first, first + (up ? distance : -distance)],
        choices: ["up", "down"],
        answer: up ? "up" : "down",
      };
    }
    if (kind === "same") {
      const first = tone(random);
      const same = random() < 0.5;
      const delta = (1 + Math.floor(random() * 3)) * (random() < 0.5 ? 1 : -1);
      return {
        kind,
        notes: [first, same ? first : first + delta],
        choices: ["same", "different"],
        answer: same ? "same" : "different",
      };
    }
    if (kind === "echo") {
      // A referência (o Dó) toca antes: é ela que dá a régua ao ouvido.
      const pc = pick(level.pool, random);
      return { kind, pc, ref: 60, midi: 60 + pc, notes: [60, 60 + pc] };
    }
    if (kind === "quality") {
      // Maior: terça de 4 semitons; menor: de 3. A quinta (7) é igual nos dois.
      const root = tone(random, 8);
      const major = random() < 0.5;
      return {
        kind,
        notes: [root, root + (major ? 4 : 3), root + 7],
        together: true,
        choices: ["major", "minor"],
        answer: major ? "major" : "minor",
      };
    }
    const root = tone(random, 7);
    const answer = pick(INTERVALS, random);
    return {
      kind: "interval",
      notes: [root, root + Number(answer)],
      choices: INTERVALS,
      answer,
    };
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
    Música: nos níveis comuns, as frases em ordem e com a tecla da vez
    acesa. Na revisão, frases sorteadas de qualquer música, sem acender:
    só os nomes das notas para ler.
  */
  function drawSong(level, random, index) {
    const song = level.review ? pick(level.songs, random) : level.songs[0];
    const phrases = SONGS[song];
    const phrase = level.review
      ? Math.floor(random() * phrases.length)
      : index % phrases.length;
    const notes = parsePhrase(phrases[phrase]);
    return {
      kind: "song",
      song,
      phrase,
      phrases: phrases.length,
      pc: 0,
      flat: false,
      guided: !level.review,
      offsets: notes.map((note) => note.offset),
      beats: notes.map((note) => note.beats),
      // Nos passos de acorde, o acorde (como numa pergunta "chord"); nos outros, null.
      chords: notes.map((note) =>
        note.chord ? { kind: "chord", ...Music.parseChord(note.chord) } : null,
      ),
    };
  }

  /*
    Onde a escala aparece no teclado visível: na tônica mais grave do
    trecho (subir mais só faria ela caber menos). Num teclado de 1
    oitava, a de Sol não cabe inteira — tudo bem: a resposta aceita
    qualquer oitava, e as setas de oitava mostram o resto.
  */
  function scaleBase(question, range) {
    let base = range.from + Music.pitchClass(question.pc - range.from);
    // Melodia que desce abaixo do Dó (o Sol, do Parabéns): sobe uma oitava.
    while (base + Math.min(...question.offsets) < range.from) base += 12;
    return base;
  }

  /*
    Música com acordes: onde fica cada mão. Como no piano de verdade, a
    esquerda (acordes) toca ABAIXO da direita (melodia), sem dividir
    teclas — uma tecla presa pelo acorde não pode ser tocada de novo pela
    melodia. Procura a oitava mais baixa da melodia que deixa espaço
    para todos os acordes da frase caberem inteiros embaixo dela.
    Teclado curto demais (1 ou 2 oitavas, para algumas melodias): não
    há como separar; as mãos dividem o trecho ("shared") e o acorde
    precisa ser solto antes da nota seguinte.
    Devolve { base, chordRange, shared }.
  */
  function songLayout(question, range) {
    const melody = question.offsets.filter((_, i) => !question.chords?.[i]);
    const chords = (question.chords ?? []).filter(Boolean);
    const low = Math.min(...melody);
    const high = Math.max(...melody);
    let base = scaleBase(question, range);
    if (!chords.length) return { base, chordRange: range, shared: false };
    let best = null;
    for (; base + high <= range.to; base += 12) {
      const chordRange = { from: range.from, to: base + low - 1 };
      const fits = chords.every(
        (chord) => chordVoicing(chord, chordRange).at(-1) <= chordRange.to,
      );
      if (fits) return { base, chordRange, shared: false };
      best = base;
    }
    return {
      base: best ?? scaleBase(question, range),
      chordRange: range,
      shared: true,
    };
  }

  // A nota tocada é a da posição "step" da escala (em qualquer oitava)?
  function judgeStep(question, step, midi) {
    return (
      Music.pitchClass(midi) ===
      Music.pitchClass(question.pc + question.offsets[step])
    );
  }

  /*
    Acorde: recebe TODAS as notas tocadas desde o começo da pergunta.
    - "miss": alguma nota não é do acorde;
    - "bass": as notas certas, mas a mais grave não é o baixo pedido;
    - "hit": todas as notas do acorde (em qualquer ordem ou oitava);
    - "partial": até aqui tudo certo, faltam notas.
  */
  function judgeChord(question, midis) {
    const pcs = new Set(midis.map(Music.pitchClass));
    if ([...pcs].some((pc) => !question.pcs.includes(pc))) return "miss";
    if (pcs.size < question.pcs.length) return "partial";
    const bass = Music.pitchClass(Math.min(...midis));
    if (question.bass !== null && bass !== question.bass) return "bass";
    return "hit";
  }

  /*
    Um jeito de tocar o acorde no trecho visível (para mostrar a
    resposta): começa no baixo (ou na fundamental) mais grave do trecho
    e empilha cada nota seguinte logo acima da anterior.
  */
  function chordVoicing(question, range) {
    const bass = question.bass ?? question.pcs[0];
    const start = question.pcs.indexOf(bass);
    // A ordem a partir do baixo: C/E → Mi Sol Dó.
    const order = [
      ...question.pcs.slice(start),
      ...question.pcs.slice(0, start),
    ];
    const notes = [range.from + Music.pitchClass(bass - range.from)];
    for (const pc of order.slice(1)) {
      const last = notes.at(-1);
      notes.push(last + (Music.pitchClass(pc - last) || 12));
    }
    /*
      Teclado curto (1 oitava): o topo pode passar da última tecla. Sem
      baixo pedido, qualquer inversão vale — a nota que sobra desce uma
      oitava (Sol Si Ré vira Ré Sol Si) e o acorde cabe inteiro.
    */
    if (question.bass === null) {
      while (notes.at(-1) > range.to && notes.at(-1) - 12 >= range.from) {
        notes.unshift(notes.pop() - 12);
      }
    }
    return notes;
  }

  // A nota tocada responde à pergunta?
  function judge(question, midi) {
    if (["find", "staff", "echo"].includes(question.kind))
      return Music.pitchClass(midi) === question.pc;
    return midi === question.target;
  }

  /*
    A tecla que mostra a resposta certa depois de um erro. Para "find",
    qualquer oitava serve: mostra a mais perto da nota que foi tocada.
  */
  function answerKey(question, played) {
    // Pauta: a tecla exata da nota escrita (a tela a traz para o trecho visível).
    if (question.kind === "staff" || question.kind === "echo")
      return question.midi;
    if (question.kind !== "find") return question.target;
    const offset = Music.pitchClass(question.pc - played);
    return offset <= 6 ? played + offset : played + offset - 12;
  }

  // Resposta de botão (ouvido): a opção escolhida é a certa?
  const judgeChoice = (question, choice) => choice === question.answer;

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
    SONGS,
    parsePhrase,
    makeQuestion,
    judge,
    judgeStep,
    judgeChord,
    judgeChoice,
    chordVoicing,
    scaleBase,
    songLayout,
    answerKey,
    rate,
  };

  if (typeof module === "object" && module.exports) module.exports = Lessons;
  else window.Lessons = Lessons;
})();
