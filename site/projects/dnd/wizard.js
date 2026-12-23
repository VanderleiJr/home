/*
  Assistente do d&d.exe: guarda as escolhas do personagem e desenha uma
  etapa por vez. O livro nunca aparece "cru": os dados extraídos viram
  opções (o que dá para escolher), limites (quantas) e números (PV, CA).
  Texto de regra só sob demanda, no botão ⓘ (janela à parte).

  Fluxo: toda mudança passa por update() → recalcula tudo (derive) →
  redesenha a etapa e o resumo. Recalcular do zero é simples e barato
  aqui, e evita que um número fique desatualizado.
*/

/*
  Monta elementos com uma função curta: el("p", { className: "x" }, "texto").
  Tudo vira nó do DOM com textContent, nunca innerHTML: o texto vem de um
  PDF, e assim nada nele pode ser interpretado como HTML.
*/
function el(tag, props = {}, ...children) {
  const node = Object.assign(document.createElement(tag), props);
  for (const [k, v] of Object.entries(props))
    if (k.startsWith("data-") || k.startsWith("aria-")) node.setAttribute(k, v);
  node.append(
    ...children.flat(Infinity).filter((c) => c != null && c !== false),
  );
  return node;
}

const Wizard = (() => {
  const R = Rules;
  const t = (k, v) => i18n.t(`dnd.w.${k}`, v);
  const DRAFT = "dnd-exe:draft"; // versão antiga: um personagem só
  const ROSTER = "dnd-exe:characters";
  const STEPS = [
    "class",
    "origin",
    "abilities",
    "level",
    "spells",
    "equipment",
    "details",
    "sheet",
  ];
  // Alinhamentos: termos do jogo, não texto do livro (chaves dnd.w.align.*).
  const ALIGNMENTS = ["lg", "ng", "cg", "ln", "n", "cn", "le", "ne", "ce"];

  let data = null; // livros juntados (DND.merge)
  let step = "class";
  let c = blank(); // o personagem: só escolhas, nada calculado
  /*
    Vários personagens: cada um guarda as escolhas e a etapa em que
    parou, por id. "current" é o que está aberto no assistente.
  */
  let roster = { current: null, list: {} };
  let notice = ""; // aviso da última importação/exportação
  let panel, summaryBox, stepButtons, sheetBox;

  function blank() {
    return {
      class: null,
      subclass: null,
      level: 1,
      skills: [],
      background: null,
      bonusMode: "2-1",
      bonus: {},
      bgOption: null, // opção fixada pelo antecedente ("Clérigo")
      featPicks: {}, // escolhas dentro de talentos: { "<onde>": [...] }
      species: null,
      size: null,
      traits: {},
      speciesFeat: null,
      speciesSkills: [],
      languages: [],
      method: "standard",
      assign: {}, // atributo → índice no conjunto (padrão ou rolagens)
      points: { str: 8, dex: 8, con: 8, int: 8, wis: 8, cha: 8 },
      manual: { str: 10, dex: 10, con: 10, int: 10, wis: 10, cha: 10 },
      rolls: [],
      feats: {}, // nível → { id, asi: ["str", "str"] }
      style: null,
      masteries: [],
      options: {}, // grupo (invocações…) → [ids]
      hpMethod: "average",
      hpRolls: {},
      landList: null,
      cantrips: [],
      spells: [],
      classGear: "A",
      bgGear: "A",
      bought: [],
      armor: null,
      shield: false,
      details: { name: "", alignment: null, appearance: "", story: "" },
      play: blankPlay(),
    };
  }

  /*
    Estado do jogo (aba Ficha): guarda o que foi GASTO, não o que sobra.
    O máximo (PV, espaços, recursos) sai do derive(); assim, se o nível
    ou a Constituição mudarem, o que resta continua certo sem migração.
  */
  function blankPlay() {
    return {
      damage: 0, // PV perdidos (PV atual = máximo − damage)
      temp: 0, // PV temporários
      hitDiceUsed: 0,
      death: { ok: 0, fail: 0 }, // testes contra a morte
      slotsUsed: [], // por círculo: [1º, 2º, …]
      pactUsed: 0,
      resources: {}, // coluna da tabela da classe → usos gastos
      conditions: [],
      exhaustion: 0,
      inspiration: false,
      concentration: null, // id da magia
      coins: null, // null = ainda o ouro da criação
      items: { added: [], qty: {} }, // veja Rules.inventory
      notes: "",
      turn: null, // veja Rules.turnOf: o que já foi gasto no turno
    };
  }

  // Junta um personagem salvo (talvez de uma versão antiga) ao modelo
  // atual: campos novos ganham o valor padrão em vez de undefined.
  const revive = (saved) => ({
    ...blank(),
    ...saved,
    details: { ...blank().details, ...saved?.details },
    play: { ...blankPlay(), ...saved?.play },
  });

  // ---------- Guardar os personagens (só neste navegador) ----------

  // Id curto e único o bastante para uma lista local: hora + sorteio.
  const newId = () =>
    Date.now().toString(36) + Math.random().toString(36).slice(2, 6);

  // localStorage pode faltar (aba anônima, bloqueado): sem ele o
  // assistente funciona igual, só não lembra na próxima visita.
  function saveDraft() {
    roster.list[roster.current] = { step, c, updated: Date.now() };
    try {
      localStorage.setItem(ROSTER, JSON.stringify(roster));
    } catch {}
  }
  function loadDraft() {
    try {
      const saved = JSON.parse(localStorage.getItem(ROSTER));
      if (saved?.list) roster = saved;
      // Migra o rascunho único das versões anteriores para a lista.
      const old = JSON.parse(localStorage.getItem(DRAFT));
      if (old?.c) {
        const id = newId();
        roster.list[id] = { ...old, updated: Date.now() };
        roster.current ??= id;
        localStorage.removeItem(DRAFT);
      }
    } catch {}
    if (!roster.list[roster.current])
      roster.current = Object.keys(roster.list)[0] || null;
    if (roster.current) openCharacter(roster.current, false);
    else {
      // Primeira visita: um personagem em branco, salvo na 1ª escolha.
      roster.current = newId();
      roster.list[roster.current] = { step, c, updated: Date.now() };
    }
  }
  function openCharacter(id, redraw = true) {
    const saved = roster.list[id];
    if (!saved) return;
    roster.current = id;
    c = revive(saved.c);
    step = STEPS.includes(saved.step) ? saved.step : "class";
    if (redraw) update(() => {});
  }
  function newCharacter(chosen = blank(), at = "class") {
    roster.current = newId();
    c = revive(chosen);
    step = at;
    update(() => {});
  }
  // Excluir o último deixa um personagem em branco no lugar.
  function deleteCharacter() {
    delete roster.list[roster.current];
    const next = Object.keys(roster.list)[0];
    if (next) openCharacter(next);
    else newCharacter();
  }
  // Nome para listas: o nome dado nos detalhes ou "Classe N".
  function label(ch) {
    if (ch.details?.name) return ch.details.name;
    const cls = data && byId(data.classes, ch.class);
    return cls ? `${cls.name} ${ch.level}` : t("newCharacter");
  }

  // ---------- Cálculo: das escolhas para a ficha ----------

  const byId = (list, id) => list.find((x) => x.id === id);
  const sum = (o) => Object.values(o).reduce((a, b) => a + b, 0);

  function baseScores() {
    if (c.method === "pointbuy") return { ...c.points };
    if (c.method === "manual") return { ...blank().manual, ...c.manual };
    const pool = c.method === "roll" ? c.rolls : R.STANDARD_ARRAY;
    const out = {};
    for (const a of R.ABILITIES) out[a] = pool[c.assign[a]] ?? 8;
    return out;
  }

  // Talentos ganhos em ordem: origem (antecedente), espécie, nível a nível.
  function featList(d) {
    const out = [];
    if (d.bg?.feat)
      out.push({ where: "bg", id: d.bg.feat.id, option: d.bg.feat.option });
    if (c.speciesFeat) out.push({ where: "species", id: c.speciesFeat });
    for (const lv of d.featLevels)
      if (c.feats[lv]?.id)
        out.push({ where: lv, id: c.feats[lv].id, asi: c.feats[lv].asi });
    if (c.style) out.push({ where: "style", id: c.style });
    return out
      .map((f) => ({ ...f, feat: byId(data.feats, f.id) }))
      .filter((f) => f.feat);
  }

  function derive() {
    const d = {};
    d.cls = byId(data.classes, c.class);
    d.sub = d.cls && byId(d.cls.subclasses, c.subclass);
    d.bg = byId(data.backgrounds, c.background);
    d.sp = byId(data.species, c.species);
    d.ms = d.cls
      ? R.milestones(d.cls.progression)
      : { subclass: [], asi: [], epic: [], style: [] };
    d.featLevels = [...d.ms.asi, ...d.ms.epic]
      .filter((lv) => lv <= c.level)
      .sort((a, b) => a - b);
    d.base = baseScores();
    // Aumentos na ordem: antecedente (até 20), depois talentos.
    const inc = Object.entries(c.bonus)
      .filter(([, v]) => v)
      .map(([ability, amount]) => ({ ability, amount, max: 20 }));
    d.scoresAt = {}; // atributos antes de cada nível de talento (pré-requisitos)
    let running = R.scoresWith(d.base, inc);
    for (const lv of d.featLevels) {
      d.scoresAt[lv] = running;
      const pick = c.feats[lv];
      const feat = pick && byId(data.feats, pick.id);
      if (feat?.asi)
        running = R.scoresWith(
          running,
          (pick.asi || [])
            .filter(Boolean)
            .map((ability) => ({ ability, amount: 1, max: feat.asi.max })),
        );
    }
    d.scores = running;
    d.mods = Object.fromEntries(
      R.ABILITIES.map((a) => [a, R.mod(d.scores[a])]),
    );
    d.prof = R.proficiency(c.level);
    d.feats = featList(d);
    d.at = d.cls && R.progressionAt(d.cls.progression, c.level);
    d.casting = d.cls && R.casting(d.cls, d.sub, c.level);
    if (d.casting) {
      d.casting.dc = R.spellSaveDC(d.prof, d.mods[d.casting.ability]);
      d.casting.attack = R.spellAttack(d.prof, d.mods[d.casting.ability]);
    }
    d.granted = d.sub ? R.grantedSpells(d.sub, c.level, c.landList) : [];
    // Magias de características, traços e talentos (Marca do Predador,
    // linhagem élfica, Telepático…): sempre à mão, fora do limite.
    d.featureSpells = R.featureSpells({
      cls: d.cls,
      sub: d.sub,
      level: c.level,
      options: c.options,
      species: d.sp,
      traits: c.traits,
      feats: d.feats.map((f) => f.feat),
    }).filter((x) => !d.granted.includes(x.id));
    d.free = [...d.granted, ...d.featureSpells.map((x) => x.id)];
    d.hp =
      d.cls &&
      R.hitPoints({
        hitDie: d.cls.hitDie,
        level: c.level,
        con: d.mods.con,
        rolls:
          c.hpMethod === "roll"
            ? Array.from({ length: c.level - 1 }, (_, k) => c.hpRolls[k + 2])
            : [],
      });
    // Perícias: classe + antecedente + escolhas de talento/espécie.
    d.skills = new Set([
      ...c.skills,
      ...(d.bg?.skills || []),
      ...c.speciesSkills,
      ...Object.values(c.featPicks)
        .flat()
        .filter((id) => data.skills.some((s) => s.id === id)),
    ]);
    // Equipamento: opção da classe + do antecedente + compras.
    d.catalog = R.catalog(data.equipment);
    const gear = (owner, opt) => {
      const o = owner?.equipment?.find((e) => e.option === opt);
      return o ? R.itemsFrom(o.text, d.catalog) : { items: [], gold: 0 };
    };
    const cg = gear(d.cls, c.classGear);
    const bgg = gear(d.bg, c.bgGear);
    const bought = c.bought
      .map((id) => d.catalog.find((i) => i.id === id))
      .filter(Boolean);
    d.items = [
      ...cg.items,
      ...bgg.items,
      ...bought.map((item) => ({
        item,
        qty: 1,
        text: item.name,
        bought: true,
      })),
    ];
    d.gold = cg.gold + bgg.gold;
    d.spent = bought.reduce((s, i) => s + (i.cost?.cp || 0), 0) / 100;
    // O que o personagem carrega agora: a criação + as mudanças da mesa.
    // Armadura e armas saem daqui, então um item achado no jogo conta na CA.
    d.carried = R.inventory(d.items, c.play.items, d.catalog);
    d.owned = (kind) =>
      d.carried.filter((x) => x.item?.kind === kind).map((x) => x.item);
    d.trained = R.armorTraining(d.cls?.armor);
    const armor = d
      .owned("armor")
      .find((a) => a.id === c.armor && a.category !== "shield");
    const shield =
      c.shield && d.owned("armor").find((a) => a.category === "shield");
    d.armor = armor;
    d.ac = R.armorClass({
      armor,
      shield,
      scores: d.scores,
      unarmored: d.cls?.unarmored,
      // Talentos com bônus de CA (Defensivo: só vestindo armadura).
      bonus: d.feats.reduce(
        (n, f) =>
          n +
          (f.feat.ac && (!f.feat.ac.armored || armor) ? f.feat.ac.bonus : 0),
        0,
      ),
    });
    d.attacks = [
      ...new Map(d.owned("weapon").map((w) => [w.id, w])).values(),
    ].map((w) => ({
      weapon: w,
      ...R.weaponAttack(
        w,
        d.scores,
        d.prof,
        R.weaponProficient(d.cls?.weapons, w),
      ),
    }));
    d.pending = pending(d);
    return d;
  }

  // Quantos itens de cada grupo de opções (invocações…) a tabela permite.
  function optionLimit(d, group) {
    if (!d.at) return null;
    const first = R.norm(group.name).split(" ")[0];
    const col = Object.keys(d.at.values).find((k) =>
      R.norm(k).startsWith(first),
    );
    return col ? parseInt(d.at.values[col], 10) || 0 : null;
  }

  function masteryLimit(d) {
    if (!d.at) return 0;
    const col = Object.keys(d.at.values).find((k) =>
      /^maestria/.test(R.norm(k)),
    );
    return col ? parseInt(d.at.values[col], 10) || 0 : 0;
  }

  // Listas de magias de um talento (Iniciado em Magia): o antecedente
  // pode fixar uma ("Clérigo"); senão, a pessoa escolhe.
  function featSpellList(f) {
    if (f.option) return R.norm(f.option).replace(/\s+/g, "-");
    return c.featPicks[`${f.where}:list`]?.[0] || null;
  }
  // Quantas magias de 1º círculo o talento deixa escolher: um número ou
  // "prof" (Conjurador Ritualista: tantas quanto o Bônus de Proficiência).
  const featLevel1 = (g, d) => (g.level1 === "prof" ? d.prof : g.level1 || 0);
  /*
    De onde saem as opções de magia de um talento: a lista de uma classe
    (Iniciado em Magia), uma ou duas escolas (Tocado por Fadas/Sombras)
    ou as magias de ritual (Conjurador Ritualista), de qualquer lista.
  */
  function featSpellPool(f) {
    const g = f.feat.spells;
    if (g.lists?.length) {
      const listId = featSpellList(f);
      return listId
        ? data.spells.filter((s) => s.classes.includes(listId))
        : null;
    }
    return data.spells.filter(
      (s) =>
        (!g.schools || g.schools.includes(s.school)) && (!g.ritual || s.ritual),
    );
  }

  /*
    Pendências: o que falta escolher (ou passou do limite). Cada uma
    aponta a etapa, para o resumo virar uma lista de atalhos.
  */
  function pending(d) {
    const out = [];
    const need = (stepId, text) => out.push({ step: stepId, text });
    const limit = (stepId, label, chosen, max) => {
      const left = R.remaining(chosen, max);
      if (left > 0) need(stepId, t("pickMore", { n: left, what: label }));
      if (left < 0) need(stepId, t("pickLess", { n: -left, what: label }));
    };
    if (!d.cls) need("class", t("needClass"));
    else limit("class", t("skills"), c.skills, d.cls.skills.choose);
    if (!d.bg) need("origin", t("needBackground"));
    else if (!R.backgroundBonusValid(c.bonus, d.bg.abilities))
      need("origin", t("needBonus"));
    if (!d.sp) need("origin", t("needSpecies"));
    else {
      if (d.sp.sizes.length > 1 && !c.size) need("origin", t("needSize"));
      for (const tr of d.sp.traits)
        if (tr.options && !c.traits[tr.name])
          need("origin", t("needTrait", { name: tr.name }));
      for (const tr of d.sp.traits) {
        if (tr.grants?.feat && !c.speciesFeat)
          need("origin", t("needFeat", { name: tr.name }));
        if (tr.grants?.skills)
          limit("origin", tr.name, c.speciesSkills, tr.grants.skills);
      }
    }
    limit("origin", t("languages"), c.languages, R.LANGUAGES);
    for (const gr of toolGroups(d))
      limit(gr.step, gr.label, toolPicks(gr), gr.tc.count);
    if (c.method === "pointbuy") {
      const pb = R.pointBuy(c.points);
      if (!pb.valid) need("abilities", t("overBudget"));
    } else if (c.method === "manual") {
      // Valores digitados: sem limite de pontos, a mesa é quem decide.
    } else {
      const pool = c.method === "roll" ? c.rolls : R.STANDARD_ARRAY;
      const used = R.ABILITIES.map((a) => c.assign[a]);
      if (pool.length < 6) need("abilities", t("needRolls"));
      else if (used.some((k) => k == null) || new Set(used).size < 6)
        need("abilities", t("needAssign"));
    }
    if (d.cls) {
      if (d.ms.subclass[0] <= c.level && !d.sub)
        need("level", t("needSubclass"));
      for (const lv of d.featLevels) {
        const pick = c.feats[lv];
        const feat = pick && byId(data.feats, pick.id);
        if (!feat) need("level", t("needLevelFeat", { level: lv }));
        else if (
          feat.asi &&
          (pick.asi || []).filter(Boolean).length < asiCount(feat)
        )
          need("level", t("needAsi", { level: lv }));
      }
      if (d.ms.style[0] <= c.level && !c.style) need("level", t("needStyle"));
      const ml = masteryLimit(d);
      if (ml) limit("level", t("masteries"), c.masteries, ml);
      for (const g of d.cls.optionGroups || []) {
        const max = optionLimit(d, g);
        if (max != null) limit("level", g.name, c.options[g.id] || [], max);
      }
      if (c.hpMethod === "roll")
        for (let lv = 2; lv <= c.level; lv++)
          if (!c.hpRolls[lv]) {
            need("level", t("needHpRolls"));
            break;
          }
    }
    if (d.casting) {
      limit("spells", t("cantrips"), c.cantrips, d.casting.cantrips);
      limit("spells", t("prepared"), c.spells, d.casting.prepared);
      if ((d.sub?.spellLists?.length || 0) > 1 && !c.landList)
        need("spells", t("needLand"));
    }
    for (const f of d.feats.filter((f) => f.feat.spells)) {
      if (f.feat.spells.lists?.length && !featSpellList(f))
        need("spells", t("needFeatList", { name: f.feat.name }));
      limit(
        "spells",
        `${f.feat.name}: ${t("cantrips")}`,
        c.featPicks[`${f.where}:cantrips`] || [],
        f.feat.spells.cantrips,
      );
      limit(
        "spells",
        `${f.feat.name}: ${t("level1")}`,
        c.featPicks[`${f.where}:spells`] || [],
        featLevel1(f.feat.spells, d),
      );
    }
    if (d.spent > d.gold) need("equipment", t("overGold"));
    if (d.armor && !d.trained.has(d.armor.category))
      need("equipment", t("untrained", { name: d.armor.name }));
    return out;
  }

  // Quantos aumentos +1 um talento dá: [2,1] = dois +1 (ou +2 num só).
  const asiCount = (feat) =>
    feat.asi.amounts.includes(2) ? 2 : feat.asi.amounts[0];

  // ---------- Peças de interface ----------

  let uid = 0;
  const nextId = () => `w-${++uid}`;

  // <select> com rótulo; options = [{ value, label, disabled }].
  function choice(label, options, value, onChange, { id, empty = true } = {}) {
    const sel = el(
      "select",
      { id: id || nextId(), onchange: (e) => onChange(e.target.value || null) },
      empty ? el("option", { value: "" }, t("choose")) : null,
      options.map((o) =>
        el(
          "option",
          {
            value: o.value,
            disabled: !!o.disabled,
            selected: o.value === value,
          },
          o.label,
        ),
      ),
    );
    return el("label", { className: "w-field" }, el("span", {}, label), sel);
  }

  /*
    Caixas de marcar com limite: ao atingir o limite, as não marcadas
    ficam desabilitadas (o limite aparece também na legenda).
  */
  function checks(legend, items, chosen, max, onChange, { name } = {}) {
    const full = max != null && chosen.length >= max;
    return el(
      "fieldset",
      { className: "w-checks" },
      el(
        "legend",
        {},
        legend,
        max != null ? ` (${chosen.length}/${max})` : ` (${chosen.length})`,
      ),
      el(
        "div",
        { className: "w-grid" },
        items.map((it) => {
          const on = chosen.includes(it.value);
          const box = el("input", {
            type: "checkbox",
            id: `${name || "c"}-${it.value}`,
            checked: on,
            disabled: it.disabled || (full && !on),
            onchange: (e) =>
              onChange(
                e.target.checked
                  ? [...chosen, it.value]
                  : chosen.filter((v) => v !== it.value),
              ),
          });
          const row = el("label", { className: "w-check" }, box, " ", it.label);
          return it.more
            ? el("div", { className: "w-item" }, row, it.more)
            : row;
        }),
      ),
    );
  }

  function radios(legend, items, value, onChange, name) {
    return el(
      "fieldset",
      { className: "w-radios" },
      el("legend", {}, legend),
      items.map((it) =>
        el(
          "label",
          { className: "w-check" },
          el("input", {
            type: "radio",
            name,
            id: `${name}-${it.value}`,
            value: it.value,
            checked: it.value === value,
            onchange: () => onChange(it.value),
          }),
          " ",
          it.label,
        ),
      ),
    );
  }

  // Texto do livro só sob demanda, numa janela à parte (veja info()).
  const paragraph = (p) =>
    el(
      "p",
      {},
      p.lead ? el("strong", {}, p.lead + " ") : null,
      p.bullet ? "• " : "",
      p.text,
    );
  /*
    Botão ⓘ que abre o texto numa janela própria (a .win-info do HTML),
    em vez de expandir dentro da etapa: assim o criador não muda de
    tamanho a cada clique. A janela é uma .window comum, então o
    desktop.js já cuida de arrastar, trazer para a frente e fechar.
  */
  function more(title, paragraphs, label = `ⓘ ${t("details")}`) {
    if (!paragraphs?.length) return null;
    return el(
      "button",
      {
        type: "button",
        className: "w-info-btn",
        title: t("infoAbout", { name: title }),
        "aria-label": t("infoAbout", { name: title }),
        "aria-haspopup": "dialog",
        onclick: (e) => openInfo(title, paragraphs, e.currentTarget),
      },
      label,
    );
  }

  let infoOpener = null;
  function openInfo(title, paragraphs, opener) {
    const win = document.querySelector("[data-info]");
    win.querySelector("[data-info-title]").textContent = title;
    const body = win.querySelector("[data-info-body]");
    body.replaceChildren(...paragraphs.map(paragraph));
    body.scrollTop = 0;
    infoOpener = opener;
    // Aberta da ficha, a janela veste o estilo dela; do criador, o Win98.
    const sheet = opener?.closest(".win-sheet");
    if (sheet) win.dataset.theme = sheet.dataset.theme;
    else delete win.dataset.theme;
    desktop.open(win);
    placeInfo();
    // Foco no ✕: quem usa teclado já está "dentro" da janela.
    win.querySelector("[data-info-close]").focus();
  }

  /*
    A janela aparece colada no ⓘ clicado: logo abaixo dele, ou acima
    se embaixo não couber. getBoundingClientRect dá a posição do botão
    na tela (já descontada a rolagem), a mesma referência do
    position: fixed, então funciona igual no PC, tablet e celular.
    Math.min/max prendem a janela dentro da tela, longe da taskbar.
  */
  const GAP = 6;
  const body = (win) => win.querySelector("[data-info-body]");
  const MARGIN = 8;
  function placeInfo() {
    const win = document.querySelector("[data-info]");
    if (win.hidden || !infoOpener?.isConnected) return;
    // Arrastar deixa um deslocamento: cada abertura começa do zero.
    win.style.removeProperty("--drag-x");
    win.style.removeProperty("--drag-y");
    const taskbar = document.querySelector(".taskbar")?.offsetHeight ?? 0;
    const bottom = innerHeight - taskbar - MARGIN;
    const btn = infoOpener.getBoundingClientRect();
    const below = bottom - (btn.bottom + GAP);
    const above = btn.top - GAP - MARGIN;
    const downward = below >= 220 || below >= above;
    /*
      Limita o texto ao espaço do lado escolhido. Duas medidas: a
      primeira dá a altura da moldura (barra de título, bordas), que é
      descontada na segunda.
    */
    const room = downward ? below : above;
    win.style.setProperty("--info-max", `${room}px`);
    const frame = win.offsetHeight - body(win).offsetHeight;
    win.style.setProperty("--info-max", `${Math.max(120, room - frame)}px`);
    const width = win.offsetWidth;
    const height = win.offsetHeight;
    win.style.left = `${Math.max(MARGIN, Math.min(btn.left, innerWidth - width - MARGIN))}px`;
    win.style.top = `${
      downward
        ? Math.min(btn.bottom + GAP, bottom - height)
        : Math.max(MARGIN, btn.top - GAP - height)
    }px`;
  }
  addEventListener("resize", placeInfo);
  // A página (ou a área das janelas) rolou: a janela acompanha o botão.
  addEventListener(
    "scroll",
    (e) => e.target.closest?.("[data-info]") || placeInfo(),
    true,
  );

  // Ao fechar (✕ ou Esc), o foco volta ao ⓘ que abriu a janela.
  function closeInfo() {
    const win = document.querySelector("[data-info]");
    if (win.hidden) return;
    desktop.close(win);
    infoOpener?.isConnected && infoOpener.focus();
  }
  document.querySelector("[data-info-close]")?.addEventListener("click", () => {
    infoOpener?.isConnected && infoOpener.focus();
  });
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape") closeInfo();
  });

  const signed = (n) => (n >= 0 ? `+${n}` : `−${-n}`);
  const abilityName = (a) => i18n.t(`dnd.ability.${a}`);
  const abilityShort = (a) => i18n.t(`dnd.abilityShort.${a}`);

  // ---------- Etapa 1: classe ----------

  function stepClass(d) {
    const out = [
      el(
        "div",
        { className: "w-cards" },
        data.classes.map((cl) =>
          el(
            "label",
            { className: `w-card${cl.id === c.class ? " is-on" : ""}` },
            el("input", {
              type: "radio",
              name: "class",
              id: `class-${cl.id}`,
              checked: cl.id === c.class,
              onchange: () =>
                update(() => {
                  c.class = cl.id;
                  c.subclass = null;
                  c.skills = [];
                  c.feats = {};
                  c.style = null;
                  c.masteries = [];
                  c.options = {};
                  c.cantrips = [];
                  c.spells = [];
                  c.classGear = "A";
                  c.armor = null;
                  delete c.featPicks["class-tool:prof"];
                  delete c.featPicks["class-tool:typed"];
                }),
            }),
            el("strong", {}, cl.name),
            el(
              "small",
              {},
              `d${cl.hitDie} · ${cl.primaryAbility.map(abilityShort).join("/")}`,
            ),
          ),
        ),
      ),
    ];
    if (!d.cls) return out;
    const cl = d.cls;
    const skillPool = cl.skills.any
      ? data.skills.map((s) => s.id)
      : R.skillIds(cl.skills.from, data.skills);
    out.push(
      el("p", { className: "w-tagline" }, cl.tagline),
      el(
        "dl",
        { className: "w-facts" },
        el("dt", {}, t("hitDie")),
        el("dd", {}, `d${cl.hitDie}`),
        el("dt", {}, t("primary")),
        el("dd", {}, cl.primaryAbility.map(abilityName).join(" / ")),
        el("dt", {}, t("saves")),
        el("dd", {}, cl.savingThrows.map(abilityName).join(", ")),
        el("dt", {}, t("weapons")),
        el("dd", {}, cl.weapons || "—"),
        el("dt", {}, t("armor")),
        el("dd", {}, cl.armor || "—"),
        cl.tools ? [el("dt", {}, t("tools")), el("dd", {}, cl.tools)] : null,
        cl.spellcasting
          ? [
              el("dt", {}, t("casting")),
              el("dd", {}, abilityName(cl.spellcasting.ability)),
            ]
          : null,
      ),
      more(cl.name, cl.description),
      checks(
        t("classSkills"),
        skillPool.map((id) => {
          const s = byId(data.skills, id);
          const fromBg = d.bg?.skills.includes(id);
          return {
            value: id,
            label: `${s.name} (${abilityShort(s.ability)})${fromBg ? " · " + t("fromBackground") : ""}`,
            disabled: fromBg,
          };
        }),
        c.skills,
        cl.skills.choose,
        (v) => update(() => (c.skills = v)),
        { name: "skill" },
      ),
      ...groupsAt(d, "class").map(toolChecks),
      ...typedFields(groupsAt(d, "class")),
    );
    return out;
  }

  // ---------- Etapa 2: origem (antecedente, espécie, idiomas) ----------

  function stepOrigin(d) {
    const out = [];
    out.push(
      el("h3", {}, t("background")),
      choice(
        t("background"),
        data.backgrounds.map((b) => ({ value: b.id, label: b.name })),
        c.background,
        (v) =>
          update(() => {
            c.background = v;
            c.bonus = {};
            c.bgGear = "A";
            c.skills = c.skills.filter(
              (s) => !byId(data.backgrounds, v)?.skills.includes(s),
            );
            for (const k of Object.keys(c.featPicks))
              if (/^bg(-tool)?:/.test(k)) delete c.featPicks[k];
          }),
        { id: "bg" },
      ),
    );
    if (d.bg) {
      const bg = d.bg;
      out.push(
        el(
          "dl",
          { className: "w-facts" },
          el("dt", {}, t("feat")),
          el(
            "dd",
            {},
            bg.feat
              ? bg.feat.name + (bg.feat.option ? ` (${bg.feat.option})` : "")
              : "—",
          ),
          el("dt", {}, t("skills")),
          el(
            "dd",
            {},
            bg.skills.map((id) => byId(data.skills, id)?.name).join(", "),
          ),
          el("dt", {}, t("tools")),
          el("dd", {}, bg.tool || "—"),
        ),
        more(bg.name, bg.description),
        bonusPicker(bg),
        ...groupsAt(d, "origin", ["bg-tool", "bg"]).map(toolChecks),
        featInfo(d, "bg"),
        // Instrumentos/kits digitados de todas as origens num quadro só.
        ...typedFields(groupsAt(d, "origin")),
      );
    }
    out.push(
      el("h3", {}, t("species")),
      choice(
        t("species"),
        data.species.map((s) => ({ value: s.id, label: s.name })),
        c.species,
        (v) =>
          update(() => {
            c.species = v;
            c.size = null;
            c.traits = {};
            c.speciesFeat = null;
            c.speciesSkills = [];
            for (const k of Object.keys(c.featPicks))
              if (k.startsWith("species:")) delete c.featPicks[k];
          }),
        { id: "species" },
      ),
    );
    if (d.sp) {
      const sp = d.sp;
      out.push(
        el(
          "dl",
          { className: "w-facts" },
          el("dt", {}, t("type")),
          el("dd", {}, sp.creatureType),
          el("dt", {}, t("speed")),
          el("dd", {}, t("meters", { n: sp.speed })),
        ),
        more(sp.name, sp.description),
      );
      if (sp.sizes.length > 1)
        out.push(
          choice(
            t("size"),
            sp.sizes.map((s) => ({ value: s, label: s })),
            c.size,
            (v) => update(() => (c.size = v)),
            { id: "size" },
          ),
        );
      for (const tr of sp.traits) {
        out.push(
          el(
            "div",
            { className: "w-trait" },
            // Nome e ⓘ na 1ª linha; a escolha (se houver) na linha de baixo.
            el("strong", {}, tr.name),
            " ",
            more(tr.name, tr.text, "ⓘ"),
            tr.options
              ? choice(
                  t("option"),
                  tr.options.map((o) => ({ value: o.name, label: o.name })),
                  c.traits[tr.name],
                  (v) => update(() => (c.traits[tr.name] = v)),
                  { id: `trait-${R.norm(tr.name).replace(/\W+/g, "-")}` },
                )
              : null,
          ),
        );
        if (tr.grants?.feat)
          out.push(
            choice(
              t("originFeat"),
              data.feats
                .filter((f) => f.category === tr.grants.feat)
                .map((f) => ({
                  value: f.id,
                  label: f.name,
                  disabled: f.id === d.bg?.feat?.id && !f.repeatable,
                })),
              c.speciesFeat,
              (v) =>
                update(() => {
                  c.speciesFeat = v;
                  for (const k of Object.keys(c.featPicks))
                    if (k.startsWith("species:")) delete c.featPicks[k];
                }),
              { id: "species-feat" },
            ),
          );
        if (tr.grants?.skills)
          out.push(
            checks(
              tr.name,
              data.skills.map((s) => ({
                value: s.id,
                label: s.name,
                disabled: d.skills.has(s.id) && !c.speciesSkills.includes(s.id),
              })),
              c.speciesSkills,
              tr.grants.skills,
              (v) => update(() => (c.speciesSkills = v)),
              { name: "sp-skill" },
            ),
          );
      }
      out.push(
        ...groupsAt(d, "origin", ["species"]).map(toolChecks),
        featInfo(d, "species"),
      );
    }
    out.push(
      el("h3", {}, t("languages")),
      el("p", {}, t("languagesHint", { n: R.LANGUAGES })),
      checks(
        t("languages"),
        data.languages
          .filter((l) => !l.rare && l.id !== "comum")
          .map((l) => ({ value: l.id, label: l.name })),
        c.languages,
        R.LANGUAGES,
        (v) => update(() => (c.languages = v)),
        { name: "lang" },
      ),
    );
    return out;
  }

  // +2/+1 ou +1/+1/+1 nos três atributos do antecedente.
  function bonusPicker(bg) {
    const opts = bg.abilities.map((a) => ({ value: a, label: abilityName(a) }));
    const two = Object.keys(c.bonus).find((a) => c.bonus[a] === 2) || null;
    const one = Object.keys(c.bonus).find((a) => c.bonus[a] === 1) || null;
    return el(
      "div",
      { className: "w-bonus" },
      radios(
        t("bonus"),
        [
          { value: "2-1", label: t("bonus21") },
          { value: "1-1-1", label: t("bonus111") },
        ],
        c.bonusMode,
        (v) =>
          update(() => {
            c.bonusMode = v;
            c.bonus =
              v === "1-1-1"
                ? Object.fromEntries(bg.abilities.map((a) => [a, 1]))
                : {};
          }),
        "bonus",
      ),
      c.bonusMode === "2-1"
        ? [
            choice(
              "+2",
              opts.map((o) => ({ ...o, disabled: o.value === one })),
              two,
              (v) =>
                update(() => {
                  c.bonus = one && one !== v ? { [one]: 1 } : {};
                  if (v) c.bonus[v] = 2;
                }),
              { id: "bonus2" },
            ),
            choice(
              "+1",
              opts.map((o) => ({ ...o, disabled: o.value === two })),
              one,
              (v) =>
                update(() => {
                  c.bonus = two && two !== v ? { [two]: 2 } : {};
                  if (v) c.bonus[v] = 1;
                }),
              { id: "bonus1" },
            ),
          ]
        : el(
            "p",
            {},
            bg.abilities.map((a) => `${abilityName(a)} +1`).join(" · "),
          ),
    );
  }

  /*
    Escolhas de proficiência com ferramenta/perícia do personagem, cada
    uma com sua origem: classe ("Escolha 3 Instrumentos Musicais"),
    antecedente ("Escolha um tipo de…") e talentos de origem (Habilidoso,
    Músico). As escolhas ficam em c.featPicks["<where>:prof"] (caixas) e
    ["<where>:typed"] (digitadas).
  */
  function toolGroups(d) {
    const out = [];
    if (d.cls?.toolChoice)
      out.push({
        where: "class-tool",
        step: "class",
        label: d.cls.name,
        tc: d.cls.toolChoice,
      });
    if (d.bg?.toolChoice)
      out.push({
        where: "bg-tool",
        step: "origin",
        label: d.bg.name,
        tc: d.bg.toolChoice,
      });
    for (const f of d.feats)
      if (f.feat.proficiencies && (f.where === "bg" || f.where === "species"))
        out.push({
          where: f.where,
          step: "origin",
          label: f.feat.name,
          tc: f.feat.proficiencies,
          feat: f.feat,
        });
    return out.map((gr) => ({ ...gr, items: toolItems(d, gr) }));
  }

  // Caixas de marcar de um grupo: perícias, ferramentas, só as de artesão.
  // Instrumentos e kits de jogos não entram: o livro não lista os tipos,
  // então eles viram campos de texto (veja typedFields).
  function toolItems(d, { where, tc }) {
    const chosen = c.featPicks[`${where}:prof`] || [];
    const items = [];
    if (tc.kinds.includes("skill"))
      items.push(
        ...data.skills.map((s) => ({
          value: s.id,
          label: s.name,
          disabled: d.skills.has(s.id) && !chosen.includes(s.id),
        })),
      );
    if (tc.kinds.includes("tool") || tc.kinds.includes("artisan"))
      items.push(
        ...data.equipment.tools
          .filter((x) => tc.kinds.includes("tool") || x.kind === "artisan")
          .map((x) => ({ value: x.id, label: x.name })),
      );
    return items;
  }

  // Marcados que ainda estão na lista do grupo (personagens salvos por
  // versões antigas podem ter caixas que não existem mais) + digitados.
  const checked = (gr) =>
    (c.featPicks[`${gr.where}:prof`] || []).filter((v) =>
      gr.items.some((i) => i.value === v),
    );
  const typedOf = (gr) => c.featPicks[`${gr.where}:typed`] || [];
  const toolPicks = (gr) => [...checked(gr), ...typedOf(gr).filter(Boolean)];
  const typedKind = (gr) =>
    ["instrument", "games"].find((k) => gr.tc.kinds.includes(k));

  // Caixas de marcar de um grupo (limite = total − o que já foi digitado).
  function toolChecks(gr) {
    if (!gr.items.length) return null;
    const key = `${gr.where}:prof`;
    return checks(
      gr.feat ? gr.label : t("tools"),
      gr.items,
      checked(gr),
      gr.tc.count - typedOf(gr).filter(Boolean).length,
      (v) => update(() => (c.featPicks[key] = v)),
      { name: key.replace(":", "-") },
    );
  }

  /*
    Campos de texto de todos os grupos de uma etapa, juntos por tipo: o
    Artista, por exemplo, ganha 1 instrumento do antecedente e 3 do talento
    Músico, e aparece um quadro só com 4 campos (a dica diz de onde vem
    cada parte). Cada campo continua salvo no grupo de origem.
  */
  function typedFields(groups) {
    const out = [];
    for (const kind of ["instrument", "games"]) {
      const mine = groups.filter((gr) => typedKind(gr) === kind);
      if (!mine.length) continue;
      const fields = [];
      let done = 0;
      let total = 0;
      for (const gr of mine) {
        const typed = typedOf(gr);
        const filled = typed.filter(Boolean).length;
        const left = gr.tc.count - checked(gr).length;
        done += checked(gr).length + filled;
        total += gr.tc.count;
        // Campos que sobram depois das caixas marcadas (no mínimo os já
        // preenchidos, para nada sumir se a pessoa marcar outra caixa).
        for (let k = 0; k < Math.max(left, filled); k++)
          fields.push(
            el("input", {
              type: "text",
              id: `${gr.where}-typed-${k}`,
              value: typed[k] || "",
              placeholder: t(`typed.${kind}`),
              title: gr.label,
              "aria-label": `${gr.label} ${k + 1}`,
              maxLength: 40,
              // change (não input): redesenha só ao sair do campo.
              onchange: (e) =>
                update(() => {
                  const next = [...typed];
                  next[k] = e.target.value.trim();
                  c.featPicks[`${gr.where}:typed`] = next;
                }),
            }),
          );
      }
      out.push(
        el(
          "fieldset",
          { className: "w-typed" },
          el("legend", {}, `${t(`typedLegend.${kind}`)} (${done}/${total})`),
          mine.length > 1
            ? el(
                "p",
                { className: "w-hint" },
                mine.map((gr) => `${gr.label}: ${gr.tc.count}`).join(" · "),
              )
            : null,
          ...fields,
        ),
      );
    }
    return out;
  }

  // ⓘ do talento de origem que dá proficiências (Habilidoso, Músico…).
  function featInfo(d, where) {
    const f = d.feats.find((x) => x.where === where);
    return f?.feat.proficiencies ? more(f.feat.name, f.feat.text) : null;
  }

  // Grupos de uma etapa (e de uma origem: "bg", "species"…).
  const groupsAt = (d, step, where) =>
    toolGroups(d).filter(
      (gr) => gr.step === step && (!where || where.includes(gr.where)),
    );

  // ---------- Etapa 3: atributos ----------

  function stepAbilities(d) {
    const out = [
      radios(
        t("method"),
        [
          {
            value: "standard",
            label: t("standard", { list: R.STANDARD_ARRAY.join(", ") }),
          },
          { value: "pointbuy", label: t("pointBuy", { n: R.POINT_BUDGET }) },
          { value: "roll", label: t("roll") },
          { value: "manual", label: t("manual") },
        ],
        c.method,
        (v) =>
          update(() => {
            // Manual começa com os valores do método anterior: dá para
            // rolar ou distribuir e depois só ajustar à mão.
            if (v === "manual") c.manual = baseScores();
            c.method = v;
            c.assign = {};
          }),
        "method",
      ),
    ];
    if (c.method === "roll")
      out.push(
        el(
          "p",
          { className: "w-row" },
          el(
            "button",
            {
              type: "button",
              className: "btn",
              id: "roll-btn",
              onclick: () =>
                update(() => {
                  c.rolls = Array.from({ length: 6 }, () => R.roll4d6().total);
                  c.assign = {};
                }),
            },
            t("rollButton"),
          ),
          " ",
          c.rolls.length ? t("rolled", { list: c.rolls.join(", ") }) : "",
        ),
      );
    if (c.method === "pointbuy") {
      const pb = R.pointBuy(c.points);
      out.push(
        el(
          "p",
          { className: pb.valid ? "" : "w-warn" },
          t("pointsLeft", { n: pb.left }),
        ),
      );
    }
    const pool = c.method === "roll" ? c.rolls : R.STANDARD_ARRAY;
    const used = Object.entries(c.assign);
    const rows = R.ABILITIES.map((a) => {
      let input;
      if (c.method === "manual")
        input = el("input", {
          type: "number",
          id: `mn-${a}`,
          "aria-label": abilityName(a),
          min: 1,
          max: 30,
          value: d.base[a],
          // change (não input): o redesenho só vem ao sair do campo,
          // então o foco não se perde no meio da digitação.
          onchange: (e) =>
            update(() => {
              const n = Math.round(Number(e.target.value));
              c.manual[a] = Math.min(30, Math.max(1, n || d.base[a]));
            }),
        });
      else if (c.method === "pointbuy")
        input = el(
          "select",
          {
            id: `pb-${a}`,
            "aria-label": abilityName(a),
            onchange: (e) =>
              update(() => (c.points[a] = Number(e.target.value))),
          },
          Object.keys(R.POINT_COST).map((v) =>
            el(
              "option",
              { value: v, selected: Number(v) === c.points[a] },
              `${v} (${R.POINT_COST[v]})`,
            ),
          ),
        );
      else
        input = el(
          "select",
          {
            id: `as-${a}`,
            "aria-label": abilityName(a),
            disabled: !pool.length,
            onchange: (e) =>
              update(() => {
                if (e.target.value === "") delete c.assign[a];
                else c.assign[a] = Number(e.target.value);
              }),
          },
          el("option", { value: "" }, "—"),
          pool.map((v, k) =>
            el(
              "option",
              {
                value: k,
                selected: c.assign[a] === k,
                disabled: used.some(([b, j]) => j === k && b !== a),
              },
              String(v),
            ),
          ),
        );
      const bonus = d.scores[a] - d.base[a];
      return el(
        "tr",
        {},
        el("th", { scope: "row" }, abilityName(a)),
        el("td", {}, input),
        el("td", {}, bonus ? signed(bonus) : ""),
        el("td", {}, String(d.scores[a])),
        el("td", {}, el("strong", {}, signed(d.mods[a]))),
      );
    });
    out.push(
      el(
        "table",
        { className: "w-scores" },
        el(
          "thead",
          {},
          el(
            "tr",
            {},
            [
              t("ability"),
              t("base"),
              t("bonusCol"),
              t("total"),
              t("modifier"),
            ].map((h) => el("th", { scope: "col" }, h)),
          ),
        ),
        el("tbody", {}, rows),
      ),
    );
    if (d.cls)
      out.push(
        el(
          "p",
          { className: "w-hint" },
          t("primaryHint", {
            class: d.cls.name,
            list: d.cls.primaryAbility.map(abilityName).join(" / "),
          }),
        ),
      );
    return out;
  }

  // ---------- Etapa 4: nível (subclasse, talentos, PV, escolhas) ----------

  function stepLevel(d) {
    if (!d.cls) return [el("p", { className: "w-hint" }, t("needClass"))];
    const cl = d.cls;
    const out = [
      choice(
        t("level"),
        Array.from({ length: 20 }, (_, k) => ({
          value: String(k + 1),
          label: String(k + 1),
        })),
        String(c.level),
        (v) => update(() => (c.level = Number(v) || 1)),
        { id: "level", empty: false },
      ),
    ];
    const subLevel = d.ms.subclass[0];
    if (subLevel <= c.level)
      out.push(
        el("h3", {}, t("subclass")),
        el(
          "div",
          { className: "w-cards" },
          cl.subclasses.map((s) =>
            el(
              "label",
              { className: `w-card${s.id === c.subclass ? " is-on" : ""}` },
              el("input", {
                type: "radio",
                name: "subclass",
                id: `sub-${s.id}`,
                checked: s.id === c.subclass,
                onchange: () =>
                  update(() => {
                    c.subclass = s.id;
                    c.landList = null;
                  }),
              }),
              el("strong", {}, s.name),
              el(
                "small",
                {},
                fromBook(s) ? `📕 ${fromBook(s)}` : s.tagline || "",
              ),
            ),
          ),
        ),
        d.sub ? more(d.sub.name, d.sub.description) : null,
      );
    else
      out.push(
        el("p", { className: "w-hint" }, t("subclassAt", { level: subLevel })),
      );

    // Talentos: Aumento no Valor de Atributo, gerais e Dádiva Épica.
    for (const lv of d.featLevels) {
      const epic = d.ms.epic.includes(lv);
      const pick = c.feats[lv] || {};
      const taken = d.feats.filter((f) => f.where !== lv).map((f) => f.id);
      const pool = data.feats.filter((f) =>
        epic
          ? f.category === "epic-boon" || f.category === "general"
          : f.category === "general",
      );
      const feat = byId(data.feats, pick.id);
      const ctx = { level: lv, scores: d.scoresAt[lv], taken };
      out.push(
        el(
          "div",
          { className: "w-feat" },
          choice(
            t(epic ? "epicAt" : "featAt", { level: lv }),
            pool.map((f) => {
              const ok = R.featAllowed(f, ctx);
              return {
                value: f.id,
                label:
                  f.name +
                  (fromBook(f) ? ` · ${fromBook(f)}` : "") +
                  (ok.ok ? "" : " ✗"),
                disabled: !ok.ok,
              };
            }),
            pick.id || null,
            (v) => update(() => (c.feats[lv] = { id: v, asi: [] })),
            { id: `feat-${lv}` },
          ),
          feat?.asi ? asiPicker(lv, feat) : null,
          feat?.prerequisite?.other?.length
            ? el(
                "p",
                { className: "w-hint" },
                t("checkPre", { text: feat.prerequisite.other.join(", ") }),
              )
            : null,
          feat ? more(feat.name, feat.text) : null,
        ),
      );
    }

    if (d.ms.style[0] <= c.level)
      out.push(
        choice(
          t("style"),
          data.feats
            .filter((f) => f.category === "fighting-style")
            .map((f) => ({ value: f.id, label: f.name })),
          c.style,
          (v) => update(() => (c.style = v)),
          { id: "style" },
        ),
        c.style
          ? more(byId(data.feats, c.style).name, byId(data.feats, c.style).text)
          : null,
      );

    const ml = masteryLimit(d);
    if (ml)
      out.push(
        checks(
          t("masteries"),
          data.equipment.weapons
            .filter((w) => R.weaponProficient(cl.weapons, w))
            .map((w) => ({
              value: w.id,
              label: `${w.name} · ${data.equipment.masteries.find((m) => m.id === w.mastery)?.name || ""}`,
            })),
          c.masteries,
          ml,
          (v) => update(() => (c.masteries = v)),
          { name: "mastery" },
        ),
      );

    for (const g of cl.optionGroups || []) {
      const max = optionLimit(d, g);
      const chosen = c.options[g.id] || [];
      if (max === 0) continue;
      out.push(
        checks(
          g.name,
          g.options.map((o) => ({
            value: o.id,
            label:
              o.name + (o.level ? ` (${t("levelN", { level: o.level })})` : ""),
            disabled: o.level > c.level,
            more: more(o.name, o.text, "ⓘ"),
          })),
          chosen,
          max,
          (v) => update(() => (c.options[g.id] = v)),
          { name: `opt-${g.id}` },
        ),
      );
    }

    out.push(hpPicker(d));

    // Características ganhas até o nível: só os nomes; o texto abre sob demanda.
    const gained = gainedFeatures(d);
    out.push(
      el("h3", {}, t("features")),
      el(
        "ul",
        { className: "w-features" },
        gained.map((f) =>
          el(
            "li",
            {},
            `${f.level || ""} · ${f.name} `,
            adapted(f),
            more(f.name, f.text, "ⓘ"),
          ),
        ),
      ),
    );
    return out;
  }

  /*
    Livro de origem de um item que veio de uma expansão (o Guia do
    Mestre). O livro base é o que traz as classes; o que vier de outro
    livro ganha uma etiqueta, para o jogador saber de onde é a opção.
  */
  const fromBook = (item) => {
    if (!item?.source || item.source === data.classes?.[0]?.source) return "";
    const src = DND.sources.find((x) => x.id === item.source);
    return src?.short || src?.name || item.source;
  };

  // Característica de 2014 que mudou de nível para seguir a regra de 2024.
  const adapted = (f) =>
    f.levelOriginal
      ? el(
          "small",
          { className: "w-adapted", title: t("adaptedHint") },
          t("adapted", { level: f.levelOriginal }),
        )
      : null;

  // Características da classe e da subclasse até o nível atual.
  const gainedFeatures = (d) =>
    [
      ...(d.cls?.features || []).filter((f) => f.level <= c.level),
      ...(d.sub?.features || []).filter((f) => (f.level || 0) <= c.level),
    ].sort((a, b) => (a.level || 0) - (b.level || 0));

  // Aumento de atributo dentro de um talento: um select por +1.
  function asiPicker(lv, feat) {
    const n = asiCount(feat);
    const pick = c.feats[lv];
    const asi = pick.asi || [];
    return el(
      "div",
      { className: "w-row" },
      Array.from({ length: n }, (_, k) =>
        choice(
          "+1",
          feat.asi.from.map((a) => ({ value: a, label: abilityName(a) })),
          asi[k] || null,
          (v) =>
            update(() => {
              const next = [...asi];
              next[k] = v;
              c.feats[lv] = { ...pick, asi: next };
            }),
          { id: `asi-${lv}-${k}` },
        ),
      ),
      n > 1 ? el("small", {}, t("asiHint")) : null,
    );
  }

  function hpPicker(d) {
    const cl = d.cls;
    const avg = cl.hitDie / 2 + 1;
    const out = [
      el("h3", {}, t("hp")),
      radios(
        t("hpMethod"),
        [
          { value: "average", label: t("hpAverage", { n: avg }) },
          { value: "roll", label: t("hpRoll", { die: cl.hitDie }) },
        ],
        c.hpMethod,
        (v) => update(() => (c.hpMethod = v)),
        "hp",
      ),
    ];
    if (c.hpMethod === "roll" && c.level > 1)
      out.push(
        el(
          "div",
          { className: "w-grid" },
          Array.from({ length: c.level - 1 }, (_, k) => {
            const lv = k + 2;
            return el(
              "label",
              { className: "w-field" },
              el("span", {}, t("levelN", { level: lv })),
              el("input", {
                type: "number",
                id: `hp-${lv}`,
                min: 1,
                max: cl.hitDie,
                value: c.hpRolls[lv] || "",
                onchange: (e) =>
                  update(() => {
                    const v = Math.min(
                      cl.hitDie,
                      Math.max(1, Number(e.target.value) || 0),
                    );
                    if (v) c.hpRolls[lv] = v;
                    else delete c.hpRolls[lv];
                  }),
              }),
            );
          }),
          el(
            "button",
            {
              type: "button",
              className: "btn",
              id: "hp-roll",
              onclick: () =>
                update(() => {
                  for (let lv = 2; lv <= c.level; lv++)
                    if (!c.hpRolls[lv])
                      c.hpRolls[lv] = 1 + Math.floor(Math.random() * cl.hitDie);
                }),
            },
            t("rollMissing"),
          ),
        ),
      );
    out.push(el("p", {}, el("strong", {}, t("hpTotal", { n: d.hp }))));
    return out;
  }

  // ---------- Etapa 5: magias ----------

  function spellItem(s, extra = {}) {
    const tags = [
      s.level ? t("circle", { n: s.level }) : t("cantrip"),
      s.school,
      s.ritual ? "Ⓡ" : null,
      s.concentration ? "Ⓒ" : null,
    ].filter(Boolean);
    return {
      value: s.id,
      label: `${s.name} · ${tags.join(" · ")}`,
      more: more(
        s.name,
        [
          { text: `${s.castingTime} · ${s.range} · ${s.duration}` },
          ...(s.text || []),
          ...(s.higher ? [{ lead: t("higher"), text: s.higher }] : []),
        ],
        "ⓘ",
      ),
      ...extra,
    };
  }

  function stepSpells(d) {
    const out = [];
    const sc = d.casting;
    // Magias de características, traços e talentos: não se escolhem,
    // só aparecem (com a origem) para a pessoa saber que já as tem.
    const fromFeatures = d.featureSpells.length
      ? [
          el("h3", {}, t("featureSpells")),
          el(
            "ul",
            { className: "w-features" },
            d.featureSpells.map(({ id, from }) =>
              el("li", {}, `${byId(data.spells, id)?.name || id} (${from})`),
            ),
          ),
        ]
      : [];
    if (sc) {
      const list = data.spells.filter((s) => s.classes.includes(sc.list));
      out.push(
        el(
          "dl",
          { className: "w-facts" },
          el("dt", {}, t("casting")),
          el("dd", {}, abilityName(sc.ability)),
          el("dt", {}, t("dc")),
          el("dd", {}, String(sc.dc)),
          el("dt", {}, t("spellAttack")),
          el("dd", {}, signed(sc.attack)),
          el("dt", {}, t("slots")),
          el(
            "dd",
            {},
            sc.pact
              ? t("pact", { n: sc.pact.slots, circle: sc.pact.level })
              : sc.slots
                  .map((n, k) => (n ? `${k + 1}º: ${n}` : null))
                  .filter(Boolean)
                  .join(" · ") || "—",
          ),
        ),
      );
      const lists = d.sub?.spellLists || [];
      if (lists.length > 1)
        out.push(
          choice(
            t("landList"),
            lists.map((l) => ({ value: l.title, label: l.title })),
            c.landList,
            (v) => update(() => (c.landList = v)),
            { id: "land" },
          ),
        );
      if (d.granted.length)
        out.push(
          el("h3", {}, t("granted")),
          el(
            "ul",
            { className: "w-features" },
            d.granted.map((id) => {
              const s = byId(data.spells, id);
              return el("li", {}, s ? s.name : id);
            }),
          ),
        );
      out.push(...fromFeatures);
      if (sc.cantrips)
        out.push(
          checks(
            t("cantrips"),
            list.filter((s) => s.level === 0).map((s) => spellItem(s)),
            c.cantrips,
            sc.cantrips,
            (v) => update(() => (c.cantrips = v)),
            { name: "cantrip" },
          ),
        );
      out.push(
        checks(
          t("preparedUpTo", { n: sc.maxLevel }),
          list
            .filter((s) => s.level >= 1 && s.level <= sc.maxLevel)
            .sort((a, b) => a.level - b.level || a.name.localeCompare(b.name))
            .map((s) => spellItem(s, { disabled: d.free.includes(s.id) })),
          c.spells,
          sc.prepared,
          (v) => update(() => (c.spells = v)),
          { name: "spell" },
        ),
      );
    } else out.push(...fromFeatures);
    // Magias de talento com escolha (Iniciado em Magia, Tocado por
    // Fadas, Conjurador Ritualista…): lista própria, sempre preparadas.
    for (const f of d.feats.filter((f) => f.feat.spells)) {
      const g = f.feat.spells;
      const l1 = featLevel1(g, d);
      if (!g.cantrips && !l1) continue;
      out.push(el("h3", {}, f.feat.name));
      if (g.lists?.length && !f.option)
        out.push(
          choice(
            t("featList"),
            g.lists.map((id) => ({
              value: id,
              label: byId(data.classes, id)?.name || id,
            })),
            featSpellList(f),
            (v) =>
              update(() => {
                c.featPicks[`${f.where}:list`] = [v];
                c.featPicks[`${f.where}:cantrips`] = [];
                c.featPicks[`${f.where}:spells`] = [];
              }),
            { id: `fl-${f.where}` },
          ),
        );
      const pool = featSpellPool(f);
      if (!pool) continue;
      for (const [k, lvl, max] of [
        ["cantrips", 0, g.cantrips],
        ["spells", 1, l1],
      ]) {
        if (!max) continue;
        const key = `${f.where}:${k}`;
        out.push(
          checks(
            t(lvl ? "level1" : "cantrips"),
            pool
              .filter((s) => s.level === lvl)
              .sort((a, b) => a.name.localeCompare(b.name))
              .map((s) => spellItem(s, { disabled: d.free.includes(s.id) })),
            c.featPicks[key] || [],
            max,
            (v) => update(() => (c.featPicks[key] = v)),
            { name: key.replace(":", "-") },
          ),
        );
      }
    }
    if (!out.length) out.push(el("p", { className: "w-hint" }, t("noSpells")));
    return out;
  }

  // ---------- Etapa 6: equipamento ----------

  const money = (n) =>
    new Intl.NumberFormat(document.documentElement.lang, {
      maximumFractionDigits: 2,
    }).format(n);

  function stepEquipment(d) {
    const out = [];
    const optionRadios = (owner, value, set, name) =>
      owner?.equipment?.length
        ? radios(
            `${owner.name}`,
            owner.equipment.map((o) => ({
              value: o.option,
              label: `(${o.option}) ${o.text}`,
            })),
            value,
            (v) =>
              update(() => {
                set(v);
                c.armor = null;
                c.shield = false;
              }),
            name,
          )
        : null;
    out.push(
      optionRadios(d.cls, c.classGear, (v) => (c.classGear = v), "gear-class"),
      optionRadios(d.bg, c.bgGear, (v) => (c.bgGear = v), "gear-bg"),
    );
    // Inventário: o que veio das opções e das compras.
    const kindLabel = (i) => t(`kind.${i.kind}`);
    out.push(
      el("h3", {}, t("inventory")),
      el(
        "ul",
        { className: "w-features" },
        d.items.map((x, k) =>
          el(
            "li",
            {},
            x.qty > 1 ? `${x.qty}× ` : "",
            x.item ? x.item.name : x.text,
            x.item ? el("small", {}, ` · ${kindLabel(x.item)}`) : null,
            x.bought
              ? el(
                  "button",
                  {
                    type: "button",
                    className: "btn w-small",
                    id: `rm-${k}`,
                    onclick: () =>
                      update(() => {
                        const i = c.bought.indexOf(x.item.id);
                        if (i >= 0) c.bought.splice(i, 1);
                      }),
                  },
                  t("remove"),
                )
              : null,
          ),
        ),
      ),
      el(
        "p",
        { className: d.spent > d.gold ? "w-warn" : "" },
        t("gold", { left: money(d.gold - d.spent), total: money(d.gold) }),
      ),
    );
    // Loja: tudo que tem preço, agrupado por tipo; só o que cabe no ouro.
    const left = d.gold - d.spent;
    const shop = d.catalog.filter((i) => i.cost?.cp);
    const groups = ["weapon", "armor", "tool", "gear", "variant"];
    const select = el(
      "select",
      { id: "shop", "aria-label": t("shop") },
      groups.map((g) =>
        el(
          "optgroup",
          { label: t(`kind.${g}`) },
          shop
            .filter((i) => i.kind === g)
            .map((i) =>
              el(
                "option",
                { value: i.id, disabled: i.cost.cp / 100 > left },
                `${i.name} — ${money(i.cost.cp / 100)} PO`,
              ),
            ),
        ),
      ),
    );
    out.push(
      el(
        "div",
        { className: "w-row" },
        el(
          "label",
          { className: "w-field" },
          el("span", {}, t("shop")),
          select,
        ),
        el(
          "button",
          {
            type: "button",
            className: "btn",
            id: "buy",
            onclick: () => {
              const item = shop.find((i) => i.id === select.value);
              if (item && item.cost.cp / 100 <= left)
                update(() => c.bought.push(item.id));
            },
          },
          t("buy"),
        ),
      ),
    );
    // Vestir: só armaduras que o personagem tem.
    const armors = d.owned("armor").filter((a) => a.category !== "shield");
    const hasShield = d.owned("armor").some((a) => a.category === "shield");
    out.push(
      el("h3", {}, t("equipped")),
      choice(
        t("armor"),
        [
          { value: "", label: t("noArmor") },
          ...[...new Map(armors.map((a) => [a.id, a])).values()].map((a) => ({
            value: a.id,
            label: `${a.name} (${t("acValue", { n: a.ac.base })})${d.trained.has(a.category) ? "" : " ⚠"}`,
          })),
        ],
        c.armor || "",
        (v) => update(() => (c.armor = v || null)),
        { id: "armor", empty: false },
      ),
      hasShield
        ? el(
            "label",
            { className: "w-check" },
            el("input", {
              type: "checkbox",
              id: "shield",
              checked: c.shield,
              onchange: (e) => update(() => (c.shield = e.target.checked)),
            }),
            " ",
            t("useShield"),
          )
        : null,
      el("p", {}, el("strong", {}, t("acTotal", { n: d.ac }))),
    );
    if (d.attacks.length)
      out.push(
        el("h3", {}, t("attacks")),
        el(
          "table",
          { className: "w-scores" },
          el(
            "thead",
            {},
            el(
              "tr",
              {},
              [t("weapon"), t("attack"), t("damage")].map((h) =>
                el("th", { scope: "col" }, h),
              ),
            ),
          ),
          el(
            "tbody",
            {},
            d.attacks.map((a) =>
              el(
                "tr",
                {},
                el("th", { scope: "row" }, a.weapon.name),
                el("td", {}, signed(a.attack)),
                el("td", {}, `${a.damage} ${a.type}`),
              ),
            ),
          ),
        ),
      );
    return out;
  }

  // ---------- Etapa 7: detalhes (nome, alinhamento, história) ----------

  /*
    Campos de texto não redesenham a etapa a cada tecla: recriar o
    <input> tiraria o cursor do lugar. Só guardam e atualizam o resumo.
  */
  function textField(key, multiline) {
    const id = `details-${key}`;
    const input = el(multiline ? "textarea" : "input", {
      id,
      value: c.details[key],
      ...(multiline ? { rows: 5, maxLength: 4000 } : { maxLength: 80 }),
      oninput: (e) => {
        c.details[key] = e.target.value;
        saveDraft();
        showSummary(derive());
      },
    });
    return el(
      "label",
      { className: "w-field w-text", htmlFor: id },
      el("span", {}, t(`d.${key}`)),
      input,
    );
  }

  function stepDetails() {
    return [
      textField("name"),
      choice(
        t("d.alignment"),
        ALIGNMENTS.map((a) => ({ value: a, label: t(`align.${a}`) })),
        c.details.alignment,
        (v) => update(() => (c.details.alignment = v)),
        { id: "alignment" },
      ),
      textField("appearance", true),
      textField("story", true),
    ];
  }

  // ---------- Etapa 8: ficha de jogo ----------

  /*
    A ficha é o painel da mesa: em cima o que muda a cada rodada (vida,
    espaços, recursos, condições), embaixo a referência rápida (números,
    perícias, ataques, magias). Só nomes e números; o texto das regras
    continua no ⓘ. O que muda no jogo fica em c.play (veja blank()).
  */
  const box = (title, ...content) =>
    el("section", { className: "sheet-box" }, el("h4", {}, title), ...content);
  const plainList = (items) =>
    items.length
      ? el(
          "ul",
          {},
          items.map((x) => el("li", {}, x)),
        )
      : el("p", {}, "—");
  /*
    Número grande com rótulo curto: <abbr title> mostra o nome inteiro
    ao passar o mouse e é o que o leitor de tela lê. Curto para caber
    tudo numa linha só.
  */
  const bigStat = (key, value) =>
    el(
      "div",
      { className: "w-stat" },
      el("small", {}, el("abbr", { title: t(key) }, t(`p.short.${key}`))),
      el("strong", {}, value),
    );
  const spellNames = (ids) =>
    ids.map((id) => byId(data.spells, id)?.name).filter(Boolean);

  // Cabeçalho + números fixos que se consultam toda hora na mesa.
  function sheetHead(d) {
    const perception = data.skills.find((s) => s.id === "percepcao");
    const header = [
      d.cls ? `${d.cls.name} ${c.level}` : null,
      d.sub?.name,
      d.sp?.name,
      d.bg?.name,
      c.details.alignment ? t(`align.${c.details.alignment}`) : null,
    ].filter(Boolean);
    return [
      el(
        "header",
        { className: "sheet-head" },
        el("h3", {}, c.details.name || t("unnamed")),
        el("p", {}, header.join(" · ")),
      ),
      el(
        "div",
        { className: "w-stats sheet-stats" },
        bigStat("acShort", String(d.ac)),
        bigStat("initiative", signed(R.initiative(d.scores))),
        bigStat(
          "speed",
          d.sp
            ? t("meters", {
                n: String(
                  Math.max(
                    0,
                    d.sp.speed + R.exhaustionPenalty(c.play.exhaustion).speed,
                  ),
                ).replace(".", ","),
              })
            : "—",
        ),
        bigStat("proficiency", signed(d.prof)),
        bigStat(
          "passive",
          String(10 + (perception ? skillBonus(d, perception) : d.mods.wis)),
        ),
        d.casting ? bigStat("dc", String(d.casting.dc)) : null,
        d.casting ? bigStat("spellAttack", signed(d.casting.attack)) : null,
      ),
    ];
  }

  const skillBonus = (d, s) =>
    d.mods[s.ability] + (d.skills.has(s.id) ? d.prof : 0);

  // Atributos com salvaguarda (● = proficiente) e perícias lado a lado.
  function sheetAbilities(d) {
    const saves = new Set(d.cls?.savingThrows || []);
    return el(
      "div",
      { className: "sheet-cols" },
      box(
        t("abilitiesTitle"),
        el(
          "div",
          { className: "sheet-abilities" },
          R.ABILITIES.map((a) =>
            el(
              "div",
              { className: "w-stat" },
              el("small", {}, abilityName(a)),
              el("strong", {}, signed(d.mods[a])),
              el("span", {}, String(d.scores[a])),
              el(
                "small",
                {},
                `${t("saveShort")} ${signed(d.mods[a] + (saves.has(a) ? d.prof : 0))}${saves.has(a) ? " ●" : ""}`,
              ),
            ),
          ),
        ),
      ),
      box(
        t("skills"),
        el(
          "ul",
          { className: "sheet-skills" },
          data.skills.map((s) =>
            el(
              "li",
              {},
              d.skills.has(s.id) ? "● " : "○ ",
              `${signed(skillBonus(d, s))} ${s.name} (${abilityShort(s.ability)})`,
            ),
          ),
        ),
      ),
    );
  }

  /*
    Ataques + os valores da tabela da classe que não são contadores
    ("Dano da Fúria +2", "Ataque Furtivo 3d6"): números de consulta.
  */
  function sheetAttacks(d) {
    const extras = Object.entries(d.at?.values || {})
      .filter(([, v]) => v && v !== "—" && !/^\d+$/.test(v))
      .filter(([k]) => !/magia/.test(R.norm(k)))
      .map(([k, v]) => `${k}: ${v}`);
    return box(
      t("attacks"),
      plainList([
        ...d.attacks.map(
          (a) =>
            `${a.weapon.name}: ${signed(a.attack)} · ${a.damage} ${a.type}`,
        ),
        ...extras,
      ]),
    );
  }

  // Todas as magias do personagem (classe, subclasse, talentos), por círculo.
  function knownSpells(d) {
    const featSpells = d.feats
      .filter((f) => f.feat.spells)
      .flatMap((f) => [
        ...(c.featPicks[`${f.where}:cantrips`] || []),
        ...(c.featPicks[`${f.where}:spells`] || []),
      ]);
    const ids = [
      ...new Set([...c.cantrips, ...d.free, ...c.spells, ...featSpells]),
    ];
    return ids
      .map((id) => byId(data.spells, id))
      .filter(Boolean)
      .sort((a, b) => a.level - b.level || a.name.localeCompare(b.name));
  }

  // Magias com ⓘ: na mesa é comum precisar do alcance ou da duração.
  function sheetSpells(d) {
    const spells = knownSpells(d);
    if (!spells.length) return null;
    return box(
      t("spellsTitle"),
      el(
        "ul",
        { className: "sheet-list" },
        spells.map((s) => {
          const item = spellItem(s);
          return el("li", {}, castButton(d, s), item.label, " ", item.more);
        }),
      ),
      castNotice
        ? el(
            "p",
            { className: castNotice.ok ? "w-hint" : "w-warn", role: "status" },
            castNotice.text,
          )
        : null,
    );
  }

  /*
    🪄 conjurar: marca sozinho o espaço (o menor livre do círculo da
    magia ou acima, pelo Rules.castSpell) e, se a magia pede
    concentração, ela passa a ser a magia em concentração. Truques não
    gastam espaço, então não têm o botão. Para conjurar num círculo
    maior de propósito, marque a caixinha do círculo à mão.
  */
  function castButton(d, s) {
    if (!d.casting) return null;
    /*
      Truque: um botão igual, mas invisível (visibility: hidden ocupa o
      mesmo espaço e sai do Tab e do leitor de tela), para os nomes
      ficarem alinhados com os das magias que têm o 🪄.
    */
    if (!s.level)
      return el(
        "button",
        {
          type: "button",
          className: "btn w-icon w-cast w-cast-gap",
          tabIndex: -1,
        },
        "🪄",
      );
    const label = t("p.cast", { name: s.name });
    return el(
      "button",
      {
        type: "button",
        className: "btn w-icon w-cast",
        id: `cast-${s.id}`,
        title: label,
        "aria-label": label,
        disabled: !R.castSpell(c.play, s.level, d.casting),
        onclick: () =>
          play((x) => {
            const cast = R.castSpell(x, s.level, d.casting);
            if (!cast) return x;
            castNotice = {
              ok: true,
              text: t(s.concentration ? "p.castConc" : "p.casted", {
                name: s.name,
                circle: cast.circle,
              }),
            };
            return s.concentration
              ? { ...cast.play, concentration: s.id }
              : cast.play;
          }),
      },
      "🪄",
    );
  }

  // Características, talentos e traços, cada um com o seu ⓘ.
  function sheetFeatures(d) {
    const row = (name, text, extra) =>
      el("li", {}, name, extra ? ` ${extra}` : "", " ", more(name, text, "ⓘ"));
    return el(
      "div",
      { className: "sheet-cols" },
      box(
        t("features"),
        el(
          "ul",
          { className: "sheet-list" },
          gainedFeatures(d).map((f) =>
            row(
              `${f.level ? `${f.level} · ` : ""}${f.name}`,
              f.text,
              f.levelOriginal ? t("adapted", { level: f.levelOriginal }) : "",
            ),
          ),
        ),
      ),
      el(
        "div",
        {},
        box(
          t("speciesTraits"),
          el(
            "ul",
            { className: "sheet-list" },
            (d.sp?.traits || []).map((tr) =>
              row(tr.name, tr.text, c.traits[tr.name] || ""),
            ),
          ),
        ),
        box(
          t("feats"),
          el(
            "ul",
            { className: "sheet-list" },
            d.feats.map((f) => row(f.feat.name, f.feat.text)),
          ),
        ),
      ),
    );
  }

  function sheetProficiencies(d) {
    // Ferramentas: o texto do livro, ou o que foi escolhido/digitado
    // quando ele manda escolher; mais as dos talentos (Músico…).
    const toolName = (id) =>
      data.equipment.tools.find((x) => x.id === id)?.name ||
      (data.skills.some((s) => s.id === id) ? null : id);
    const tools = [
      d.cls?.toolChoice ? null : d.cls?.tools,
      d.bg?.toolChoice ? null : d.bg?.tool,
      ...toolGroups(d).flatMap((gr) => toolPicks(gr).map(toolName)),
    ].filter(Boolean);
    const languages = [
      "comum",
      ...c.languages.filter((id) => id !== "comum"),
    ].map((id) => byId(data.languages, id)?.name || id);
    return box(
      t("proficienciesTitle"),
      plainList(
        [
          d.cls?.armor && `${t("armor")}: ${d.cls.armor}`,
          d.cls?.weapons && `${t("weapons")}: ${d.cls.weapons}`,
          tools.length && `${t("tools")}: ${tools.join(", ")}`,
          `${t("languages")}: ${languages.join(", ")}`,
        ].filter(Boolean),
      ),
    );
  }

  // Moedas: sem valor salvo ainda, começam com o ouro que sobrou da criação.
  const COINS = ["pc", "pp", "pe", "po", "pl"];
  const coins = (d) =>
    c.play.coins || R.coinsFrom(Math.max(0, d.gold - d.spent));

  /*
    Inventário: − / + na quantidade (0 tira da lista), vestir armadura ou
    escudo (muda a CA) e um campo para adicionar: a <datalist> sugere os
    itens do catálogo, mas aceita qualquer texto ("Mapa do tesouro").
  */
  function sheetInventory(d) {
    const setQty = (key, n) =>
      play((x) => ({
        ...x,
        items: { ...x.items, qty: { ...x.items.qty, [key]: Math.max(0, n) } },
      }));
    const add = (text) => {
      text = text.trim();
      if (!text) return;
      const item = d.catalog.find((i) => R.norm(i.name) === R.norm(text));
      const key = item?.id || `txt:${text}`;
      const have = d.carried.find((x) => x.key === key);
      if (have) return setQty(key, have.qty + 1);
      play((x) => ({
        ...x,
        items: {
          added: [
            ...x.items.added.filter((a) => a.key !== key),
            { key, id: item?.id || null, text: item?.name || text },
          ],
          qty: { ...x.items.qty, [key]: 1 },
        },
      }));
    };
    const wear = (x) => {
      if (x.item?.kind !== "armor") return null;
      const shield = x.item.category === "shield";
      const on = shield ? c.shield : c.armor === x.item.id;
      const label = t(on ? "p.worn" : "p.wear", {
        name: x.item.name,
      });
      return el(
        "button",
        {
          type: "button",
          className: "btn w-wear",
          title: label,
          "aria-label": label,
          "aria-pressed": String(!!on),
          onclick: () =>
            update(() => {
              if (shield) c.shield = !on;
              else c.armor = on ? null : x.item.id;
            }),
        },
        "🛡️",
      );
    };
    const id = (x) => `inv-${R.norm(x.key).replace(/[^a-z0-9]+/g, "-")}`;
    return box(
      t("inventory"),
      el(
        "ul",
        { className: "sheet-list w-inventory" },
        d.carried.map((x) =>
          el(
            "li",
            {},
            el(
              "button",
              {
                type: "button",
                className: "btn w-small",
                id: `${id(x)}-less`,
                "aria-label": t("p.less", { name: x.item?.name || x.text }),
                onclick: () => setQty(x.key, x.qty - 1),
              },
              "−",
            ),
            el("span", {}, `${x.qty}×`),
            el(
              "button",
              {
                type: "button",
                className: "btn w-small",
                id: `${id(x)}-more`,
                "aria-label": t("p.more", { name: x.item?.name || x.text }),
                onclick: () => setQty(x.key, x.qty + 1),
              },
              "+",
            ),
            " ",
            x.item?.name || x.text,
            " ",
            wear(x),
          ),
        ),
      ),
      el(
        "form",
        {
          className: "w-row",
          onsubmit: (e) => {
            e.preventDefault();
            add(e.target.elements.newItem.value);
          },
        },
        el(
          "label",
          { className: "visually-hidden", htmlFor: "inv-add" },
          t("p.addItem"),
        ),
        // input.list é só leitura no DOM: a ligação com a <datalist> é
        // pelo atributo, por isso o setAttribute.
        (() => {
          const input = el("input", {
            id: "inv-add",
            name: "newItem", // "item" colidiria com elements.item()
            maxLength: 80,
            placeholder: t("p.addItem"),
            autocomplete: "off",
          });
          input.setAttribute("list", "inv-catalog");
          return input;
        })(),
        el(
          "datalist",
          { id: "inv-catalog" },
          d.catalog.map((i) => el("option", { value: i.name })),
        ),
        el("button", { type: "submit", className: "btn" }, t("p.add")),
      ),
      el(
        "div",
        { className: "w-row w-coins" },
        COINS.map((k) =>
          el(
            "label",
            { className: "w-field" },
            el(
              "span",
              {},
              t(`p.coin.${k}`),
              more(t(`p.coinName.${k}`), [{ text: t(`p.coinInfo.${k}`) }], "ⓘ"),
            ),
            el("input", {
              type: "number",
              id: `coin-${k}`,
              className: "w-num",
              min: 0,
              inputMode: "numeric",
              value: coins(d)[k],
              // change (não input): só grava ao sair do campo ou dar Enter.
              onchange: (e) => {
                const all = coins(d);
                play((x) => ({
                  ...x,
                  coins: {
                    ...all,
                    [k]: Math.max(0, Math.floor(e.target.value) || 0),
                  },
                }));
              },
            }),
          ),
        ),
      ),
    );
  }

  // Notas da sessão: como os detalhes, não redesenha a cada tecla.
  function playNotes() {
    return box(
      t("p.notes"),
      el(
        "label",
        { className: "visually-hidden", htmlFor: "play-notes" },
        t("p.notes"),
      ),
      el("textarea", {
        id: "play-notes",
        className: "w-notes",
        rows: 6,
        maxLength: 8000,
        value: c.play.notes,
        oninput: (e) => {
          c.play.notes = e.target.value;
          saveDraft();
        },
      }),
    );
  }

  // ---------- Controles do jogo ----------

  // Toda mudança de jogo passa por aqui: função pura do rules.js → salva → redesenha.
  /*
    CD do teste de Constituição depois de levar dano concentrado. Não é
    salva no personagem: é um aviso sobre a última ação.
  */
  let concentrationCheck = null;
  // Aviso da última magia conjurada pelo 🪄 (mesma ideia: só a última ação).
  let castNotice = null;
  // Os avisos valem só para a última ação (o dano ou a magia que os gerou).
  const play = (fn) => {
    concentrationCheck = null;
    castNotice = null;
    update(() => (c.play = fn(c.play)));
  };

  /*
    Valor digitado para dano/cura. Fica numa variável porque o redesenho
    recria o <input>: sem isso o número sumiria a cada clique.
  */
  let amount = "";

  /*
    Caixinhas de uso (espaços, testes, recursos): marcar a k-ésima gasta
    k; desmarcar volta para k − 1. Assim elas enchem sempre em ordem.
  */
  function pips(id, labelText, total, used, onChange) {
    return el(
      "span",
      { className: "w-pips", role: "group", "aria-label": labelText },
      Array.from({ length: total }, (_, k) =>
        el("input", {
          type: "checkbox",
          id: `${id}-${k + 1}`,
          checked: k < used,
          title: `${labelText} ${k + 1}`,
          "aria-label": `${labelText} ${k + 1}`,
          onchange: (e) => onChange(e.target.checked ? k + 1 : k),
        }),
      ),
    );
  }

  // Vida: PV atual/máximo, temporários, dados de vida e testes contra a morte.
  function playHp(d) {
    const max = d.hp || 0;
    const p = c.play;
    const hp = R.currentHp(p, max);
    const dead = p.death.fail >= 3;
    // Botões só com ícone (não quebram a linha); o nome vai no title e no aria-label.
    const button = (id, [icon, text], fn) =>
      el(
        "button",
        {
          type: "button",
          className: "btn w-icon",
          id,
          title: text,
          "aria-label": text,
          disabled: !max,
          onclick: () => {
            const n = amount;
            amount = "";
            play((x) => fn(x, n));
          },
        },
        icon,
      );
    return box(
      t("p.life"),
      el(
        "p",
        { className: "w-hp" + (hp === 0 && max ? " is-down" : "") },
        el("strong", {}, `${hp} / ${max || "—"}`),
        ` ${t("hpShort")}`,
        p.temp ? el("span", {}, ` ${t("p.tempHp", { n: p.temp })}`) : null,
      ),
      el(
        "p",
        { className: "w-row" },
        el(
          "label",
          { className: "visually-hidden", htmlFor: "hp-amount" },
          t("p.amount"),
        ),
        el("input", {
          type: "number",
          id: "hp-amount",
          className: "w-num",
          min: 0,
          inputMode: "numeric",
          value: amount,
          placeholder: "0",
          oninput: (e) => (amount = e.target.value),
        }),
        button("hp-damage", ["💥", t("p.damage")], (x, n) => {
          concentrationCheck = x.concentration ? R.concentrationDc(n) : null;
          return R.takeDamage(x, n, max);
        }),
        button("hp-heal", ["💖", t("p.heal")], (x, n) => R.heal(x, n, max)),
        button("hp-temp", ["✨", t("p.temp")], (x, n) => R.setTemp(x, n)),
      ),
      d.cls
        ? el(
            "p",
            { className: "w-row" },
            t("p.hitDice", {
              die: `d${d.cls.hitDie}`,
              n: c.level - p.hitDiceUsed,
              total: c.level,
            }),
            " ",
            button("hp-hitdie", ["🎲", t("p.spendHitDie")], (x, n) =>
              R.spendHitDie(x, n, c.level, max),
            ),
          )
        : null,
      d.cls ? el("p", { className: "w-hint" }, t("p.hitDieHint")) : null,
      // Os testes contra a morte só aparecem com 0 PV.
      hp === 0 && max
        ? el(
            "div",
            { className: "w-death" },
            el(
              "p",
              {},
              t("p.deathOk"),
              " ",
              pips("death-ok", t("p.deathOk"), 3, p.death.ok, (n) =>
                play((x) => ({ ...x, death: { ...x.death, ok: n } })),
              ),
            ),
            el(
              "p",
              {},
              t("p.deathFail"),
              " ",
              pips("death-fail", t("p.deathFail"), 3, p.death.fail, (n) =>
                play((x) => ({ ...x, death: { ...x.death, fail: n } })),
              ),
            ),
            el(
              "p",
              { className: dead ? "w-warn" : "w-hint", role: "status" },
              dead
                ? t("p.dead")
                : p.death.ok >= 3
                  ? t("p.stable")
                  : t("p.dying"),
            ),
          )
        : null,
    );
  }

  /*
    Espaços de magia por círculo (marcado = gasto). O Bruxo usa a Magia
    de Pacto: poucos espaços, todos do mesmo círculo, que voltam no
    descanso curto; por isso eles têm uma linha própria.
  */
  function playSlots(d) {
    const sc = d.casting;
    if (!sc) return null;
    const p = c.play;
    const rows = sc.pact
      ? [
          el(
            "p",
            { className: "w-row" },
            el("span", {}, t("p.pact", { circle: sc.pact.level })),
            pips(
              "pact",
              t("p.pact", { circle: sc.pact.level }),
              sc.pact.slots,
              p.pactUsed,
              (n) => play((x) => ({ ...x, pactUsed: n })),
            ),
          ),
        ]
      : sc.slots.map((total, k) =>
          total
            ? el(
                "p",
                { className: "w-row" },
                el(
                  "span",
                  { className: "w-circle" },
                  t("p.circle", { n: k + 1 }),
                ),
                pips(
                  `slot-${k + 1}`,
                  t("p.circle", { n: k + 1 }),
                  total,
                  p.slotsUsed[k] || 0,
                  (n) =>
                    play((x) => {
                      const used = [...x.slotsUsed];
                      used[k] = n;
                      return { ...x, slotsUsed: used };
                    }),
                ),
              )
            : null,
        );
    return box(t("p.slots"), rows);
  }

  // Recursos da classe no nível atual: quantos usos e quando voltam.
  const classResources = (d) =>
    (d.cls?.resources || [])
      .map((r) => ({
        ...r,
        total: R.resourceTotal(r, {
          level: c.level,
          values: d.at?.values,
          mods: d.mods,
        }),
        rest: R.resourceRest(r, c.level),
        feature: [...(d.cls.features || [])].find(
          (f) => f.name === r.feature && f.level <= c.level,
        ),
      }))
      .filter((r) => r.total > 0 && r.feature);

  /*
    Recursos (Fúrias, Pontos de Foco…). Poucos usos viram caixinhas;
    muitos (Mãos Consagradas, Pontos de Feitiçaria) viram um contador
    com − e +, que não enche a tela de caixinhas.
  */
  function playResources(d) {
    const list = classResources(d);
    if (!list.length) return null;
    const used = (r) => Math.min(r.total, c.play.resources[r.name] || 0);
    const set = (r, n) =>
      play((x) => ({
        ...x,
        resources: {
          ...x.resources,
          [r.name]: Math.max(0, Math.min(r.total, n)),
        },
      }));
    const id = (r) => `res-${R.norm(r.name).replace(/\s+/g, "-")}`;
    return box(
      t("p.resources"),
      list.map((r) => {
        const die = r.die ? ` (${d.at?.values?.[r.die]})` : "";
        return el(
          "p",
          { className: "w-row" },
          el("span", { className: "w-res-name" }, `${r.name}${die}`),
          r.total <= 6
            ? pips(id(r), r.name, r.total, used(r), (n) => set(r, n))
            : el(
                "span",
                { className: "w-row" },
                el(
                  "button",
                  {
                    type: "button",
                    className: "btn w-small",
                    id: `${id(r)}-use`,
                    "aria-label": t("p.use", { name: r.name }),
                    onclick: () => set(r, used(r) + 1),
                  },
                  "−",
                ),
                el(
                  "strong",
                  { role: "status" },
                  t("p.left", { n: r.total - used(r), total: r.total }),
                ),
                el(
                  "button",
                  {
                    type: "button",
                    className: "btn w-small",
                    id: `${id(r)}-back`,
                    "aria-label": t("p.restore", { name: r.name }),
                    onclick: () => set(r, used(r) - 1),
                  },
                  "+",
                ),
              ),
          el("small", {}, t(`p.rest.${r.rest}`)),
          more(r.feature.name, r.feature.text, "ⓘ"),
        );
      }),
    );
  }

  // Condições do jogo (termos, não texto do livro): chaves dnd.w.cond.*.
  const CONDITIONS = [
    "agarrado",
    "amedrontado",
    "atordoado",
    "caido",
    "cego",
    "contido",
    "enfeiticado",
    "envenenado",
    "incapacitado",
    "inconsciente",
    "invisivel",
    "paralisado",
    "petrificado",
    "surdo",
  ];

  // Estado: inspiração, concentração, exaustão e condições.
  function playStatus(d) {
    const p = c.play;
    const conc = knownSpells(d).filter((s) => s.concentration);
    const ex = R.exhaustionPenalty(p.exhaustion);
    return box(
      t("p.status"),
      el(
        "p",
        { className: "w-row" },
        el(
          "label",
          { className: "w-check" },
          el("input", {
            type: "checkbox",
            id: "inspiration",
            checked: p.inspiration,
            onchange: (e) =>
              play((x) => ({ ...x, inspiration: e.target.checked })),
          }),
          " ",
          t("p.inspiration"),
        ),
      ),
      conc.length
        ? choice(
            t("p.concentration"),
            conc.map((s) => ({ value: s.id, label: s.name })),
            p.concentration,
            (v) => play((x) => ({ ...x, concentration: v })),
            { id: "concentration" },
          )
        : null,
      p.concentration && concentrationCheck
        ? el(
            "p",
            { className: "w-warn", role: "status" },
            t("p.concentrationCheck", { dc: concentrationCheck }),
          )
        : null,
      choice(
        t("p.exhaustion"),
        Array.from({ length: 7 }, (_, n) => ({
          value: String(n),
          label: n ? String(n) : t("p.none"),
        })),
        String(p.exhaustion),
        (v) => play((x) => ({ ...x, exhaustion: Number(v) || 0 })),
        { id: "exhaustion", empty: false },
      ),
      p.exhaustion
        ? el(
            "p",
            { className: "w-warn" },
            p.exhaustion >= 6
              ? t("p.dead")
              : t("p.exhaustionEffect", {
                  d20: signed(ex.d20),
                  speed: signed(ex.speed).replace(".", ","),
                }),
          )
        : null,
      checks(
        t("p.conditions"),
        CONDITIONS.map((k) => ({ value: k, label: t(`cond.${k}`) })),
        p.conditions,
        null,
        (list) => play((x) => ({ ...x, conditions: list })),
        { name: "cond" },
      ),
    );
  }

  // Descansos: as regras de recuperação ficam no rules.js.
  // ---------- Em combate ----------

  /*
    Tudo o que o personagem pode fazer num turno, separado pelo que
    custa: Ação, Ação Bônus, Reação e o resto (movimento, Surto de
    Ação). Quem diz o custo é a fonte (tagActions/spellAction leem o
    livro); aqui só se junta o que o personagem tem e se desenha.
  */
  const KINDS = ["action", "bonus", "reaction", "free"];

  // Características, opções escolhidas (invocações…), traços e talentos
  // (all = também os que não custam ação nenhuma).
  function combatOwners(d, all = false) {
    const options = (d.cls?.optionGroups || []).flatMap((g) =>
      g.options.filter((o) => (c.options[g.id] || []).includes(o.id)),
    );
    return [
      ...gainedFeatures(d),
      ...options,
      ...(d.sp?.traits || []),
      ...d.feats.map((f) => f.feat),
    ].filter((f) => all || f.actions);
  }

  /*
    Recurso ao lado da opção: "Fúrias 2/3" e um botão que gasta um uso.
    Gasta o mesmo contador da caixa Recursos (c.play.resources), então
    as duas caixas mostram sempre o mesmo número.
  */
  function resourceChip(d, name) {
    const r = classResources(d).find((x) => x.name === name);
    if (!r) return null;
    const left = r.total - Math.min(r.total, c.play.resources[r.name] || 0);
    const label = t("p.use", { name: r.name });
    return el(
      "span",
      { className: "w-chip" },
      el(
        "button",
        {
          type: "button",
          className: "btn w-small",
          title: label,
          "aria-label": label,
          disabled: !left,
          onclick: () => play((x) => R.useResource(x, r.name, r.total)),
        },
        "−1",
      ),
      ` ${r.name} ${left}/${r.total}`,
    );
  }

  // Uma linha: nome, recurso, ⓘ e, se houver, o gatilho embaixo.
  const combatRow = (name, { text, trigger, chip, cast } = {}) =>
    el(
      "li",
      {},
      cast || null,
      name,
      chip ? " " : "",
      chip || "",
      " ",
      more(name, text, "ⓘ"),
      trigger ? el("small", { className: "w-trigger" }, trigger) : null,
    );

  /*
    Magias de um tipo num <details>: um mago tem dezenas de magias de
    ação, que encheriam a coluna. Poucas (até 4) já vêm abertas.
  */
  function combatSpells(d, kind) {
    const list = knownSpells(d).filter((s) => s.action?.kind === kind);
    if (!list.length) return null;
    return el(
      "details",
      { className: "w-combat-spells", open: list.length <= 4 },
      el("summary", {}, t("p.combatSpells", { n: list.length })),
      el(
        "ul",
        { className: "sheet-list" },
        list.map((s) => {
          const item = spellItem(s);
          return el(
            "li",
            {},
            castButton(d, s),
            item.label,
            " ",
            item.more,
            s.action.trigger
              ? el("small", { className: "w-trigger" }, s.action.trigger)
              : null,
          );
        }),
      ),
    );
  }

  // Ação Atacar: quantos ataques (Ataque Extra) e cada arma com os números.
  function attackRow(d) {
    // all: o Ataque Extra não custa ação, então não tem .actions.
    const n = Math.max(1, ...combatOwners(d, true).map((f) => f.attacks || 1));
    const atk = (data.actions || []).find((a) => a.id === "atacar");
    return el(
      "li",
      {},
      el("strong", {}, atk?.name || t("p.attack")),
      n > 1 ? ` ×${n}` : "",
      " ",
      more(atk?.name || t("p.attack"), atk?.text, "ⓘ"),
      d.attacks.length
        ? el(
            "ul",
            {},
            d.attacks.map((a) =>
              el(
                "li",
                {},
                `${a.weapon.name}: ${signed(a.attack)} · ${a.damage} ${a.type}`,
              ),
            ),
          )
        : null,
    );
  }

  /*
    Duas armas Leves: depois de atacar com uma, a outra ataca como Ação
    Bônus (regra da propriedade Leve). Só aparece com duas armas leves
    diferentes no inventário; o ⓘ mostra a propriedade.
  */
  function lightRow(d) {
    const light = d.attacks.filter((a) =>
      a.weapon.properties?.some((p) => p.id === "leve"),
    );
    if (light.length < 2) return null;
    const prop = data.equipment?.properties?.find((p) => p.id === "leve");
    return combatRow(t("p.lightAttack"), {
      text: prop?.text,
      trigger: light.map((a) => a.weapon.name).join(", "),
    });
  }

  function movementBox(d) {
    const speed = Math.max(
      0,
      (d.sp?.speed || 0) + R.exhaustionPenalty(c.play.exhaustion).speed,
    );
    const turn = R.turnOf(c.play);
    const m = (n) => String(n).replace(".", ",");
    const step = (id, sign, label) =>
      el(
        "button",
        {
          type: "button",
          className: "btn w-small",
          id,
          title: label,
          "aria-label": label,
          disabled: sign > 0 ? !R.movementLeft(c.play, speed) : !turn.moved,
          onclick: () => play((x) => R.move(x, sign * 1.5, speed)),
        },
        sign > 0 ? "+1,5" : "−1,5",
      );
    const dash = (data.actions || []).find((a) => a.id === "correr");
    return el(
      "div",
      {},
      el(
        "p",
        { className: "w-row" },
        el(
          "strong",
          { role: "status" },
          t("p.moveLeft", {
            n: m(R.movementLeft(c.play, speed)),
            total: m(R.movementMax(c.play, speed)),
          }),
        ),
      ),
      el(
        "p",
        { className: "w-row" },
        step("move-back", -1, t("p.moveBack")),
        step("move-walk", 1, t("p.moveWalk")),
        el(
          "label",
          {},
          el("input", {
            type: "checkbox",
            id: "move-dash",
            checked: turn.dash,
            onchange: (e) => play((x) => R.dash(x, e.target.checked, speed)),
          }),
          ` ${dash?.name || t("p.dash")}`,
        ),
        more(dash?.name || t("p.dash"), dash?.text, "ⓘ"),
      ),
    );
  }

  /*
    A caixa é um <details>: fora da luta ela fica fechada e não ocupa a
    ficha. Aberta ou fechada fica guardado no navegador, porque cada
    clique redesenha a ficha e recriaria o <details> fechado.
  */
  const COMBAT_KEY = "dnd-exe:combat";
  let combatOpen = (() => {
    try {
      return localStorage.getItem(COMBAT_KEY) === "1";
    } catch {
      return false;
    }
  })();

  function sheetCombat(d) {
    const turn = R.turnOf(c.play);
    const owners = combatOwners(d);
    const term = (k) => (data.actions || []).find((a) => a.term === k);
    const rowsOf = (kind) =>
      owners
        .map((f) => [f, f.actions.find((a) => a.kind === kind)])
        .filter(([, a]) => a)
        .map(([f, a]) =>
          combatRow(f.name, {
            text: f.text,
            trigger: a.trigger,
            chip: f.resource && resourceChip(d, f.resource),
          }),
        );
    const common = (data.actions || []).filter(
      (a) => a.kind === "action" && a.id !== "atacar",
    );
    const opportunity = term("opportunity");

    /*
      Cada coluna tem a sua caixinha de "gasto neste turno". Marcada, a
      coluna fica esmaecida (.is-spent), mas continua clicável: o ⓘ e os
      botões ainda servem, e quem decide se pode é o jogador e o Mestre.
    */
    const column = (kind, ...content) => {
      const spent = kind !== "free" && turn[kind];
      const name = term(kind)?.name || t(`p.kind.${kind}`);
      return el(
        "section",
        { className: `w-combat-col${spent ? " is-spent" : ""}` },
        el(
          "h5",
          {},
          kind === "free"
            ? t("p.kind.free")
            : el(
                "label",
                {},
                el("input", {
                  type: "checkbox",
                  id: `turn-${kind}`,
                  checked: turn[kind],
                  title: t("p.spent"),
                  onchange: (e) =>
                    play((x) => R.useTurn(x, kind, e.target.checked)),
                }),
                ` ${name}`,
              ),
          " ",
          more(name, term(kind === "free" ? "speed" : kind)?.text, "ⓘ"),
        ),
        ...content,
      );
    };
    const list = (...rows) => {
      const items = rows.flat().filter(Boolean);
      return items.length ? el("ul", { className: "sheet-list" }, items) : null;
    };

    return el(
      "details",
      {
        className: "sheet-box w-combat",
        open: combatOpen,
        // toggle dispara depois de abrir/fechar: só guarda, sem redesenhar.
        ontoggle: (e) => {
          combatOpen = e.currentTarget.open;
          try {
            localStorage.setItem(COMBAT_KEY, combatOpen ? "1" : "");
          } catch {}
        },
      },
      el("summary", {}, el("h4", {}, t("p.combat"))),
      el(
        "div",
        { className: "w-row w-combat-head" },
        el(
          "button",
          {
            type: "button",
            className: "btn",
            id: "turn-new",
            onclick: () => play(R.newTurn),
          },
          t("p.newTurn"),
        ),
      ),
      el(
        "div",
        { className: "w-combat-cols" },
        column(
          "action",
          list(attackRow(d), rowsOf("action")),
          combatSpells(d, "action"),
          common.length
            ? el(
                "details",
                { className: "w-combat-common" },
                el("summary", {}, t("p.commonActions", { n: common.length })),
                list(common.map((a) => combatRow(a.name, { text: a.text }))),
              )
            : null,
        ),
        column(
          "bonus",
          list(rowsOf("bonus"), lightRow(d)),
          combatSpells(d, "bonus"),
        ),
        column(
          "reaction",
          list(
            opportunity
              ? combatRow(opportunity.name, {
                  text: opportunity.text,
                  trigger: opportunity.trigger,
                })
              : null,
            rowsOf("reaction"),
          ),
          combatSpells(d, "reaction"),
        ),
        column("free", movementBox(d), list(rowsOf("free"))),
      ),
    );
  }

  function playRest(d) {
    const rules = classResources(d);
    return el(
      "p",
      { className: "w-row w-rest" },
      el(
        "button",
        {
          type: "button",
          className: "btn",
          id: "rest-short",
          onclick: () => {
            if (confirm(t("p.shortConfirm")))
              play((x) => R.shortRest(x, rules));
          },
        },
        t("p.shortRest"),
      ),
      el(
        "button",
        {
          type: "button",
          className: "btn",
          id: "rest-long",
          onclick: () => {
            if (confirm(t("p.longConfirm"))) play(R.longRest);
          },
        },
        t("p.longRest"),
      ),
    );
  }

  function stepSheet(d) {
    return [
      d.pending.length
        ? el(
            "p",
            { className: "w-warn" },
            t("sheetPending", { n: d.pending.length }),
          )
        : null,
      el(
        "article",
        { className: "sheet" },
        sheetHead(d),
        playRest(d),
        el(
          "div",
          { className: "sheet-cols" },
          playHp(d),
          el("div", {}, playResources(d), playSlots(d)),
        ),
        playStatus(d),
        sheetCombat(d),
        sheetAbilities(d),
        el("div", { className: "sheet-cols" }, sheetAttacks(d), sheetSpells(d)),
        sheetFeatures(d),
        el(
          "div",
          { className: "sheet-cols" },
          sheetInventory(d),
          el("div", {}, playNotes(), sheetProficiencies(d)),
        ),
      ),
    ];
  }

  /*
    Exportar: o JSON tem só as escolhas (ids como "guerreiro"), nenhum
    texto do livro. Por isso pode ser compartilhado à vontade, e quem
    importa precisa ter o próprio livro carregado para ver a ficha.
    Blob + URL.createObjectURL + <a download> baixa sem servidor.
  */
  const FORMAT = "dnd-exe/character";
  function exportCharacter() {
    const json = JSON.stringify(
      { format: FORMAT, version: 1, character: c },
      null,
      2,
    );
    const url = URL.createObjectURL(
      new Blob([json], { type: "application/json" }),
    );
    const name = R.norm(label(c)).replace(/\s+/g, "-") || "personagem";
    el("a", { href: url, download: `${name}.json` }).click();
    // Dá tempo ao navegador de começar o download antes de liberar a URL.
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    notice = t("exported", { file: `${name}.json` });
    draw();
  }

  // Importar: o personagem entra como um novo na lista (nada é sobrescrito).
  async function importCharacter(file) {
    if (!file) return;
    try {
      const json = JSON.parse(await file.text());
      if (json?.format !== FORMAT || typeof json.character !== "object")
        throw new Error("formato");
      notice = t("imported", { name: label(json.character) });
      newCharacter(json.character, "sheet");
    } catch {
      notice = t("importError");
      draw();
    }
  }

  // ---------- Resumo (sempre à vista) ----------

  function showSummary(d) {
    const title = [
      c.details.name || null,
      d.cls ? `${d.cls.name} ${c.level}` : null,
      d.sub?.name,
      d.sp?.name,
      d.bg?.name,
    ]
      .filter(Boolean)
      .join(" · ");
    const stat = (label, value) =>
      el(
        "div",
        { className: "w-stat" },
        el("small", {}, label),
        el("strong", {}, value),
      );
    summaryBox.replaceChildren(
      el("h3", {}, title || t("newCharacter")),
      el(
        "div",
        { className: "w-stats" },
        stat(t("hpShort"), d.hp ? String(d.hp) : "—"),
        stat(t("acShort"), String(d.ac)),
        stat(t("initiative"), signed(R.initiative(d.scores))),
        stat(t("proficiency"), signed(d.prof)),
        stat(t("speed"), d.sp ? t("meters", { n: d.sp.speed }) : "—"),
        d.casting ? stat(t("dc"), String(d.casting.dc)) : null,
      ),
      el(
        "div",
        { className: "w-stats" },
        R.ABILITIES.map((a) =>
          stat(abilityShort(a), `${d.scores[a]} (${signed(d.mods[a])})`),
        ),
      ),
      d.pending.length
        ? el(
            "details",
            { className: "w-pending", open: true },
            el("summary", {}, t("pending", { n: d.pending.length })),
            el(
              "ul",
              {},
              d.pending.map((p) =>
                el(
                  "li",
                  {},
                  el(
                    "button",
                    {
                      type: "button",
                      className: "w-link",
                      onclick: () => go(p.step),
                    },
                    i18n.t(`dnd.step.${p.step}`),
                  ),
                  ": ",
                  p.text,
                ),
              ),
            ),
          )
        : el("p", { className: "w-ok" }, t("allDone")),
      // Personagens salvos: trocar, criar outro ou excluir o atual.
      choice(
        t("characters"),
        Object.entries(roster.list)
          .sort((a, b) => b[1].updated - a[1].updated)
          .map(([id, saved]) => ({ value: id, label: label(saved.c) })),
        roster.current,
        (id) => {
          notice = "";
          openCharacter(id);
        },
        { id: "roster", empty: false },
      ),
      el(
        "p",
        { className: "w-row" },
        el(
          "button",
          {
            type: "button",
            className: "btn",
            id: "new-character",
            onclick: () => {
              notice = "";
              newCharacter();
            },
          },
          t("newButton"),
        ),
        el(
          "button",
          {
            type: "button",
            className: "btn",
            id: "delete-character",
            onclick: () => {
              if (confirm(t("deleteConfirm", { name: label(c) })))
                deleteCharacter();
            },
          },
          t("delete"),
        ),
        /*
          Exportar/importar o JSON do personagem, na mesma linha (o resumo
          não cresce). A <label class="btn"> abre o seletor de arquivo; o
          <input type=file> fica escondido.
        */
        el(
          "button",
          { type: "button", className: "btn", onclick: exportCharacter },
          t("export"),
        ),
        el(
          "label",
          { className: "btn" },
          t("import"),
          el("input", {
            type: "file",
            accept: "application/json,.json",
            className: "visually-hidden",
            onchange: (e) => importCharacter(e.target.files[0]),
          }),
        ),
      ),
      // replaceChildren não ignora null: viraria o texto "null".
      notice ? el("p", { className: "w-hint", role: "status" }, notice) : "",
    );
  }

  // ---------- Desenho ----------

  const RENDER = {
    class: stepClass,
    origin: stepOrigin,
    abilities: stepAbilities,
    level: stepLevel,
    spells: stepSpells,
    equipment: stepEquipment,
    details: stepDetails,
    sheet: stepSheet,
  };

  // flat + filter: as etapas devolvem listas aninhadas e null; o
  // replaceChildren transformaria isso em texto ("null[object …]").
  const nodes = (...parts) =>
    parts.flat(Infinity).filter((n) => n != null && n !== false);

  /*
    A ficha de jogo mora numa janela só dela (.win-sheet): na mesa, o
    livro e o criador só atrapalham. Ao chegar nela, os dois são
    minimizados (continuam na barra de tarefas) e a ficha ganha a tela.
  */
  const win = (name) => document.querySelector(`.win-${name}`);
  function showSheet() {
    desktop.minimize(win("book"));
    desktop.minimize(win("wizard"));
    desktop.open(win("sheet"));
    win("sheet").scrollIntoView({ block: "start" });
  }

  // "Editar": volta ao criador (nos Detalhes) e a ficha se fecha sozinha.
  function editCharacter() {
    go("details");
    desktop.open(win("book"));
    desktop.open(win("wizard"));
    win("wizard").scrollIntoView({ block: "start" });
  }

  // Etapa anterior ao último desenho: só abre a ficha quando ela muda.
  let drawnStep = null;

  function draw() {
    if (!data) return;
    const d = derive();
    // Redesenhar troca os elementos: guarda o foco pelo id e devolve.
    const focus = document.activeElement?.id;
    const scroll = panel.scrollTop;
    const onSheet = step === "sheet";
    panel.replaceChildren(
      el("h3", { className: "w-step-title" }, i18n.t(`dnd.step.${step}`)),
      ...nodes(onSheet ? sheetPointer() : RENDER[step](d), nav()),
    );
    panel.scrollTop = scroll;
    if (onSheet) {
      sheetBox.replaceChildren(...nodes(sheetTools(), stepSheet(d)));
      if (drawnStep !== "sheet") showSheet();
    } else if (!win("sheet").hidden) desktop.close(win("sheet"));
    drawnStep = step;
    showSummary(d);
    for (const b of stepButtons) {
      const s = b.dataset.step;
      b.setAttribute("aria-pressed", String(s === step));
      b.classList.toggle(
        "has-pending",
        d.pending.some((p) => p.step === s),
      );
    }
    if (focus) document.getElementById(focus)?.focus();
  }

  // No criador, a etapa Ficha só aponta para a janela da ficha.
  function sheetPointer() {
    return el(
      "p",
      { className: "w-hint" },
      t("sheetElsewhere") + " ",
      el(
        "button",
        { type: "button", className: "btn", onclick: showSheet },
        t("openSheet"),
      ),
    );
  }

  /*
    Estilo visual da ficha (sheet-themes.css): o nome vai em
    data-theme na janela e o CSS faz o resto. É preferência do jogador,
    não do personagem: fica salvo à parte, e ?tema=… na URL vence
    (útil para mostrar um estilo a alguém).
  */
  const THEMES = [
    "pergaminho",
    "tomo",
    "brasao",
    "taverna",
    "grimorio",
    "vitral",
  ];
  const THEME_KEY = "dnd-exe:theme";
  function setTheme(theme) {
    if (!THEMES.includes(theme)) theme = THEMES[0];
    win("sheet").dataset.theme = theme;
    // A janela ⓘ aberta da ficha acompanha a troca de estilo.
    const info = document.querySelector("[data-info]");
    if (info.dataset.theme) info.dataset.theme = theme;
    try {
      localStorage.setItem(THEME_KEY, theme);
    } catch {}
  }
  {
    let saved = null;
    try {
      saved = localStorage.getItem(THEME_KEY);
    } catch {}
    setTheme(new URLSearchParams(location.search).get("tema") ?? saved);
  }
  function themePick() {
    const select = el(
      "select",
      { id: "theme-pick", onchange: (e) => setTheme(e.target.value) },
      ...THEMES.map((id) => el("option", { value: id }, t(`themes.${id}`))),
    );
    select.value = win("sheet").dataset.theme;
    return el(
      "label",
      { className: "w-field theme-pick" },
      t("theme") + " ",
      select,
    );
  }

  // Topo da janela da ficha: voltar ao criador para mudar escolhas.
  function sheetTools() {
    return el(
      "p",
      { className: "sheet-tools" },
      themePick(),
      el(
        "button",
        {
          type: "button",
          className: "btn",
          id: "sheet-edit",
          onclick: editCharacter,
        },
        t("editCharacter"),
      ),
    );
  }

  // Anterior / Próxima no fim de cada etapa.
  function nav() {
    const k = STEPS.indexOf(step);
    return el(
      "p",
      { className: "w-nav" },
      k > 0
        ? el(
            "button",
            {
              type: "button",
              className: "btn",
              id: "prev",
              onclick: () => go(STEPS[k - 1]),
            },
            `◀ ${i18n.t(`dnd.step.${STEPS[k - 1]}`)}`,
          )
        : null,
      k < STEPS.length - 1
        ? el(
            "button",
            {
              type: "button",
              className: "btn",
              id: "next",
              onclick: () => go(STEPS[k + 1]),
            },
            `${i18n.t(`dnd.step.${STEPS[k + 1]}`)} ▶`,
          )
        : null,
    );
  }

  function go(s) {
    if (!RENDER[s]) return;
    step = s;
    saveDraft();
    draw();
    // Já na ficha (ex.: botão "Ficha" com ela minimizada): reabre.
    if (s === "sheet") showSheet();
    panel.scrollTop = 0;
    panel.querySelector(".w-step-title")?.focus?.();
  }

  function update(change, nextStep) {
    change();
    if (nextStep) step = nextStep;
    saveDraft();
    draw();
  }

  /*
    Liga o assistente aos livros carregados. Escolhas que apontam para
    algo que não existe mais (livro esquecido) são simplesmente ignoradas
    pelo derive(): byId devolve undefined e a pendência aparece.
  */
  function start(merged) {
    data = merged;
    const wizard = document.querySelector("[data-wizard]");
    panel = document.querySelector("[data-panel]");
    summaryBox = document.querySelector("[data-summary]");
    sheetBox = document.querySelector("[data-sheet]");
    stepButtons = [...wizard.querySelectorAll("[data-step]")];
    wizard.disabled = !data;
    panel.hidden = summaryBox.hidden = !data;
    if (!data) {
      // Sem livro não há ficha para mostrar.
      if (!win("sheet").hidden) desktop.close(win("sheet"));
      drawnStep = null;
      return;
    }
    for (const b of stepButtons) b.onclick = () => go(b.dataset.step);
    draw();
  }

  loadDraft();
  return {
    start,
    derive: () => derive(),
    get character() {
      return c;
    },
  };
})();
