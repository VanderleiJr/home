/*
  hangul.js: o alfabeto coreano como dados e regras, sem nada de tela.
  Roda no navegador (window.Hangul) e no Node (require), então o mesmo
  código é testado por tools/coreano/check.js.

  O hangul é um alfabeto de verdade: 14 consoantes e 10 vogais básicas
  (os "jamo"), escritas juntas num bloco quadrado por sílaba:

    inicial (consoante) + vogal + final opcional (o "batchim")
    ㅎ + ㅏ + ㄴ = 한

  O Unicode guarda as 11.172 sílabas possíveis em ordem, a partir de
  U+AC00 (가), como uma tabela de 19 iniciais × 21 vogais × 28 finais
  (27 + "sem final"). Por isso montar e desmontar um bloco é só conta —
  nenhuma tabela de sílabas precisa ser escrita à mão.
*/
(() => {
  // A ordem dos três arrays é a ordem do Unicode: o índice É a conta.
  const INITIALS = [..."ㄱㄲㄴㄷㄸㄹㅁㅂㅃㅅㅆㅇㅈㅉㅊㅋㅌㅍㅎ"];
  const VOWELS = [..."ㅏㅐㅑㅒㅓㅔㅕㅖㅗㅘㅙㅚㅛㅜㅝㅞㅟㅠㅡㅢㅣ"];
  // Índice 0 = sem final; por isso a string vazia na frente.
  const FINALS = [
    "",
    ..."ㄱㄲㄳㄴㄵㄶㄷㄹㄺㄻㄼㄽㄾㄿㅀㅁㅂㅄㅅㅆㅇㅈㅊㅋㅌㅍㅎ",
  ];

  const BASE = 0xac00; // 가
  const COUNT = INITIALS.length * VOWELS.length * FINALS.length; // 11.172

  /*
    Romanização Revisada (o sistema oficial da Coreia do Sul, o das
    placas e dos mapas). A mesma letra muda de som conforme a posição:
    ㄱ é "g" no começo da sílaba e "k" no final; ㅇ é mudo no começo e
    "ng" no final.
  */
  // prettier-ignore
  const ROMAN_INITIAL = {
    ㄱ: "g", ㄲ: "kk", ㄴ: "n", ㄷ: "d", ㄸ: "tt", ㄹ: "r", ㅁ: "m",
    ㅂ: "b", ㅃ: "pp", ㅅ: "s", ㅆ: "ss", ㅇ: "", ㅈ: "j", ㅉ: "jj",
    ㅊ: "ch", ㅋ: "k", ㅌ: "t", ㅍ: "p", ㅎ: "h",
  };
  // prettier-ignore
  const ROMAN_VOWEL = {
    ㅏ: "a", ㅐ: "ae", ㅑ: "ya", ㅒ: "yae", ㅓ: "eo", ㅔ: "e", ㅕ: "yeo",
    ㅖ: "ye", ㅗ: "o", ㅘ: "wa", ㅙ: "wae", ㅚ: "oe", ㅛ: "yo", ㅜ: "u",
    ㅝ: "wo", ㅞ: "we", ㅟ: "wi", ㅠ: "yu", ㅡ: "eu", ㅢ: "ui", ㅣ: "i",
  };
  /*
    No final da sílaba o coreano só pronuncia 7 sons: k, n, t, l, m, p,
    ng. Toda final é "neutralizada" para um deles (ㅅ, ㅈ, ㅊ, ㅌ, ㅎ
    viram t; ㅋ e ㄲ viram k...). Finais duplas (ㄺ, ㅄ...) soam só uma
    das duas letras.
  */
  // prettier-ignore
  const NEUTRAL = {
    ㄱ: "ㄱ", ㄲ: "ㄱ", ㅋ: "ㄱ", ㄳ: "ㄱ", ㄺ: "ㄱ",
    ㄴ: "ㄴ", ㄵ: "ㄴ", ㄶ: "ㄴ",
    ㄷ: "ㄷ", ㅅ: "ㄷ", ㅆ: "ㄷ", ㅈ: "ㄷ", ㅊ: "ㄷ", ㅌ: "ㄷ", ㅎ: "ㄷ",
    ㄹ: "ㄹ", ㄼ: "ㄹ", ㄽ: "ㄹ", ㄾ: "ㄹ", ㅀ: "ㄹ",
    ㅁ: "ㅁ", ㄻ: "ㅁ",
    ㅂ: "ㅂ", ㅍ: "ㅂ", ㅄ: "ㅂ", ㄿ: "ㅂ",
    ㅇ: "ㅇ",
  };
  // prettier-ignore
  const ROMAN_FINAL = { ㄱ: "k", ㄴ: "n", ㄷ: "t", ㄹ: "l", ㅁ: "m", ㅂ: "p", ㅇ: "ng" };

  /*
    Letras feitas de outras: as vogais compostas juntam duas vogais
    (ㅗ + ㅏ = ㅘ, "o" + "a" = "wa"), as consoantes duplas repetem uma
    (ㄱ + ㄱ = ㄲ, som tenso) e as finais duplas juntam duas consoantes.
  */
  // prettier-ignore
  const COMPOUND = {
    ㅐ: "ㅏㅣ", ㅔ: "ㅓㅣ", ㅒ: "ㅑㅣ", ㅖ: "ㅕㅣ",
    ㅘ: "ㅗㅏ", ㅙ: "ㅗㅐ", ㅚ: "ㅗㅣ", ㅝ: "ㅜㅓ", ㅞ: "ㅜㅔ", ㅟ: "ㅜㅣ", ㅢ: "ㅡㅣ",
    ㄲ: "ㄱㄱ", ㄸ: "ㄷㄷ", ㅃ: "ㅂㅂ", ㅆ: "ㅅㅅ", ㅉ: "ㅈㅈ",
    ㄳ: "ㄱㅅ", ㄵ: "ㄴㅈ", ㄶ: "ㄴㅎ", ㄺ: "ㄹㄱ", ㄻ: "ㄹㅁ", ㄼ: "ㄹㅂ",
    ㄽ: "ㄹㅅ", ㄾ: "ㄹㅌ", ㄿ: "ㄹㅍ", ㅀ: "ㄹㅎ", ㅄ: "ㅂㅅ",
  };

  /*
    Os nomes das consoantes já ensinam os dois sons: 기역 (giyeok) mostra
    a letra no começo (g) e no final (k) da sílaba.
  */
  // prettier-ignore
  const NAMES = {
    ㄱ: "기역", ㄴ: "니은", ㄷ: "디귿", ㄹ: "리을", ㅁ: "미음", ㅂ: "비읍",
    ㅅ: "시옷", ㅇ: "이응", ㅈ: "지읒", ㅊ: "치읓", ㅋ: "키읔", ㅌ: "티읕",
    ㅍ: "피읖", ㅎ: "히읗", ㄲ: "쌍기역", ㄸ: "쌍디귿", ㅃ: "쌍비읍",
    ㅆ: "쌍시옷", ㅉ: "쌍지읒",
  };

  /*
    A posição da vogal decide o desenho do bloco: vogais "em pé" (ㅏ, ㅓ,
    ㅣ...) ficam à DIREITA da consoante (가); vogais "deitadas" (ㅗ, ㅜ,
    ㅡ...) ficam EMBAIXO (고); as compostas misturam as duas (과).
  */
  const VERTICAL = new Set([..."ㅏㅐㅑㅒㅓㅔㅕㅖㅣ"]);
  const HORIZONTAL = new Set([..."ㅗㅛㅜㅠㅡ"]);
  const shapeOf = (vowel) =>
    VERTICAL.has(vowel)
      ? "vertical"
      : HORIZONTAL.has(vowel)
        ? "horizontal"
        : "mixed";

  const isSyllable = (ch) => {
    const code = ch?.codePointAt(0) - BASE;
    return code >= 0 && code < COUNT;
  };

  // Monta um bloco: compose("ㅎ", "ㅏ", "ㄴ") === "한". Jamo inválido = null.
  function compose(initial, vowel, final = "") {
    const l = INITIALS.indexOf(initial);
    const v = VOWELS.indexOf(vowel);
    const t = FINALS.indexOf(final);
    if (l < 0 || v < 0 || t < 0) return null;
    return String.fromCodePoint(
      BASE + (l * VOWELS.length + v) * FINALS.length + t,
    );
  }

  /*
    Desmonta um bloco fazendo a conta ao contrário: divisão inteira e
    resto (%) separam os três índices, como horas/minutos/segundos.
  */
  function decompose(ch) {
    if (!isSyllable(ch)) return null;
    const code = ch.codePointAt(0) - BASE;
    return {
      initial: INITIALS[Math.floor(code / (VOWELS.length * FINALS.length))],
      vowel: VOWELS[Math.floor(code / FINALS.length) % VOWELS.length],
      final: FINALS[code % FINALS.length],
    };
  }

  // Uma letra composta em suas partes: split("ㅘ") → ["ㅗ", "ㅏ"].
  const split = (jamo) => [...(COMPOUND[jamo] ?? jamo)];

  /*
    ---------- Regras de pronúncia ----------
    Escreve-se uma coisa, fala-se outra: entre duas sílabas, a final de
    uma conversa com a inicial da outra. As regras abaixo transformam a
    escrita na pronúncia (한국어 → 한구거), e a romanização é feita da
    pronúncia — como a Romanização Revisada pede. Cada sílaba é um
    objeto { initial, vowel, final } que as regras vão alterando.
  */
  const H_REST = { ㅎ: "", ㄶ: "ㄴ", ㅀ: "ㄹ" }; // o que sobra sem o ㅎ
  const ASPIRATE = { ㄱ: "ㅋ", ㄷ: "ㅌ", ㅈ: "ㅊ" };
  const NASAL = { ㄱ: "ㅇ", ㄷ: "ㄴ", ㅂ: "ㅁ" };

  function link(a, b) {
    if (!a.final) return;

    // 1. ㅎ final: some antes de vogal (좋아 → 조아) e "sopra" a próxima
    //    consoante, que fica aspirada (좋다 → 조타).
    if (a.final in H_REST) {
      const rest = H_REST[a.final];
      if (b.initial in ASPIRATE) b.initial = ASPIRATE[b.initial];
      a.final = b.initial === "ㄴ" && !rest ? "ㄴ" : rest;
      if (!a.final) return;
    }

    // 2. Ligação: se a próxima sílaba começa por vogal (ㅇ mudo), a final
    //    "escorrega" para lá (한국어 → 한구거). Numa final dupla, só a
    //    segunda letra escorrega (읽어 → 일거); ㄲ e ㅆ vão inteiras.
    if (b.initial === "ㅇ" && a.final !== "ㅇ") {
      // Palatalização: ㄷ/ㅌ antes de 이 viram ㅈ/ㅊ (같이 → 가치).
      if (b.vowel === "ㅣ" && (a.final === "ㄷ" || a.final === "ㅌ")) {
        b.initial = a.final === "ㄷ" ? "ㅈ" : "ㅊ";
        a.final = "";
      } else if (a.final in COMPOUND && a.final !== "ㄲ" && a.final !== "ㅆ") {
        [a.final, b.initial] = split(a.final);
      } else {
        b.initial = a.final;
        a.final = "";
      }
      return;
    }

    // 3. Antes de consoante, a final já soa como um dos 7 sons.
    a.final = NEUTRAL[a.final];

    // 4. ㄹ depois de final que não é ㄹ/ㄴ vira ㄴ (종로 → 종노).
    if (b.initial === "ㄹ" && a.final !== "ㄹ" && a.final !== "ㄴ")
      b.initial = "ㄴ";

    // 5. Nasalização: k/t/p antes de n/m viram ng/n/m (합니다 → 함니다).
    if ((b.initial === "ㄴ" || b.initial === "ㅁ") && a.final in NASAL) {
      a.final = NASAL[a.final];
    }

    // 6. Lateralização: ㄴ e ㄹ juntos viram ㄹㄹ (신라 → 실라, 설날 → 설랄).
    if (a.final === "ㄴ" && b.initial === "ㄹ") a.final = "ㄹ";
    if (a.final === "ㄹ" && b.initial === "ㄴ") b.initial = "ㄹ";
  }

  /*
    Aplica as regras em cada trecho de hangul do texto (espaços e
    pontuação separam palavras: as regras não atravessam). Devolve, por
    trecho, a lista de sílabas já pronunciadas.
  */
  function pronounced(text) {
    return text.split(/([가-힣]+)/u).map((part, i) => {
      if (i % 2 === 0) return part; // trecho que não é hangul
      const syllables = [...part].map(decompose);
      syllables.forEach(
        (s, k) => syllables[k + 1] && link(s, syllables[k + 1]),
      );
      for (const s of syllables) if (s.final) s.final = NEUTRAL[s.final];
      return syllables;
    });
  }

  // A pronúncia escrita em hangul: pronounce("한국어") === "한구거".
  const pronounce = (text) =>
    pronounced(text)
      .map((part) =>
        typeof part === "string"
          ? part
          : part.map((s) => compose(s.initial, s.vowel, s.final)).join(""),
      )
      .join("");

  // A romanização: romanize("감사합니다") === "gamsahamnida".
  const romanize = (text) =>
    pronounced(text)
      .map((part) =>
        typeof part === "string"
          ? part
          : part
              .map((s, k) => {
                // ㄹ no começo é "r", mas ㄹㄹ é "ll" (설날 → seollal).
                const initial =
                  s.initial === "ㄹ" && part[k - 1]?.final === "ㄹ"
                    ? "l"
                    : ROMAN_INITIAL[s.initial];
                return (
                  initial + ROMAN_VOWEL[s.vowel] + (ROMAN_FINAL[s.final] ?? "")
                );
              })
              .join(""),
      )
      .join("");

  /*
    Ficha de cada letra para as tabelas e as lições: o som no começo e no
    final da sílaba (consoantes), o nome e as partes, se for composta.
  */
  const consonant = (jamo) => ({
    jamo,
    kind: "consonant",
    initial: ROMAN_INITIAL[jamo],
    final: ROMAN_FINAL[NEUTRAL[jamo]] ?? "",
    name: NAMES[jamo],
    parts: split(jamo),
  });
  const vowel = (jamo) => ({
    jamo,
    kind: "vowel",
    roman: ROMAN_VOWEL[jamo],
    shape: shapeOf(jamo),
    parts: split(jamo),
  });
  const JAMO = {};
  for (const jamo of INITIALS) JAMO[jamo] = consonant(jamo);
  for (const jamo of VOWELS) JAMO[jamo] = vowel(jamo);

  /*
    Som de uma letra para mostrar: consoantes trazem "começo/final"
    quando os dois diferem (ㄱ = g/k); o ㅇ é mudo no começo, por isso o
    "–". ㄸ, ㅃ e ㅉ nunca são finais: só o som do começo.
  */
  function soundOf(jamo) {
    const info = JAMO[jamo];
    if (info.kind === "vowel") return info.roman;
    if (!info.final || info.initial === info.final) return info.initial;
    return `${info.initial || "–"}/${info.final}`;
  }

  /*
    As letras em grupos de estudo (a ordem dos dicionários coreanos, que
    não é a do Unicode): básicas primeiro, depois as feitas de outras.
  */
  const GROUPS = {
    consonants: [..."ㄱㄴㄷㄹㅁㅂㅅㅇㅈㅊㅋㅌㅍㅎ"],
    doubles: [..."ㄲㄸㅃㅆㅉ"],
    vowels: [..."ㅏㅑㅓㅕㅗㅛㅜㅠㅡㅣ"],
    compound: [..."ㅐㅒㅔㅖㅘㅙㅚㅝㅞㅟㅢ"],
  };

  const Hangul = {
    GROUPS,
    INITIALS,
    VOWELS,
    FINALS,
    COUNT,
    COMPOUND,
    NAMES,
    JAMO,
    ROMAN_INITIAL,
    ROMAN_VOWEL,
    ROMAN_FINAL,
    NEUTRAL,
    shapeOf,
    soundOf,
    isSyllable,
    compose,
    decompose,
    split,
    pronounce,
    romanize,
  };

  if (typeof module === "object" && module.exports) module.exports = Hangul;
  else window.Hangul = Hangul;
})();
