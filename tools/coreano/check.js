/*
  check.js: testa o hangul.js do coreano.exe, sem navegador.

  uso: node tools/coreano/check.js   (ou: npm run coreano:check)

  - montar/desmontar: todas as 11.172 sílabas do Unicode, ida e volta;
  - pronúncia e romanização contra palavras de grafia oficial conhecida
    (placas, mapas e dicionários usam a Romanização Revisada).
*/
const assert = require("node:assert/strict");
const Hangul = require("../../site/projects/coreano/hangul.js");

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

console.log(
  process.exitCode
    ? `\n✗ falhou (${checks} ok)`
    : `✓ ${checks} verificações ok`,
);
