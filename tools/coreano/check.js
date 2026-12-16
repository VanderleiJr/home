/*
  check.js: testa o hangul.js do coreano.exe, sem navegador.

  uso: node tools/coreano/check.js   (ou: npm run coreano:check)

  - montar/desmontar: todas as 11.172 sílabas do Unicode, ida e volta;
  - pronúncia e romanização contra palavras de grafia oficial conhecida
    (placas, mapas e dicionários usam a Romanização Revisada);
  - palavras: romanização esperada, ids e significados nos dois idiomas;
  - lições: para cada nível, milhares de perguntas sorteadas — todas
    com 4 alternativas distintas e uma só certa, só com letras já
    estudadas, e a resposta certa aceita / uma errada recusada.
*/
const assert = require("node:assert/strict");
const Hangul = require("../../site/projects/coreano/hangul.js");
const Lessons = require("../../site/projects/coreano/lessons.js");
const { WORDS: WORD_LEVELS } = require("../../site/projects/coreano/words.js");
const I18N = {
  "pt-BR": require("../../site/i18n/pt-BR.json"),
  en: require("../../site/i18n/en.json"),
};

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

// ---------- Montar e desmontar ----------

check("tabelas no tamanho do Unicode", () => {
  assert.equal(Hangul.INITIALS.length, 19);
  assert.equal(Hangul.VOWELS.length, 21);
  assert.equal(Hangul.FINALS.length, 28);
  assert.equal(Hangul.COUNT, 11172);
});

check("todas as sílabas, ida e volta", () => {
  for (let code = 0xac00; code <= 0xd7a3; code++) {
    const ch = String.fromCodePoint(code);
    const parts = Hangul.decompose(ch);
    assert.ok(parts, ch);
    assert.equal(Hangul.compose(parts.initial, parts.vowel, parts.final), ch);
  }
});

check("casos conhecidos", () => {
  assert.equal(Hangul.compose("ㅎ", "ㅏ", "ㄴ"), "한");
  assert.equal(Hangul.compose("ㄱ", "ㅡ", "ㄹ"), "글");
  assert.equal(Hangul.compose("ㅇ", "ㅘ"), "와");
  assert.deepEqual(Hangul.decompose("닭"), {
    initial: "ㄷ",
    vowel: "ㅏ",
    final: "ㄺ",
  });
  assert.equal(Hangul.compose("ㄳ", "ㅏ"), null, "ㄳ não começa sílaba");
  assert.equal(Hangul.decompose("a"), null);
  assert.equal(Hangul.isSyllable("ㄱ"), false, "jamo solto não é sílaba");
});

check("letras compostas e formas", () => {
  assert.deepEqual(Hangul.split("ㅘ"), ["ㅗ", "ㅏ"]);
  assert.deepEqual(Hangul.split("ㄲ"), ["ㄱ", "ㄱ"]);
  assert.deepEqual(Hangul.split("ㄱ"), ["ㄱ"]);
  assert.equal(Hangul.shapeOf("ㅏ"), "vertical");
  assert.equal(Hangul.shapeOf("ㅗ"), "horizontal");
  assert.equal(Hangul.shapeOf("ㅘ"), "mixed");
  // Toda parte de letra composta também é uma letra das tabelas.
  for (const [jamo, parts] of Object.entries(Hangul.COMPOUND)) {
    for (const part of parts) {
      assert.ok(
        Hangul.VOWELS.includes(part) || Hangul.INITIALS.includes(part),
        jamo,
      );
    }
  }
  for (const jamo of Hangul.FINALS.slice(1))
    assert.ok(jamo in Hangul.NEUTRAL, jamo);
});

check("grupos cobrem todas as letras uma vez", () => {
  const all = Object.values(Hangul.GROUPS).flat();
  assert.equal(new Set(all).size, all.length);
  assert.deepEqual(
    [...all].sort(),
    [...Hangul.INITIALS, ...Hangul.VOWELS].sort(),
  );
});

check("fichas das letras", () => {
  assert.equal(Hangul.JAMO["ㄱ"].initial, "g");
  assert.equal(Hangul.JAMO["ㄱ"].final, "k");
  assert.equal(Hangul.JAMO["ㅇ"].initial, "");
  assert.equal(Hangul.JAMO["ㅇ"].final, "ng");
  assert.equal(Hangul.JAMO["ㅅ"].final, "t");
  assert.equal(Hangul.JAMO["ㅓ"].roman, "eo");
  assert.equal(Hangul.JAMO["ㄱ"].name, "기역");
});

// ---------- Pronúncia e romanização ----------

/*
  [escrita, pronúncia, romanização]. Cada linha exercita uma regra; os
  comentários dizem qual.
*/
const WORDS = [
  ["가", "가", "ga"],
  ["한글", "한글", "hangeul"],
  ["서울", "서울", "seoul"],
  ["김치", "김치", "gimchi"],
  ["학교", "학교", "hakgyo"], // ㄱ no começo é g mesmo depois de k
  ["닭", "닥", "dak"], // final dupla: soa só uma letra
  ["꽃", "꼳", "kkot"], // ㅊ final soa t
  ["부엌", "부억", "bueok"], // ㅋ final soa k
  ["한국어", "한구거", "hangugeo"], // ligação
  ["음악", "으막", "eumak"],
  ["있어요", "이써요", "isseoyo"], // ㅆ escorrega inteiro
  ["밖에", "바께", "bakke"],
  ["읽어", "일거", "ilgeo"], // final dupla: só a segunda escorrega
  ["없어요", "업서요", "eopseoyo"],
  ["앉아", "안자", "anja"],
  ["맛있어요", "마시써요", "masisseoyo"],
  ["같이", "가치", "gachi"], // palatalização
  ["굳이", "구지", "guji"],
  ["좋아요", "조아요", "joayo"], // ㅎ some antes de vogal
  ["많이", "마니", "mani"],
  ["좋다", "조타", "jota"], // aspiração
  ["놓고", "노코", "noko"],
  ["감사합니다", "감사함니다", "gamsahamnida"], // nasalização
  ["한국말", "한궁말", "hangungmal"],
  ["십만", "심만", "simman"],
  ["백마", "뱅마", "baengma"],
  ["종로", "종노", "jongno"], // ㄹ → ㄴ
  ["음료", "음뇨", "eumnyo"],
  ["독립", "동닙", "dongnip"], // ㄹ → ㄴ e nasalização
  ["신라", "실라", "silla"], // lateralização
  ["설날", "설랄", "seollal"],
  ["안녕하세요", "안녕하세요", "annyeonghaseyo"],
  ["의사", "의사", "uisa"],
  ["와요", "와요", "wayo"],
];

for (const [word, spoken, roman] of WORDS) {
  check(`${word} → ${spoken} → ${roman}`, () => {
    assert.equal(Hangul.pronounce(word), spoken);
    assert.equal(Hangul.romanize(word), roman);
  });
}

check("regras não atravessam espaços", () => {
  assert.equal(Hangul.romanize("한국 어"), "hanguk eo");
  assert.equal(Hangul.romanize("abc 가"), "abc ga");
});

// ---------- Palavras ----------

const allWords = Object.values(WORD_LEVELS).flat();

check("palavras: ids e hangul únicos", () => {
  const ids = allWords.map(([id]) => id);
  const hanguls = allWords.map(([, hangul]) => hangul);
  assert.equal(new Set(ids).size, ids.length);
  assert.equal(new Set(hanguls).size, hanguls.length);
});

for (const [id, hangul, roman] of allWords) {
  check(`palavra ${hangul} → ${roman}`, () => {
    assert.equal(Hangul.romanize(hangul), roman);
  });
}

// Significados: todo id traduzido, e sem dois iguais (seriam duas certas).
for (const [lang, dict] of Object.entries(I18N)) {
  check(`significados em ${lang}`, () => {
    const meanings = dict.coreano.words;
    for (const [id] of allWords) assert.ok(meanings[id], `${lang}: ${id}`);
    const texts = allWords.map(([id]) => meanings[id]);
    assert.equal(new Set(texts).size, texts.length, `${lang}: repetidos`);
    assert.equal(
      Object.keys(meanings).length,
      allWords.length,
      `${lang}: sobra`,
    );
  });
}

// ---------- Lições ----------

check("níveis com ids únicos e itens válidos", () => {
  const ids = Lessons.LEVELS.map((level) => level.id);
  assert.equal(new Set(ids).size, ids.length);
  for (const level of Lessons.LEVELS) {
    const items = Lessons.itemsOf(level);
    assert.ok(items.length >= 3, level.id);
    for (const item of items) {
      // Letra solta, sílaba ou palavra (só sílabas e espaços).
      assert.ok(
        item in Hangul.JAMO || /^[가-힣]+( [가-힣]+)*$/u.test(item),
        `${level.id}: ${item}`,
      );
    }
    // Cada grupo termina numa revisão.
    const group = Lessons.LEVELS.filter((l) => l.group === level.group);
    assert.ok(group.at(-1).review, level.group);
  }
});

check("todas as letras e todos os tipos de pergunta aparecem", () => {
  const letters = new Set(
    Lessons.LEVELS.filter((l) => l.letters).flatMap((l) => [...l.letters]),
  );
  for (const jamo of [...Hangul.INITIALS, ...Hangul.VOWELS]) {
    assert.ok(letters.has(jamo), jamo);
  }
  const kinds = new Set(Lessons.LEVELS.flatMap((l) => l.kinds));
  assert.deepEqual([...kinds].sort(), [
    "build",
    "meaning",
    "read",
    "reverse",
    "split",
  ]);
});

// Letras de um texto de alternativa (hangul solto ou "ㄷ + ㅏ + ㄺ").
const lettersIn = (text) =>
  [...text].flatMap((ch) => {
    const parts = Hangul.decompose(ch);
    if (parts) return [parts.initial, parts.vowel, parts.final].filter(Boolean);
    return ch in Hangul.JAMO || Hangul.FINALS.includes(ch) ? [ch] : [];
  });

for (const level of Lessons.LEVELS) {
  check(`perguntas de ${level.id}`, () => {
    const items = Lessons.itemsOf(level);
    const seen =
      level.type === "syllable" ? null : new Set(Lessons.seenItems(level));
    for (let n = 0; n < 2000; n++) {
      const item = items[Math.floor(random() * items.length)];
      const q = Lessons.makeQuestion(level, item, random);
      const where = `${level.id} ${q.kind} ${item}`;
      assert.ok(level.kinds.includes(q.kind), where);

      if (q.kind === "build") {
        const right = Hangul.decompose(item);
        for (const part of ["initial", "vowel"]) {
          assert.ok(q.palette[part].includes(right[part]), where);
        }
        if (q.palette.final)
          assert.ok(q.palette.final.includes(right.final), where);
        else assert.equal(right.final, "", where);
        assert.ok(Lessons.judge(q, right), where);
        // Trocar a vogal por outra da paleta muda a leitura: erro.
        const other = q.palette.vowel.find((v) => v !== right.vowel);
        assert.equal(
          Lessons.judge(q, { ...right, vowel: other }),
          false,
          where,
        );
        continue;
      }

      assert.equal(q.choices.length, 4, where);
      assert.equal(new Set(q.choices).size, 4, where);
      assert.equal(q.choices.filter((c) => c === q.answer).length, 1, where);
      assert.ok(Lessons.judge(q, q.answer), where);
      for (const wrong of q.choices.filter((c) => c !== q.answer)) {
        assert.equal(Lessons.judge(q, wrong), false, where);
        // Sem duas certas: outra sílaba com a mesma leitura não vale.
        if (q.kind === "reverse") {
          assert.notEqual(Lessons.readingOf(wrong), q.reading, where);
        }
        // Só letras/palavras já estudadas (nos níveis que não são de sílabas).
        if (seen && q.kind === "reverse") assert.ok(seen.has(wrong), where);
        if (q.kind === "meaning") {
          const seenIds = new Set([...seen].map(Lessons.meaningOf));
          assert.ok(seenIds.has(wrong), `${where}: ${wrong}`);
        }
        // Nos de sílabas, só letras do próprio nível.
        if (!seen) {
          const allowed = new Set([
            ...level.initials,
            ...level.vowels,
            ...level.finals,
          ]);
          for (const letter of lettersIn(q.kind === "read" ? "" : wrong)) {
            assert.ok(allowed.has(letter), `${where}: ${wrong}`);
          }
        }
      }
      if (q.kind === "read") {
        assert.ok(Lessons.judge(q, q.answer.toUpperCase(), true), where);
        assert.ok(Lessons.judge(q, item, true), `${where}: hangul digitado`);
        assert.equal(Lessons.judge(q, "xyz", true), false, where);
      }
    }
  });
}

check("respostas digitadas de consoantes", () => {
  const level = Lessons.LEVELS.find((l) => l.id === "consonants-1");
  // rng = 0 sorteia o primeiro tipo do nível: "read".
  const q = Lessons.makeQuestion(level, "ㄱ", () => 0);
  assert.equal(q.kind, "read");
  for (const typed of ["g", "k", "g/k", "G", "ㄱ"]) {
    assert.ok(Lessons.judge(q, typed, true), typed);
  }
  // "k" digitado vale para ㄱ, mesmo que "k" (ㅋ) seja uma das alternativas.
  assert.equal(Lessons.judge(q, "n", true), false);
});

check("estrelas", () => {
  assert.equal(Lessons.rate(10, 10), 3);
  assert.equal(Lessons.rate(9, 10), 2);
  assert.equal(Lessons.rate(7, 10), 1);
  assert.equal(Lessons.rate(6, 10), 0);
  assert.equal(Lessons.rate(0, 0), 0);
});

console.log(
  process.exitCode
    ? `\n✗ falhou (${checks} ok)`
    : `✓ ${checks} verificações ok`,
);
