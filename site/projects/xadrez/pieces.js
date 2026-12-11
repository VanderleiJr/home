/*
  pieces.js: o desenho das seis peças, em SVG feito à mão.

  Por que não os caracteres ♔ ♕ ♖...? Eles dependem das fontes do
  aparelho: em muitos celulares o ♟ vira emoji colorido, e cada sistema
  desenha de um jeito. Com SVG o desenho é o mesmo em todo lugar e a
  cor vem do CSS (fill/stroke), então as duas cores saem do mesmo path.

  Cada peça cabe numa caixa de 100 × 100 (viewBox), com a base em y = 90.
  Os paths usam comandos simples: M (mover), h/v (linha horizontal/
  vertical), l (linha), c (curva de Bézier), a (arco), z (fechar).
  Partes com class="detail" são riscos de enfeite: claros nas pretas.
*/
(() => {
  // A base arredondada, igual em todas (menos o peão, que é menor).
  const BASE = "M22 80h56a4 4 0 0 1 4 4v6H18v-6a4 4 0 0 1 4-4z";

  const SHAPES = {
    P: `<circle cx="50" cy="32" r="13"/>
        <path d="M38 47h24l-3 6c6 7 10 16 12 25H29c2-9 6-18 12-25z"/>
        <path d="M26 80h48a4 4 0 0 1 4 4v6H22v-6a4 4 0 0 1 4-4z"/>`,
    R: `<path d="M33 78l3-32h28l3 32z"/>
        <path d="M27 46V22h10v7h8v-7h10v7h8v-7h10v24z"/>
        <path class="detail" d="M36 46h28M34 70h32" fill="none"/>
        <path d="${BASE}"/>`,
    B: `<circle cx="50" cy="12" r="5"/>
        <path d="M50 17c-13 9-17 21-11 31h22c6-10 2-22-11-31z"/>
        <path d="M37 78c-2-12 3-21 9-28h8c6 7 11 16 9 28z"/>
        <path class="detail" d="M55 25l-9 11M42 48h16" fill="none"/>
        <path d="${BASE}"/>`,
    N: `<path d="M32 80c-1-9 2-16 8-23 5-6 9-11 9-17-4 4-9 6-14 6l-6 5c-4 2-8-1-7-5 2-10 10-22 18-27l1-9 6 7c15 0 25 12 28 28 3 13 2 26 1 35z"/>
        <circle class="detail" cx="44" cy="27" r="2.5"/>
        <path class="detail" d="M66 32c3 10 3 24 1 36" fill="none"/>
        <path d="${BASE}"/>`,
    Q: `<path d="M29 78l-7-44 14 20 2-28 12 26 12-26 2 28 14-20-7 44z"/>
        <circle cx="22" cy="31" r="5"/>
        <circle cx="38" cy="23" r="5"/>
        <circle cx="50" cy="20" r="5"/>
        <circle cx="62" cy="23" r="5"/>
        <circle cx="78" cy="31" r="5"/>
        <path class="detail" d="M30 70h40" fill="none"/>
        <path d="${BASE}"/>`,
    K: `<path d="M47 5h6v8h8v6h-8v13h-6V19h-8v-6h8z"/>
        <path d="M31 78c-7-15-12-30 2-36 8-3 13 2 17 8 4-6 9-11 17-8 14 6 9 21 2 36z"/>
        <path class="detail" d="M50 50v26M32 70h36" fill="none"/>
        <path d="${BASE}"/>`,
  };

  /*
    O SVG de uma peça, a partir da letra FEN ("K" rei branco, "n" cavalo
    preto). aria-hidden: o nome da peça vai no rótulo da casa, não aqui.
  */
  function svg(code) {
    const color = code === code.toUpperCase() ? "w" : "b";
    return `<svg class="piece piece-${color}" viewBox="0 0 100 100" aria-hidden="true">${SHAPES[code.toUpperCase()]}</svg>`;
  }

  window.Pieces = { svg };
})();
