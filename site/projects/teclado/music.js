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

  const Music = {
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
