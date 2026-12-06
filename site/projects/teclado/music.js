/*
  music.js: a teoria musical do teclado.exe, sem nada de tela ou som.

  Por ser "pura" (só recebe números e devolve números/textos), roda
  igual no navegador e no Node — é assim que o tools/teclado/check.js
  testa a teoria sem abrir página nenhuma.

  A ideia central: cada tecla do piano é um número inteiro, o padrão
  MIDI. O Dó central (C4) é 60, e cada passo de +1 é um semitom (a
  tecla vizinha, branca ou preta). Uma oitava são 12 semitons, então
  "n % 12" diz qual nota é (0 = Dó, 1 = Dó♯…) e "n / 12" diz a oitava.
*/

// IIFE: os nomes daqui de dentro não vazam para os outros scripts.
(() => {
  /*
    As 12 notas da oitava, a partir do Dó. As pretas recebem o nome com
    sustenido (♯ = meio tom acima); o bemol (♭ = meio tom abaixo) é o
    outro nome da mesma tecla: Dó♯ e Ré♭ soam igual (enarmonia).
  */
  const LETTERS = [
    "C",
    "C♯",
    "D",
    "D♯",
    "E",
    "F",
    "F♯",
    "G",
    "G♯",
    "A",
    "A♯",
    "B",
  ];
  /*
    O nome mais comum de cada nota na cifra dos acordes: as pretas usam
    ♯ ou ♭ conforme o costume (E♭ e B♭ aparecem bem mais que D♯ e A♯).
  */
  const CHORD_ROOTS = [
    "C",
    "C♯",
    "D",
    "E♭",
    "E",
    "F",
    "F♯",
    "G",
    "A♭",
    "A",
    "B♭",
    "B",
  ];
  const FLATS = [
    "C",
    "D♭",
    "D",
    "E♭",
    "E",
    "F",
    "G♭",
    "G",
    "A♭",
    "A",
    "B♭",
    "B",
  ];
  // Índices das teclas pretas dentro da oitava (o padrão 2 + 3 do piano).
  const BLACK = new Set([1, 3, 6, 8, 10]);
  // Para os nomes Dó-ré-mi: qual das 7 notas naturais vem antes de cada semitom.
  const NATURAL = [0, 0, 1, 1, 2, 3, 3, 4, 4, 5, 5, 6];

  const pitchClass = (midi) => ((midi % 12) + 12) % 12;
  // MIDI 60 = C4: a oitava "científica" começa em −1 no número 0.
  const octaveOf = (midi) => Math.floor(midi / 12) - 1;
  const isBlack = (midi) => BLACK.has(pitchClass(midi));
  const midiOf = (pc, octave) => (octave + 1) * 12 + pc;

  /*
    Afinação temperada: o Lá4 (MIDI 69) vibra a 440 Hz, e cada semitom
    multiplica a frequência por 2^(1/12) — 12 semitons dobram o valor
    (uma oitava acima soa "a mesma nota", só mais aguda).
  */
  const frequency = (midi) => 440 * 2 ** ((midi - 69) / 12);

  /*
    Nome de uma tecla. "solfege" é a lista das 7 notas no idioma da
    página (Dó Ré Mi…), vinda do i18n; a cifra (C D E…) é universal.
    Teclas pretas levam o ♯ da natural à esquerda: Dó♯, Ré♯…
  */
  function noteName(midi, solfege, { flat = false } = {}) {
    const pc = pitchClass(midi);
    const black = BLACK.has(pc);
    const letter = (flat ? FLATS : LETTERS)[pc];
    let index = NATURAL[pc];
    if (black && flat) index = (index + 1) % 7;
    const name = solfege[index] + (black ? (flat ? "♭" : "♯") : "");
    return { name, letter, octave: octaveOf(midi), black };
  }

  /*
    Teclado do computador como piano: duas fileiras imitam as teclas
    brancas (A S D F…) e as pretas (W E T Y…), no mesmo desenho do
    piano. Usa event.code, a POSIÇÃO física da tecla: funciona igual no
    teclado americano e no ABNT2 (o "Semicolon" é o Ç no ABNT2).
    O valor é a distância em semitons do Dó da oitava escolhida.
  */
  const COMPUTER_KEYS = {
    KeyA: 0,
    KeyW: 1,
    KeyS: 2,
    KeyE: 3,
    KeyD: 4,
    KeyF: 5,
    KeyT: 6,
    KeyG: 7,
    KeyY: 8,
    KeyH: 9,
    KeyU: 10,
    KeyJ: 11,
    KeyK: 12,
    KeyO: 13,
    KeyL: 14,
    KeyP: 15,
    Semicolon: 16,
  };

  /*
    Tipos de acorde, cada um descrito pelos intervalos (em semitons)
    a partir da fundamental — a nota que dá nome ao acorde. Ex.: maior =
    fundamental + 4 (terça maior) + 7 (quinta justa): Dó Mi Sol.
    "symbol" segue a cifra usada no Brasil (7M = sétima maior).
  */
  const CHORDS = [
    { type: "maj", symbol: "", steps: [0, 4, 7] },
    { type: "min", symbol: "m", steps: [0, 3, 7] },
    { type: "dim", symbol: "°", steps: [0, 3, 6] },
    { type: "aug", symbol: "+", steps: [0, 4, 8] },
    { type: "sus2", symbol: "sus2", steps: [0, 2, 7] },
    { type: "sus4", symbol: "sus4", steps: [0, 5, 7] },
    { type: "dom7", symbol: "7", steps: [0, 4, 7, 10] },
    { type: "maj7", symbol: "7M", steps: [0, 4, 7, 11] },
    { type: "min7", symbol: "m7", steps: [0, 3, 7, 10] },
    { type: "hdim7", symbol: "m7(♭5)", steps: [0, 3, 6, 10] },
    { type: "dim7", symbol: "°7", steps: [0, 3, 6, 9] },
  ];

  /*
    Reconhece o acorde de um conjunto de notas, em qualquer oitava e em
    qualquer ordem. Só importam as classes de altura (n % 12): Dó3 e Dó5
    contam como o mesmo Dó. Testa cada nota como possível fundamental;
    a nota mais grave (o baixo) desempata e, se não for a fundamental,
    o acorde está invertido e ganha a barra: C/E = Dó maior com Mi no baixo.
    Devolve null se as notas não formam nenhum acorde conhecido.
  */
  function identifyChord(midis) {
    if (midis.length < 3) return null;
    const bass = pitchClass(Math.min(...midis));
    const pcs = [...new Set(midis.map(pitchClass))];
    if (pcs.length < 3) return null;
    let best = null;
    for (const root of pcs) {
      const steps = pcs
        .map((pc) => pitchClass(pc - root))
        .sort((a, b) => a - b);
      const chord = CHORDS.find(
        (c) =>
          c.steps.length === steps.length &&
          c.steps.every((s, i) => s === steps[i]),
      );
      // Acordes simétricos (aumentado, °7) servem para várias fundamentais: vence o baixo.
      if (chord && (!best || root === bass)) best = { root, chord };
    }
    if (!best) return null;
    const { root, chord } = best;
    // Inversão: qual nota do acorde está no baixo (0 = fundamental, 1 = terça…).
    const inversion = chord.steps.indexOf(pitchClass(bass - root));
    const name = CHORD_ROOTS[root] + chord.symbol;
    return {
      root,
      type: chord.type,
      bass,
      inversion,
      symbol: inversion ? `${name}/${CHORD_ROOTS[bass]}` : name,
    };
  }

  /*
    Lê uma cifra escrita ("C", "Am", "B♭", "G7", "C/E") e devolve a
    fundamental, o tipo, as notas (classes de altura) e o baixo pedido.
    Expressão regular, parte por parte:
      ([A-G])        a letra da fundamental
      ([♯♭]?)        um acidente opcional
      (m7|7M|m|7)?   o sufixo do tipo (a ordem importa: "m7" antes de "m")
      (?:\/(…))?     opcional: barra + a nota do baixo (inversão)
  */
  const NATURAL_PC = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
  const SUFFIX = { "": "maj", m: "min", 7: "dom7", m7: "min7", "7M": "maj7" };

  function parseNote(text) {
    const pc =
      NATURAL_PC[text[0]] + (text[1] === "♯" ? 1 : text[1] === "♭" ? -1 : 0);
    return pitchClass(pc);
  }

  function parseChord(symbol) {
    const match = /^([A-G][♯♭]?)(m7|7M|m|7)?(?:\/([A-G][♯♭]?))?$/.exec(symbol);
    if (!match) throw new Error(`cifra desconhecida: ${symbol}`);
    const [, rootText, suffix = "", bassText] = match;
    const root = parseNote(rootText);
    const type = SUFFIX[suffix];
    const { steps } = CHORDS.find((chord) => chord.type === type);
    return {
      symbol,
      root,
      type,
      flat: rootText.includes("♭") || bassText?.includes("♭") || false,
      pcs: steps.map((step) => pitchClass(root + step)),
      bass: bassText ? parseNote(bassText) : null,
    };
  }

  const Music = {
    CHORD_ROOTS,
    CHORDS,
    identifyChord,
    parseChord,
    LETTERS,
    pitchClass,
    octaveOf,
    isBlack,
    midiOf,
    frequency,
    noteName,
    COMPUTER_KEYS,
  };

  // Node (testes) ou navegador (variável global window.Music).
  if (typeof module === "object" && module.exports) module.exports = Music;
  else window.Music = Music;
})();
