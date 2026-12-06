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
    Desenha uma nota (midi) ou um acorde (midis) na pauta e devolve o
    <svg>. "label" é o texto para leitores de tela (genérico: dizer o
    nome da nota entregaria a resposta). O viewBox deixa o desenho
    escalar com o CSS, como uma imagem, sem perder nitidez.
  */
  function render({ midi, midis, clef, flat = false, label = "" }) {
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
    const notes = midis ?? (midi === undefined ? [] : [midi]);
    if (notes.length) svg.append(chord(notes, clef, flat));
    return svg;
  }

  /*
    As notas: cabeças ovais inclinadas (semínimas, a figura mais comum)
    empilhadas numa haste só — um acorde na pauta é isso, notas uma em
    cima da outra, tocadas juntas. A haste vai para o lado de dentro da
    pauta: se as notas ficam mais embaixo, ela sobe pela direita; se
    mais em cima, desce pela esquerda.
  */
  function chord(midis, clef, flat) {
    const sorted = [...midis].sort((a, b) => a - b);
    const positions = sorted.map((midi) => position(midi, clef, flat));
    const low = positions[0];
    const high = positions.at(-1);
    const up = 4 - low >= high - 4;
    const group = el("g", { class: "staff-note", stroke: "currentColor" });

    /*
      Notas vizinhas (uma 2ª, como Sol e Lá) não cabem no mesmo lugar:
      a cabeça de cima vai para o outro lado da haste.
    */
    const shifted = positions.map(() => false);
    positions.forEach((pos, i) => {
      if (i && pos - positions[i - 1] === 1 && !shifted[i - 1]) {
        shifted[i] = true;
      }
    });
    const offset = up ? 11 : -11;

    // Linhas suplementares: as de fora da pauta, até a nota mais distante.
    const extra = new Set([...ledgers(low), ...ledgers(high)]);
    const wide = shifted.some(Boolean);
    for (const p of extra) {
      group.append(
        el("line", {
          x1: NOTE_X - 11 - (wide && !up ? 11 : 0),
          x2: NOTE_X + 11 + (wide && up ? 11 : 0),
          y1: y(p),
          y2: y(p),
          "stroke-width": 1.2,
        }),
      );
    }

    positions.forEach((pos, i) => {
      const cx = NOTE_X + (shifted[i] ? offset : 0);
      const cy = y(pos);
      group.append(
        el("ellipse", {
          cx,
          cy,
          rx: 6.2,
          ry: 4.4,
          transform: `rotate(-22 ${cx} ${cy})`,
          fill: "currentColor",
          stroke: "none",
        }),
      );
      if (Music.isBlack(sorted[i])) {
        group.append(
          el("path", {
            d: accidental(NOTE_X - 18, cy, flat),
            fill: "none",
            "stroke-width": flat ? 1.6 : 1.5,
          }),
        );
      }
    });

    // A haste liga a nota de uma ponta à da outra e passa 34 além.
    const stemX = up ? NOTE_X + 5.6 : NOTE_X - 5.6;
    group.append(
      el("line", {
        x1: stemX,
        x2: stemX,
        y1: up ? y(low) - 1 : y(high) + 1,
        y2: up ? y(high) - 34 : y(low) + 34,
        "stroke-width": 1.4,
      }),
    );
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
