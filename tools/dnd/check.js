// Confere a extração do d&d.exe contra o PDF local (Node, nunca publicado).
// Uso: npm run dnd:check [-- --mapa] [arquivo.pdf]
// Roda o mesmo código do site (pdf.js, extract.js, sources/*) e imprime
// um relatório: assim dá para afinar o extrator sem abrir o navegador.
// Os números de "esperado" são contagens, não conteúdo do livro.

const fs = require("node:fs");
const path = require("node:path");

const site = path.join(__dirname, "../../site/projects/dnd");
const PDF = require(path.join(site, "pdf.js"));
globalThis.PDF = PDF;
const DND = require(path.join(site, "extract.js"));
const R = require(path.join(site, "rules.js"));
for (const f of fs.readdirSync(path.join(site, "sources")))
  require(path.join(site, "sources", f));

const args = process.argv.slice(2);
const flags = new Set(args.filter((a) => a.startsWith("--")));
const file =
  args.find((a) => !a.startsWith("--")) ||
  path.join(__dirname, "livros", "livro-do-jogador.pdf");

let failures = 0;
function expect(label, ok, detail = "") {
  if (!ok) failures++;
  console.log(`${ok ? "✅" : "❌"} ${label}${detail ? ` — ${detail}` : ""}`);
}

(async () => {
  const buf = fs.readFileSync(file);
  const ab = buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.length);
  const started = Date.now();
  const hash = await PDF.sha256(ab);
  const source = DND.identify(hash);
  expect("versão do PDF reconhecida", !!source, source ? source.name : hash);
  if (!source) process.exit(1);
  const finish = () => {
    console.log(
      failures ? `\n${failures} verificação(ões) falharam` : "\nTudo certo",
    );
    process.exit(failures ? 1 : 0);
  };
  // Livro de expansão como argumento: só as verificações dele.
  if (source.id === "dmg2014") {
    await require("./check-dmg2014.js")({ DND, PDF, expect, file });
    return finish();
  }

  const doc = await PDF.open(ab);
  const book = await DND.readBook(doc);
  const data = source.extract(book);
  console.log(`⏱  ${doc.pageCount} páginas em ${Date.now() - started} ms\n`);

  // ---------- Mapa do livro × sumário impresso ----------
  const all = [];
  (function walk(n) {
    for (const c of n.children) {
      all.push(c);
      walk(c);
    }
  })(data.outline);

  const chapters = data.outline.children;
  console.log(
    `🗺  Capítulos detectados (deslocamento de página: ${data.offset})`,
  );
  for (const c of chapters) {
    const last = c.end > 0 ? book.lines[c.end - 1].page : c.page;
    console.log(
      `   p.${String(c.page).padStart(3)}–${String(last).padEnd(3)} ${c.title} (${c.children.length} seções)`,
    );
    if (flags.has("--mapa"))
      for (const s of c.children) console.log(`        p.${s.page} ${s.title}`);
  }

  // "Cap. 3: Classes de Personagem" no sumário = "Classes de Personagem" no título.
  const clean = (t) =>
    DND.norm(t.replace(/^(cap\.|capítulo|ap\.|apêndice)\s*\w*\s*:\s*/i, ""));
  const missing = [];
  for (const e of data.toc) {
    const want = clean(e.title);
    const page = e.printed + data.offset;
    const hit = all.find(
      (h) =>
        Math.abs(h.page - page) <= 1 &&
        (DND.norm(h.title) === want || DND.norm(h.title).startsWith(want)),
    );
    if (!hit) missing.push(`${e.title} (p.${e.printed} → PDF ${page})`);
  }
  const found = data.toc.length - missing.length;
  console.log("");
  expect(
    "sumário impresso encontrado no mapa",
    missing.length <= data.toc.length * 0.02,
    `${found}/${data.toc.length} entradas`,
  );
  for (const m of missing) console.log(`   ⚠️  não achei: ${m}`);

  // ---------- Classes ----------
  const classes = data.classes || [];
  console.log("\n⚔️  Classes");
  expect("12 classes", classes.length === 12, `${classes.length}`);
  const subs = classes.flatMap((c) => c.subclasses);
  expect("48 subclasses (4 por classe)", subs.length === 48, `${subs.length}`);
  for (const c of classes) {
    const problems = [];
    if (!c.hitDie) problems.push("sem dado de vida");
    if (!c.primaryAbility?.length) problems.push("sem atributo primário");
    if (c.savingThrows?.length !== 2) problems.push("salvaguardas");
    if (!c.skills?.choose) problems.push("perícias");
    if (!c.equipment?.length) problems.push("equipamento");
    if (c.progression?.rows.length !== 20)
      problems.push(`tabela com ${c.progression?.rows.length ?? 0} níveis`);
    if (c.subclasses.length !== 4)
      problems.push(`${c.subclasses.length} subclasses`);
    if (!c.description.length) problems.push("sem descrição");
    // Toda característica citada na tabela precisa achar a sua seção.
    if (c.unlinked?.length)
      problems.push(`tabela cita sem seção: ${c.unlinked.join("; ")}`);
    for (const sc of c.subclasses)
      if (sc.features.length < 3)
        problems.push(`${sc.name}: ${sc.features.length} características`);
    expect(
      `${c.name.padEnd(11)} d${c.hitDie} · ${c.primaryAbility?.join("/")} · salv. ${c.savingThrows?.join("+")} · ` +
        `${c.skills?.choose} perícias · ${c.features.length} caract. · colunas: ${c.progression?.columns.map((n) => n.replace(/^Espaços? de Magia por Círculo de Magia (\d)/, "⚪$1")).join(", ")}`,
      problems.length === 0,
      problems.join(" | "),
    );
  }
  const aliases = classes.flatMap((c) =>
    (c.aliases || []).map(
      (a) => `${c.name} ${a.level}: "${a.table}" → "${a.feature}"`,
    ),
  );
  if (aliases.length) {
    console.log(
      "   ℹ️  nomes diferentes entre tabela e título no próprio livro (ligados pelo nível):",
    );
    for (const a of aliases) console.log(`      ${a}`);
  }
  // ---------- Origens e talentos ----------
  const skills = data.skills || [];
  const feats = data.feats || [];
  const languages = data.languages || [];
  console.log("\n🧭 Origens");
  expect(
    "18 perícias com atributo",
    skills.length === 18 && skills.every((s) => s.ability),
    `${skills.length}`,
  );
  expect(
    "19 idiomas (10 comuns + 9 raros)",
    languages.length === 19 && languages.filter((l) => l.rare).length === 9,
    `${languages.length}`,
  );
  const bgs = data.backgrounds || [];
  expect("16 antecedentes", bgs.length === 16, `${bgs.length}`);
  for (const b of bgs) {
    const problems = [];
    if (b.abilities?.length !== 3) problems.push("atributos");
    // As referências precisam apontar para itens que existem.
    if (!feats.some((f) => f.id === b.feat?.id && f.category === "origin"))
      problems.push(`talento "${b.feat?.name}" não achado`);
    if (
      b.skills?.length !== 2 ||
      !b.skills.every((id) => skills.some((s) => s.id === id))
    )
      problems.push(`perícias ${b.skills}`);
    if (!b.tool) problems.push("ferramenta");
    if (b.equipment?.length !== 2) problems.push("equipamento A/B");
    if (!b.description.length) problems.push("sem descrição");
    expect(
      `${b.name.padEnd(11)} ${b.abilities?.join("/")} · ${b.feat?.name}${b.feat?.option ? ` (${b.feat.option})` : ""} · ${b.skills?.join(", ")}`,
      problems.length === 0,
      problems.join(" | "),
    );
  }
  const species = data.species || [];
  expect("10 espécies", species.length === 10, `${species.length}`);
  for (const s of species) {
    const problems = [];
    if (!s.creatureType) problems.push("tipo");
    if (!s.sizes?.length) problems.push("tamanho");
    if (!s.speed) problems.push("deslocamento");
    if (s.traits.length < 3) problems.push(`${s.traits.length} traços`);
    if (s.tables?.length)
      problems.push(`tabela solta: ${s.tables.map((t) => t.title)}`);
    if (!s.description.length) problems.push("sem descrição");
    const opts = s.traits
      .filter((t) => t.options)
      .map((t) => `${t.name} (${t.options.length})`);
    expect(
      `${s.name.padEnd(10)} ${s.sizes?.join("/")} · ${s.speed} m · ${s.traits.length} traços${opts.length ? ` · escolhas: ${opts.join(", ")}` : ""}`,
      problems.length === 0,
      problems.join(" | "),
    );
  }

  console.log("\n🎖  Talentos");
  const count = (cat) => feats.filter((f) => f.category === cat).length;
  for (const [cat, label, n] of [
    ["origin", "de origem", 10],
    ["general", "gerais", 42],
    ["fighting-style", "de estilo de luta", 10],
    ["epic-boon", "de dádiva épica", 12],
  ])
    expect(`${n} talentos ${label}`, count(cat) === n, `${count(cat)}`);
  const noText = feats.filter((f) => !f.text.length).map((f) => f.name);
  expect("todo talento tem texto", !noText.length, noText.join(", "));
  // Geral exige nível 4; dádiva épica, 19; estilo de luta, a característica.
  const badPre = feats.filter(
    (f) =>
      (f.category === "general" && f.prerequisite?.level !== 4) ||
      (f.category === "epic-boon" && f.prerequisite?.level !== 19) ||
      (f.category === "fighting-style" && !f.prerequisite?.other.length),
  );
  expect(
    "pré-requisitos lidos",
    !badPre.length,
    badPre.map((f) => f.name).join(", "),
  );
  console.log(
    `   ${feats.filter((f) => f.asi).length} com aumento de atributo · ${feats.filter((f) => f.repeatable).length} repetíveis · ${feats.filter((f) => f.prerequisite?.abilities).length} exigem atributo mínimo`,
  );

  // ---------- Magias ----------
  const spells = data.spells || [];
  console.log("\n✨ Magias");
  expect("391 magias", spells.length === 391, `${spells.length}`);
  const incomplete = spells.filter(
    (s) =>
      s.level == null ||
      !s.school ||
      !s.classes?.length ||
      !s.castingTime ||
      !s.range ||
      !s.duration ||
      !s.text.length,
  );
  expect(
    "toda magia tem círculo, escola, classes, tempo, alcance, duração e texto",
    !incomplete.length,
    incomplete.map((s) => s.name).join(", "),
  );
  const classIds = new Set(classes.map((c) => c.id));
  const strange = [
    ...new Set(
      spells.flatMap((s) => s.classes || []).filter((c) => !classIds.has(c)),
    ),
  ];
  expect("classes das magias existem", !strange.length, strange.join(", "));
  // Quem conjura precisa ter magias em todos os círculos da sua tabela.
  for (const c of classes) {
    const cols = c.progression?.columns || [];
    if (!cols.some((n) => /Magias Preparadas/.test(n))) continue;
    const mine = spells.filter((s) => s.classes.includes(c.id));
    const slots = cols.filter((n) => /Círculo de Magia \d$/.test(n)).length;
    // O Bruxo usa a Magia de Pacto (até o 5º); 6º–9º vêm da Arcana Mística.
    const maxLevel = slots || 9;
    const missing = [];
    for (let lv = 1; lv <= maxLevel; lv++)
      if (!mine.some((s) => s.level === lv)) missing.push(lv);
    const byLevel = Array.from(
      { length: 10 },
      (_, lv) => mine.filter((s) => s.level === lv).length,
    );
    expect(
      `${c.name.padEnd(11)} ${mine.length} magias (por círculo: ${byLevel.join("/")})`,
      !missing.length,
      missing.length ? `sem magias de círculo ${missing.join(", ")}` : "",
    );
  }
  const fireball = spells.find((s) => s.id === "bola-de-fogo");
  expect(
    "amostra: Bola de Fogo",
    fireball?.level === 3 &&
      fireball.school === "Evocação" &&
      fireball.classes.includes("mago"),
    fireball &&
      `${fireball.level}º círculo, ${fireball.school}, ${fireball.range}, ${fireball.classes.join("/")}`,
  );
  // Magias dadas por características, traços e talentos (linkSpells).
  const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  const tagged = (list) => list.filter((x) => x.spells).length;
  const classFeatures = classes.flatMap((c) => [
    ...c.features,
    ...c.subclasses.flatMap((s) => s.features),
  ]);
  const invocations = classes.flatMap((c) =>
    (c.optionGroups || []).flatMap((g) => g.options),
  );
  const lineages = data.species.flatMap((s) =>
    s.traits.flatMap((t) => [t, ...(t.options || [])]),
  );
  const linked = [
    tagged(classFeatures),
    tagged(invocations),
    tagged(lineages),
    data.feats.filter((f) => f.spells?.fixed).length,
  ];
  expect(
    "magias concedidas: características/invocações/espécies/talentos",
    same(linked, [21, 12, 10, 4]),
    linked.join("/"),
  );
  const ranger = classes
    .find((c) => c.id === "guardiao")
    .features.find((f) => f.level === 1 && f.spells);
  expect(
    "amostra: Guardião já tem Marca do Predador",
    ranger?.spells.includes("marca-do-predador"),
  );
  const choices = data.feats.filter(
    (f) => f.spells?.schools || f.spells?.ritual,
  );
  expect(
    "talentos com escolha por escola ou ritual",
    choices.length === 3,
    `${choices.length}`,
  );
  const tc = [...classes, ...data.backgrounds].filter((x) => x.toolChoice);
  expect(
    "escolhas de ferramenta (Bardo: 3 instrumentos)",
    tc.length === 7 &&
      same(classes.find((c) => c.id === "bardo").toolChoice, {
        count: 3,
        kinds: ["instrument"],
      }),
    `${tc.length}`,
  );
  // ---------- Combate: tipo de ação de cada opção ----------
  // Contagens da leitura de "como uma Ação Bônus", "executar uma
  // Reação"… (tagActions). Mudou a regra? Confira a lista e atualize.
  const owners = [
    ...classes.flatMap((c) => [
      ...c.features,
      ...c.subclasses.flatMap((s) => s.features),
      ...(c.optionGroups || []).flatMap((g) => g.options),
    ]),
    ...data.species.flatMap((s) => s.traits),
    ...data.feats,
  ];
  const kinds = (k) =>
    owners.filter((f) => f.actions?.some((a) => a.kind === k)).length;
  const byKind = ["action", "bonus", "reaction", "free"].map(kinds);
  expect(
    "opções de combate: ação/bônus/reação/livre",
    same(byKind, [22, 77, 33, 1]),
    byKind.join("/"),
  );
  const noTrigger = owners.filter((f) =>
    f.actions?.some((a) => a.kind === "reaction" && !a.trigger),
  );
  expect(
    "reações sem gatilho (texto sem 'quando…')",
    noTrigger.length <= 5,
    noTrigger.map((f) => f.name).join(", "),
  );
  const feature = (cls, name) =>
    classes
      .find((c) => c.id === cls)
      ?.features.concat(
        classes.find((c) => c.id === cls).subclasses.flatMap((s) => s.features),
      )
      .find((f) => f.name === name);
  const kindOf = (f) => f?.actions?.map((a) => a.kind).join();
  expect(
    "amostras: Fúria = bônus (Fúrias), Retaliação = reação, Surto = livre",
    kindOf(feature("barbaro", "Fúria")) === "bonus" &&
      feature("barbaro", "Fúria").resource === "Fúrias" &&
      kindOf(feature("barbaro", "Retaliação")) === "reaction" &&
      kindOf(feature("guerreiro", "Surto de Ação")) === "free",
  );
  const extra = owners.filter((f) => f.attacks).map((f) => f.attacks);
  expect(
    "Ataque Extra e afins (5× duas, três, quatro…)",
    extra.length === 8 && Math.max(...extra) === 4,
    extra.join(","),
  );
  const spellKinds = ["action", "bonus", "reaction"].map(
    (k) => spells.filter((s) => s.action?.kind === k).length,
  );
  const escudo = spells.find((s) => s.id === "escudo-arcano");
  expect(
    "magias por tempo: ação/bônus/reação; Escudo Arcano com gatilho",
    same(spellKinds, [297, 35, 4]) &&
      escudo?.action?.kind === "reaction" &&
      /^Quando/.test(escudo.action.trigger || ""),
    spellKinds.join("/"),
  );
  const common = data.actions.filter((a) => a.kind === "action");
  const terms = data.actions.filter((a) => a.term).map((a) => a.term);
  expect(
    "12 ações comuns com regra do glossário + 5 termos",
    common.length === 12 &&
      common.every((a) => a.text.length && a.text[0].text !== a.summary) &&
      same(terms, ["action", "bonus", "reaction", "opportunity", "speed"]),
    `${common.length} ações · termos ${terms.join(",")}`,
  );

  console.log(
    `   ${spells.filter((s) => s.ritual).length} rituais ·${spells.filter((s) => s.concentration).length} de concentração · ${spells.filter((s) => s.components.cost).length} com componente de custo · ${spells.filter((s) => s.higher).length} com efeito em círculo superior`,
  );

  // ---------- Vazamentos no texto ----------
  // Rodapé, linhas de tabela ou ficha de criatura no meio dos parágrafos.
  console.log("\n🧹 Texto limpo");
  const leaks = { rodapé: [], tabela: [], ficha: [] };
  (function walk(v, path) {
    if (typeof v === "string") {
      if (/CAP[IÍ]TULO\s*\d+\s*\|/.test(v)) leaks.rodapé.push(path);
      if (/(^|\s)\d\d-\d\d [A-ZÁÉÍÓÚ]/.test(v)) leaks.tabela.push(path);
      if (/\bFor \d+ [+–-]\d|Iniciativa [+–-]\d+ \(\d+\)/.test(v))
        leaks.ficha.push(path);
    } else if (v && typeof v === "object")
      for (const k in v)
        if (!["outline", "toc", "tables"].includes(k))
          walk(v[k], `${path}/${v[k]?.name || k}`);
  })(data, "");
  for (const [kind, list] of Object.entries(leaks))
    expect(`sem ${kind} no texto`, !list.length, list.slice(0, 3).join("; "));
  const surge = data.classes
    .find((c) => c.id === "feiticeiro")
    ?.subclasses.flatMap((s) => s.features.flatMap((f) => f.tables))
    .find((t) => /Surto de Magia/.test(t.title));
  expect(
    "tabela em várias colunas: Surto de Magia Selvagem com 25 linhas",
    surge?.rows.length === 25,
    `${surge?.rows.length}`,
  );

  // ---------- Equipamento ----------
  const eq = data.equipment || {};
  console.log("\n🛡  Equipamento");
  const weapons = eq.weapons || [];
  expect("38 armas", weapons.length === 38, `${weapons.length}`);
  expect(
    "10 propriedades e 8 maestrias",
    eq.properties?.length === 10 && eq.masteries?.length === 8,
    `${eq.properties?.length} e ${eq.masteries?.length}`,
  );
  const propIds = new Set((eq.properties || []).map((p) => p.id));
  const mastIds = new Set((eq.masteries || []).map((p) => p.id));
  const badWeapons = weapons.filter(
    (w) =>
      !/^\d+(d\d+)?$/.test(w.damage.dice) ||
      !w.damage.type ||
      !mastIds.has(w.mastery) ||
      !w.properties.every((p) => propIds.has(p.id)) ||
      !w.cost,
  );
  expect(
    "armas com dano, maestria, propriedades e preço",
    !badWeapons.length,
    badWeapons.map((w) => w.name).join(", "),
  );
  const groupsOf = (list, key) =>
    Object.entries(
      list.reduce((m, x) => ((m[x[key]] = (m[x[key]] || 0) + 1), m), {}),
    )
      .map(([k, n]) => `${k} ${n}`)
      .join(", ");
  console.log(
    `   ${groupsOf(
      weapons.map((w) => ({ k: `${w.category}${w.ranged ? "/dist" : ""}` })),
      "k",
    )}`,
  );
  const armor = eq.armor || [];
  expect(
    "13 armaduras (3 leves, 5 médias, 4 pesadas, escudo)",
    armor.length === 13,
    groupsOf(armor, "category"),
  );
  const chain = armor.find((a) => a.id === "cota-de-malha");
  expect(
    "amostra: Cota de Malha",
    chain?.ac.base === 16 &&
      !chain.ac.dex &&
      chain.strength === 13 &&
      chain.stealthDisadvantage,
    chain &&
      `CA ${chain.ac.base}, For ${chain.strength}, ${chain.cost.amount} ${chain.cost.unit}`,
  );
  const tools = eq.tools || [];
  expect(
    "25 ferramentas com atributo",
    tools.length === 25 && tools.every((t) => t.ability.length),
    `${tools.length}`,
  );
  const gear = eq.gear || [];
  const noDesc = gear.filter((g) => !g.text);
  expect(
    `${gear.length} itens de aventura, todos com verbete`,
    gear.length >= 80 && !noDesc.length,
    noDesc.map((g) => g.name).join(", "),
  );
  console.log(
    `   variantes: ${Object.entries(eq.variants || {})
      .map(([k, v]) => `${k} ${v.length}`)
      .join(", ")}`,
  );

  // ---------- Motor de regras (rules.js) com casos conhecidos ----------
  console.log("\n🧮 Regras");
  const eqv = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  const by = (list, name) =>
    list.find((x) => DND.norm(x.name) === DND.norm(name));
  const sc = (str, dex, con, int, wis, cha) => ({
    str,
    dex,
    con,
    int,
    wis,
    cha,
  });
  expect(
    "modificadores 8/10/15/20 → −1/0/+2/+5",
    eqv([8, 10, 15, 20].map(R.mod), [-1, 0, 2, 5]),
  );
  expect(
    "proficiência nos níveis 1/5/17 → +2/+3/+6",
    eqv([1, 5, 17].map(R.proficiency), [2, 3, 6]),
  );
  expect(
    "compra de pontos: 15,15,15,8,8,8 gasta 27; um 9 a mais estoura",
    R.pointBuy(sc(15, 15, 15, 8, 8, 8)).left === 0 &&
      !R.pointBuy(sc(15, 15, 15, 9, 8, 8)).valid,
  );
  expect(
    "conjunto padrão aceita a permutação e recusa repetidos",
    R.standardArrayValid(sc(8, 15, 14, 10, 13, 12)) &&
      !R.standardArrayValid(sc(15, 15, 14, 10, 13, 12)),
  );
  const seq = [0.99, 0, 0.5, 0.7]; // 6, 1, 4, 5
  expect(
    "4d6 descarta o menor (6,1,4,5 → 15)",
    R.roll4d6(() => seq.shift()).total === 15,
  );
  expect(
    "antecedente: +2/+1 e +1/+1/+1 só nos atributos permitidos",
    R.backgroundBonusValid({ int: 2, wis: 1 }, ["int", "wis", "cha"]) &&
      R.backgroundBonusValid({ int: 1, wis: 1, cha: 1 }, [
        "int",
        "wis",
        "cha",
      ]) &&
      !R.backgroundBonusValid({ str: 2, wis: 1 }, ["int", "wis", "cha"]) &&
      !R.backgroundBonusValid({ int: 2, wis: 2 }, ["int", "wis", "cha"]),
  );
  expect(
    "aumentos param em 20 (e em 30 na dádiva épica)",
    R.scoresWith(sc(19, 8, 8, 8, 8, 8), [
      { ability: "str", amount: 2 },
      { ability: "str", amount: 1, max: 30 },
    ]).str === 21,
  );
  const fighter = by(classes, "Guerreiro");
  expect(
    "PV Guerreiro (d10, Con +2): nível 1 = 12, nível 5 na média = 44",
    R.hitPoints({ hitDie: fighter.hitDie, level: 1, con: 2 }) === 12 &&
      R.hitPoints({ hitDie: fighter.hitDie, level: 5, con: 2 }) === 44,
  );
  // Estado de jogo: dano, cura, morte e descansos (só números).
  const fresh = {
    damage: 0,
    temp: 0,
    hitDiceUsed: 0,
    death: { ok: 0, fail: 0 },
    slotsUsed: [2],
    pactUsed: 1,
    resources: { Fúrias: 2, "Pontos de Foco": 3 },
    exhaustion: 2,
  };
  let p = R.setTemp(fresh, 5);
  p = R.takeDamage(p, 8, 20);
  expect(
    "dano: PV temporários absorvem primeiro; temporários não se somam",
    p.temp === 0 &&
      p.damage === 3 &&
      R.setTemp(R.setTemp(fresh, 5), 3).temp === 5,
  );
  p = R.takeDamage(p, 30, 20);
  expect(
    "dano: PV param em 0; dano maciço (sobra ≥ máximo) mata na hora",
    R.currentHp(p, 20) === 0 &&
      p.death.fail === 0 &&
      R.takeDamage(fresh, 40, 20).death.fail === 3,
  );
  const down = R.takeDamage(p, 4, 20);
  expect(
    "caído: dano = 1 falha; cura tira de 0 PV e zera os testes",
    down.death.fail === 1 &&
      R.heal(down, 50, 20).damage === 0 &&
      R.heal(down, 5, 20).death.fail === 0,
  );
  expect(
    "concentração: CD 10 a 30 pela metade do dano; acaba com 0 PV",
    R.concentrationDc(7) === 10 &&
      R.concentrationDc(45) === 22 &&
      R.concentrationDc(100) === 30 &&
      R.takeDamage({ ...fresh, concentration: "x" }, 25, 20).concentration ===
        null &&
      R.takeDamage({ ...fresh, concentration: "x" }, 5, 20).concentration ===
        "x",
  );
  const rope = { id: "corda", name: "Corda" };
  const inv = R.inventory(
    [
      { item: rope, qty: 1, text: "Corda" },
      { item: rope, qty: 1, text: "Corda" },
      { item: null, qty: 1, text: "Livro" },
    ],
    {
      added: [{ key: "adaga", id: "adaga", text: "Adaga" }],
      qty: { "txt:Livro": 0, adaga: 3 },
    },
    [{ id: "adaga", name: "Adaga" }],
  );
  const coins = R.coinsFrom(15.57);
  expect(
    "inventário: soma repetidos, adiciona, muda e tira; ouro vira moedas",
    inv.length === 2 &&
      inv[0].qty === 2 &&
      inv[1].item?.name === "Adaga" &&
      inv[1].qty === 3 &&
      coins.po === 15 &&
      coins.pp === 5 &&
      coins.pc === 7,
  );
  const caster = { slots: [4, 2, 0] };
  const c1 = R.castSpell({ ...fresh, slotsUsed: [4] }, 1, caster);
  expect(
    "conjurar: gasta o menor espaço livre do círculo ou acima; Pacto à parte",
    c1?.circle === 2 &&
      c1.play.slotsUsed[1] === 1 &&
      R.castSpell({ ...fresh, slotsUsed: [4, 2] }, 1, caster) === null &&
      R.castSpell({ ...fresh, slotsUsed: [] }, 3, caster) === null &&
      R.castSpell(fresh, 1, { pact: { slots: 2, level: 3 } })?.circle === 3 &&
      R.castSpell(fresh, 1, { pact: { slots: 1, level: 3 } }) === null,
  );
  const hd = R.spendHitDie(R.spendHitDie(down, 6, 1, 20), 6, 1, 20);
  expect(
    "dado de vida: cura o valor rolado e não passa do nível",
    hd.hitDiceUsed === 1 && R.currentHp(hd, 20) === 6,
  );
  const rules = [
    { column: "Fúrias", rest: "one" },
    { column: "Pontos de Foco", rest: "short" },
  ];
  const sr = R.shortRest(fresh, rules);
  const lr = R.longRest(down);
  expect(
    "descanso curto: Pacto e recursos de descanso curto; longo devolve tudo",
    sr.pactUsed === 0 &&
      sr.resources["Fúrias"] === 1 &&
      !("Pontos de Foco" in sr.resources) &&
      sr.slotsUsed[0] === 2 &&
      lr.damage === 0 &&
      lr.death.fail === 0 &&
      lr.slotsUsed.length === 0 &&
      R.longRest(fresh).exhaustion === 1,
  );
  const surgeBack = R.shortRest(
    { ...fresh, resources: { "Surto de Ação": 1 } },
    [{ name: "Surto de Ação", rest: "short" }],
  );
  expect(
    "descanso curto devolve recurso sem coluna (Surto de Ação)",
    !("Surto de Ação" in surgeBack.resources),
  );
  // Turno de combate: gasto por tipo, movimento e recursos.
  let turn = R.useTurn(R.useTurn(fresh, "bonus"), "reaction");
  turn = R.move(R.move(turn, 1.5, 9), 1.5, 9);
  expect(
    "turno: marca bônus/reação; anda 1,5 + 1,5 = 3 m (sobram 6 de 9)",
    R.turnOf(turn).bonus &&
      R.turnOf(turn).reaction &&
      !R.turnOf(turn).action &&
      R.turnOf(turn).moved === 3 &&
      R.movementLeft(turn, 9) === 6 &&
      !R.turnOf(R.useTurn(turn, "bonus")).bonus,
  );
  const dashed = R.move(R.dash(turn, true, 9), 30, 9);
  expect(
    "turno: Correr dobra (18 m); desligar volta ao máximo normal; novo turno zera",
    R.turnOf(dashed).moved === 18 &&
      R.turnOf(R.dash(dashed, false, 9)).moved === 9 &&
      R.move(fresh, -3, 9).turn.moved === 0 &&
      JSON.stringify(R.turnOf(R.newTurn(dashed))) ===
        JSON.stringify(R.turnOf(fresh)),
  );
  expect(
    "recurso: gasta e devolve sem passar de 0 nem do total",
    R.useResource(fresh, "Fúrias", 3).resources["Fúrias"] === 3 &&
      R.useResource(fresh, "Fúrias", 3, 5).resources["Fúrias"] === 3 &&
      R.useResource(fresh, "Fúrias", 3, -9).resources["Fúrias"] === 0 &&
      R.useResource(fresh, "Ki", 2).resources.Ki === 1,
  );
  // Recursos da classe: quantidade pela tabela ou pela regra da fonte.
  const res = (cls, name) =>
    by(classes, cls).resources?.find((r) => r.name === name);
  const at = (cls, lv) => R.progressionAt(by(classes, cls).progression, lv);
  const rage = res("Bárbaro", "Fúrias");
  const actionSurge = res("Guerreiro", "Surto de Ação");
  const bardic = res("Bardo", "Inspiração de Bardo");
  expect(
    "recursos: Fúrias pela tabela, Surto de Ação por nível, Inspiração pelo Carisma",
    !!rage &&
      R.resourceTotal(rage, { level: 3, values: at("Bárbaro", 3).values }) ===
        3 &&
      R.resourceTotal(actionSurge, { level: 17 }) === 2 &&
      R.resourceTotal(actionSurge, { level: 1 }) === 0 &&
      R.resourceTotal(bardic, { level: 1, mods: { cha: 3 } }) === 3 &&
      R.resourceRest(bardic, 1) === "long" &&
      R.resourceRest(bardic, 5) === "short",
  );
  expect(
    "recursos: toda classe com contador tem a coluna achada na tabela",
    classes.every((c) =>
      (c.resources || []).every((r) => r.column || r.uses),
    ) &&
      [
        "Bárbaro",
        "Clérigo",
        "Druida",
        "Feiticeiro",
        "Guardião",
        "Monge",
        "Paladino",
      ].every((n) => by(classes, n).resources?.some((r) => r.column)),
  );
  const mail = by(eq.armor, "Cota de Malha");
  const shield = eq.armor.find((a) => a.category === "shield");
  const barb = by(classes, "Bárbaro");
  const monk = by(classes, "Monge");
  expect(
    "CA: Cota de Malha + Escudo = 18; Bárbaro Des 14/Con 16 sem armadura + escudo = 17",
    R.armorClass({ armor: mail, shield, scores: sc(16, 14, 16, 8, 8, 8) }) ===
      18 &&
      R.armorClass({
        shield,
        scores: sc(16, 14, 16, 8, 8, 8),
        unarmored: barb.unarmored,
      }) === 17,
  );
  expect(
    "CA: Monge perde a Defesa sem Armadura com escudo",
    R.armorClass({
      scores: sc(8, 16, 8, 8, 16, 8),
      unarmored: monk.unarmored,
    }) === 16 &&
      R.armorClass({
        shield,
        scores: sc(8, 16, 8, 8, 16, 8),
        unarmored: monk.unarmored,
      }) === 15,
  );
  const wizard = by(classes, "Mago");
  const w5 = R.casting(wizard, null, 5);
  expect(
    "Mago nível 5: 4 truques, 9 preparadas, espaços 4/3/2, CD 14 com Int 16",
    w5.cantrips === 4 &&
      w5.prepared === 9 &&
      eqv(w5.slots.slice(0, 4), [4, 3, 2, 0]) &&
      w5.maxLevel === 3 &&
      R.spellSaveDC(R.proficiency(5), R.mod(16)) === 14,
    JSON.stringify({ ...w5, slots: w5.slots.join("/") }),
  );
  const w5b = R.casting(by(classes, "Bruxo"), null, 5);
  expect(
    "Bruxo nível 5: Magia de Pacto com 2 espaços de 3º círculo",
    eqv(w5b.pact, { slots: 2, level: 3 }) && w5b.maxLevel === 3,
  );
  const ek = by(fighter.subclasses, "Cavaleiro Místico");
  const ek7 = R.casting(fighter, ek, 7);
  expect(
    "Cavaleiro Místico nível 7: Int, lista do Mago, espaços 4/2",
    ek7?.ability === "int" &&
      ek7.list === "mago" &&
      eqv(ek7.slots.slice(0, 2), [4, 2]) &&
      !R.casting(fighter, ek, 2),
  );
  expect(
    "Paladino nível 1 já conjura (1º círculo)",
    R.casting(by(classes, "Paladino"), null, 1).maxLevel === 1,
  );
  const ms = R.milestones(fighter.progression);
  expect(
    "marcos do Guerreiro: subclasse 3, ASI 4/6/8/12/14/16, dádiva 19",
    eqv(ms.subclass, [3]) &&
      eqv(ms.asi, [4, 6, 8, 12, 14, 16]) &&
      eqv(ms.epic, [19]),
  );
  expect(
    "toda classe tem subclasse e ASI na tabela",
    classes.every((c) => {
      const m = R.milestones(c.progression);
      return (
        m.subclass.length === 1 && m.asi.length >= 4 && m.epic.length === 1
      );
    }),
  );
  const spellIds = new Set(spells.map((s) => s.id));
  const life = R.grantedSpells(
    by(by(classes, "Clérigo").subclasses, "Domínio da Vida"),
    5,
  );
  expect(
    "Domínio da Vida nível 5: 6 magias sempre preparadas, todas existentes",
    life.length === 6 && life.every((id) => spellIds.has(id)),
  );
  // featureSpells: linhagem por nível do personagem + talento fixo.
  const elf = data.species.find((s) => s.id === "elfo");
  const lineage = elf.traits.find((t) => t.options);
  const drow = lineage.options.find((o) => o.spells?.length === 3);
  const fsAt = (level) =>
    R.featureSpells({
      cls: by(classes, "Paladino"),
      level,
      species: elf,
      traits: { [lineage.name]: drow.name },
      feats: [data.feats.find((f) => f.id === "telepatico")],
    }).length;
  expect(
    "featureSpells: Paladino elfo telepático nível 1/3/5 → 2/4/6",
    eqv([fsAt(1), fsAt(3), fsAt(5)], [2, 4, 6]),
    [fsAt(1), fsAt(3), fsAt(5)].join("/"),
  );
  const listed = classes.flatMap((c) =>
    c.subclasses.flatMap((s) =>
      (s.spellLists || []).flatMap((l) => l.rows.flatMap((r) => r.spells)),
    ),
  );
  const unknownSub = listed.filter((s) => !spellIds.has(s.id));
  expect(
    `magias de subclasse existem (${listed.length})`,
    !unknownSub.length,
    unknownSub.map((s) => s.name).join(", "),
  );
  const epic = feats.find((f) => f.category === "epic-boon");
  expect(
    "talento épico recusado no nível 4, aceito no 19",
    !R.featAllowed(epic, { level: 4, scores: sc(10, 10, 10, 10, 10, 10) }).ok &&
      R.featAllowed(epic, { level: 19, scores: sc(10, 10, 10, 10, 10, 10) }).ok,
  );
  const withAbility = feats.find((f) => f.prerequisite?.abilities?.min);
  expect(
    `pré-requisito de atributo (${withAbility?.name})`,
    withAbility &&
      !R.featAllowed(withAbility, { level: 20, scores: sc(8, 8, 8, 8, 8, 8) })
        .ok,
  );
  const W = (n) => by(eq.weapons, n);
  expect(
    "Monge: Espada Curta (marcial leve) sim, Espada Longa não; Ladino: Rapieira sim",
    R.weaponProficient(monk.weapons, W("Espada Curta")) &&
      !R.weaponProficient(monk.weapons, W("Espada Longa")) &&
      R.weaponProficient(by(classes, "Ladino").weapons, W("Rapieira")),
  );
  const rap = R.weaponAttack(
    W("Rapieira"),
    sc(10, 16, 10, 10, 10, 10),
    2,
    true,
  );
  expect(
    "Rapieira com Des 16: +5, 1d8+3 (Acuidade)",
    rap.attack === 5 && rap.damage === "1d8+3",
    JSON.stringify(rap),
  );
  expect(
    "treinamento: Guerreiro usa pesada, Mago nenhuma",
    R.armorTraining(fighter.armor).has("heavy") &&
      R.armorTraining(wizard.armor).size === 0,
  );
  expect(
    "perícias de classe viram ids",
    classes.every(
      (c) =>
        c.skills.any ||
        R.skillIds(c.skills.from, skills).length === c.skills.from.length,
    ),
  );

  const cat = R.catalog(eq);
  const fa = R.itemsFrom(fighter.equipment[0].text, cat);
  expect(
    "equipamento do Guerreiro (A): Cota de Malha, 8 Azagaias e 4 PO",
    fa.items.some((x) => x.item?.name === "Cota de Malha") &&
      fa.items.some((x) => x.item?.name === "Azagaia" && x.qty === 8) &&
      fa.gold === 4,
  );
  const options = [...classes, ...bgs].flatMap((o) => o.equipment);
  const loose = options.flatMap((o) =>
    R.itemsFrom(o.text, cat)
      .items.filter((x) => !x.item)
      .map((x) => x.text),
  );
  expect(
    `itens iniciais casados com o catálogo (sobram só escolhas livres)`,
    loose.length <= 3,
    loose.join(" | "),
  );

  // Despejo de um item: --classe Nome, --antecedente Nome, --especie Nome, --talento Nome, --magia Nome.
  const dumps = {
    "--classe": classes,
    "--antecedente": bgs,
    "--especie": species,
    "--talento": feats,
    "--magia": spells,
  };
  for (const [flag, items] of Object.entries(dumps)) {
    if (!flags.has(flag)) continue;
    const name = args[args.indexOf(flag) + 1];
    const item = items.find((c) => DND.norm(c.name) === DND.norm(name));
    console.log(
      JSON.stringify(
        item,
        (k, v) =>
          k === "description" || (k === "text" && Array.isArray(v))
            ? `[${v.length} parágrafos]`
            : v,
        2,
      ),
    );
  }

  // Guia do Mestre na pasta: confere também ele e a junção com este livro.
  const dmg = path.join(__dirname, "livros", "guia-do-mestre.pdf");
  if (fs.existsSync(dmg))
    await require("./check-dmg2014.js")({
      DND,
      PDF,
      expect,
      file: dmg,
      base: data,
    });

  finish();
})();
