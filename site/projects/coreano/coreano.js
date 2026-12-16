/*
  coreano.js: a parte visível do coreano.exe. Toda a regra do hangul
  (montar blocos, pronúncia, romanização) mora no hangul.js; aqui só se
  desenha e se reage a cliques.
*/

// ---------- Textos ----------

// Atalho para as chaves deste projeto em site/i18n/*.json.
const t = (key, vars) => i18n.t(`coreano.${key}`, vars);
const $ = (selector) => document.querySelector(selector);

/*
  Som de uma letra para mostrar: consoantes trazem "começo/final" quando
  os dois diferem (ㄱ = g/k); o ㅇ é mudo no começo, por isso o "–".
*/
function soundOf(jamo) {
  const info = Hangul.JAMO[jamo];
  if (info.kind === "vowel") return info.roman;
  // ㄸ, ㅃ e ㅉ nunca são finais: só o som do começo.
  if (!info.final || info.initial === info.final) return info.initial;
  return `${info.initial || "–"}/${info.final}`;
}

/*
  Texto coreano sempre dentro de um elemento com lang="ko": é o que faz
  o navegador escolher uma fonte coreana (veja o CSS).
*/
function korean(text) {
  const span = document.createElement("span");
  span.lang = "ko";
  span.textContent = text;
  return span;
}

// ---------- Janela das letras ----------

const builderWin = $(".win-builder");
const builderForm = $(".builder-form");

function renderTable() {
  const sections = Object.entries(Hangul.GROUPS).map(([group, letters]) => {
    const section = document.createElement("section");
    const title = document.createElement("h3");
    title.textContent = t(`groups.${group}`);
    const grid = document.createElement("div");
    grid.className = "jamo-grid";
    for (const jamo of letters) {
      const cell = document.createElement("button");
      cell.type = "button";
      cell.className = "jamo-cell";
      const glyph = document.createElement("span");
      glyph.lang = "ko";
      glyph.textContent = jamo;
      const sound = document.createElement("small");
      sound.textContent = soundOf(jamo);
      cell.append(glyph, sound);
      // O nome da consoante (기역) já ensina os dois sons: vai na dica.
      const name = Hangul.NAMES[jamo];
      if (name) cell.title = `${name} (${Hangul.romanize(name)})`;
      cell.addEventListener("click", () => pickInBuilder(jamo));
      grid.append(cell);
    }
    section.append(title, grid);
    return section;
  });
  $(".jamo-table").replaceChildren(...sections);
}

// Leva a letra clicada ao montador: consoante vira inicial; vogal, vogal.
function pickInBuilder(jamo) {
  const part = Hangul.JAMO[jamo].kind === "vowel" ? "vowel" : "initial";
  setPick(part, jamo);
  desktop.open(builderWin);
  updateBuilder();
}

// ---------- Montador ----------

/*
  Um rádio por letra, escondido (visually-hidden) dentro de um <label>
  que é o "botão" visível: o clique no label marca o rádio, e as setas
  do teclado andam pelo grupo como em qualquer formulário.
*/
function renderPicker(part, letters) {
  const fieldset = builderForm.querySelector(`.picker-${part}`);
  const labels = letters.map((jamo) => {
    const label = document.createElement("label");
    label.className = "jamo-pick";
    const input = document.createElement("input");
    input.type = "radio";
    input.name = part;
    input.value = jamo;
    input.className = "visually-hidden";
    const glyph = document.createElement("span");
    if (jamo) {
      glyph.lang = "ko";
      glyph.textContent = jamo;
    } else {
      // Final vazia: um traço, com nome de verdade para o leitor de tela.
      glyph.textContent = "—";
      input.ariaLabel = t("noFinal");
    }
    label.append(input, glyph);
    return label;
  });
  fieldset.append(...labels);
}

const glyphOut = $(".block-glyph");
const diagram = $(".block-diagram");
const slots = {
  initial: $(".slot-initial"),
  vowel1: $(".slot-vowel1"),
  vowel2: $(".slot-vowel2"),
  final: $(".slot-final"),
};

// Marcar um rádio desmarca sozinho os outros do mesmo name.
const setPick = (part, jamo) =>
  (builderForm.querySelector(`[name="${part}"][value="${jamo}"]`).checked =
    true);
const getPick = (part) =>
  builderForm.querySelector(`[name="${part}"]:checked`).value;

function updateBuilder() {
  const [initial, vowel, final] = ["initial", "vowel", "final"].map(getPick);
  const block = Hangul.compose(initial, vowel, final);
  glyphOut.textContent = block;

  /*
    O desenho: a forma da vogal escolhe o "molde" da grade no CSS
    (data-shape). Vogal composta mista ocupa dois lugares: a parte
    deitada embaixo e a parte em pé à direita (ㅘ = ㅗ embaixo + ㅏ).
  */
  const shape = Hangul.shapeOf(vowel);
  const [vowel1, vowel2 = ""] =
    shape === "mixed" ? Hangul.split(vowel) : [vowel];
  diagram.dataset.shape = shape;
  diagram.classList.toggle("has-final", Boolean(final));
  slots.initial.textContent = initial;
  slots.vowel1.textContent = vowel1;
  slots.vowel2.textContent = vowel2;
  slots.final.textContent = final;

  // Romanização; se a final muda de som sozinha (닭 → 닥), mostra também.
  const spoken = Hangul.pronounce(block);
  $(".block-roman").replaceChildren(
    Hangul.romanize(block),
    ...(spoken === block ? [] : [` · ${t("readsAs")} `, korean(spoken)]),
  );
  $(".block-shape").textContent =
    t(`shape.${shape}`) + (final ? ` ${t("shapeFinal")}` : "");

  /*
    A conta do Unicode, com os índices de verdade: cada inicial "pula"
    21 × 28 sílabas, cada vogal pula 28, e a final soma de 1 em 1.
  */
  const l = Hangul.INITIALS.indexOf(initial);
  const v = Hangul.VOWELS.indexOf(vowel);
  const f = Hangul.FINALS.indexOf(final);
  const hex = block.codePointAt(0).toString(16).toUpperCase();
  $(".block-code code").textContent =
    `U+${hex} = AC00₁₆ + (${l} × 21 + ${v}) × 28 + ${f}`;
}

// ---------- Leitor de palavras ----------

const readerInput = $(".reader input");
const readerOut = $(".reader-out");

/*
  Mostra a palavra, a pronúncia (quando difere da escrita) e a
  romanização. Os textos vão por textContent, nunca innerHTML: o que a
  pessoa digita nunca vira código na página.
*/
function updateReader() {
  const text = readerInput.value.trim();
  if (!/[가-힣]/u.test(text)) {
    readerOut.textContent = t("readerEmpty");
    return;
  }
  const spoken = Hangul.pronounce(text);
  const parts = [korean(text)];
  if (spoken !== text) parts.push(` → ${t("readsAs")} `, korean(spoken));
  const roman = document.createElement("b");
  roman.textContent = Hangul.romanize(text);
  parts.push(" → ", roman);
  readerOut.replaceChildren(...parts);
}

// ---------- Início ----------

builderForm.addEventListener("change", updateBuilder);
// "input" dispara a cada tecla, inclusive no meio da composição do IME.
readerInput.addEventListener("input", updateReader);

// Só monta o que tem texto depois que a tradução estiver pronta.
i18n.ready.then(() => {
  renderTable();
  renderPicker("initial", Hangul.INITIALS);
  renderPicker("vowel", Hangul.VOWELS);
  renderPicker("final", Hangul.FINALS);
  setPick("initial", "ㅎ");
  setPick("vowel", "ㅏ");
  setPick("final", "ㄴ");
  updateBuilder();
  updateReader();
});
