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
      sound.textContent = Hangul.soundOf(jamo);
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

// ---------- Progresso salvo (localStorage) ----------

/*
  localStorage só guarda texto: JSON.stringify/parse convertem o objeto.
  O try/catch protege contra navegadores que bloqueiam o armazenamento
  (aba anônima, por exemplo): o jogo segue, só não lembra de nada.
  - journey: estrelas de cada nível, pela id estável do lessons.js;
  - best: recordes dos modos livres;
  - settings: as últimas escolhas do menu.
*/
const STORE_KEY = "coreano:progress";
let store = { journey: {}, best: {}, settings: null };

try {
  const saved = JSON.parse(localStorage.getItem(STORE_KEY));
  if (saved) store = { ...store, ...saved };
} catch {
  // Sem armazenamento: o progresso fica só em memória.
}

function save() {
  try {
    localStorage.setItem(STORE_KEY, JSON.stringify(store));
  } catch {
    // Falhar em salvar não pode travar o jogo.
  }
}

const { LEVELS } = Lessons;
const starsOf = (index) => store.journey[LEVELS[index].id] ?? 0;
// O primeiro nível está sempre liberado; os outros, se o anterior tem estrela.
const isUnlocked = (index) => index === 0 || starsOf(index - 1) > 0;
const starText = (stars) => "★".repeat(stars) + "☆".repeat(3 - stars);

// Nível do botão "Jornada": o primeiro ainda sem estrelas.
function currentLevel() {
  const next = LEVELS.findIndex((_, i) => starsOf(i) === 0);
  return next === -1 ? LEVELS.length - 1 : next;
}

/*
  Nome curto do nível, feito dos próprios dados: as letras (ㅏ ㅓ ㅗ ㅜ),
  ou amostras das sílabas — com finais, ㄱ + ㅏ + cada final (간 감 강);
  sem, uma "diagonal" de iniciais e vogais (가 너 도 루).
*/
function levelName(level) {
  if (level.review) return `${t("review")}: ${t(`stages.${level.group}`)}`;
  if (level.letters) return [...level.letters].join(" ");
  if (level.words) {
    return `${level.words
      .slice(0, 3)
      .map(([, hangul]) => hangul)
      .join(" ")} …`;
  }
  const finals = level.finals.filter(Boolean);
  const initials = [...level.initials];
  const sample = finals.length
    ? finals.map((f) => Hangul.compose("ㄱ", "ㅏ", f))
    : [...level.vowels].map((v, k) =>
        Hangul.compose(initials[k % initials.length], v),
      );
  return sample.slice(0, 4).join(" ") + (sample.length > 4 ? " …" : "");
}

// "Nível 3 · ㅕ ㅛ ㅠ", com as letras marcadas como coreano.
const levelLabel = (index) => [
  `${t("level")} ${index + 1} · `,
  LEVELS[index].review
    ? levelName(LEVELS[index])
    : korean(levelName(LEVELS[index])),
];

// ---------- Telas ----------

const menu = $(".screen-menu");
const game = $(".screen-game");
const end = $(".screen-end");
const card = $(".card");
const front = $(".card-front");
const back = $(".card-back");
const feedback = $(".feedback");
const choices = $(".choices");
const build = $(".build");
const typing = $(".typing");
const typingInput = typing.querySelector("input");
const groupBoxes = menu.querySelectorAll('[name="groups"]');

/*
  Sem cola: durante a partida a tabela e o montador ficam borrados (uma
  classe no <html> liga o blur no CSS) e "inert" tira o conteúdo deles
  do teclado, do mouse e dos leitores de tela. Só o corpo da janela: a
  barra de título continua, então elas ainda se arrastam e minimizam.
*/
const helperBodies = document.querySelectorAll(
  ".win-table .window-body, .win-builder .window-body",
);

function show(screen) {
  for (const s of [menu, game, end]) s.hidden = s !== screen;
  const playing = screen === game;
  document.documentElement.classList.toggle("is-playing", playing);
  for (const body of helperBodies) body.inert = playing;
}

// ---------- O jogo ----------

// ---------- Configurações do menu ----------

function readSettings() {
  const form = new FormData(menu);
  return { answer: form.get("answer"), groups: form.getAll("groups") };
}

// Restaura as escolhas da última visita marcando os campos do formulário.
if (store.settings) {
  const { answer, groups } = store.settings;
  for (const input of menu.querySelectorAll("input")) {
    if (input.name === "groups") input.checked = groups.includes(input.value);
    if (input.name === "answer") input.checked = input.value === answer;
  }
}

// Cada combinação de grupos e tipo de resposta tem seus próprios recordes.
const recordKey = (s) => `${[...s.groups].sort()}|${s.answer}`;

function showRecords() {
  const best = store.best[recordKey(readSettings())] ?? {};
  setRecord("timed", best.timed);
  setRecord("streak", best.streak);
}

// Sem recorde ainda: um "—" apagado (classe is-empty) em vez de um 0.
function setRecord(name, value) {
  const cell = $(`[data-best='${name}']`);
  cell.textContent = value || "—";
  cell.classList.toggle("is-empty", !value);
}

/*
  Os níveis do modo livre: todos os dos grupos marcados, ou os já
  abertos no mapa ("Liberados na jornada"). As perguntas saem dos
  níveis, então as alternativas erradas seguem as mesmas regras.
*/
function freeLevels(settings) {
  if (settings.groups.includes("unlocked")) {
    return LEVELS.filter((_, i) => isUnlocked(i));
  }
  return LEVELS.filter((level) => settings.groups.includes(level.group));
}

// Validação nativa: setCustomValidity marca o campo como inválido.
function validateGroups() {
  const none = !menu.querySelector('[name="groups"]:checked');
  groupBoxes[0].setCustomValidity(none ? t("needGroup") : "");
}

menu.addEventListener("change", (event) => {
  /*
    "Liberados na jornada" não se soma aos grupos, ele os substitui:
    marcar um desmarca o outro lado, como um rádio "de mentira".
  */
  const box = event.target;
  if (box.name === "groups" && box.checked) {
    for (const other of groupBoxes) {
      if ((other.value === "unlocked") !== (box.value === "unlocked")) {
        other.checked = false;
      }
    }
  }
  validateGroups();
  showRecords();
});

// ---------- O jogo ----------

const TIMED_MS = 60_000;
const PENALTY_MS = 3_000;
let session = null;

/*
  "submit" dispara tanto pelo clique quanto pelo Enter; event.submitter
  diz qual botão de modo foi usado. O da jornada tem formnovalidate:
  ela não depende dos grupos marcados no modo livre.
*/
menu.addEventListener("submit", (event) => {
  event.preventDefault();
  const mode = event.submitter?.value ?? "journey";
  start(mode, mode === "journey" ? currentLevel() : null);
});

function start(mode, levelIndex = null) {
  const settings = readSettings();
  store.settings = settings;
  save();

  const journey = mode === "journey";
  const level = journey ? LEVELS[levelIndex] : null;
  session = {
    mode,
    settings,
    level,
    levelIndex,
    levels: journey ? [level] : freeLevels(settings),
    queue: journey
      ? buildQueue(Lessons.itemsOf(level), level.review ? 20 : 10)
      : null,
    // Modos livres: o que você errou volta logo (veja pick()).
    retry: [],
    current: null,
    question: null,
    score: 0,
    streak: 0,
    maxStreak: 0,
    hits: 0,
    total: 0,
    missed: new Set(),
    locked: false,
    endsAt: performance.now() + TIMED_MS,
    over: false,
  };

  $(".game-level").hidden = !journey;
  if (journey) $(".game-level").replaceChildren(...levelLabel(levelIndex));
  $(".hud-mode-label").textContent = t(
    { journey: "question", timed: "time", endless: "streak" }[mode],
  );
  $(".timebar").hidden = mode !== "timed";
  feedback.textContent = "";
  show(game);
  next();
  if (mode === "timed") requestAnimationFrame(tick);
}

/*
  Fila da jornada: os itens do nível embaralhados, repetidos até
  completar as questões — nenhum se repete duas vezes seguidas. Num
  nível de sílabas (centenas de combinações), vira uma amostra.
*/
function buildQueue(items, size) {
  const queue = [];
  while (queue.length < size) {
    const round = shuffle([...items]);
    if (round[0] === queue.at(-1)) round.push(round.shift());
    queue.push(...round);
  }
  return queue.slice(0, size);
}

// Fisher–Yates: troca cada posição com outra aleatória.
function shuffle(list) {
  for (let i = list.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [list[i], list[j]] = [list[j], list[i]];
  }
  return list;
}

/*
  Próximo item. Na jornada, a fila. Nos modos livres: às vezes um item
  que você errou (repetição espaçada só desta partida — errou, volta
  daqui a pouco); senão um nível sorteado e um item dele.
*/
function pick() {
  if (session.queue) {
    return { level: session.level, item: session.queue[session.total] };
  }
  const retry = session.retry.filter((r) => r.item !== session.current?.item);
  if (retry.length && Math.random() < 0.3) return retry[0];
  for (;;) {
    const level = randomOf(session.levels);
    const item = randomOf(Lessons.itemsOf(level));
    if (item !== session.current?.item) return { level, item };
  }
}

const randomOf = (list) => list[Math.floor(Math.random() * list.length)];

// Perguntas cujo enunciado é hangul (as outras mostram a leitura).
const KOREAN_PROMPT = new Set(["read", "split", "meaning"]);

function next() {
  if (session.over) return;
  // Só a jornada tem fim pelo número de questões.
  if (session.queue && session.total === session.queue.length) {
    finish();
    return;
  }
  const { level, item } = pick();
  const q = Lessons.makeQuestion(level, item);
  session.question = q;
  session.current = { level, item };
  session.locked = false;
  updateHud();

  $(".ask").textContent = t(`ask.${q.kind}`);
  feedback.textContent = "";
  card.classList.remove("is-flipped", "is-hit", "is-miss");
  /*
    lang="ko" só quando é hangul: a fonte coreana entra. A romanização
    ("ttui") é "ko-Latn" — coreano escrito com letras latinas — e usa a
    fonte normal; a classe deixa o texto latino menor.
  */
  const koPrompt = KOREAN_PROMPT.has(q.kind);
  front.lang = koPrompt ? "ko" : "ko-Latn";
  front.classList.toggle("is-latin", !koPrompt);
  front.textContent = q.prompt;
  // Quantos caracteres: o CSS encolhe a fonte para palavras longas caberem.
  front.style.setProperty("--chars", q.prompt.length);

  // Digitar só vale no "Como se lê?"; os outros tipos seguem com botões.
  const typed = q.kind === "read" && session.settings.answer === "type";
  typing.hidden = !typed;
  build.hidden = q.kind !== "build";
  choices.hidden = typed || q.kind === "build";
  if (typed) {
    typingInput.value = "";
    typingInput.focus();
  } else if (q.kind === "build") setupBuild(q);
  else {
    // Nas alternativas, hangul quando a resposta é hangul.
    const koreanChoices = q.kind === "reverse" || q.kind === "split";
    choices.replaceChildren(
      ...q.choices.map((choice, i) => {
        const button = document.createElement("button");
        button.type = "button";
        button.className = "btn choice";
        button.dataset.value = choice;
        // O número é o atalho de teclado (teclas 1 a 4).
        const key = document.createElement("kbd");
        key.textContent = i + 1;
        const text = koreanChoices
          ? korean(choice)
          : q.kind === "meaning"
            ? t(`words.${choice}`)
            : choice;
        button.append(key, " ", text);
        return button;
      }),
    );
  }
}

/*
  Montar: uma linha de rádios por parte (inicial, vogal, final), com
  "required" — o navegador não deixa conferir com alguma parte vazia.
  A prévia mostra o bloco se formando a cada escolha.
*/
function setupBuild(q) {
  const rows = ["initial", "vowel", "final"]
    .filter((part) => q.palette[part])
    .map((part) => {
      const fieldset = document.createElement("fieldset");
      fieldset.className = `picker picker-${part}`;
      const legend = document.createElement("legend");
      legend.textContent = t(part === "final" ? "finalShort" : part);
      fieldset.append(legend);
      for (const jamo of q.palette[part]) {
        const label = document.createElement("label");
        label.className = "jamo-pick";
        const input = document.createElement("input");
        input.type = "radio";
        input.name = part;
        input.value = jamo;
        input.required = true;
        input.className = "visually-hidden";
        const glyph = jamo ? korean(jamo) : document.createElement("span");
        if (!jamo) {
          glyph.textContent = "—";
          input.ariaLabel = t("noFinal");
        }
        label.append(input, glyph);
        fieldset.append(label);
      }
      return fieldset;
    });
  $(".build-pickers").replaceChildren(...rows);
  updatePreview();
  // Teclado: o foco vai para a primeira paleta (setas escolhem, Enter confere).
  build.querySelector("input").focus();
}

function buildParts() {
  const form = new FormData(build);
  return {
    initial: form.get("initial") ?? "",
    vowel: form.get("vowel") ?? "",
    final: form.get("final") ?? "",
  };
}

// Prévia: o bloco assim que houver inicial e vogal; antes, as letras soltas.
function updatePreview() {
  const { initial, vowel, final } = buildParts();
  $(".build-preview").textContent =
    Hangul.compose(initial, vowel, final) ||
    [initial, vowel].filter(Boolean).join(" ") ||
    "?";
}

build.addEventListener("change", updatePreview);
build.addEventListener("submit", (event) => {
  event.preventDefault();
  answer(buildParts());
});

function answer(given, typed = false) {
  if (!session || session.locked || session.over) return;
  session.locked = true;
  const q = session.question;
  const hit = Lessons.judge(q, given, typed);
  score(hit);

  // Vira a carta: o verso mostra o hangul e a leitura, verde ou vermelho.
  // O verso: o hangul grande e a leitura embaixo.
  const reading = document.createElement("small");
  reading.textContent = q.reading;
  back.replaceChildren(korean(q.item), reading);
  back.style.setProperty("--chars", q.item.length);
  card.classList.add("is-flipped", hit ? "is-hit" : "is-miss");

  if (hit) {
    feedback.replaceChildren(`${t("hit")} +${10 * combo()}`);
    // Montou outro bloco com a mesma leitura (갓 por 갖): também vale.
    const built =
      q.kind === "build" &&
      Hangul.compose(given.initial, given.vowel, given.final);
    if (built && built !== q.item) {
      feedback.append(` · ${t("alsoRight", { block: q.item })}`);
    }
  } else {
    // A resposta certa, em hangul quando é hangul.
    const right =
      q.kind === "meaning"
        ? t(`words.${q.answer}`)
        : q.kind === "build" || q.kind === "reverse" || q.kind === "split"
          ? korean(q.kind === "build" ? q.item : q.answer)
          : q.answer;
    feedback.replaceChildren(`${t("miss")} `, right);
  }
  // Palavras: o significado e, se a fala difere da escrita, a pronúncia.
  const id = Lessons.meaningOf(q.item);
  if (id) {
    // Na pergunta de significado ele já foi dito (acerto) ou mostrado (erro).
    if (q.kind !== "meaning" || hit) feedback.append(` · ${t(`words.${id}`)}`);
    const spoken = Hangul.pronounce(q.item);
    if (spoken !== q.item) {
      feedback.append(` · ${t("readsAs")} `, korean(spoken));
    }
  }

  for (const button of choices.children) {
    if (button.dataset.value === q.answer) button.classList.add("is-hit");
    else if (button.dataset.value === given) button.classList.add("is-miss");
  }
  updateHud();
  // Errou? A carta fica virada por mais tempo, para dar tempo de memorizar.
  setTimeout(next, hit ? 700 : 1600);
}

function score(hit) {
  const current = session.current;
  session.total++;
  // Acertou um item que tinha errado: sai da lista de repetição.
  session.retry = session.retry.filter((r) => r.item !== current.item);
  if (hit) {
    session.hits++;
    session.streak++;
    session.maxStreak = Math.max(session.maxStreak, session.streak);
    session.score += 10 * combo();
  } else {
    session.streak = 0;
    session.missed.add(current.item);
    session.retry.push(current);
    if (session.mode === "timed") session.endsAt -= PENALTY_MS;
  }
}

// Multiplicador: sobe 1 a cada 5 acertos seguidos, até ×5.
const combo = () => 1 + Math.min(4, Math.floor(session.streak / 5));

function updateHud() {
  $(".score").textContent = session.score;
  $(".combo").textContent = `×${combo()}`;
  if (session.mode === "journey") {
    const shown = Math.min(session.total + 1, session.queue.length);
    $(".hud-mode").textContent = `${shown}/${session.queue.length}`;
  }
  if (session.mode === "endless") $(".hud-mode").textContent = session.streak;
}

/*
  O relógio usa requestAnimationFrame (roda a cada quadro de tela) e
  compara com performance.now(): a conta é pela hora real, então o
  tempo não "atrasa" mesmo se o navegador pular quadros.
*/
function tick(now) {
  if (session.over) return;
  const left = Math.max(0, session.endsAt - now);
  $(".hud-mode").textContent = Math.ceil(left / 1000);
  // scaleX em vez de width: transform não obriga a recalcular o layout.
  $(".timebar-fill").style.transform = `scaleX(${left / TIMED_MS})`;
  if (left === 0) finish(t("timeUp"));
  else requestAnimationFrame(tick);
}

// Sair no meio de um nível não conta: nada é salvo, volta ao menu.
function quit() {
  if (session.mode !== "journey") {
    finish();
    return;
  }
  session.over = true;
  show(menu);
}

function finish(title = t("gameOver")) {
  if (session.over) return;
  session.over = true;
  session.canAdvance = false;
  if (session.mode === "journey") finishLevel();
  else finishFree(title);
  showResults();
}

// Modos livres: recordes por configuração, só sobrescritos se maiores.
function finishFree(title) {
  const key = recordKey(session.settings);
  const best = store.best[key] ?? { timed: 0, streak: 0 };
  const newRecord =
    (session.mode === "timed" && session.score > best.timed) ||
    session.maxStreak > best.streak;
  if (session.mode === "timed")
    best.timed = Math.max(best.timed, session.score);
  best.streak = Math.max(best.streak, session.maxStreak);
  store.best[key] = best;
  save();
  $(".end-title").textContent = title;
  $(".end-stars").hidden = true;
  $(".end-note").textContent = newRecord ? t("newRecord") : "";
  $(".end-note").hidden = !newRecord;
  $("[data-action='next-level']").hidden = true;
}

function finishLevel() {
  const i = session.levelIndex;
  const stars = Lessons.rate(session.hits, session.total);
  const wasLocked = i + 1 < LEVELS.length && !isUnlocked(i + 1);
  // Guarda só a melhor nota: jogar de novo nunca piora o progresso.
  store.journey[LEVELS[i].id] = Math.max(starsOf(i), stars);
  save();
  const canAdvance = stars > 0 && i + 1 < LEVELS.length;
  let note = "";
  if (stars && i + 1 === LEVELS.length) note = t("journeyDone");
  else if (wasLocked && stars) note = t("unlocked");

  session.canAdvance = canAdvance;
  $(".end-title").textContent = stars ? t("levelDone") : t("levelFail");
  $(".end-stars").hidden = false;
  $(".end-stars").textContent = starText(stars);
  $(".end-stars").ariaLabel = `${stars} ${t("starsOf")}`;
  $(".end-note").textContent = note;
  $(".end-note").hidden = !note;
  $("[data-action='next-level']").hidden = !canAdvance;
}

function showResults() {
  $("[data-result='score']").textContent = session.score;
  $("[data-result='hits']").textContent = `${session.hits} / ${session.total}`;
  $("[data-result='accuracy']").textContent = session.total
    ? `${Math.round((session.hits / session.total) * 100)}%`
    : "—";
  $("[data-result='streak']").textContent = session.maxStreak;
  // Hangul só quando há itens: o "nenhum" usa a fonte normal.
  const missed = $(".missed");
  missed.lang = session.missed.size ? "ko" : "";
  missed.textContent = session.missed.size
    ? [...session.missed].join(" ")
    : t("noneMissed");

  show(end);
  renderJourney();
  showRecords();
  $(
    session.canAdvance ? "[data-action='next-level']" : "[data-action='again']",
  ).focus();
}

// ---------- Entradas: cliques e teclado ----------

choices.addEventListener("click", (event) => {
  const button = event.target.closest(".choice");
  if (button) answer(button.dataset.value);
});

typing.addEventListener("submit", (event) => {
  event.preventDefault();
  if (typingInput.value.trim()) answer(typingInput.value, true);
});

document.addEventListener("keydown", (event) => {
  if (game.hidden) return;
  if (event.key === "Escape") quit();
  // Teclas 1–4 escolhem a alternativa correspondente.
  const index = Number(event.key) - 1;
  if (!choices.hidden && index >= 0 && index < choices.children.length) {
    choices.children[index].click();
  }
});

document.addEventListener("click", (event) => {
  const target = event.target.closest("[data-action], [data-level]");
  if (!target) return;
  if (target.dataset.level) start("journey", Number(target.dataset.level));
  const action = target.dataset.action;
  if (action === "quit") quit();
  if (action === "again") start(session.mode, session.levelIndex);
  if (action === "next-level") start("journey", session.levelIndex + 1);
  if (action === "menu") show(menu);
});

// ---------- Janela da jornada: o mapa de níveis ----------

function renderJourney() {
  const sections = [];
  let list;
  LEVELS.forEach((level, i) => {
    // Um título e uma lista a cada troca de grupo.
    if (level.group !== LEVELS[i - 1]?.group) {
      const title = document.createElement("h3");
      title.textContent = t(`stages.${level.group}`);
      // <ol>: a ordem dos níveis importa, então a lista é numerada.
      list = document.createElement("ol");
      list.className = "levels";
      sections.push(title, list);
    }
    const stars = starsOf(i);
    const unlocked = isUnlocked(i);
    const button = document.createElement("button");
    button.type = "button";
    button.className = "btn level";
    button.disabled = !unlocked;
    button.dataset.level = i;
    button.classList.toggle("is-review", Boolean(level.review));
    button.classList.toggle("is-current", i === currentLevel());
    button.ariaLabel = `${t("level")} ${i + 1}: ${levelName(level)}, ${
      unlocked ? `${stars} ${t("starsOf")}` : t("locked")
    }`;
    const number = document.createElement("span");
    number.className = "level-number";
    number.textContent = i + 1;
    const name = level.review ? document.createElement("span") : korean("");
    name.classList.add("level-name");
    name.textContent = level.review ? `📖 ${t("review")}` : levelName(level);
    const starsOut = document.createElement("span");
    starsOut.className = "level-stars";
    starsOut.textContent = unlocked ? starText(stars) : "🔒";
    button.append(number, name, starsOut);
    const item = document.createElement("li");
    item.append(button);
    list.append(item);
  });
  $(".level-map").replaceChildren(...sections);

  const passed = LEVELS.filter((_, i) => starsOf(i) > 0).length;
  const stars = LEVELS.reduce((sum, _, i) => sum + starsOf(i), 0);
  $(".journey-summary").textContent =
    `${t("levelsPassed")}: ${passed} ${t("of")} ${LEVELS.length} · ` +
    `${t("stars")}: ${stars} ${t("of")} ${LEVELS.length * 3}`;

  // O botão "Jornada" do menu aponta para o nível atual.
  const current = currentLevel();
  $(".journey-next").replaceChildren(...levelLabel(current));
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
  renderJourney();
  showRecords();
  validateGroups();
});
