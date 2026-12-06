/*
  check.js: testa a teoria (site/projects/teclado/music.js) e as lições
  (lessons.js) do teclado.exe, sem navegador.

  uso: node tools/teclado/check.js   (ou: npm run teclado:check)

  - frequências, nomes e reconhecimento de acordes com casos conhecidos;
  - para cada nível, milhares de perguntas sorteadas em teclados de 1 a 3
    oitavas: toda pergunta precisa ter resposta visível, a resposta certa
    precisa ser aceita e uma errada, recusada.
*/
const assert = require("node:assert/strict");
const Music = require("../../site/projects/teclado/music.js");
const Lessons = require("../../site/projects/teclado/lessons.js");
const Staff = require("../../site/projects/teclado/staff.js");

// Aleatório com semente: o teste dá sempre o mesmo resultado.
let seed = 42;
const random = () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;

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

// ---------- Teoria ----------

const SOLFEGE = "Dó Ré Mi Fá Sol Lá Si".split(" ");

check("frequências", () => {
  assert.equal(Music.frequency(69), 440);
  assert.ok(Math.abs(Music.frequency(60) - 261.63) < 0.01);
  assert.equal(Music.frequency(81), 880);
});

check("nomes das notas", () => {
  assert.equal(Music.noteName(60, SOLFEGE).name, "Dó");
  assert.equal(Music.noteName(60, SOLFEGE).octave, 4);
  assert.equal(Music.noteName(61, SOLFEGE).name, "Dó♯");
  assert.equal(Music.noteName(61, SOLFEGE, { flat: true }).name, "Ré♭");
  assert.equal(Music.noteName(70, SOLFEGE, { flat: true }).letter, "B♭");
  assert.equal(Music.noteName(59, SOLFEGE).octave, 3);
});

check("acordes", () => {
  const cases = {
    C: [60, 64, 67],
    "C/E": [64, 67, 72],
    "C/G": [55, 60, 64],
    Am: [57, 60, 64],
    G7: [55, 59, 62, 65],
    "G7/B": [59, 62, 65, 67],
    C7M: [60, 64, 67, 71],
    Dm7: [62, 65, 69, 72],
    "B°": [59, 62, 65],
    "Bm7(♭5)": [59, 62, 65, 69],
    "C+": [60, 64, 68],
    Csus4: [60, 65, 67],
    // Mesmas notas em várias oitavas: continua sendo Dó maior.
    "C ": [48, 60, 64, 67, 72],
  };
  for (const [symbol, notes] of Object.entries(cases)) {
    assert.equal(Music.identifyChord(notes)?.symbol, symbol.trim(), symbol);
  }
  assert.equal(Music.identifyChord([60, 62]), null);
  assert.equal(Music.identifyChord([60, 61, 62]), null);
  assert.equal(Music.identifyChord([64, 67, 72]).inversion, 1);
});

// ---------- Lições ----------

check("ids únicos e grupos fechando em revisão", () => {
  const ids = Lessons.LEVELS.map((level) => level.id);
  assert.equal(new Set(ids).size, ids.length);
  for (const group of Lessons.GROUPS) {
    const levels = Lessons.LEVELS.filter((level) => level.group === group);
    assert.ok(levels.at(-1).review, `${group} termina em revisão`);
  }
});

check("estrelas", () => {
  assert.equal(Lessons.rate(8, 8), 3);
  assert.equal(Lessons.rate(9, 10), 2);
  assert.equal(Lessons.rate(18, 20), 2);
  assert.equal(Lessons.rate(6, 8), 1);
  assert.equal(Lessons.rate(5, 8), 0);
});

// Os trechos que o teclado mostra: 1, 2 ou 3 oitavas, a partir de C2 a C4.
const RANGES = [];
for (const octaves of [1, 2, 3]) {
  for (const start of [2, 3, 4]) {
    RANGES.push({
      from: Music.midiOf(0, start),
      to: Music.midiOf(0, start + octaves),
    });
  }
}

for (const level of Lessons.LEVELS.filter((l) =>
  l.kinds.every((kind) => ["find", "octave", "step", "staff"].includes(kind)),
)) {
  check(`perguntas de ${level.id}`, () => {
    for (const range of RANGES) {
      let previous = null;
      for (let i = 0; i < 300; i++) {
        const q = Lessons.makeQuestion(level, range, random, previous);
        assert.ok(level.pool.includes(q.pc), "nota fora do nível");
        if (q.kind === "find" || q.kind === "staff") {
          // Alguma tecla visível responde, e uma tecla de outra nota não.
          const right = [];
          for (let m = range.from; m <= range.to; m++) {
            if (Lessons.judge(q, m)) right.push(m);
          }
          assert.ok(right.length, "nenhuma tecla visível responde");
          assert.ok(!Lessons.judge(q, q.pc === 0 ? 61 : 60));
          const key = Lessons.answerKey(q, range.from + 5);
          assert.ok(Lessons.judge(q, key), "answerKey errada");
        } else {
          assert.ok(q.mark >= range.from && q.mark <= range.to, "marca fora");
          assert.ok(
            q.target >= range.from && q.target <= range.to,
            "alvo fora",
          );
          assert.equal(
            Math.abs(q.target - q.mark),
            q.kind === "octave" ? 12 : 1,
          );
          assert.ok(Lessons.judge(q, q.target));
          assert.ok(!Lessons.judge(q, q.mark));
        }
        if (q.flat) assert.ok(Music.isBlack(q.pc), "bemol em tecla branca");
        previous = q;
      }
    }
  });
}

check("escalas: degraus, dedos e tecla de partida", () => {
  const MAJOR = [2, 2, 1, 2, 2, 2, 1]; // tom tom semitom tom tom tom semitom
  for (const [name, scale] of Object.entries(Lessons.SCALES)) {
    assert.equal(scale.steps.length, scale.fingers.length, name);
    const gaps = scale.steps.slice(1).map((step, i) => step - scale.steps[i]);
    if (["c", "g", "f"].includes(name)) assert.deepEqual(gaps, MAJOR, name);
    // O polegar (1) nunca numa tecla preta.
    scale.steps.forEach((step, i) => {
      if (scale.fingers[i] === 1) {
        assert.ok(
          !Music.isBlack(scale.tonic + step),
          `${name}: polegar na preta`,
        );
      }
    });
  }
  // Fá maior tem Si♭ (10), Sol maior tem Fá♯ (6).
  const pcs = (name) =>
    Lessons.SCALES[name].steps.map((s) =>
      Music.pitchClass(Lessons.SCALES[name].tonic + s),
    );
  assert.ok(pcs("f").includes(10) && pcs("g").includes(6));
});

for (const level of Lessons.LEVELS.filter((l) => l.kinds.includes("scale"))) {
  check(`rodadas de ${level.id}`, () => {
    for (const range of RANGES) {
      for (let index = 0; index < level.size; index++) {
        const q = Lessons.makeQuestion(level, range, random, null, index);
        const base = Lessons.scaleBase(q, range);
        assert.equal(Music.pitchClass(base), q.pc);
        assert.ok(base >= range.from && base < range.from + 12);
        // Tocar a sequência certa passa em todas as posições; um semitom ao lado, não.
        q.offsets.forEach((offset, step) => {
          assert.ok(Lessons.judgeStep(q, step, base + offset));
          assert.ok(
            Lessons.judgeStep(q, step, base + offset + 12),
            "outra oitava",
          );
          assert.ok(!Lessons.judgeStep(q, step, base + offset + 1));
        });
        if (q.direction < 0) assert.equal(q.offsets[0], Math.max(...q.offsets));
      }
    }
  });
}

check("cifras", () => {
  assert.deepEqual(Music.parseChord("C").pcs, [0, 4, 7]);
  assert.deepEqual(Music.parseChord("Am").pcs, [9, 0, 4]);
  assert.deepEqual(Music.parseChord("G7").pcs, [7, 11, 2, 5]);
  assert.deepEqual(Music.parseChord("B♭").pcs, [10, 2, 5]);
  assert.equal(Music.parseChord("C/E").bass, 4);
  assert.throws(() => Music.parseChord("H"));
});

for (const level of Lessons.LEVELS.filter((l) => l.chords)) {
  check(`acordes de ${level.id}`, () => {
    for (const symbol of level.chords) {
      const q = { kind: "chord", ...Music.parseChord(symbol) };
      // Em 2 ou 3 oitavas, o acorde mostrado cabe inteiro na tela.
      for (const range of RANGES.filter((r) => r.to - r.from >= 24)) {
        const notes = Lessons.chordVoicing(q, range);
        assert.ok(
          notes.every((m) => m >= range.from && m <= range.to),
          symbol,
        );
        assert.equal(Lessons.judgeChord(q, notes), "hit", symbol);
        // O reconhecimento ao vivo dá a mesma cifra.
        assert.equal(Music.identifyChord(notes).symbol, symbol);
        // Em qualquer ordem e com uma oitava a mais, ainda vale.
        const shuffled = [...notes]
          .reverse()
          .concat(notes[notes.length - 1] + 12);
        assert.equal(Lessons.judgeChord(q, shuffled), "hit", symbol);
        // Faltando a última nota, ainda não; com uma nota de fora, erro.
        assert.equal(Lessons.judgeChord(q, notes.slice(0, -1)), "partial");
        const outside = [...Array(12).keys()].find((pc) => !q.pcs.includes(pc));
        assert.equal(Lessons.judgeChord(q, [notes[0], 60 + outside]), "miss");
      }
      // Inversão pedida e baixo errado: "bass".
      if (q.bass !== null) {
        const root = 48 + q.root;
        const wrong = [root, ...q.pcs.map((pc) => 60 + pc)];
        assert.equal(Lessons.judgeChord(q, wrong), "bass", symbol);
      }
    }
  });
}

// ---------- Pauta ----------

check("posições na pauta", () => {
  // Clave de sol: Mi4 na linha de baixo, Sol4 na 2ª, Fá5 na de cima.
  assert.equal(Staff.position(64, "treble"), 0);
  assert.equal(Staff.position(67, "treble"), 2);
  assert.equal(Staff.position(77, "treble"), 8);
  // Dó central: 1 linha suplementar abaixo da sol, 1 acima da fá.
  assert.equal(Staff.position(60, "treble"), -2);
  assert.deepEqual(Staff.ledgers(-2), [-2]);
  assert.equal(Staff.position(60, "bass"), 10);
  assert.deepEqual(Staff.ledgers(10), [10]);
  // Clave de fá: Sol2 embaixo, Fá3 na 4ª linha.
  assert.equal(Staff.position(43, "bass"), 0);
  assert.equal(Staff.position(53, "bass"), 6);
  // Preta: Dó♯ no lugar do Dó; Ré♭ no lugar do Ré.
  assert.equal(Staff.position(61, "treble"), -2);
  assert.equal(Staff.position(61, "treble", true), -1);
  assert.deepEqual(Staff.ledgers(4), []);
  assert.deepEqual(Staff.ledgers(-5), [-2, -4]);
});

for (const level of Lessons.LEVELS.filter((l) => l.staff)) {
  check(`notas de ${level.id} na pauta`, () => {
    for (const [clef, notes] of Object.entries(level.staff)) {
      for (const midi of notes) {
        // No máximo 2 linhas suplementares: mais que isso é difícil de ler.
        const pos = Staff.position(midi, clef);
        assert.ok(pos >= -5 && pos <= 13, `${midi} fora (${pos})`);
        if (level.names !== "mixed") {
          assert.ok(!Music.isBlack(midi), `${midi} preta sem acidente`);
        }
      }
    }
  });
}

// ---------- Acordes na pauta ----------

check("acorde na pauta: notas vizinhas", () => {
  // Sol e Lá (uma 2ª) ficam em posições seguidas: uma linha e um espaço.
  assert.equal(Staff.position(69, "treble") - Staff.position(67, "treble"), 1);
});

for (const level of Lessons.LEVELS.filter((l) => l.staffChords)) {
  check(`acordes na pauta de ${level.id}`, () => {
    for (const [clef, chords] of Object.entries(level.staffChords)) {
      for (const midis of chords) {
        const named = Music.identifyChord(midis);
        assert.ok(named, `${midis} não é acorde`);
        const q = { kind: "chord", ...Music.parseChord(named.symbol), midis };
        // As próprias notas do desenho respondem; com uma a mais, não.
        assert.equal(Lessons.judgeChord(q, midis), "hit", named.symbol);
        assert.equal(Lessons.judgeChord(q, [...midis, midis[0] + 1]), "miss");
        for (const midi of midis) {
          assert.ok(!Music.isBlack(midi), `${named.symbol}: tecla preta`);
          const pos = Staff.position(midi, clef);
          assert.ok(pos >= -5 && pos <= 13, `${named.symbol} fora da pauta`);
        }
      }
    }
    for (let i = 0; i < 50; i++) {
      const q = Lessons.makeQuestion(level, RANGES[0], random);
      assert.ok(q.midis && q.clef, "pergunta sem desenho");
    }
  });
}

// ---------- Músicas ----------

check("frases das músicas", () => {
  assert.deepEqual(Lessons.parsePhrase("G,.75 C' E2"), [
    { offset: -5, beats: 0.75 },
    { offset: 12, beats: 1 },
    { offset: 4, beats: 2 },
  ]);
  for (const [song, phrases] of Object.entries(Lessons.SONGS)) {
    for (const text of phrases) {
      const notes = Lessons.parsePhrase(text);
      // Tudo em Dó maior, só teclas brancas, perto do Dó central.
      for (const { offset } of notes) {
        assert.ok(!Music.isBlack(offset + 60), `${song}: ${text}`);
        assert.ok(offset >= -7 && offset <= 12, `${song}: ${text}`);
      }
      // A frase fecha em tempos inteiros (meias notas aos pares).
      const beats = notes.reduce((sum, note) => sum + note.beats, 0);
      assert.ok(Number.isInteger(beats), `${song}: ${text} (${beats})`);
    }
  }
});

for (const level of Lessons.LEVELS.filter((l) => l.songs)) {
  check(`frases de ${level.id}`, () => {
    for (const range of RANGES) {
      for (let i = 0; i < level.size; i++) {
        const q = Lessons.makeQuestion(level, range, random, null, i);
        assert.equal(q.guided, !level.review);
        assert.equal(q.offsets.length, q.beats.length);
        // A frase começa dentro do teclado visível.
        const { base, chordRange, shared } = Lessons.songLayout(q, range);
        assert.ok(base + Math.min(...q.offsets) >= range.from);
        // Com 3 oitavas, a mão esquerda fica sempre abaixo da direita.
        if (range.to - range.from >= 36)
          assert.ok(!shared, "mãos dividindo teclas");
        q.offsets.forEach((offset, step) => {
          const chord = q.chords[step];
          if (chord) {
            // Passo de acorde: o desenho mostrado no teclado responde.
            const keys = Lessons.chordVoicing(chord, chordRange);
            assert.equal(Lessons.judgeChord(chord, keys), "hit", chord.symbol);
            assert.ok(keys.every((k) => k >= range.from && k <= range.to));
            // Separadas: todo o acorde abaixo da nota mais grave da melodia.
            const melody = q.offsets.filter((_, i) => !q.chords[i]);
            if (!shared) {
              assert.ok(Math.max(...keys) < base + Math.min(...melody));
            }
            return;
          }
          assert.ok(Lessons.judgeStep(q, step, base + offset));
          assert.ok(!Lessons.judgeStep(q, step, base + offset + 1));
        });
      }
    }
  });
}

// ---------- Ouvido ----------

for (const level of Lessons.LEVELS.filter((l) => l.group === "ear")) {
  check(`perguntas de ${level.id}`, () => {
    const seen = new Set();
    for (let i = 0; i < 500; i++) {
      const q = Lessons.makeQuestion(level, RANGES[0], random);
      seen.add(q.answer ?? q.pc);
      // Notas numa região que qualquer caixa de som toca (Dó4 a Dó6).
      for (const midi of q.notes) assert.ok(midi >= 48 && midi <= 84, midi);
      if (q.kind === "echo") {
        assert.ok(level.pool.includes(q.pc));
        assert.ok(Lessons.judge(q, q.midi + 12), "eco em outra oitava");
        assert.ok(!Lessons.judge(q, q.midi + 1));
        continue;
      }
      assert.ok(q.choices.includes(q.answer), "resposta fora das opções");
      assert.ok(Lessons.judgeChoice(q, q.answer));
      const [a, b] = q.notes;
      // A resposta certa bate com as notas tocadas.
      if (q.kind === "updown") assert.equal(q.answer, b > a ? "up" : "down");
      if (q.kind === "same") assert.equal(q.answer === "same", a === b);
      if (q.kind === "interval") assert.equal(Number(q.answer), b - a);
      if (q.kind === "quality") {
        assert.equal(q.answer, b - a === 4 ? "major" : "minor");
      }
    }
    // Em 500 sorteios, toda resposta possível aparece.
    const answers = level.kinds.includes("echo")
      ? level.pool.length
      : Lessons.makeQuestion(level, RANGES[0], () => 0).choices.length;
    assert.ok(seen.size >= answers, `só ${seen.size} respostas sorteadas`);
  });
}

if (process.exitCode) console.error("teclado:check falhou");
else console.log(`teclado:check ok (${checks} verificações)`);
