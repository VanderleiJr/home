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
};
