/*
  lessons.js: a jornada do coreano.exe — níveis e perguntas, sem nada
  de tela. Roda no navegador (window.Lessons) e no Node (require), e o
  tools/coreano/check.js sorteia milhares de perguntas de cada nível.

  Um nível estuda um conjunto de "itens": letras soltas (jamo) ou
  sílabas. As sílabas não são listadas à mão: cada nível diz quais
  iniciais, vogais e finais usa, e os itens são todas as combinações
  (o hangul.js monta cada bloco).

  Tipos de pergunta:
  - read:    vê o hangul, responde a leitura (botões ou digitando);
  - reverse: vê a leitura, escolhe o hangul;
  - split:   vê o bloco, escolhe de quais letras ele é feito;
  - build:   vê a leitura, monta o bloco clicando nas letras;
  - meaning: vê uma palavra, escolhe o significado (só nas palavras).
*/
(() => {
  // No Node os módulos vêm por require; no navegador, das tags <script>.
  const inNode = typeof module === "object" && module.exports;
  const Hangul = inNode ? require("./hangul.js") : window.Hangul;
  const { WORDS } = inNode ? require("./words.js") : window.Words;

  // Palavra → id do significado (coreano.words.<id> no i18n).
  const WORD_ID = new Map(
    Object.values(WORDS)
      .flat()
      .map(([id, hangul]) => [hangul, id]),
  );

  const BASIC_CONSONANTS = Hangul.GROUPS.consonants.join("");
  const BASIC_VOWELS = Hangul.GROUPS.vowels.join("");
  const ALL_INITIALS = Hangul.INITIALS.join("");
  const ALL_VOWELS = Hangul.VOWELS.join("");

  /*
    Os níveis, em ordem. O id é estável: é a chave do progresso salvo,
    então nunca muda (dá para reordenar ou inserir níveis sem perder
    as estrelas de ninguém).
    - type "vowel"/"consonant": itens são as letras de "letters";
    - type "syllable": itens = initials × vowels × finals ("" = sem final);
    - type "word": itens = as palavras do words.js.
  */
  const L = (id, group, type, kinds, sets) => ({
    id,
    group,
    type,
    kinds,
    ...sets,
  });
  const JAMO_KINDS = ["read", "reverse"];
  const ALL_KINDS = ["read", "reverse", "split", "build"];
  const WORD_KINDS = ["read", "reverse", "meaning"];

  // prettier-ignore
  const LEVELS = [
    L("vowels-1", "vowels", "vowel", JAMO_KINDS, { letters: "ㅏㅓㅗㅜ" }),
    L("vowels-2", "vowels", "vowel", JAMO_KINDS, { letters: "ㅡㅣㅑ" }),
    L("vowels-3", "vowels", "vowel", JAMO_KINDS, { letters: "ㅕㅛㅠ" }),
    L("vowels:review", "vowels", "vowel", JAMO_KINDS, { letters: BASIC_VOWELS, review: true }),

    L("consonants-1", "consonants", "consonant", JAMO_KINDS, { letters: "ㄱㄴㄷㄹ" }),
    L("consonants-2", "consonants", "consonant", JAMO_KINDS, { letters: "ㅁㅂㅅㅇ" }),
    L("consonants-3", "consonants", "consonant", JAMO_KINDS, { letters: "ㅈㅊㅋ" }),
    L("consonants-4", "consonants", "consonant", JAMO_KINDS, { letters: "ㅌㅍㅎ" }),
    L("consonants:review", "consonants", "consonant", JAMO_KINDS, { letters: BASIC_CONSONANTS, review: true }),

    L("syllables-1", "syllables", "syllable", ["read", "reverse"], { initials: "ㄱㄴㄷㄹ", vowels: "ㅏㅓㅗㅜ", finals: [""] }),
    L("syllables-2", "syllables", "syllable", ["read", "reverse", "split"], { initials: "ㅁㅂㅅㅇ", vowels: "ㅏㅓㅗㅜㅡㅣ", finals: [""] }),
    L("syllables-3", "syllables", "syllable", ["read", "split", "build"], { initials: "ㅈㅊㅋㅌㅍㅎ", vowels: BASIC_VOWELS, finals: [""] }),
    L("syllables:review", "syllables", "syllable", ALL_KINDS, { initials: BASIC_CONSONANTS, vowels: BASIC_VOWELS, finals: [""], review: true }),

    L("compound-1", "compound", "vowel", JAMO_KINDS, { letters: "ㅐㅔㅒㅖ" }),
    L("compound-2", "compound", "vowel", JAMO_KINDS, { letters: "ㅘㅝㅟㅢ" }),
    L("compound-3", "compound", "vowel", JAMO_KINDS, { letters: "ㅙㅚㅞ" }),
    L("compound-4", "compound", "consonant", JAMO_KINDS, { letters: "ㄲㄸㅃㅆㅉ" }),
    L("compound-5", "compound", "syllable", ALL_KINDS, { initials: ALL_INITIALS, vowels: "ㅐㅔㅒㅖㅘㅙㅚㅝㅞㅟㅢ", finals: [""] }),
    L("compound:review", "compound", "syllable", ALL_KINDS, { initials: ALL_INITIALS, vowels: ALL_VOWELS, finals: [""], review: true }),

    // Batchim: a final. Primeiro as que soam como a própria letra...
    L("batchim-1", "batchim", "syllable", ["read", "split", "build"], { initials: BASIC_CONSONANTS, vowels: BASIC_VOWELS, finals: [..."ㄴㅁㅇㄹ"] }),
    L("batchim-2", "batchim", "syllable", ["read", "split", "build"], { initials: BASIC_CONSONANTS, vowels: BASIC_VOWELS, finals: [..."ㄱㅂㄷ"] }),
    // ...depois as que mudam de som (ㅅ, ㅈ, ㅊ... soam t) e as duplas.
    L("batchim-3", "batchim", "syllable", ["read", "split", "build"], { initials: BASIC_CONSONANTS, vowels: BASIC_VOWELS, finals: [..."ㅅㅆㅈㅊㅌㅎㅋㄲㅍ"] }),
    L("batchim-4", "batchim", "syllable", ["read", "split"], { initials: BASIC_CONSONANTS, vowels: BASIC_VOWELS, finals: [..."ㄳㄵㄶㄺㄻㄼㄽㄾㄿㅀㅄ"] }),
    L("batchim:review", "batchim", "syllable", ALL_KINDS, { initials: ALL_INITIALS, vowels: ALL_VOWELS, finals: Hangul.FINALS.slice(1), review: true }),

    // Palavras: ler, achar pela leitura e saber o que significam.
    L("words-1", "words", "word", WORD_KINDS, { words: WORDS["words-1"] }),
    L("words-2", "words", "word", WORD_KINDS, { words: WORDS["words-2"] }),
    L("words-3", "words", "word", WORD_KINDS, { words: WORDS["words-3"] }),
    L("words-4", "words", "word", WORD_KINDS, { words: WORDS["words-4"] }),
    L("words:review", "words", "word", WORD_KINDS, { words: Object.values(WORDS).flat(), review: true }),
  ];

  const GROUPS = [...new Set(LEVELS.map((level) => level.group))];

  // ---------- Itens de cada nível ----------

  const cache = new Map();
  function itemsOf(level) {
    if (!cache.has(level)) {
      const items =
        level.type === "syllable"
          ? [...level.initials].flatMap((i) =>
              [...level.vowels].flatMap((v) =>
                level.finals.map((f) => Hangul.compose(i, v, f)),
              ),
            )
          : level.type === "word"
            ? level.words.map(([, hangul]) => hangul)
            : [...level.letters];
      cache.set(level, items);
    }
    return cache.get(level);
  }

  /*
    Letras ou palavras "já vistas" até este nível (ele incluso), do mesmo
    tipo: as alternativas erradas só usam o que a pessoa já estudou.
  */
  function seenItems(level) {
    const upTo = LEVELS.slice(0, LEVELS.indexOf(level) + 1);
    return [
      ...new Set(upTo.filter((l) => l.type === level.type).flatMap(itemsOf)),
    ];
  }

  // ---------- Ferramentas ----------

  // Id do significado de uma palavra (a tela traduz: coreano.words.<id>).
  const meaningOf = (word) => WORD_ID.get(word);

  const pick = (list, rng) => list[Math.floor(rng() * list.length)];

  // Fisher–Yates com o aleatório recebido (os testes usam um com semente).
  function shuffle(list, rng) {
    const copy = [...list];
    for (let i = copy.length - 1; i > 0; i--) {
      const j = Math.floor(rng() * (i + 1));
      [copy[i], copy[j]] = [copy[j], copy[i]];
    }
    return copy;
  }

  /*
    Leitura de um item: a de uma letra é o seu som (ㄱ = "g/k"); a de
    uma sílaba, a romanização (que já aplica os 7 sons finais: 닭 = dak).
  */
  const readingOf = (item) =>
    Hangul.isSyllable(item) ? Hangul.romanize(item) : Hangul.soundOf(item);

  /*
    Respostas digitadas: minúsculas e sem espaços, hífens ou apóstrofos
    ("Ga", "g a" e "ga" valem o mesmo). Numa consoante vale o som do
    começo, o do final ou os dois ("g", "k" ou "g/k" para ㄱ).
  */
  const normalize = (text) =>
    text
      .normalize("NFC")
      .toLowerCase()
      .replace(/[\s'’-]/g, "");

  function acceptsOf(item) {
    const info = Hangul.JAMO[item];
    const answers = [readingOf(item), item];
    if (info?.kind === "consonant") answers.push(info.initial, info.final);
    return [...new Set(answers.filter(Boolean).map(normalize))];
  }

  // As letras de um bloco, no formato das alternativas: "ㄷ + ㅏ + ㄺ".
  function partsText(item) {
    const { initial, vowel, final } = Hangul.decompose(item);
    return [initial, vowel, final].filter(Boolean).join(" + ");
  }

  /*
    Vizinhos de uma sílaba: troca uma das partes por outra letra do
    nível (같은 → 갇은...). Alternativas assim são quase iguais à certa,
    então só acerta quem leu de verdade — e nunca saem do nível.
  */
  function neighbor(item, level, rng) {
    const parts = Hangul.decompose(item);
    const options = {
      initial: level.initials,
      vowel: level.vowels,
      final: level.finals,
    };
    const part = pick(
      level.finals.length > 1
        ? ["initial", "vowel", "final"]
        : ["initial", "vowel"],
      rng,
    );
    parts[part] = pick([...options[part]], rng);
    return Hangul.compose(parts.initial, parts.vowel, parts.final);
  }

  /*
    Três alternativas erradas, todas diferentes entre si e da certa pelo
    "key" (o texto que a pessoa vê: leitura ou letras). Duas sílabas com
    a mesma leitura (닥 e 닭 = dak) nunca aparecem juntas: as duas
    estariam certas.
  */
  function wrongItems(item, level, rng, key) {
    const used = new Set([key(item)]);
    const result = [];
    const take = (candidate) => {
      const k = key(candidate);
      if (used.has(k)) return;
      used.add(k);
      result.push(candidate);
    };
    if (level.type === "syllable") {
      for (let tries = 0; result.length < 3 && tries < 200; tries++) {
        take(neighbor(item, level, rng));
      }
      // Plano B (nível com poucas variações): qualquer item do nível.
      for (const other of shuffle(itemsOf(level), rng)) {
        if (result.length === 3) break;
        take(other);
      }
    } else {
      for (const other of shuffle(seenItems(level), rng)) {
        if (result.length === 3) break;
        take(other);
      }
    }
    return result;
  }

  // ---------- Perguntas ----------

  /*
    Uma pergunta sobre o item escolhido pela tela (ela decide a ordem:
    fila embaralhada na jornada, sorteio com pesos nos modos livres).
    O tipo sai sorteado dentre os do nível. Cada pergunta traz a
    resposta certa ("answer") e, quando há botões, as 4 alternativas.
    rng: função como Math.random (os testes usam uma com semente).
  */
  function makeQuestion(level, item, rng = Math.random) {
    const kind = pick(level.kinds, rng);
    const reading = readingOf(item);
    const base = { kind, item, reading };

    if (kind === "read") {
      const wrong = wrongItems(item, level, rng, readingOf).map(readingOf);
      return {
        ...base,
        prompt: item,
        answer: reading,
        choices: shuffle([reading, ...wrong], rng),
        accepts: acceptsOf(item),
      };
    }
    if (kind === "reverse") {
      const wrong = wrongItems(item, level, rng, readingOf);
      return {
        ...base,
        prompt: reading,
        answer: item,
        choices: shuffle([item, ...wrong], rng),
      };
    }
    if (kind === "split") {
      const wrong = wrongItems(item, level, rng, partsText).map(partsText);
      const answer = partsText(item);
      return {
        ...base,
        prompt: item,
        answer,
        choices: shuffle([answer, ...wrong], rng),
      };
    }
    if (kind === "meaning") {
      const wrong = wrongItems(item, level, rng, meaningOf).map(meaningOf);
      const answer = meaningOf(item);
      return {
        ...base,
        prompt: item,
        answer,
        choices: shuffle([answer, ...wrong], rng),
      };
    }
    return makeBuild(level, item, base, rng);
  }

  /*
    Montar: a pessoa vê a leitura e escolhe inicial, vogal e final em
    paletas curtas (a letra certa + algumas do nível). Vale qualquer
    bloco com a mesma leitura: "dat" pode ser 닫, 닷, 닺... — é
    exatamente a lição dos 7 sons finais.
  */
  function makeBuild(level, item, base, rng) {
    const parts = Hangul.decompose(item);
    const palette = (letters, right, size) =>
      shuffle(
        [
          right,
          ...shuffle(
            [...letters].filter((x) => x !== right),
            rng,
          ).slice(0, size - 1),
        ],
        rng,
      );
    const hasFinals = level.finals.some(Boolean);
    return {
      ...base,
      prompt: base.reading,
      answer: item,
      palette: {
        initial: palette(level.initials, parts.initial, 4),
        vowel: palette(level.vowels, parts.vowel, 4),
        // Com finais no nível, "sem final" pode aparecer entre as opções.
        final: hasFinals
          ? palette(new Set(["", ...level.finals]), parts.final, 4)
          : null,
      },
    };
  }

  /*
    Confere uma resposta:
    - botões: o texto escolhido é o certo;
    - digitada (typed, só no "read"): bate com alguma forma aceita;
    - montar: { initial, vowel, final } que forma um bloco com a mesma leitura.
  */
  function judge(question, given, typed = false) {
    if (question.kind === "build") {
      const block = Hangul.compose(
        given.initial,
        given.vowel,
        given.final ?? "",
      );
      return Boolean(block) && Hangul.romanize(block) === question.reading;
    }
    if (typed) return question.accepts?.includes(normalize(given)) ?? false;
    return given === question.answer;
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
    itemsOf,
    seenItems,
    meaningOf,
    readingOf,
    normalize,
    partsText,
    makeQuestion,
    judge,
    rate,
  };

  if (typeof module === "object" && module.exports) module.exports = Lessons;
  else window.Lessons = Lessons;
})();
