/*
  Motor de regras do d&d.exe: só a matemática genérica do D&D 2024.
  Nenhum número de classe, magia ou item mora aqui: tudo isso vem dos
  dados extraídos do livro. Estas funções são "puras" (mesma entrada →
  mesma saída, sem mexer na página), o que deixa testá-las no Node
  (tools/dnd/check.js) sem navegador.
*/
(function (root) {
  "use strict";

  const ABILITIES = ["str", "dex", "con", "int", "wis", "cha"];

  // Mesmo "normalizar" do extract.js: sem acento, minúsculas, espaço único.
  const norm = (s) =>
    String(s)
      .normalize("NFD")
      .replace(/[̀-ͯ]/g, "")
      .toLowerCase()
      .replace(/\s+/g, " ")
      .trim();

  // ---------- Atributos ----------

  // Modificador: a cada 2 pontos acima (ou abaixo) de 10, ±1.
  // Math.floor arredonda para baixo também nos negativos (9 → −1).
  const mod = (score) => Math.floor((score - 10) / 2);

  // Bônus de proficiência: +2 no nível 1, +1 a cada 4 níveis (até +6).
  const proficiency = (level) => 2 + Math.floor((level - 1) / 4);

  const STANDARD_ARRAY = [15, 14, 13, 12, 10, 8];

  // Idiomas iniciais: Comum + dois à escolha da tabela de idiomas padrão.
  const LANGUAGES = 2;

  // Compra de pontos: tudo começa em 8; os valores altos custam mais.
  const POINT_BUDGET = 27;
  const POINT_COST = { 8: 0, 9: 1, 10: 2, 11: 3, 12: 4, 13: 5, 14: 7, 15: 9 };

  function pointBuy(scores) {
    let spent = 0;
    for (const a of ABILITIES) {
      const cost = POINT_COST[scores[a]];
      if (cost === undefined) return { valid: false, spent: NaN, left: NaN };
      spent += cost;
    }
    return { valid: spent <= POINT_BUDGET, spent, left: POINT_BUDGET - spent };
  }

  // O conjunto padrão vale só se usar cada número da lista uma vez.
  function standardArrayValid(scores) {
    const got = ABILITIES.map((a) => scores[a]).sort((x, y) => y - x);
    return got.every((v, k) => v === STANDARD_ARRAY[k]);
  }

  /*
    4d6, descarta o menor. "random" pode ser trocado (testes usam uma
    sequência fixa); por padrão usa crypto, que é mais uniforme que
    Math.random para dados.
  */
  function d(sides, random) {
    if (random) return 1 + Math.floor(random() * sides);
    const buf = new Uint32Array(1);
    crypto.getRandomValues(buf);
    return 1 + (buf[0] % sides);
  }
  function roll4d6(random) {
    const dice = [0, 0, 0, 0].map(() => d(6, random));
    const sorted = [...dice].sort((x, y) => x - y);
    return { dice, total: sorted[1] + sorted[2] + sorted[3] };
  }

  /*
    Antecedente: +2 num atributo e +1 em outro, ou +1 em três — sempre
    entre os três que o antecedente lista. bonus = { str: 2, con: 1 }.
  */
  function backgroundBonusValid(bonus, allowed) {
    const entries = Object.entries(bonus).filter(([, v]) => v);
    if (entries.some(([a]) => !allowed.includes(a))) return false;
    const values = entries.map(([, v]) => v).sort();
    return (
      (values.length === 2 && values[0] === 1 && values[1] === 2) ||
      (values.length === 3 && values.every((v) => v === 1))
    );
  }

  /*
    Soma os aumentos na ordem em que foram ganhos. Cada aumento tem o
    seu teto (20 para antecedente e ASI; 30 para Dádivas Épicas): o
    teto limita aquele aumento, não apaga os anteriores.
  */
  function scoresWith(base, increases) {
    const out = { ...base };
    for (const { ability, amount, max = 20 } of increases)
      out[ability] = Math.max(
        out[ability],
        Math.min(max, out[ability] + amount),
      );
    return out;
  }

  // ---------- Combate ----------

  // PV: nível 1 = dado cheio; depois média (metade + 1) ou a rolagem.
  // Cada nível dá no mínimo 1 PV, mesmo com Constituição negativa.
  function hitPoints({ hitDie, level, con, rolls = [], perLevel = 0 }) {
    const avg = hitDie / 2 + 1;
    let hp = Math.max(1, hitDie + con) + perLevel;
    for (let lv = 2; lv <= level; lv++)
      hp += Math.max(1, (rolls[lv - 2] || avg) + con) + perLevel;
    return hp;
  }

  /*
    CA. Com armadura: base + Destreza (limitada pela armadura média).
    Sem armadura: 10 + Destreza, ou a "Defesa sem Armadura" da classe
    (10 + Des + outro atributo) quando ela existir. Escudo soma por cima.
  */
  function armorClass({ armor, shield, scores, unarmored, bonus = 0 }) {
    const dex = mod(scores.dex);
    let ac;
    if (armor) {
      const { base, dex: useDex, maxDex } = armor.ac;
      ac = base + (useDex ? Math.min(dex, maxDex ?? Infinity) : 0);
    } else {
      ac = 10 + dex;
      if (unarmored && (!shield || unarmored.shield !== false))
        ac = Math.max(
          ac,
          10 +
            dex +
            unarmored.abilities.reduce((s, a) => s + mod(scores[a]), 0),
        );
    }
    if (shield) ac += shield.ac.base; // no escudo, "base" é o bônus (+2)
    return ac + bonus;
  }

  // Iniciativa = modificador de Destreza (o talento Alerta soma a proficiência).
  const initiative = (scores, extra = 0) => mod(scores.dex) + extra;

  const spellSaveDC = (prof, abilityMod) => 8 + prof + abilityMod;
  const spellAttack = (prof, abilityMod) => prof + abilityMod;

  /*
    Treinamento lido do texto da classe ("Armas Simples e Marciais",
    "Armaduras Leves, Médias e Escudos"). Vira um conjunto de categorias.
  */
  function armorTraining(text = "") {
    const t = norm(text);
    const set = new Set();
    if (/\bleve/.test(t)) set.add("light");
    if (/\bmedia/.test(t)) set.add("medium");
    if (/\bpesada/.test(t)) set.add("heavy");
    if (/escudo/.test(t)) set.add("shield");
    return set;
  }

  // "Armas Marciais que têm a propriedade Leve": marciais só com aquela
  // propriedade (ou uma delas, "Acuidade ou Leve").
  function weaponProficient(text = "", weapon) {
    const t = norm(text);
    if (weapon.category === "simple") return /simples/.test(t);
    if (!/marcia/.test(t)) return false;
    const m = /propriedade (.+)$/.exec(t);
    if (!m) return true;
    const wanted = m[1].split(/ ou | e |,/).map((s) => s.trim());
    return weapon.properties.some((p) => wanted.includes(norm(p.name)));
  }

  /*
    Ataque com arma: corpo a corpo usa Força; à distância, Destreza;
    Acuidade deixa escolher o maior. A proficiência só soma se o
    personagem for treinado naquela arma.
  */
  function weaponAttack(weapon, scores, prof, proficient) {
    const finesse = weapon.properties.some((p) => p.id === "acuidade");
    const ability = weapon.ranged
      ? "dex"
      : finesse && mod(scores.dex) > mod(scores.str)
        ? "dex"
        : "str";
    const m = mod(scores[ability]);
    return {
      ability,
      attack: m + (proficient ? prof : 0),
      damage: `${weapon.damage.dice}${m ? (m > 0 ? "+" : "") + m : ""}`,
      type: weapon.damage.type,
    };
  }

  // ---------- Progressão da classe ----------

  /*
    A tabela da classe tem colunas diferentes em cada classe ("Fúrias",
    "Truques", "Espaços…"). Aqui cada coluna vira uma chave pelo nome,
    e as de magia viram números: { cantrips, prepared, slots: [...] }.
    "—" conta como 0.
  */
  function num(v) {
    const n = parseInt(String(v).replace(/[^\d-]/g, ""), 10);
    return Number.isFinite(n) ? n : 0;
  }
  function progressionAt(progression, level) {
    const row = progression.rows.find((r) => r.level === level);
    if (!row) return null;
    const out = { level, proficiency: row.proficiency, features: row.features };
    const values = {};
    progression.columns.forEach((c, k) => (values[c] = row.values[k]));
    out.values = values;
    const slots = [];
    for (const [c, v] of Object.entries(values)) {
      const n = norm(c);
      const circle = /circulo de magia (\d)$/.exec(n);
      if (/^truques/.test(n)) out.cantrips = num(v);
      else if (/magias preparadas/.test(n)) out.prepared = num(v);
      else if (circle) slots[circle[1] - 1] = num(v);
    }
    // Magia de Pacto: "Espaço de Magia" (quantos) + "Círculo de Magia" (qual).
    const pactCount = Object.keys(values).find((c) =>
      /^espacos? de magia$/.test(norm(c)),
    );
    const pactLevel = Object.keys(values).find(
      (c) => norm(c) === "circulo de magia",
    );
    if (pactCount && pactLevel) {
      out.pact = {
        slots: num(values[pactCount]),
        level: num(values[pactLevel]),
      };
      for (let k = 0; k < out.pact.level; k++) slots[k] = 0;
      slots[out.pact.level - 1] = out.pact.slots;
    }
    if (slots.length) out.slots = Array.from(slots, (s) => s || 0);
    return out;
  }

  // Maior círculo com algum espaço: até onde dá para preparar magias.
  const maxSpellLevel = (slots = []) =>
    slots.reduce((m, s, k) => (s > 0 ? k + 1 : m), 0);

  /*
    Conjuração do personagem: da classe ou da subclasse (Cavaleiro
    Místico, Trapaceiro Arcano), com os limites do nível atual.
  */
  function casting(cls, sub, level) {
    if (cls.spellcasting) {
      const at = progressionAt(cls.progression, level);
      return {
        ...cls.spellcasting,
        cantrips: at.cantrips || 0,
        prepared: at.prepared || 0,
        slots: at.slots || [],
        pact: at.pact,
        maxLevel: maxSpellLevel(at.slots),
      };
    }
    const sc = sub?.spellcasting;
    if (!sc) return null;
    const row = [...sc.progression].reverse().find((r) => r.level <= level);
    if (!row) return null;
    // Truques da subclasse: o texto dá o número inicial; a tabela às
    // vezes não tem coluna de truques.
    return {
      ...sc,
      cantrips: row.cantrips ?? sc.cantrips ?? 0,
      prepared: row.prepared,
      slots: row.slots,
      maxLevel: maxSpellLevel(row.slots),
    };
  }

  // Magias sempre preparadas da subclasse até o nível atual (não contam
  // no limite). Listas com vários títulos (Círculo da Terra) usam "pick".
  function grantedSpells(sub, level, pick) {
    const lists = sub?.spellLists || [];
    const list =
      lists.length > 1 ? lists.find((l) => l.title === pick) : lists[0];
    return (list?.rows || [])
      .filter((r) => r.level <= level)
      .flatMap((r) => r.spells.map((s) => s.id));
  }

  /*
    Magias que vêm de características (não contam no limite de
    preparadas): classe e subclasse até o nível, opções escolhidas
    (invocações…), traços da espécie e da linhagem escolhida (por nível
    do personagem) e as fixas dos talentos. O source marca .spells em
    cada uma; aqui só se filtra pelo que o personagem tem.
    Devolve [{ id, from }] (from = nome de onde veio, para a lista).
  */
  function featureSpells({
    cls,
    sub,
    level,
    options = {},
    species,
    traits = {},
    feats = [],
  }) {
    const out = [];
    const add = (ids, from) => {
      for (const s of ids || []) {
        const id = typeof s === "string" ? s : s.level <= level ? s.id : null;
        if (id && !out.some((x) => x.id === id)) out.push({ id, from });
      }
    };
    for (const f of [...(cls?.features || []), ...(sub?.features || [])])
      if (f.level <= level) add(f.spells, f.name);
    for (const g of cls?.optionGroups || [])
      for (const o of g.options)
        if ((options[g.id] || []).includes(o.id)) add(o.spells, o.name);
    for (const tr of species?.traits || []) {
      add(tr.spells, tr.name);
      const o = tr.options?.find((x) => x.name === traits[tr.name]);
      if (o) add(o.spells, o.name);
    }
    for (const f of feats) add(f.spells?.fixed, f.name);
    return out;
  }

  /*
    Marcos da classe pelo nome da característica na tabela: em que
    níveis ela ganha subclasse, aumento de atributo, dádiva épica,
    estilo de luta. Os nomes vêm do livro; aqui só o padrão de busca.
  */
  const MILESTONES = {
    subclass: /^subclasse/,
    asi: /^aumento no valor de atributo/,
    epic: /^dadiva epica/,
    style: /^estilo de luta/,
  };
  function milestones(progression) {
    const out = { subclass: [], asi: [], epic: [], style: [] };
    for (const r of progression.rows)
      for (const f of r.features)
        for (const [k, re] of Object.entries(MILESTONES))
          if (re.test(norm(f))) out[k].push(r.level);
    return out;
  }

  // ---------- Escolhas e pré-requisitos ----------

  /*
    Talento: confere nível e atributo mínimo. Outros requisitos em texto
    ("Característica Conjuração") não dá para checar sem interpretar o
    livro: voltam em "notes" para a interface mostrar.
  */
  function featAllowed(feat, { level, scores, taken = [] }) {
    const reasons = [];
    const pre = feat.prerequisite;
    if (taken.includes(feat.id) && !feat.repeatable) reasons.push("taken");
    if (pre?.level && level < pre.level) reasons.push("level");
    if (pre?.abilities) {
      const { any, all, min } = pre.abilities;
      const ok = all
        ? all.every((a) => scores[a] >= min)
        : any.some((a) => scores[a] >= min);
      if (!ok) reasons.push("ability");
    }
    return { ok: !reasons.length, reasons, notes: pre?.other || [] };
  }

  // Perícias da classe: nomes do livro → ids das perícias extraídas.
  function skillIds(names, skills) {
    return names
      .map((n) => skills.find((s) => norm(s.name) === norm(n))?.id)
      .filter(Boolean);
  }

  // Limite de escolha: quantas faltam ou sobram (0 = ok).
  const remaining = (chosen, limit) => limit - chosen.length;

  // ---------- Equipamento inicial ----------

  /*
    Catálogo único de tudo que se compra: armas, armaduras, ferramentas,
    itens e variantes (focos, munição, símbolos). Cada item lembra o seu
    tipo ("kind") para a interface saber o que dá para equipar.
  */
  function catalog(equipment) {
    const out = [];
    const add = (list, kind, group) =>
      (list || []).forEach((i) =>
        out.push({ ...i, kind, ...(group && { group }) }),
      );
    add(equipment.weapons, "weapon");
    add(equipment.armor, "armor");
    add(equipment.tools, "tool");
    add(equipment.gear, "gear");
    for (const [group, list] of Object.entries(equipment.variants || {}))
      add(list, "variant", group);
    return out;
  }

  /*
    O texto do equipamento e o catálogo nem sempre usam o mesmo nome:
    "Roupas de Viagem" × "Roupas, Viagem", "Armadura de Couro" × "Couro",
    "Machadinhas" × "Machadinha". Por isso cada nome vira um conjunto de
    palavras no singular, sem preposições nem o que vem entre parênteses.
  */
  const STOP = new Set(["de", "da", "do", "das", "dos", "e", "a", "o"]);
  const singular = (w) => w.replace(/(oes|aes)$/, "ao").replace(/s$/, "");
  const words = (s) =>
    new Set(
      norm(s.replace(/\(.*?\)/g, ""))
        .replace(/[^a-z0-9 ]/g, " ")
        .split(" ")
        .filter((w) => w && !STOP.has(w))
        .map(singular),
    );
  const contains = (big, small) => [...small].every((w) => big.has(w));

  /*
    "3 Adagas, Arco Curto, Kit de Aventureiro e 12 PO" (exemplo) →
    { items: [{ item, qty: 4, text }, …], gold: 15 }. Ordem de busca:
    nome igual; o texto contém o nome inteiro de um item (o maior vence:
    "Couro Batido" antes de "Couro"); uma palavra só dentro de um nome
    ("Fantasias"). "Foco Arcano (orbe)" procura "orbe" nas variantes.
    O que não casar volta com item: null e o texto original.
  */
  function itemsFrom(text, items) {
    const parts = text
      .split(/,\s*|\s+e\s+(?=\d|[A-ZÀ-Ú])/)
      .map((p) => p.trim())
      .filter(Boolean);
    const indexed = items
      .map((i) => ({ i, w: words(i.name) }))
      .sort((x, y) => y.w.size - x.w.size);
    const result = { items: [], gold: 0 };
    for (const part of parts) {
      const gold = /^(\d+)\s*PO$/i.exec(part);
      if (gold) {
        result.gold += Number(gold[1]);
        continue;
      }
      const m = /^(\d+)\s+(.+)$/.exec(part);
      const qty = m ? Number(m[1]) : 1;
      const name = (m ? m[2] : part).replace(/\s+à sua escolha.*$/i, "");
      const inner = /\((.+?)\)/.exec(name)?.[1];
      const w = words(name);
      const same = (want) => (x) =>
        x.w.size === want.size && contains(x.w, want);
      const variants = indexed.filter((x) => x.i.kind === "variant");
      const iw = inner && words(inner);
      const found =
        (iw &&
          (variants.find(same(iw)) ||
            variants.find((x) => contains(x.w, iw)))) ||
        indexed.find(same(w)) ||
        indexed.find((x) => x.w.size && contains(w, x.w)) ||
        (w.size === 1 && indexed.find((x) => contains(x.w, w)));
      result.items.push({ item: found ? found.i : null, qty, text: part });
    }
    return result;
  }

  // ---------- Jogo (aba Ficha) ----------

  /*
    O estado do jogo guarda o que foi gasto (dano, dados de vida, usos),
    nunca o que sobra: o máximo vem da ficha. Cada função recebe o
    estado e devolve um NOVO objeto (não altera o de entrada), o que
    deixa as contas fáceis de testar no Node.
  */
  const whole = (n) => Math.max(0, Math.floor(Number(n) || 0));
  const currentHp = (play, maxHp) => Math.max(0, maxHp - play.damage);

  /*
    Dano: os PV temporários absorvem primeiro. Já caído (0 PV), cada
    golpe é uma falha no teste contra a morte. Dano maciço: o que sobra
    depois de zerar os PV, se chegar ao máximo, mata na hora.
  */
  function takeDamage(play, amount, maxHp) {
    amount = whole(amount);
    if (!amount) return play;
    const absorbed = Math.min(play.temp, amount);
    const left = amount - absorbed;
    const hp = currentHp(play, maxHp);
    const death = { ...play.death };
    if (left && hp === 0)
      death.fail = left >= maxHp ? 3 : Math.min(3, death.fail + 1);
    else if (left - hp >= maxHp) death.fail = 3;
    const damage = Math.min(maxHp, play.damage + left);
    return {
      ...play,
      temp: play.temp - absorbed,
      damage,
      death,
      // Com 0 PV o personagem fica inconsciente: a concentração acaba.
      concentration: damage >= maxHp ? null : play.concentration,
    };
  }

  // Concentração: CD do teste de Constituição = metade do dano, de 10 a 30.
  const concentrationDc = (damage) =>
    Math.min(30, Math.max(10, Math.floor(whole(damage) / 2)));

  // Cura nunca passa do máximo; qualquer cura tira de 0 PV e zera os testes.
  function heal(play, amount, maxHp) {
    amount = whole(amount);
    if (!amount || play.death.fail >= 3) return play;
    return {
      ...play,
      damage: Math.max(0, Math.min(play.damage, maxHp) - amount),
      death: { ok: 0, fail: 0 },
    };
  }

  // PV temporários não se somam: fica o maior dos dois.
  const setTemp = (play, amount) => ({
    ...play,
    temp: Math.max(play.temp, whole(amount)),
  });

  /*
    Gastar um dado de vida (descanso curto): a rolagem é feita na mesa
    e o resultado (dado + Constituição) entra como cura. Total = nível.
  */
  function spendHitDie(play, amount, level, maxHp) {
    if (play.hitDiceUsed >= level) return play;
    return {
      ...heal(play, Math.max(1, whole(amount)), maxHp),
      hitDiceUsed: play.hitDiceUsed + 1,
    };
  }

  /*
    Recursos da classe (Fúrias, Pontos de Foco…). Cada um diz quando
    volta: "short" = tudo no descanso curto; "one" = 1 uso no curto;
    "long" = só no longo. O descanso longo devolve tudo.
  */
  function restoreResources(used, rules, kind) {
    if (kind === "long") return {};
    const out = { ...used };
    for (const r of rules) {
      // A ficha guarda os usos pelo nome (Surto de Ação não tem coluna).
      const key = r.name || r.column;
      if (r.rest === "short") delete out[key];
      if (r.rest === "one" && out[key]) out[key] = Math.max(0, out[key] - 1);
    }
    return out;
  }

  /*
    Quantos usos um recurso tem no nível atual: da coluna da tabela da
    classe ou da regra que a fonte deu (modificador, vezes o nível, por
    faixa de nível). E quando volta, que pode mudar com o nível.
  */
  function resourceTotal(r, { level, values = {}, mods = {} }) {
    if (r.column) return parseInt(values[r.column], 10) || 0;
    const u = r.uses || {};
    if (u.ability) return Math.max(1, mods[u.ability] ?? 0);
    if (u.perLevel) return u.perLevel * level;
    if (u.byLevel)
      return Object.entries(u.byLevel).reduce(
        (n, [lv, v]) => (level >= Number(lv) ? v : n),
        0,
      );
    return 0;
  }
  const resourceRest = (r, level) =>
    r.shortAt && level >= r.shortAt ? "short" : r.rest;

  // Descanso curto: espaços de Pacto e recursos de descanso curto voltam.
  const shortRest = (play, resources = []) => ({
    ...play,
    pactUsed: 0,
    resources: restoreResources(play.resources, resources, "short"),
  });

  /*
    Descanso longo (regras de 2024): todos os PV e dados de vida, todos
    os espaços e recursos; os PV temporários acabam e a exaustão cai 1.
  */
  const longRest = (play) => ({
    ...play,
    damage: 0,
    temp: 0,
    hitDiceUsed: 0,
    death: { ok: 0, fail: 0 },
    slotsUsed: [],
    pactUsed: 0,
    resources: {},
    concentration: null,
    exhaustion: Math.max(0, play.exhaustion - 1),
  });

  /*
    Turno de combate: o que já foi gasto (ação, Ação Bônus, Reação) e
    quantos metros já andou. Guarda o gasto, não o que sobra: se o
    Deslocamento mudar no meio do turno (uma magia, uma condição), o que
    resta continua certo. A Reação volta no início do seu turno, por isso
    "novo turno" limpa tudo junto.
  */
  const TURN = {
    action: false,
    bonus: false,
    reaction: false,
    moved: 0,
    dash: false,
  };
  // Personagens salvos antes disto não têm .turn: começam do zero.
  const turnOf = (play) => ({ ...TURN, ...play.turn });
  const useTurn = (play, kind, on = !turnOf(play)[kind]) => ({
    ...play,
    turn: { ...turnOf(play), [kind]: on },
  });
  const newTurn = (play) => ({ ...play, turn: { ...TURN } });
  // Correr (Disparada) dá mais um Deslocamento inteiro neste turno.
  const movementMax = (play, speed) => speed * (turnOf(play).dash ? 2 : 1);
  const movementLeft = (play, speed) =>
    Math.max(0, movementMax(play, speed) - turnOf(play).moved);
  /*
    Anda (metros > 0) ou desfaz (< 0), sem passar do máximo nem de 0.
    Arredonda a 0,1 m: 1,5 + 1,5 em ponto flutuante não dá 3 exato.
  */
  function move(play, meters, speed) {
    const t = turnOf(play);
    const moved = Math.min(
      movementMax(play, speed),
      Math.max(0, Math.round((t.moved + meters) * 10) / 10),
    );
    return { ...play, turn: { ...t, moved } };
  }
  // Desligar o Correr devolve o excedente: andado fica no máximo normal.
  function dash(play, on, speed) {
    const t = { ...turnOf(play), dash: on };
    if (!on) t.moved = Math.min(t.moved, speed);
    return { ...play, turn: t };
  }
  // Gasta (n > 0) ou devolve (n < 0) usos de um recurso, entre 0 e o total.
  const useResource = (play, name, total, n = 1) => ({
    ...play,
    resources: {
      ...play.resources,
      [name]: Math.max(0, Math.min(total, (play.resources?.[name] || 0) + n)),
    },
  });

  /*
    Inventário em jogo: os itens da criação somados por item (dois
    "Símbolo Sagrado" viram 2×), mais os adicionados na mesa, com as
    quantidades mudadas por cima. changes = { added: [{ key, id, text }],
    qty: { chave: quantidade } }. Quantidade 0 some da lista.
  */
  function inventory(items, changes = {}, catalog = []) {
    const map = new Map();
    for (const x of items) {
      const key = x.item?.id || `txt:${x.text}`;
      const cur = map.get(key);
      if (cur) cur.qty += x.qty || 1;
      else map.set(key, { key, item: x.item, text: x.text, qty: x.qty || 1 });
    }
    for (const a of changes.added || [])
      if (!map.has(a.key))
        map.set(a.key, {
          key: a.key,
          item: (a.id && catalog.find((i) => i.id === a.id)) || null,
          text: a.text,
          qty: 1,
          added: true,
        });
    for (const [key, qty] of Object.entries(changes.qty || {}))
      if (map.has(key)) map.get(key).qty = qty;
    return [...map.values()].filter((x) => x.qty > 0);
  }

  /*
    Ouro com fração (15,5 PO) em moedas: 1 PO = 10 PP = 100 PC. A
    electrum (PE) e a platina (PL) começam zeradas.
  */
  function coinsFrom(gold) {
    const cp = Math.round(Math.max(0, gold) * 100);
    return {
      pc: cp % 10,
      pp: Math.floor(cp / 10) % 10,
      pe: 0,
      po: Math.floor(cp / 100),
      pl: 0,
    };
  }

  /*
    Conjurar uma magia de círculo N gasta o menor espaço livre de
    círculo N ou maior. Na Magia de Pacto todos os espaços são do mesmo
    círculo. Devolve { play, circle } ou null se não houver espaço.
  */
  function castSpell(play, level, { slots = [], pact } = {}) {
    if (pact)
      return level <= pact.level && play.pactUsed < pact.slots
        ? { play: { ...play, pactUsed: play.pactUsed + 1 }, circle: pact.level }
        : null;
    for (let k = Math.max(0, level - 1); k < slots.length; k++)
      if ((play.slotsUsed[k] || 0) < slots[k]) {
        const used = [...play.slotsUsed];
        used[k] = (used[k] || 0) + 1;
        return { play: { ...play, slotsUsed: used }, circle: k + 1 };
      }
    return null;
  }

  // Exaustão (2024): −2 por nível nos testes de d20 e −1,5 m no deslocamento.
  const exhaustionPenalty = (level) => ({
    d20: -2 * level,
    speed: -1.5 * level,
  });

  const api = {
    ABILITIES,
    STANDARD_ARRAY,
    LANGUAGES,
    POINT_BUDGET,
    POINT_COST,
    norm,
    mod,
    proficiency,
    pointBuy,
    standardArrayValid,
    roll4d6,
    backgroundBonusValid,
    scoresWith,
    hitPoints,
    armorClass,
    initiative,
    spellSaveDC,
    spellAttack,
    armorTraining,
    weaponProficient,
    weaponAttack,
    progressionAt,
    maxSpellLevel,
    casting,
    grantedSpells,
    featureSpells,
    milestones,
    featAllowed,
    skillIds,
    remaining,
    catalog,
    itemsFrom,
    currentHp,
    takeDamage,
    heal,
    setTemp,
    spendHitDie,
    restoreResources,
    turnOf,
    useTurn,
    newTurn,
    movementMax,
    movementLeft,
    move,
    dash,
    useResource,
    resourceTotal,
    resourceRest,
    shortRest,
    longRest,
    exhaustionPenalty,
    concentrationDc,
    castSpell,
    inventory,
    coinsFrom,
  };
  root.Rules = api;
  if (typeof module !== "undefined") module.exports = api;
})(globalThis);
