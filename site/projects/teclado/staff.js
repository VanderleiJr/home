/*
  staff.js: a pauta (pentagrama) do teclado.exe, desenhada em SVG.

  Nada de fonte musical: as claves são caminhos (paths) próprios, então
  a pauta sai igual em qualquer aparelho. A parte de posição (em que
  linha ou espaço cai cada nota) é pura e roda também no Node, onde o
  tools/teclado/check.js a testa; só render() mexe no DOM.

  Como a pauta funciona: 5 linhas e 4 espaços, e cada linha OU espaço é
  uma nota natural (branca) — subir um degrau na pauta é subir uma
  tecla branca. A clave diz quem é quem:
  - clave de sol: a curva abraça a 2ª linha (de baixo), que vira o Sol4;
    a linha de baixo é o Mi4;
  - clave de fá: os dois pontos cercam a 4ª linha, que vira o Fá3; a
    linha de baixo é o Sol2.
  Notas fora das 5 linhas ganham linhas suplementares, curtinhas: o Dó
  central (C4) fica numa delas, entre as duas claves.
*/

(() => {
  const Music =
    typeof module === "object" && module.exports
      ? require("./music.js")
      : window.Music;

  // Para cada semitom, qual das 7 notas naturais (Dó = 0 … Si = 6) o escreve.
  const NATURAL = [0, 0, 1, 1, 2, 3, 3, 4, 4, 5, 5, 6];

  /*
    Degrau diatônico: conta só as notas naturais, como a pauta conta
    (7 por oitava). Uma tecla preta se escreve na natural de baixo com ♯
    (Dó♯ = Dó com sustenido) ou na de cima com ♭ (Ré♭ = Ré com bemol).
  */
  function diatonic(midi, flat = false) {
    const pc = Music.pitchClass(midi);
    const up = Music.isBlack(midi) && flat ? 1 : 0;
    return Music.octaveOf(midi) * 7 + NATURAL[pc] + up;
  }

  // O degrau da linha de baixo de cada clave: Mi4 (sol) e Sol2 (fá).
  const CLEFS = { treble: diatonic(64), bass: diatonic(43) };

  /*
    Posição na pauta: 0 = linha de baixo, 1 = o espaço acima dela, 2 = a
    2ª linha… até 8 = linha de cima. Negativo = abaixo da pauta, maior
    que 8 = acima. Número par = linha; ímpar = espaço.
  */
  const position = (midi, clef, flat) => diatonic(midi, flat) - CLEFS[clef];

  // As linhas suplementares que a nota precisa (as posições pares de fora).
  function ledgers(pos) {
    const lines = [];
    for (let p = -2; p >= pos; p -= 2) lines.push(p);
    for (let p = 10; p <= pos; p += 2) lines.push(p);
    return lines;
  }

  // ---------- Desenho (só no navegador) ----------

  const SVG = "http://www.w3.org/2000/svg";
  const GAP = 10; // distância entre duas linhas
  const BOTTOM = 80; // y da linha de baixo (o SVG cresce para baixo)
  const NOTE_X = 88;
  const y = (pos) => BOTTOM - (pos * GAP) / 2;

  /*
    As claves, desenhadas com curvas de Bézier ("C" = curva cúbica: dois
    pontos de controle e o ponto final). São traços (stroke), não
    preenchimentos: fica mais simples desenhar à mão. As coordenadas são
    as de uma pauta com a linha de cima em y = 0 e a de baixo em y = 40;
    o grupo é deslocado para a pauta de verdade.
  */
  const CLEF_SHAPES = {
    // Espiral em volta da linha do Sol (y = 30), laço no alto e a haste.
    treble: [
      [
        "path",
        {
          d:
            "M16 31 C11 31 10 25 15 23 C21 21 25 27 23 33 C21 39 9 40 6 33" +
            " C2 25 10 17 16 11 C21 6 23 -1 21 -7 C19 -12 14 -11 14 -4" +
            " L18 46 C19 53 12 55 9 50",
          "stroke-width": 2.4,
        },
      ],
      ["circle", { cx: 11, cy: 49, r: 2.6, fill: "currentColor" }],
    ],
    // Bolinha na linha do Fá (y = 10), o gancho e os dois pontos.
    bass: [
      ["circle", { cx: 8, cy: 10, r: 3.6, fill: "currentColor" }],
      [
        "path",
        { d: "M8 10 C7 1 25 -1 26 11 C27 23 16 32 5 39", "stroke-width": 3 },
      ],
      ["circle", { cx: 32, cy: 5, r: 2, fill: "currentColor" }],
      ["circle", { cx: 32, cy: 15, r: 2, fill: "currentColor" }],
    ],
  };

  function el(name, attrs = {}) {
    const node = document.createElementNS(SVG, name);
    for (const [key, value] of Object.entries(attrs)) {
      node.setAttribute(key, value);
    }
    return node;
  }

  /*
    Desenha uma nota na pauta e devolve o <svg>. "label" é o texto para
    leitores de tela (genérico: dizer o nome da nota entregaria a
    resposta). O viewBox deixa o desenho escalar com o CSS, como uma
    imagem, sem perder nitidez.
  */
  function render({ midi, clef, flat = false, label = "" }) {
    const svg = el("svg", {
      viewBox: "0 0 130 120",
      class: "staff",
      role: "img",
      "aria-label": label,
    });
    const lines = el("g", { stroke: "currentColor", "stroke-width": 1.2 });
    for (let pos = 0; pos <= 8; pos += 2) {
      lines.append(el("line", { x1: 2, x2: 128, y1: y(pos), y2: y(pos) }));
    }
    const shape = el("g", {
      transform: `translate(6 ${y(8)})`,
      fill: "none",
      stroke: "currentColor",
      "stroke-linecap": "round",
    });
    for (const [name, attrs] of CLEF_SHAPES[clef]) {
      shape.append(el(name, attrs));
    }
    svg.append(lines, shape);
    if (midi !== undefined) svg.append(note(midi, clef, flat));
    return svg;
  }

  /*
    A nota: cabeça oval inclinada (semínima, a figura mais comum) e a
    haste. Da metade da pauta para baixo a haste sobe pela direita; da
    metade para cima, desce pela esquerda — assim ela não sai da pauta.
  */
  function note(midi, clef, flat) {
    const pos = position(midi, clef, flat);
    const cy = y(pos);
    const group = el("g", { class: "staff-note", stroke: "currentColor" });
    for (const p of ledgers(pos)) {
      group.append(
        el("line", {
          x1: NOTE_X - 11,
          x2: NOTE_X + 11,
          y1: y(p),
          y2: y(p),
          "stroke-width": 1.2,
        }),
      );
    }
    group.append(
      el("ellipse", {
        cx: NOTE_X,
        cy,
        rx: 6.2,
        ry: 4.4,
        transform: `rotate(-22 ${NOTE_X} ${cy})`,
        fill: "currentColor",
        stroke: "none",
      }),
    );
    const up = pos < 4;
    const stemX = up ? NOTE_X + 5.6 : NOTE_X - 5.6;
    group.append(
      el("line", {
        x1: stemX,
        x2: stemX,
        y1: cy + (up ? -1 : 1),
        y2: cy + (up ? -34 : 34),
        "stroke-width": 1.4,
      }),
    );
    if (Music.isBlack(midi)) {
      group.append(
        el("path", {
          d: accidental(NOTE_X - 18, cy, flat),
          fill: "none",
          "stroke-width": flat ? 1.6 : 1.5,
        }),
      );
    }
    return group;
  }

  /*
    Os acidentes também são caminhos, não letras (a fonte mudaria o
    desenho de aparelho para aparelho). Sustenido: duas hastes e duas
    traves inclinadas, centrado na linha ou espaço da nota. Bemol: uma
    haste alta e uma barriga que fica em volta da nota.
  */
  function accidental(x, cy, flat) {
    if (flat) {
      return `M${x - 3} ${cy - 13} V${cy + 4} C${x + 6} ${cy - 1} ${x + 4} ${cy - 7} ${x - 3} ${cy - 2}`;
    }
    return (
      `M${x - 3} ${cy - 11} V${cy + 13} M${x + 3} ${cy - 13} V${cy + 11}` +
      ` M${x - 7} ${cy - 2} L${x + 7} ${cy - 5.5}` +
      ` M${x - 7} ${cy + 5.5} L${x + 7} ${cy + 2}`
    );
  }

  const Staff = { diatonic, position, ledgers, render };

  if (typeof module === "object" && module.exports) module.exports = Staff;
  else window.Staff = Staff;
})();
