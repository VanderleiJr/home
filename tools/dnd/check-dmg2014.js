// Verificações do Guia do Mestre (2014) para o dnd:check (Node, nunca publicado).
// Chamado pelo check.js: sozinho (PDF do Guia como argumento) ou depois do
// Livro do Jogador, quando também confere a junção (DND.merge) dos dois.
// Os números esperados são contagens e níveis, não conteúdo do livro.

const fs = require("node:fs");

module.exports = async function checkDmg({ DND, PDF, expect, file, base }) {
  const buf = fs.readFileSync(file);
  const ab = buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.length);
  const source = DND.identify(await PDF.sha256(ab));
  console.log("\n📕 Guia do Mestre");
  expect("versão do PDF reconhecida", source?.id === "dmg2014", source?.name);
  if (source?.id !== "dmg2014") return;
  const data = source.extract(await DND.readBook(await PDF.open(ab)));

  expect("deslocamento de página = 1", data.offset === 1, `${data.offset}`);
  expect(
    "15 capítulos no mapa",
    data.outline.children.length === 15,
    `${data.outline.children.length}`,
  );

  // Subclasses: classe de destino, níveis já adaptados a 2024 e magias.
  const subs = data.subclasses;
  expect("2 subclasses", subs.length === 2, subs.map((s) => s.name).join(", "));
  const want = {
    "dominio-da-morte": { class: "clerigo", levels: [3, 3, 3, 6, 8, 17] },
    "quebrador-de-juramento": {
      class: "paladino",
      levels: [3, 3, 7, 15, 20],
    },
  };
  for (const s of subs) {
    const w = want[s.id];
    const levels = s.features.map((f) => f.level);
    expect(
      `${s.name}: classe e níveis`,
      w && s.class === w.class && levels.join() === w.levels.join(),
      `${s.class} [${levels}]`,
    );
    expect(
      `${s.name}: características com texto`,
      s.features.every((f) => f.text.length),
    );
    // Nada antes do 3º nível (regra de 2024 para subclasses).
    const rows = s.spellLists?.[0]?.rows || [];
    expect(
      `${s.name}: magias de subclasse a partir do 3º nível`,
      rows.length >= 4 && rows[0].level === 3,
      rows.map((r) => `${r.level}:${r.spells.length}`).join(" "),
    );
  }

  // Dádivas épicas: talentos "epic-boon" a partir do 19º nível, sem
  // aumento de atributo e sem vazar a folha de rosto da parte seguinte.
  // Combate: mesma leitura de Ação Bônus/Reação do Livro do Jogador.
  const tagged = [...subs.flatMap((s) => s.features), ...data.feats]
    .filter((f) => f.actions)
    .map((f) => `${f.name}=${f.actions.map((a) => a.kind).join("+")}`);
  expect("opções de combate marcadas", tagged.length > 0, tagged.join(", "));

  const boons = data.feats;
  expect("26 dádivas épicas", boons.length === 26, `${boons.length}`);
  expect(
    "dádivas com texto e nível 19",
    boons.every(
      (f) =>
        f.category === "epic-boon" &&
        f.prerequisite.level === 19 &&
        f.text.length &&
        !/PARTE \d/.test(f.text.at(-1).text),
    ),
  );

  if (!base) return;
  // Junção com o Livro do Jogador: subclasse na classe certa, magia achada.
  console.log("\n🔗 Livro do Jogador + Guia do Mestre");
  const merged = DND.merge([base, data]);
  for (const s of subs) {
    const cls = merged.classes.find((c) => c.id === s.class);
    expect(
      `${s.name} entra em ${cls?.name}`,
      cls?.subclasses.some((x) => x.id === s.id),
      `${cls?.subclasses.length} subclasses`,
    );
    const ids = s.spellLists[0].rows.flatMap((r) => r.spells);
    const lost = ids.filter((x) => !merged.spells.some((m) => m.id === x.id));
    expect(
      `${s.name}: magias achadas no Livro do Jogador`,
      !lost.length,
      lost.map((x) => x.name).join(", "),
    );
  }

  // Dádiva repetida: fica a de 2024 (com aumento de atributo), em
  // qualquer ordem de carga; as inéditas do Guia são somadas.
  for (const order of [
    [base, data],
    [data, base],
  ]) {
    const all = DND.merge(order).feats.filter(
      (f) => f.category === "epic-boon",
    );
    const old = all.filter((f) => f.source === "dmg2014");
    const kept = base.feats.filter((f) => f.category === "epic-boon");
    expect(
      `dádivas: 2024 prevalece, 15 inéditas do Guia (${order[0].source} primeiro)`,
      kept.every((k) => all.find((f) => f.id === k.id)?.source === "phb2024") &&
        old.length === 15,
      `${all.length} no total, ${old.length} do Guia`,
    );
  }
};
