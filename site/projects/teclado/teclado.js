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
}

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
