/*
  teclado.exe: aprender a tocar teclado.

  Nesta etapa: o teclado virtual. Ele responde a três formas de tocar,
  todas convertidas para o mesmo par de funções press()/release() com o
  número MIDI da nota (veja o music.js):
  - mouse e dedo (Pointer Events, com vários dedos ao mesmo tempo);
  - arrastar sobre as teclas (glissando);
  - teclado do computador (fileiras A S D F… e W E T Y…).
*/

// Atalho para os textos: t("hit") lê "teclado.hit" do site/i18n/<idioma>.json.
const t = (key, vars) => i18n.t(`teclado.${key}`, vars);

// ---------- Progresso e preferências (localStorage) ----------

/*
  Um objeto só, salvo como JSON. try/catch: em aba anônima ou com o
  armazenamento cheio, o localStorage pode falhar — a página segue
  funcionando, só não lembra das escolhas.
*/
const STORE_KEY = "teclado:progress";
let store = {
  journey: {}, // id do nível → estrelas (0 a 3)
  best: {}, // assuntos do modo livre ("chords+white") → { timed, streak }
  settings: { labels: "both", octave: 4, timbre: "piano", volume: 0.8 },
};

try {
  const saved = JSON.parse(localStorage.getItem(STORE_KEY));
  if (saved)
    store = {
      ...store,
      ...saved,
      settings: { ...store.settings, ...saved.settings },
    };
} catch {
  // Sem armazenamento: as escolhas valem só até fechar a página.
}

function save() {
  try {
    localStorage.setItem(STORE_KEY, JSON.stringify(store));
  } catch {
    // Idem.
  }
}

// ---------- O teclado virtual ----------

const keysEl = document.querySelector(".keys");
const octaveValue = document.querySelector(".octave-value");
const labelsSelect = document.querySelector(".labels-select");
const chordNow = document.querySelector(".chord-now");
const notesNow = document.querySelector(".notes-now");
const timbreSelect = document.querySelector(".timbre-select");
const volumeInput = document.querySelector(".volume");
const pedalButton = document.querySelector(".pedal");

// Oitavas possíveis para o teclado do computador (o Dó de cada uma).
const OCTAVE_MIN = 2;
const OCTAVE_MAX = 5;
// Largura mínima de uma tecla branca, em px, para decidir quantas oitavas cabem.
const MIN_WHITE = 30;

let solfege = [];
let range = { from: 60, to: 84 }; // primeira e última nota visíveis (MIDI)
const keyOf = new Map(); // número MIDI → elemento da tecla
const down = new Map(); // número MIDI → quantas fontes seguram a tecla

/*
  Quantas oitavas cabem na janela: cada oitava tem 7 brancas. Há sempre
  um Dó extra no fim, para o teclado "fechar" na mesma nota que começou.
  O começo é a oitava do teclado do computador, sem passar do Dó7.
*/
function computeRange() {
  const width = keysEl.clientWidth - 12;
  const octaves = Math.max(
    1,
    Math.min(3, Math.floor((width - MIN_WHITE) / (7 * MIN_WHITE))),
  );
  const base = store.settings.octave;
  // O teclado começa na oitava do computador (Dó central = C4) e sobe.
  const start = Math.max(1, Math.min(base, 7 - octaves));
  return { from: Music.midiOf(0, start), to: Music.midiOf(0, start + octaves) };
}

// Letra do teclado do computador de cada nota (só as que ele alcança).
function computerLabels() {
  const labels = new Map();
  const base = Music.midiOf(0, store.settings.octave);
  for (const [code, offset] of Object.entries(Music.COMPUTER_KEYS)) {
    // "KeyA" → "A"; o Semicolon é o Ç do ABNT2 (no teclado americano, ";").
    const label =
      code === "Semicolon"
        ? i18n.lang === "pt-BR"
          ? "Ç"
          : ";"
        : code.slice(3);
    labels.set(base + offset, label);
  }
  return labels;
}

// Monta as teclas de range.from até range.to.
function build() {
  range = computeRange();
  keyOf.clear();
  const pcLabels = computerLabels();
  const keys = [];
  let whites = 0;
  for (let midi = range.from; midi <= range.to; midi++) {
    const { name, letter, black } = Music.noteName(midi, solfege);
    const key = document.createElement("button");
    key.type = "button";
    // tabindex -1: as teclas não entram no Tab (seriam dezenas de paradas).
    key.tabIndex = -1;
    key.className = `key ${black ? "key-black" : "key-white"}`;
    key.dataset.midi = midi;
    key.setAttribute(
      "aria-label",
      `${name} (${letter}${Music.octaveOf(midi)})`,
    );
    if (black) key.style.setProperty("--at", whites);
    else whites++;

    const pc = pcLabels.get(midi);
    if (pc) {
      key.classList.add("is-mapped");
      key.append(span("key-pc", pc));
    }
    key.append(span("key-name", name), span("key-letter", letter));
    if (down.has(midi)) key.classList.add("is-down");
    // Remontar o teclado (outra oitava, outra largura) mantém as marcas da lição.
    for (const cls of marks.get(midi) ?? []) key.classList.add(cls);
    if (fingers.has(midi)) key.dataset.finger = fingers.get(midi);
    keyOf.set(midi, key);
    keys.push(key);
  }
  keysEl.style.setProperty("--whites", whites);
  keysEl.classList.toggle("is-narrow", keysEl.clientWidth / whites < 38);
  keysEl.replaceChildren(...keys);
  keysEl.dataset.labels = store.settings.labels;
  applyLabels();
  octaveValue.value = `${Music.LETTERS[0]}${store.settings.octave}`;
}

function span(className, text) {
  const el = document.createElement("span");
  el.className = className;
  el.textContent = text;
  return el;
}

// Mostra Dó-ré-mi, cifra, os dois ou nada (só esconde os <span>).
function applyLabels() {
  const mode = store.settings.labels;
  for (const el of keysEl.querySelectorAll(".key-name"))
    el.hidden = mode === "letter" || mode === "none";
  for (const el of keysEl.querySelectorAll(".key-letter"))
    el.hidden = mode === "solfege" || mode === "none";
}

/*
  press/release contam quantas "fontes" seguram cada nota: a mesma
  nota pode estar presa pelo dedo E pelo teclado do computador. Ela só
  solta quando a última fonte solta — senão o som cortaria no meio.
*/
function press(midi) {
  const count = down.get(midi) ?? 0;
  down.set(midi, count + 1);
  if (count === 0) {
    Synth.noteOn(midi);
    keyOf.get(midi)?.classList.add("is-down");
    showNow();
    onNote(midi);
  }
}

function release(midi) {
  const count = down.get(midi);
  if (!count) return;
  if (count > 1) return void down.set(midi, count - 1);
  down.delete(midi);
  Synth.noteOff(midi);
  keyOf.get(midi)?.classList.remove("is-down");
  showNow();
}

/*
  Barra de status: as notas presas agora (da mais grave para a mais
  aguda) e, se elas formarem um acorde, o nome dele — a cifra e o nome
  por extenso, com a inversão quando o baixo não é a fundamental.
*/
function showNow() {
  const notes = [...down.keys()].sort((a, b) => a - b);
  notesNow.textContent = notes.length
    ? notes
        .map((midi) => {
          const { name, letter, octave } = Music.noteName(midi, solfege);
          return `${name} (${letter}${octave})`;
        })
        .join(" · ")
    : "\u00a0";
  const chord = Music.identifyChord(notes);
  chordNow.textContent = chord
    ? t("chordNow", {
        symbol: chord.symbol,
        name: t(`chord.${chord.type}`, {
          root: Music.noteName(chord.root, solfege).name,
        }),
        inversion: chord.inversion
          ? t("inversion", { n: chord.inversion })
          : "",
      })
    : "";
}

// ---------- Entrada: mouse e toque ----------

/*
  Pointer Events tratam mouse, caneta e dedo do mesmo jeito; cada dedo
  tem seu pointerId, então um acorde de três dedos são três ponteiros.
  setPointerCapture faz o pointermove continuar chegando mesmo fora do
  elemento; elementFromPoint descobre qual tecla está sob o dedo agora,
  e trocar de tecla no meio do arrasto é o glissando.
*/
const pointers = new Map(); // pointerId → nota que ele segura

function keyAt(x, y) {
  const el = document.elementFromPoint(x, y)?.closest(".key");
  return el && keysEl.contains(el) ? Number(el.dataset.midi) : null;
}

keysEl.addEventListener("pointerdown", (event) => {
  if (event.button !== 0) return;
  const midi = keyAt(event.clientX, event.clientY);
  if (midi === null) return;
  // Sem isto, o botão ganharia foco e o navegador poderia rolar até ele.
  event.preventDefault();
  keysEl.setPointerCapture(event.pointerId);
  pointers.set(event.pointerId, midi);
  press(midi);
});

keysEl.addEventListener("pointermove", (event) => {
  if (!pointers.has(event.pointerId)) return;
  const midi = keyAt(event.clientX, event.clientY);
  const old = pointers.get(event.pointerId);
  if (midi === old) return;
  if (old !== null) release(old);
  pointers.set(event.pointerId, midi);
  if (midi !== null) press(midi);
});

// pointercancel: o sistema tirou o ponteiro (ex.: gesto do navegador).
for (const type of ["pointerup", "pointercancel"]) {
  keysEl.addEventListener(type, (event) => {
    if (!pointers.has(event.pointerId)) return;
    const midi = pointers.get(event.pointerId);
    pointers.delete(event.pointerId);
    if (midi !== null) release(midi);
  });
}

// O menu de contexto (toque longo no tablet) atrapalharia notas longas.
keysEl.addEventListener("contextmenu", (event) => event.preventDefault());

// ---------- Entrada: teclado do computador ----------

/*
  Cada tecla física presa guarda a nota que tocou: se a oitava mudar
  enquanto ela está presa, o keyup ainda solta a nota certa.
*/
const held = new Map(); // event.code → nota

function changeOctave(delta) {
  const octave = Math.max(
    OCTAVE_MIN,
    Math.min(OCTAVE_MAX, store.settings.octave + delta),
  );
  if (octave === store.settings.octave) return;
  store.settings.octave = octave;
  save();
  build();
  slide(delta);
}

/*
  Transição ao trocar de oitava: as teclas novas entram deslizando do
  lado para onde o teclado "andou" (subir = vêm da direita, onde ficam
  os agudos). Tirar a classe, forçar um reflow (ler offsetWidth) e pôr
  de novo reinicia a animação mesmo com cliques seguidos.
*/
function slide(delta) {
  keysEl.classList.remove("is-sliding");
  keysEl.style.setProperty("--slide", delta > 0 ? 1 : -1);
  void keysEl.offsetWidth;
  keysEl.classList.add("is-sliding");
}
keysEl.addEventListener("animationend", (event) => {
  if (event.animationName === "octave-slide") {
    keysEl.classList.remove("is-sliding");
  }
});

document.addEventListener("keydown", (event) => {
  // Atalhos do sistema (Ctrl+R, Alt+Tab…) e campos de texto ficam de fora.
  if (event.ctrlKey || event.metaKey || event.altKey) return;
  if (event.target.closest("input, textarea")) return;
  if (event.code === "Space") {
    // preventDefault: o Espaço rolaria a página ou "clicaria" o botão com foco.
    event.preventDefault();
    if (!event.repeat) setPedal(true);
    return;
  }
  const offset = Music.COMPUTER_KEYS[event.code];
  if (event.code === "KeyZ" || event.code === "KeyX") {
    event.preventDefault();
    if (!event.repeat) changeOctave(event.code === "KeyZ" ? -1 : 1);
    return;
  }
  if (offset === undefined) return;
  // preventDefault: num <select> com foco, a letra não troca a opção.
  event.preventDefault();
  // event.repeat: segurar a tecla gera keydowns repetidos; só o primeiro toca.
  if (event.repeat || held.has(event.code)) return;
  const midi = Music.midiOf(0, store.settings.octave) + offset;
  held.set(event.code, midi);
  press(midi);
});

document.addEventListener("keyup", (event) => {
  if (event.code === "Space") {
    event.preventDefault();
    setPedal(false);
    return;
  }
  if (!held.has(event.code)) return;
  release(held.get(event.code));
  held.delete(event.code);
});

// Trocar de janela/aba com teclas presas: o keyup nunca chegaria.
window.addEventListener("blur", () => {
  setPedal(false);
  for (const midi of held.values()) release(midi);
  held.clear();
});

// ---------- Controles ----------

document
  .querySelector(".octave-down")
  .addEventListener("click", () => changeOctave(-1));
document
  .querySelector(".octave-up")
  .addEventListener("click", () => changeOctave(1));

timbreSelect.addEventListener("change", () => {
  store.settings.timbre = timbreSelect.value;
  Synth.setTimbre(timbreSelect.value);
  save();
});

volumeInput.addEventListener("input", () => {
  store.settings.volume = Number(volumeInput.value);
  Synth.setVolume(store.settings.volume);
  save();
});

/*
  Pedal: o botão alterna (no tablet não dá para "segurar" um botão
  enquanto se toca com a outra mão); o Espaço funciona como um pedal de
  verdade, ligado só enquanto está apertado.
*/
function setPedal(on) {
  pedalButton.setAttribute("aria-pressed", on);
  Synth.setSustain(on);
}

pedalButton.addEventListener("click", () => {
  setPedal(pedalButton.getAttribute("aria-pressed") !== "true");
});

labelsSelect.addEventListener("change", () => {
  store.settings.labels = labelsSelect.value;
  save();
  applyLabels();
});

/*
  ResizeObserver avisa quando a largura do teclado muda (janela
  redimensionada, tablet girado). Só remonta se o número de oitavas que
  cabem mudar, para não recriar as teclas a cada pixel.
*/
new ResizeObserver(() => {
  const next = computeRange();
  if (next.from !== range.from || next.to !== range.to) build();
  else
    keysEl.classList.toggle(
      "is-narrow",
      keysEl.clientWidth / Number(keysEl.style.getPropertyValue("--whites")) <
        38,
    );
}).observe(keysEl);

// Os nomes Dó-ré-mi vêm do idioma da página: só monta depois do i18n.
i18n.ready.then(() => {
  solfege = t("solfege").split(" ");
  labelsSelect.value = store.settings.labels;
  timbreSelect.value = store.settings.timbre;
  volumeInput.value = store.settings.volume;
  Synth.setTimbre(store.settings.timbre);
  Synth.setVolume(store.settings.volume);
  build();
});

/*
  Desbloqueio do som: alguns navegadores (Safari no iPad) só liberam o
  áudio num "gesto completo" (soltar o dedo, clicar). O primeiro
  pointerup/keydown em qualquer lugar da página já deixa o som pronto.
*/
for (const type of ["pointerup", "keydown"]) {
  document.addEventListener(type, () => Synth.unlock(), { once: true });
}

// A aba foi para o fundo: silêncio, para nenhuma nota ficar presa tocando.
document.addEventListener("visibilitychange", () => {
  if (document.hidden) Synth.stopAll();
});

// ---------- Marcas nas teclas (lições) ----------

/*
  As lições pintam teclas: a marcada (is-mark), a acertada (is-hit), a
  errada (is-miss), a resposta certa (is-answer) e a demonstração
  (is-demo). O Map guarda as marcas fora dos elementos porque o teclado
  pode ser remontado a qualquer momento (oitava, largura da janela).
*/
const marks = new Map(); // nota → Set de classes

function mark(midi, cls) {
  if (!marks.has(midi)) marks.set(midi, new Set());
  marks.get(midi).add(cls);
  keyOf.get(midi)?.classList.add(cls);
}

function unmark(midi, cls) {
  marks.get(midi)?.delete(cls);
  keyOf.get(midi)?.classList.remove(cls);
}

function clearMarks() {
  for (const [midi, classes] of marks) {
    keyOf.get(midi)?.classList.remove(...classes);
  }
  marks.clear();
  for (const midi of fingers.keys()) delete keyOf.get(midi)?.dataset.finger;
  fingers.clear();
}

/*
  Dedilhado: o número do dedo (1 = polegar … 5 = mindinho) aparece sobre
  a tecla, via data-finger + content: attr() no CSS.
*/
const fingers = new Map(); // nota → dedo

function setFinger(midi, finger) {
  fingers.set(midi, finger);
  const key = keyOf.get(midi);
  if (key) key.dataset.finger = finger;
}

// ---------- Jornada ----------

const { LEVELS } = Lessons;
const $ = (selector) => document.querySelector(selector);
const screens = {
  menu: $(".screen-menu"),
  intro: $(".screen-intro"),
  game: $(".screen-game"),
  end: $(".screen-end"),
};
let screen = "menu";

/*
  Troca de tela. Durante as perguntas, o teclado esconde os nomes das
  notas (.is-quiz): senão bastaria ler a tecla. O <html> ganha
  .is-playing, como no kana.exe.
*/
function show(name) {
  screen = name;
  for (const [key, el] of Object.entries(screens)) el.hidden = key !== name;
  keysEl.classList.toggle("is-quiz", name === "game");
  document.documentElement.classList.toggle("is-playing", name === "game");
  // inert: sem cola — a tabela de acordes não responde durante as perguntas.
  $(".chord-table").inert = name === "game";
  if (name !== "game") clearMarks();
}

const starsOf = (index) => store.journey[LEVELS[index].id] ?? 0;
// Um nível abre quando o anterior tem pelo menos 1 estrela.
const isUnlocked = (index) => index === 0 || starsOf(index - 1) > 0;
const starText = (stars) => "★".repeat(stars) + "☆".repeat(3 - stars);
const levelName = (level) =>
  level.review ? t("review") : t(`levels.${level.id}`);

// O primeiro nível ainda sem estrela (ou o último, se todos têm).
function currentLevel() {
  const index = LEVELS.findIndex((_, i) => !starsOf(i));
  return index === -1 ? LEVELS.length - 1 : index;
}

let session = null;

// Abre a lição do nível: dica e demonstração, antes das perguntas.
function openLevel(index) {
  const level = LEVELS[index];
  session = { index, level };
  $(".intro-title").textContent =
    `${t("level")} ${index + 1} · ${levelName(level)}`;
  $(".tip").innerHTML = t(`tips.${level.id}`);
  // Níveis de pauta: a clave já aparece na lição, antes da demonstração.
  const introStaff = $(".intro-staff");
  const staff = level.staff ?? level.staffChords;
  introStaff.hidden = !staff;
  if (staff) {
    const clef = Object.keys(staff)[0];
    introStaff.replaceChildren(
      Staff.render({ clef, label: t(`clefs.${clef}`) }),
    );
  }
  show("intro");
  /*
    O nível pode ter sido aberto lá embaixo, no mapa da jornada: rola até
    a janela do jogo. block "nearest" não mexe se ela já está visível.
  */
  $(".win-game").scrollIntoView({ block: "nearest", behavior: "smooth" });
}

/*
  Demonstração: as notas do nível acendem e tocam, uma a uma, dentro do
  trecho visível. setTimeout em sequência; "demoId" cancela uma
  demonstração antiga se o botão for apertado de novo.
*/
let demoId = 0;
function demo() {
  const { level } = session;
  const id = ++demoId;
  const base = Math.max(range.from, Music.midiOf(0, store.settings.octave));
  let notes;
  if (level.kinds.includes("scale")) return demoScale(id);
  if (level.songs) return demoSong(id);
  if (level.staffChords) return demoStaffChords(id);
  if (level.kinds.includes("chord")) return demoChords(id);
  if (level.staff) return demoStaff(id);
  if (level.group === "ear") return demoEar(id);
  if (level.kinds.includes("octave")) notes = [base, base + 12];
  else if (level.kinds.includes("step"))
    notes = [0, 1, 2, 3, 4, 5].map((n) => base + 4 + n);
  else notes = level.pool.map((pc) => base + pc);
  notes = notes.filter((midi) => midi <= range.to);
  notes.forEach((midi, i) => {
    setTimeout(() => {
      if (id !== demoId || screen !== "intro") return;
      mark(midi, "is-demo");
      Synth.noteOn(midi);
      setTimeout(() => {
        unmark(midi, "is-demo");
        Synth.noteOff(midi);
      }, 380);
    }, i * 480);
  });
}

// Escala: mostra os dedos e toca subindo, cada tecla acendendo na vez.
function demoScale(id) {
  clearMarks();
  const q = Lessons.makeQuestion(session.level, range, Math.random, null, 0);
  const base = Lessons.scaleBase(q, range);
  q.offsets.forEach((offset, i) => setFinger(base + offset, q.fingers[i]));
  q.offsets.forEach((offset, i) => {
    const midi = base + offset;
    setTimeout(() => {
      if (id !== demoId || screen !== "intro") return;
      mark(midi, "is-demo");
      Synth.noteOn(midi);
      setTimeout(() => {
        unmark(midi, "is-demo");
        Synth.noteOff(midi);
      }, 330);
    }, i * 400);
  });
}

/*
  Música: as duas primeiras frases, no ritmo, com as teclas acendendo —
  primeiro ouvir como a melodia soa, depois tocar.
*/
function demoSong(id) {
  const first = Lessons.makeQuestion(
    session.level,
    range,
    Math.random,
    null,
    0,
  );
  const second = Lessons.makeQuestion(
    session.level,
    range,
    Math.random,
    null,
    1,
  );
  const layout = Lessons.songLayout(first, range);
  const one = songEvents(first, layout);
  const end = one.at(-1).time + one.at(-1).ms;
  const two = songEvents(second, Lessons.songLayout(second, range)).map(
    (e) => ({
      ...e,
      time: e.time + end,
    }),
  );
  for (const { time, midis, ms, chord } of [...one, ...two]) {
    setTimeout(() => {
      if (id !== demoId || screen !== "intro") return;
      for (const midi of midis) {
        mark(midi, "is-demo");
        Synth.noteOn(midi, chord ? 0.45 : 0.8);
      }
      setTimeout(() => {
        for (const midi of midis) {
          unmark(midi, "is-demo");
          Synth.noteOff(midi);
        }
      }, ms * 0.9);
    }, time);
  }
}

/*
  Os sons de uma frase, no tempo: cada nota dura os seus tempos; um
  acorde começa junto com a nota seguinte e soa até o próximo acorde
  (ou o fim da frase) — é o acompanhamento da mão esquerda.
*/
function songEvents(q, { base, chordRange }) {
  const events = [];
  let time = 0;
  q.offsets.forEach((offset, i) => {
    const chord = q.chords?.[i];
    if (chord) {
      let beats = 0;
      for (let k = i + 1; k < q.offsets.length && !q.chords[k]; k++) {
        beats += q.beats[k];
      }
      const midis = Lessons.chordVoicing(chord, chordRange);
      events.push({ time, midis, ms: beats * BEAT, chord: true });
    } else {
      const ms = q.beats[i] * BEAT;
      events.push({ time, midis: [visibleKey(base + offset)], ms });
      time += ms;
    }
  });
  return events;
}

// Duração de um tempo (ms): 100 batidas por minuto.
const BEAT = 600;

// Acordes: os primeiros do nível, um de cada vez, tocados juntos e acesos.
function demoChords(id) {
  session.level.chords.slice(0, 4).forEach((symbol, i) => {
    setTimeout(() => {
      if (id !== demoId || screen !== "intro") return;
      const chord = { kind: "chord", ...Music.parseChord(symbol) };
      strum(Lessons.chordVoicing(chord, range), "is-demo", 800);
      $(".intro-title").textContent = `${levelTitle()} · ${symbol}`;
    }, i * 1100);
  });
}

/*
  Acordes na pauta: os primeiros do nível, um de cada vez, desenhados
  com a cifra embaixo e tocados juntos — a pilha de notas, o nome e o
  som aparecem ao mesmo tempo.
*/
function demoStaffChords(id) {
  const [clef, chords] = Object.entries(session.level.staffChords)[0];
  chords.slice(0, 4).forEach((midis, i) => {
    setTimeout(() => {
      if (id !== demoId || screen !== "intro") return;
      const caption = document.createElement("p");
      caption.textContent = Music.identifyChord(midis).symbol;
      $(".intro-staff").replaceChildren(
        Staff.render({ midis, clef, label: caption.textContent }),
        caption,
      );
      strum(midis.map(visibleKey), "is-demo", 900);
    }, i * 1300);
  });
}

/*
  Pauta: cada nota da primeira clave do nível aparece desenhada, com o
  nome embaixo, enquanto a tecla dela acende e toca — ligar o desenho à
  tecla é toda a leitura.
*/
function demoStaff(id) {
  const [clef, notes] = Object.entries(session.level.staff)[0];
  notes.forEach((midi, i) => {
    setTimeout(() => {
      if (id !== demoId || screen !== "intro") return;
      const { name, letter } = Music.noteName(midi, solfege);
      const caption = document.createElement("p");
      caption.textContent = `${name} · ${letter}${Music.octaveOf(midi)}`;
      $(".intro-staff").replaceChildren(
        Staff.render({ midi, clef, label: caption.textContent }),
        caption,
      );
      const key = visibleKey(midi);
      mark(key, "is-demo");
      Synth.noteOn(key);
      setTimeout(() => {
        unmark(key, "is-demo");
        Synth.noteOff(key);
      }, 600);
    }, i * 900);
  });
}

/*
  Ouvido: toca um exemplo do nível e, quando ele termina, mostra a
  resposta no título — ouvir primeiro, saber depois.
*/
function demoEar(id) {
  const q = Lessons.makeQuestion(session.level, range);
  const ms = listen(q);
  setTimeout(() => {
    if (id !== demoId || screen !== "intro") return;
    const answer =
      q.kind === "echo" ? pcName(q.pc).name : t(`ear.choices.${q.answer}`);
    $(".intro-title").textContent = `${levelTitle()} · ${answer}`;
    for (const midi of q.notes) mark(visibleKey(midi), "is-demo");
    setTimeout(() => clearMarks(), 1200);
  }, ms);
}

/*
  Toca as notas de uma pergunta de ouvido SEM acender teclas (acender
  entregaria a resposta). Uma depois da outra (melódico) ou juntas
  (harmônico, no acorde). "listenId" cancela uma escuta antiga quando
  vem outra. Devolve quanto tempo (ms) a escuta leva.
*/
let listenId = 0;
function listen(q) {
  const id = ++listenId;
  if (q.beats) return listenSong(q, id);
  const step = q.together ? 0 : 650;
  q.notes.forEach((midi, i) => {
    setTimeout(() => {
      if (id !== listenId) return;
      Synth.noteOn(midi, 0.7);
      setTimeout(() => Synth.noteOff(midi), q.together ? 1200 : 550);
    }, i * step);
  });
  return q.together ? 1200 : q.notes.length * step;
}

// Uma frase de música, no ritmo (a tecla da vez não acende: só o som).
function listenSong(q, id) {
  const events = songEvents(q, session);
  for (const { time, midis, ms, chord } of events) {
    setTimeout(() => {
      if (id !== listenId) return;
      for (const midi of midis) Synth.noteOn(midi, chord ? 0.45 : 0.7);
      setTimeout(() => {
        for (const midi of midis) Synth.noteOff(midi);
      }, ms * 0.9);
    }, time);
  }
  const last = events.at(-1);
  return last.time + last.ms;
}

/*
  Toca várias notas juntas por um tempo, com as teclas acesas. Um
  pequeno atraso entre elas (20 ms) imita o dedo que não cai exatamente
  junto — o acorde soa mais natural, como um "rasgueado" bem curto.
*/
function strum(notes, cls, ms) {
  notes.forEach((midi, i) => {
    setTimeout(() => {
      mark(midi, cls);
      if (!down.has(midi)) Synth.noteOn(midi, 0.6);
    }, i * 20);
    setTimeout(() => {
      unmark(midi, cls);
      if (!down.has(midi)) Synth.noteOff(midi);
    }, ms);
  });
}

const levelTitle = () =>
  `${t("level")} ${session.index + 1} · ${levelName(session.level)}`;

function begin(mode = "journey", groups = []) {
  const { index, level } = session ?? {};
  session = {
    mode,
    groups,
    index,
    level,
    asked: 0,
    hits: 0,
    total: 0, // notas julgadas (numa escala, cada nota conta)
    score: 0,
    streak: 0,
    maxStreak: 0,
    missed: new Set(),
    question: null,
    locked: false,
    misses: 0, // erros já cobrados (Contra o tempo: cada um custa 3 s)
    endsAt: performance.now() + TIMED_MS,
  };
  $(".game-level").textContent =
    mode === "journey"
      ? `${t("level")} ${index + 1} · ${levelName(level)}`
      : `${t(mode)} · ${groups.map((g) => t(`groups.${g}`)).join(", ")}`;
  $(".hud-mode-label").textContent = t(
    { journey: "question", timed: "time", endless: "streak" }[mode],
  );
  $(".timebar").hidden = mode !== "timed";
  show("game");
  ask();
  if (mode === "timed") requestAnimationFrame(tick);
}

// ---------- Modos livres ----------

const TIMED_MS = 60_000;
const PENALTY_MS = 3_000;

/*
  Os assuntos do modo livre: os de pergunta curta (escalas e músicas
  são longas demais para o relógio). Cada um só entra depois que o
  primeiro nível dele é liberado na jornada.
*/
const FREE_GROUPS = ["white", "black", "chords", "staff", "staffChords", "ear"];
const groupUnlocked = (group) =>
  isUnlocked(LEVELS.findIndex((level) => level.group === group));

// Cada combinação de assuntos tem seus próprios recordes.
const recordKey = (groups) => [...groups].sort().join("+");

function renderFree() {
  const box = $(".free-groups");
  const checked = new Set(
    [...box.querySelectorAll("input:checked")].map((input) => input.value),
  );
  const first = !box.children.length;
  box.replaceChildren(
    ...FREE_GROUPS.map((group) => {
      const label = document.createElement("label");
      const input = document.createElement("input");
      input.type = "checkbox";
      input.name = "groups";
      input.value = group;
      input.disabled = !groupUnlocked(group);
      // Na primeira vez, já vem marcado o primeiro assunto.
      input.checked =
        !input.disabled && (first ? group === "white" : checked.has(group));
      label.append(
        input,
        ` ${t(`groups.${group}`)}${input.disabled ? " 🔒" : ""}`,
      );
      return label;
    }),
  );
  showRecords();
}

const freeGroups = () =>
  [...$(".free-groups").querySelectorAll("input:checked")].map(
    (input) => input.value,
  );

// Sem recorde ainda: um "—" apagado em vez de um 0.
function showRecords() {
  const best = store.best[recordKey(freeGroups())] ?? {};
  for (const name of ["timed", "streak"]) {
    const cell = $(`[data-best='${name}']`);
    cell.textContent = best[name] ?? "—";
    cell.classList.toggle("is-empty", best[name] === undefined);
  }
  const none = !freeGroups().length;
  for (const button of $(".free").querySelectorAll(".mode")) {
    button.disabled = none;
  }
}

$(".free").addEventListener("change", showRecords);
$(".free").addEventListener("submit", (event) => {
  // preventDefault: o formulário não recarrega a página.
  event.preventDefault();
  const groups = freeGroups();
  if (groups.length) begin(event.submitter.value, groups);
});

// Um nível liberado ao acaso, entre os dos assuntos marcados.
function freeLevel() {
  const options = LEVELS.filter(
    (level, i) => session.groups.includes(level.group) && isUnlocked(i),
  );
  return options[Math.floor(Math.random() * options.length)];
}

/*
  O relógio usa requestAnimationFrame (roda a cada quadro de tela) e
  compara com performance.now(): a conta é pela hora real, então o
  tempo não "atrasa" se o navegador pular quadros.
*/
function tick(now) {
  if (screen !== "game" || session.mode !== "timed") return;
  const left = Math.max(0, session.endsAt - now);
  $(".progress").value = Math.ceil(left / 1000);
  $(".timebar-fill").style.transform = `scaleX(${left / TIMED_MS})`;
  if (left === 0) finish();
  else requestAnimationFrame(tick);
}

// Nome de uma nota pela classe de altura (0 a 11), com ♯ ou ♭.
const pcName = (pc, flat) =>
  Music.noteName(Music.midiOf(pc, 4), solfege, { flat });

function ask() {
  clearMarks();
  if (session.mode !== "journey") session.level = freeLevel();
  const q = Lessons.makeQuestion(
    session.level,
    range,
    Math.random,
    session.question,
    session.asked,
  );
  session.question = q;
  session.locked = false;
  const { name, letter } = pcName(q.pc, q.flat);
  let note = `${name} <small>${letter}</small>`;
  let text = t("find");
  if (q.kind === "octave") {
    text = t(q.direction > 0 ? "octaveUp" : "octaveDown");
  } else if (q.kind === "step") {
    note = q.direction > 0 ? t("stepUpShort") : t("stepDownShort");
    text = t(q.direction > 0 ? "stepUp" : "stepDown");
  }
  if (q.mark !== undefined) mark(q.mark, "is-mark");
  $(".prompt-note").innerHTML = note;
  $(".prompt-text").textContent = text;
  // Título de música é comprido: letra menor que a de uma nota solta.
  $(".prompt-note").classList.toggle("is-title", q.kind === "song");
  if (q.kind === "scale" || q.kind === "song") askScale(q);
  if (q.kind === "chord") askChord(q);
  if (q.choices || q.kind === "echo") askEar(q);
  if (q.kind === "staff") {
    $(".prompt-note").replaceChildren(
      Staff.render({ ...q, label: t(`clefs.${q.clef}`) }),
    );
    $(".prompt-text").textContent = t("staffAsk");
  }
  $(".feedback").textContent = "";
  $(".feedback").className = "feedback";
  updateHud();
}

// Combo: a cada 5 acertos seguidos, os pontos valem mais (até ×5).
const combo = () => 1 + Math.min(4, Math.floor(session.streak / 5));

function updateHud() {
  $(".score").value = session.score;
  $(".combo").value = `×${combo()}`;
  if (session.mode === "journey") {
    $(".progress").value = `${session.asked + 1}/${session.level.size}`;
  } else if (session.mode === "endless") {
    $(".progress").value = session.streak;
  }
}

/*
  Toda nota tocada passa por aqui (press() chama onNote). Fora das
  perguntas, ou já respondida a pergunta, a nota só soa: o teclado
  nunca fica "mudo".
*/
function onNote(midi) {
  if (screen === "intro") demoId++; // tocar interrompe a demonstração
  if (screen !== "game" || session.locked) return;
  // Pergunta de botões: o teclado fica livre para experimentar as notas.
  if (session.question.choices) return;
  if (["scale", "song"].includes(session.question.kind))
    return onScaleNote(midi);
  if (session.question.kind === "chord") return onChordNote(midi);
  session.locked = true;
  session.total++;
  const q = session.question;
  const feedback = $(".feedback");
  if (Lessons.judge(q, midi)) {
    session.hits++;
    session.streak++;
    session.maxStreak = Math.max(session.maxStreak, session.streak);
    session.score += 10 * combo();
    mark(midi, "is-hit");
    // Na pauta, o acerto diz o nome: ler e ouvir juntos fixam a nota.
    feedback.textContent =
      q.kind === "staff"
        ? `${t("hit")} ${pcName(q.pc, q.flat).name}`
        : t("hit");
    feedback.classList.add("is-hit");
  } else {
    session.streak = 0;
    mark(midi, "is-miss");
    const answer = visibleAnswer(q, midi);
    mark(answer, "is-answer");
    const { name } = Music.noteName(answer, solfege, { flat: q.flat });
    feedback.textContent = t("miss", { name });
    feedback.classList.add("is-miss");
    session.missed.add(
      ["find", "staff", "echo"].includes(q.kind)
        ? pcName(q.pc, q.flat).name
        : name,
    );
  }
  updateHud();
  // Depois de errar, mais tempo para ver onde estava a resposta.
  setTimeout(next, Lessons.judge(q, midi) ? 600 : 1500);
}

/*
  Escala: o pedido vira a lista das notas, cada uma com o seu dedo, e o
  aluno toca uma por uma. "step" é a posição atual; errar não avança —
  a tecla certa pisca e é preciso tocá-la para seguir (a nota conta
  como erro). Nas rodadas guiadas, a próxima tecla brilha.
*/
function askScale(q) {
  session.step = 0;
  session.stepMissed = false;
  // Música com acordes: a melodia em cima e os acordes embaixo (songLayout).
  Object.assign(session, Lessons.songLayout(q, range));
  q.fingers?.forEach((finger, i) =>
    setFinger(visibleKey(session.base + q.offsets[i]), finger),
  );
  session.chosen = new Set();
  const list = q.offsets.map((offset, i) => {
    // Passo de acorde: a cifra, destacada (é a mão esquerda).
    if (q.chords?.[i]) return span("seq-note seq-chord", q.chords[i].symbol);
    const item = span("seq-note", pcName(q.pc + offset, q.flat).name);
    if (q.fingers) {
      const finger = document.createElement("sup");
      finger.textContent = q.fingers[i];
      item.append(finger);
    }
    return item;
  });
  const parts = [span("seq", "")];
  parts[0].append(...list);
  if (q.kind === "song") {
    // Música: título, a frase da vez e o botão de ouvir a frase (R).
    $(".prompt-note").replaceChildren(
      t(`songs.${q.song}`),
      " ",
      span("phrase-number", t("phrase", { n: q.phrase + 1, total: q.phrases })),
    );
    parts.push(replayButton(t("songListen")));
    /*
      Teclado curto: acorde e melodia dividem teclas. Uma tecla presa
      não toca de novo (nem no piano de verdade), então é preciso soltar
      o acorde antes de seguir — ou mostrar mais oitavas.
    */
    if (session.shared) parts.push(span("shared-hint", t("sharedHands")));
  } else {
    const arrow = q.direction > 0 ? "↑" : "↓";
    $(".prompt-note").textContent = `${t(`scales.${q.scale}`)} ${arrow}`;
  }
  $(".prompt-text").replaceChildren(...parts);
  showStep();
}

// Botão "ouvir de novo", com o atalho R.
function replayButton(label) {
  const button = document.createElement("button");
  button.type = "button";
  button.className = "btn";
  button.dataset.action = "replay";
  const kbd = document.createElement("kbd");
  kbd.textContent = "R";
  button.append(`${label} `, kbd);
  return button;
}

// Destaca a nota da vez na lista e, se a rodada é guiada, no teclado.
function showStep() {
  const q = session.question;
  $(".prompt-text")
    .querySelectorAll(".seq-note")
    .forEach((item, i) => {
      item.classList.toggle("is-done", i < session.step);
      item.classList.toggle("is-current", i === session.step);
    });
  if (q.guided && session.step < q.offsets.length) {
    for (const midi of stepKeys(q)) mark(midi, "is-next");
  }
}

// As teclas do passo atual: uma nota, ou as do acorde (no grave do teclado).
function stepKeys(q) {
  const chord = q.chords?.[session.step];
  if (chord) return Lessons.chordVoicing(chord, session.chordRange);
  return [visibleKey(session.base + q.offsets[session.step])];
}

// Pisca uma classe numa tecla por um instante.
function flash(midi, cls, ms) {
  mark(midi, cls);
  setTimeout(() => unmark(midi, cls), ms);
}

function onScaleNote(midi) {
  const q = session.question;
  if (q.chords?.[session.step]) return onSongChord(midi);
  const target = visibleKey(session.base + q.offsets[session.step]);
  const feedback = $(".feedback");
  feedback.className = "feedback";
  if (Lessons.judgeStep(q, session.step, midi)) {
    flash(midi, "is-hit", 250);
    stepDone(q);
  } else {
    if (!session.stepMissed) {
      session.stepMissed = true;
      session.streak = 0;
      session.missed.add(pcName(target, q.flat).name);
    }
    flash(midi, "is-miss", 400);
    mark(target, "is-answer");
    const name = pcName(target, q.flat).name;
    feedback.textContent = q.fingers
      ? t("scaleMiss", { name, finger: q.fingers[session.step] })
      : t("songMiss", { name });
    feedback.classList.add("is-miss");
  }
  updateHud();
}

/*
  Passo certo (nota ou acorde): ponto só se acertou de primeira, apaga
  os destaques do passo e avança; no fim da sequência, a frase (ou
  escala) está completa.
*/
function stepDone(q) {
  if (!session.stepMissed) {
    session.hits++;
    session.streak++;
    session.maxStreak = Math.max(session.maxStreak, session.streak);
    session.score += 10 * combo();
  }
  session.total++;
  for (const key of stepKeys(q)) {
    unmark(key, "is-next");
    unmark(key, "is-answer");
  }
  session.step++;
  session.stepMissed = false;
  const feedback = $(".feedback");
  feedback.textContent = "";
  if (session.step === q.offsets.length) {
    session.locked = true;
    feedback.textContent = t(q.kind === "song" ? "phraseDone" : "scaleDone");
    feedback.classList.add("is-hit");
    setTimeout(next, 900);
  }
  showStep();
  updateHud();
}

/*
  Passo de acorde numa música: como nas perguntas de acorde, as notas
  se acumulam (juntas ou uma a uma) até formar o acorde, em qualquer
  inversão. Uma nota de fora conta o erro e mostra o acorde certo.
*/
function onSongChord(midi) {
  const q = session.question;
  const chord = q.chords[session.step];
  const feedback = $(".feedback");
  feedback.className = "feedback";
  session.chosen.add(midi);
  mark(midi, "is-chosen");
  const verdict = Lessons.judgeChord(chord, [...session.chosen]);
  if (verdict === "partial") {
    feedback.textContent = t("chordPartial", {
      n: new Set([...session.chosen].map(Music.pitchClass)).size,
      total: chord.pcs.length,
    });
    return;
  }
  for (const note of session.chosen) unmark(note, "is-chosen");
  const notes = [...session.chosen];
  session.chosen.clear();
  if (verdict === "hit") {
    for (const note of notes) flash(note, "is-hit", 300);
    stepDone(q);
    return;
  }
  if (!session.stepMissed) {
    session.stepMissed = true;
    session.streak = 0;
    session.missed.add(chord.symbol);
  }
  flash(midi, "is-miss", 500);
  for (const key of stepKeys(q)) mark(key, "is-answer");
  feedback.textContent = t("chordMiss", {
    name: pcName(midi, chord.flat).name,
  });
  feedback.classList.add("is-miss");
  updateHud();
}

/*
  Acorde: as notas tocadas se acumulam (e ficam marcadas) até formar o
  acorde — juntas com vários dedos, ou uma de cada vez com o mouse.
  Uma nota de fora zera a tentativa e mostra o acorde certo.
*/
function askChord(q) {
  session.chosen = new Set();
  session.stepMissed = false;
  // Acorde na pauta: só o desenho; a cifra aparece depois do acerto.
  if (q.midis) {
    $(".prompt-note").replaceChildren(
      Staff.render({ ...q, label: t(`clefs.${q.clef}`) }),
    );
    $(".prompt-text").textContent = t("staffChordAsk", { n: q.pcs.length });
    return;
  }
  const root = Music.noteName(q.root, solfege, { flat: q.flat }).name;
  $(".prompt-note").textContent = q.symbol;
  let text = t(`chord.${q.type}`, { root });
  if (q.bass !== null) {
    const bass = Music.noteName(q.bass, solfege, { flat: q.flat }).name;
    text += ` — ${t("chordBassAsk", { bass })}`;
  }
  $(".prompt-text").textContent =
    `${text}. ${t("chordAsk", { n: q.pcs.length })}`;
}

function onChordNote(midi) {
  const q = session.question;
  const feedback = $(".feedback");
  feedback.className = "feedback";
  session.chosen.add(midi);
  mark(midi, "is-chosen");
  const verdict = Lessons.judgeChord(q, [...session.chosen]);
  if (verdict === "partial") {
    feedback.textContent = t("chordPartial", {
      n: new Set([...session.chosen].map(Music.pitchClass)).size,
      total: q.pcs.length,
    });
    return;
  }
  const notes = [...session.chosen].sort((a, b) => a - b);
  for (const note of notes) unmark(note, "is-chosen");
  session.chosen.clear();
  if (verdict === "hit") {
    if (!session.stepMissed) {
      session.hits++;
      session.streak++;
      session.maxStreak = Math.max(session.maxStreak, session.streak);
      session.score += 10 * combo();
    }
    session.total++;
    session.locked = true;
    for (const note of answerKeys()) unmark(note, "is-answer");
    // O acorde completo soa de novo junto: o ouvido aprende o som dele.
    strum(notes, "is-hit", 900);
    feedback.textContent = t("chordHit", { symbol: q.symbol });
    feedback.classList.add("is-hit");
    setTimeout(next, 1200);
  } else {
    if (!session.stepMissed) {
      session.stepMissed = true;
      session.streak = 0;
      session.missed.add(q.symbol);
    }
    flash(midi, "is-miss", 500);
    for (const note of Lessons.chordVoicing(q, range)) mark(note, "is-answer");
    const name = pcName(
      Music.pitchClass(verdict === "bass" ? notes[0] : midi),
      q.flat,
    ).name;
    feedback.textContent = t(verdict === "bass" ? "chordBass" : "chordMiss", {
      name,
    });
    feedback.classList.add("is-miss");
  }
  updateHud();
}

// As teclas que mostram a resposta (is-answer), para limpá-las no acerto.
const answerKeys = () =>
  [...marks]
    .filter(([, classes]) => classes.has("is-answer"))
    .map(([midi]) => midi);

/*
  Ouvido: o pedido é um fone, a pergunta e, nas de botão, as opções
  (com atalhos 1, 2, 3… no teclado do computador). R = ouvir de novo.
  No "echo", a tecla do Dó de referência fica marcada em azul.
*/
function askEar(q) {
  $(".prompt-note").textContent = "🎧";
  const question = document.createElement("p");
  question.textContent = t(`ear.ask.${q.kind}`);
  const parts = [question];
  if (q.choices) {
    const choices = document.createElement("p");
    choices.className = "choices";
    q.choices.forEach((choice, i) => {
      const button = document.createElement("button");
      button.type = "button";
      button.className = "btn choice";
      button.dataset.action = "choice";
      button.dataset.choice = choice;
      const kbd = document.createElement("kbd");
      kbd.textContent = i + 1;
      button.append(`${t(`ear.choices.${choice}`)} `, kbd);
      choices.append(button);
    });
    parts.push(choices);
  } else {
    mark(visibleKey(q.ref), "is-mark");
  }
  parts.push(replayButton(t("ear.replay")));
  $(".prompt-text").replaceChildren(...parts);
  // Uma pausa curta antes de tocar: dá tempo de ler a pergunta.
  setTimeout(() => {
    if (session.question === q) listen(q);
  }, 400);
}

// Resposta por botão: o certo fica verde, o escolhido errado, vermelho.
function onChoice(choice) {
  const q = session.question;
  if (screen !== "game" || session.locked || !q.choices) return;
  session.locked = true;
  session.total++;
  const right = Lessons.judgeChoice(q, choice);
  const feedback = $(".feedback");
  for (const button of document.querySelectorAll(".choice")) {
    button.classList.toggle("is-answer", button.dataset.choice === q.answer);
    button.classList.toggle(
      "is-wrong",
      !right && button.dataset.choice === choice,
    );
  }
  // Mostra no teclado onde estavam as notas ouvidas.
  for (const midi of q.notes) mark(visibleKey(midi), "is-answer");
  const answer = t(`ear.choices.${q.answer}`);
  if (right) {
    session.hits++;
    session.streak++;
    session.maxStreak = Math.max(session.maxStreak, session.streak);
    session.score += 10 * combo();
    feedback.textContent = t("hit");
    feedback.classList.add("is-hit");
  } else {
    session.streak = 0;
    feedback.textContent = t("ear.miss", { answer });
    feedback.classList.add("is-miss");
    session.missed.add(answer);
  }
  updateHud();
  setTimeout(next, right ? 900 : 1800);
}

// A resposta certa mais perto da nota tocada, trazida para o trecho visível.
function visibleAnswer(q, played) {
  return visibleKey(Lessons.answerKey(q, played));
}

// A mesma nota, oitava a oitava, até cair no trecho visível do teclado.
function visibleKey(midi) {
  while (midi < range.from) midi += 12;
  while (midi > range.to) midi -= 12;
  return midi;
}

function next() {
  if (screen !== "game") return;
  session.asked++;
  const misses = session.total - session.hits;
  if (session.mode === "timed" && misses > session.misses) {
    session.endsAt -= PENALTY_MS * (misses - session.misses);
  }
  session.misses = misses;
  if (session.mode === "endless" && misses) finish();
  else if (session.mode === "journey" && session.asked >= session.level.size)
    finish();
  else ask();
}

function finish() {
  if (session.mode !== "journey") return finishFree();
  const { index, hits, total, level } = session;
  const stars = Lessons.rate(hits, total);
  const wasLocked = index + 1 < LEVELS.length && !isUnlocked(index + 1);
  // Guarda só a melhor nota: jogar de novo nunca piora o progresso.
  store.journey[level.id] = Math.max(starsOf(index), stars);
  save();

  let note = "";
  if (stars && index + 1 === LEVELS.length) note = t("journeyDone");
  else if (stars && wasLocked) note = t("unlocked");
  $(".end-title").textContent = stars ? t("levelDone") : t("levelFail");
  $(".end-stars").hidden = false;
  $(".end-stars").textContent = starText(stars);
  $(".end-stars").ariaLabel = `${stars} ${t("starsOf")}`;
  $(".end-note").textContent = note;
  $(".end-note").hidden = !note;
  $("[data-action='next-level']").hidden = !(
    stars && index + 1 < LEVELS.length
  );
  $("[data-result='score']").textContent = session.score;
  $("[data-result='hits']").textContent = `${hits} / ${total}`;
  $("[data-result='streak']").textContent = session.maxStreak;
  $(".missed").textContent = session.missed.size
    ? [...session.missed].join(" · ")
    : t("noneMissed");
  show("end");
  renderJourney();
}

/*
  Fim de um modo livre: sem estrelas — vale o recorde. Contra o tempo
  guarda os pontos; Sem fim, a maior sequência.
*/
function finishFree() {
  const { mode, groups, hits, total } = session;
  const key = recordKey(groups);
  const best = store.best[key] ?? {};
  const value = mode === "timed" ? session.score : session.maxStreak;
  const field = mode === "timed" ? "timed" : "streak";
  const record = value > 0 && value > (best[field] ?? 0);
  if (record) {
    store.best[key] = { ...best, [field]: value };
    save();
  }
  $(".end-title").textContent = t(mode === "timed" ? "timeUp" : "streakOver");
  $(".end-stars").hidden = true;
  $(".end-note").textContent = t("newRecord");
  $(".end-note").hidden = !record;
  $("[data-action='next-level']").hidden = true;
  $("[data-result='score']").textContent = session.score;
  $("[data-result='hits']").textContent = `${hits} / ${total}`;
  $("[data-result='streak']").textContent = session.maxStreak;
  $(".missed").textContent = session.missed.size
    ? [...session.missed].join(" · ")
    : t("noneMissed");
  show("end");
  showRecords();
}

// ---------- Mapa da jornada ----------

function renderJourney() {
  const sections = [];
  let list;
  LEVELS.forEach((level, i) => {
    // Um título e uma lista numerada a cada grupo.
    if (level.group !== LEVELS[i - 1]?.group) {
      const section = document.createElement("section");
      const title = document.createElement("h3");
      title.textContent = t(`groups.${level.group}`);
      list = document.createElement("ol");
      list.className = "levels";
      section.append(title, list);
      sections.push(section);
    }
    const stars = starsOf(i);
    const unlocked = isUnlocked(i);
    const button = document.createElement("button");
    button.type = "button";
    button.className = "btn level";
    button.disabled = !unlocked;
    button.dataset.level = i;
    button.classList.toggle("is-review", level.review);
    button.classList.toggle("is-current", i === currentLevel());
    button.ariaLabel = `${t("level")} ${i + 1}: ${levelName(level)}, ${
      unlocked ? `${stars} ${t("starsOf")}` : t("locked")
    }`;
    button.append(
      span("level-number", i + 1),
      span("level-name", (level.review ? "📖 " : "") + levelName(level)),
      span("level-stars", unlocked ? starText(stars) : "🔒"),
    );
    const item = document.createElement("li");
    item.append(button);
    list.append(item);
  });
  $(".level-map").replaceChildren(...sections);

  const passed = LEVELS.filter((_, i) => starsOf(i) > 0).length;
  const total = LEVELS.reduce((sum, _, i) => sum + starsOf(i), 0);
  $(".journey-summary").textContent =
    `${t("levelsPassed")}: ${passed} ${t("of")} ${LEVELS.length} · ` +
    `${t("stars")}: ${total} ${t("of")} ${LEVELS.length * 3}`;
  const current = currentLevel();
  $(".journey-next").textContent =
    `${t("level")} ${current + 1} · ${levelName(LEVELS[current])}`;
  // Um nível novo pode ter liberado um assunto do modo livre.
  renderFree();
}

$(".level-map").addEventListener("click", (event) => {
  const button = event.target.closest(".level");
  if (button) openLevel(Number(button.dataset.level));
});

// Um listener só para todos os botões com data-action da janela do jogo.
$(".win-game").addEventListener("click", (event) => {
  const action = event.target.closest("[data-action]")?.dataset.action;
  if (!action) return;
  if (action === "journey") openLevel(currentLevel());
  else if (action === "demo") demo();
  else if (action === "start") begin();
  else if (action === "quit" || action === "menu") show("menu");
  else if (action === "again" && session.mode !== "journey")
    begin(session.mode, session.groups);
  else if (action === "again") openLevel(session.index);
  else if (action === "replay") listen(session.question);
  else if (action === "choice")
    onChoice(event.target.closest("[data-choice]").dataset.choice);
  else if (action === "next-level") openLevel(session.index + 1);
});

// Enter começa a lição; Esc volta (sem salvar, se for no meio do nível).
document.addEventListener("keydown", (event) => {
  if (event.key === "Enter" && screen === "intro") {
    event.preventDefault();
    begin();
  } else if (event.key === "Escape" && screen !== "menu") {
    show("menu");
  } else if (
    screen === "game" &&
    (session.question.notes || session.question.beats) && // ouvido e músicas
    !(event.ctrlKey || event.metaKey || event.altKey)
  ) {
    // Atalhos do ouvido: 1 a 4 escolhem; R toca de novo.
    if (event.code === "KeyR" && !event.repeat) listen(session.question);
    const choice = session.question.choices?.[Number(event.key) - 1];
    if (choice) onChoice(choice);
  }
});

i18n.ready.then(renderJourney);

// ---------- acordes.txt: a tabela de consulta ----------

/*
  Uma linha por fundamental (as 12 notas) e uma coluna por tipo. Os
  botões são montados dos mesmos dados das lições (Music.parseChord):
  clicar toca o acorde e acende as teclas — consultar também é ouvir.
  Nas pretas, o nome mais comum na cifra (Music.CHORD_ROOTS).
*/
const TABLE_ROOTS = Music.CHORD_ROOTS;
const TABLE_SUFFIXES = ["", "m", "7", "m7", "7M"];

function renderChordTable() {
  const table = document.createElement("table");
  const head = table.createTHead().insertRow();
  for (const label of [
    "",
    ...TABLE_SUFFIXES.map((suffix) => t(`suffix.${suffix || "maj"}`)),
  ]) {
    const th = document.createElement("th");
    th.scope = "col";
    th.textContent = label;
    head.append(th);
  }
  const body = table.createTBody();
  for (const root of TABLE_ROOTS) {
    const row = body.insertRow();
    const th = document.createElement("th");
    th.scope = "row";
    th.textContent = Music.noteName(Music.parseChord(root).root, solfege, {
      flat: root.includes("♭"),
    }).name;
    row.append(th);
    for (const suffix of TABLE_SUFFIXES) {
      const chord = { kind: "chord", ...Music.parseChord(root + suffix) };
      const button = document.createElement("button");
      button.type = "button";
      button.className = "btn chord-button";
      button.textContent = chord.symbol;
      button.title = t(`chord.${chord.type}`, {
        root: Music.noteName(chord.root, solfege, { flat: chord.flat }).name,
      });
      button.dataset.chord = chord.symbol;
      row.insertCell().append(button);
    }
  }
  $(".chord-table").replaceChildren(table);
}

$(".chord-table").addEventListener("click", (event) => {
  const button = event.target.closest("[data-chord]");
  if (!button || screen === "game") return;
  const chord = { kind: "chord", ...Music.parseChord(button.dataset.chord) };
  strum(Lessons.chordVoicing(chord, range), "is-demo", 1000);
});

i18n.ready.then(renderChordTable);
