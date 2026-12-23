/*
  Fonte: Guia do Mestre (D&D 5e, 2014), PDF em português.

  É um livro de expansão: não traz classes, só conteúdo extra para as
  classes do Livro do Jogador (subclasses "vilanescas"). Como no
  phb2024.js, aqui só há regras de leitura — nenhum texto do livro.

  O livro é de 2014 e o criador segue as regras de 2024; por isso a
  leitura também adapta os níveis (ver adapt2024) e traduz nomes de
  magias que mudaram entre as duas traduções (ver SPELL_ALIASES).
*/
(function (root) {
  "use strict";

  const DND = root.DND;

  // Diagramação simples: tudo em Century Schoolbook; o negrito e o
  // corpo dizem o nível do título. Tabelas e quadros laterais em Calibri.
  const BODY = "Century Schoolbook";
  const bold = (size) => (l) => l.font === `${BODY},Bold` && l.size === size;
  const headings = [
    { level: 0, test: bold(21.96) }, // capítulo
    { level: 1, test: bold(14.04) }, // seção
    { level: 2, test: bold(12) }, // subseção, subclasse
    { level: 3, test: bold(11.04) }, // característica, dádiva
  ];

  // Rodapé: só o número da página, em Calibri, no pé da folha.
  const isFooter = (l) => l.y > 800 && /^\d{1,3}$/.test(l.text);
  // Tabelas e quadros laterais (Calibri) não entram no texto corrido.
  // A folha de rosto de cada parte do livro (corpo 36) também não.
  const isNoise = (l) =>
    isFooter(l) || l.font.startsWith("Calibri") || l.size >= 36;

  const slug = (s) => DND.norm(s).replace(/ /g, "-");

  /*
    Os títulos estão em CAIXA ALTA. Para exibir junto dos nomes do Livro do Jogador, viram "Título de
    Livro": cada palavra com inicial maiúscula, menos as partículas.
    toLocaleLowerCase("pt-BR") cuida das letras acentuadas.
  */
  const SMALL = new Set(
    "a à o e em da de do das dos na no nas nos com para por".split(" "),
  );
  const titleCase = (s) =>
    s
      .toLocaleLowerCase("pt-BR")
      .split(" ")
      .map((w, i) =>
        i > 0 && SMALL.has(w) ? w : w.charAt(0).toUpperCase() + w.slice(1),
      )
      .join(" ");

  // Página impressa = página do PDF − 1 (o rodapé traz o número).
  function pageOffset(book) {
    const votes = new Map();
    for (const l of book.lines)
      if (isFooter(l)) {
        const off = l.page - Number(l.text);
        votes.set(off, (votes.get(off) || 0) + 1);
      }
    return [...votes].sort((a, b) => b[1] - a[1])[0]?.[0] ?? 0;
  }

  /*
    A tradução de 2014 (feita por fãs) e a de 2024 (oficial) dão nomes
    diferentes a algumas magias. O id é o do Livro do Jogador, para que
    a magia concedida aponte para o verbete certo depois do DND.merge.
  */
  const SPELL_ALIASES = {
    "vitalidade-falsa": "vitalidade-vazia",
    "raio-adoecente": "raio-nauseante",
    "repreensao-infernal": "repreensao-diabolica",
    praga: "contagio",
  };

  /*
    Rótulo em negrito cujo ponto final ficou fora do negrito (o texto
    começa com "."): o ponto volta para o rótulo, como no Livro do
    Jogador, onde o rótulo já termina em ".".
  */
  const paragraphs = (lines) =>
    DND.paragraphs(lines).map((p) =>
      p.lead && /^[.:]/.test(p.text)
        ? { ...p, lead: p.lead + p.text[0], text: p.text.slice(1).trim() }
        : p,
    );

  /*
    Regra de 2024 para material antigo: toda subclasse começa no 3º
    nível. O que o livro de 2014 dava antes disso passa a vir no 3º. "levelOriginal" guarda o nível do
    livro, para a interface poder avisar da adaptação.
  */
  const FIRST_LEVEL = 3;
  const adapt2024 = (level) =>
    level < FIRST_LEVEL
      ? { level: FIRST_LEVEL, levelOriginal: level }
      : { level };

  // O nível de cada característica vem no próprio texto ("N° nível"), e
  // o livro usa tanto ° (grau) quanto º (ordinal) depois do número.
  const levelIn = (paragraphs) => {
    for (const p of paragraphs) {
      const m = /(\d+)\s*[°º]\s*n[ií]vel/i.exec(p.text);
      if (m) return Number(m[1]);
    }
    return null;
  };

  /*
    Tabela de duas colunas (nível da classe | magias): as magias que a
    subclasse sempre tem preparadas. Linhas que caem no mesmo nível
    depois da adaptação (1º e 3º → 3º) são juntadas.
  */
  function spellList(book, node) {
    const lines = book.lines.slice(node.index, node.end);
    const title = lines.find(
      (l) =>
        l.font === "Calibri,Bold" && l.size === 9.96 && /^MAGIAS/.test(l.text),
    );
    const t = title && DND.table(book, title, { font: /^Calibri/ });
    if (!t) return null;
    const rows = new Map();
    for (const r of t.rows) {
      const lv = parseInt(r[0], 10);
      if (!lv) continue;
      const { level } = adapt2024(lv);
      const spells = r[1]
        .split(/,\s*/)
        .map((n) => n.trim())
        .filter(Boolean)
        .map((name) => ({
          id: SPELL_ALIASES[slug(name)] || slug(name),
          name,
        }));
      rows.set(level, [...(rows.get(level) || []), ...spells]);
    }
    return {
      title: titleCase(t.title),
      rows: [...rows].map(([level, spells]) => ({ level, spells })),
    };
  }

  /*
    Seção de opções de classe: cada subseção se chama "CLASSE: SUBCLASSE".
    A classe não está neste livro — o campo "class" (o id dela no Livro
    do Jogador) diz ao DND.merge onde encaixar a subclasse.
  */
  function extractSubclasses(book, outline) {
    const section = DND.find(
      outline,
      (n) => DND.norm(n.title) === "opcoes de classes vilanescas",
    );
    if (!section) return [];
    return section.children
      .filter((n) => n.title.includes(":"))
      .map((node) => {
        const [cls, name] = node.title.split(/:\s*/);
        const body = DND.body(book, node, { skip: isNoise });
        const list = spellList(book, node);
        // Sem nível no texto, a característica é da entrada na subclasse.
        const start = list ? Math.min(...list.rows.map((r) => r.level)) : 3;
        const features = node.children
          .map((c) => {
            const text = paragraphs(DND.body(book, c, { skip: isNoise }));
            return {
              ...adapt2024(levelIn(text) ?? start),
              name: titleCase(c.title),
              page: c.page,
              text,
              tables: [],
            };
          })
          .sort((a, b) => a.level - b.level);
        // Ação Bônus, Reação…: a mesma leitura do Livro do Jogador.
        if (DND.tagActions)
          features.forEach((f) => DND.tagActions(f, slug(cls)));
        return {
          id: slug(name),
          name: titleCase(name),
          class: slug(cls),
          source: "dmg2014",
          page: node.page,
          description: paragraphs(body),
          features,
          sections: [],
          ...(list && { spellLists: [list] }),
        };
      });
  }

  /*
    Dádivas épicas de 2014 que continuam no Livro do Jogador de 2024,
    mas com outro nome. Com o mesmo id, o DND.merge fica com a versão
    da edição mais nova (2024) e só as dádivas inéditas são somadas.
  */
  const BOON_ALIASES = {
    "dadiva-da-ofensiva-irresistivel": "dadiva-do-ataque-irresistivel",
    "dadiva-do-poderio-de-combate": "dadiva-da-proeza-em-combate",
    "dadiva-da-recapitulacao-de-magia": "dadiva-da-recordacao-de-magia",
  };

  /*
    Dádivas épicas: em 2014, recompensa que o Mestre dá no 20º nível.
    Em 2024 viraram talentos (categoria "epic-boon") escolhidos a partir
    do 19º nível — é assim que entram no criador, como opções a mais.
    Diferente das de 2024, não trazem aumento de atributo (sem "asi").
  */
  function extractBoons(book, outline) {
    const section = DND.find(
      outline,
      (n) => DND.norm(n.title) === "dadivas epicas",
    );
    if (!section) return [];
    return section.children
      .map((node) => {
        const id = slug(node.title);
        return {
          id: BOON_ALIASES[id] || id,
          name: titleCase(node.title),
          source: "dmg2014",
          page: node.page,
          category: "epic-boon",
          categoryName: "Dádiva Épica",
          prerequisite: { level: 19, other: [] },
          repeatable: false,
          text: paragraphs(DND.body(book, node, { skip: isNoise })),
        };
      })
      .map((f) => (DND.tagActions ? DND.tagActions(f) : f));
  }

  DND.registerSource({
    id: "dmg2014",
    name: "Guia do Mestre (2014)",
    // Nome curto: etiqueta das opções que vêm deste livro no criador.
    short: "Guia do Mestre",
    version: 3,
    edition: "2014",
    lang: "pt-BR",
    sha256: [
      "2ca3c21ee90d703ca5ab0e713540531d37893913afe2aef063d5f7fdb5adfcc3",
    ],
    skip: isFooter,

    extract(book) {
      const outline = DND.outline(book, { headings, skip: isFooter });
      return {
        source: this.id,
        offset: pageOffset(book),
        outline,
        subclasses: extractSubclasses(book, outline),
        feats: extractBoons(book, outline),
      };
    },
  });
})(globalThis);
