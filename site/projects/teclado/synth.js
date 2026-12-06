/*
  synth.js: o som do teclado.exe, sintetizado na hora com a Web Audio
  API — nenhum arquivo de áudio é baixado.

  A Web Audio funciona como um estúdio de cabos: "nós" (osciladores,
  volumes, filtros) ligados com connect(), terminando nos alto-falantes
  (ctx.destination). O caminho aqui é:

    osciladores → volume da nota (envelope) → [filtro] → volume geral
      → compressor → alto-falantes

  Cada nota tocada ganha seus próprios osciladores (uma "voz"); várias
  vozes ao mesmo tempo = polifonia, e é assim que saem os acordes.

  Uso: Synth.noteOn(60), Synth.noteOff(60), Synth.setSustain(true),
  Synth.setTimbre("organ"), Synth.setVolume(0.8), Synth.unlock().
*/

(() => {
  /*
    Timbres: o que faz um piano soar diferente de um órgão na MESMA nota
    é a mistura de harmônicos (múltiplos da frequência) e o envelope —
    como o volume nasce, cai e morre. ADSR = Attack (subida), Decay
    (queda), Sustain (nível enquanto a tecla está presa), Release (o fim,
    depois de soltar).
    - partials: [múltiplo da frequência, volume, forma de onda]
    - decay: constante de tempo da queda, em segundos (piano: o som
      morre sozinho mesmo com a tecla presa, por isso sustain 0)
    - filter: passa-baixa que corta os agudos; "sweep" faz o corte cair
      com o tempo (o som começa brilhante e fica abafado, como a corda)
  */
  const TIMBRES = {
    piano: {
      partials: [
        [1, 1, "triangle"],
        [2, 0.4, "sine"],
        [3, 0.18, "sine"],
        [4, 0.1, "sine"],
        [5, 0.05, "sine"],
      ],
      attack: 0.004,
      decay: 1.4,
      sustain: 0,
      release: 0.18,
      /*
        floor 3: o som abafa, mas guarda harmônicos até 3× a nota. Caixas
        de som pequenas quase não reproduzem graves; o ouvido "deduz" a
        nota pelos harmônicos (o fenômeno da fundamental ausente).
      */
      filter: { cutoff: 7, sweep: 2.5, floor: 3 },
    },
    // Órgão: senos em oitavas (como os "drawbars"), volume constante.
    organ: {
      partials: [
        [0.5, 0.15, "sine"],
        [1, 1, "sine"],
        [2, 0.55, "sine"],
        [3, 0.25, "sine"],
        [4, 0.2, "sine"],
      ],
      attack: 0.015,
      decay: 0,
      sustain: 1,
      release: 0.06,
    },
    // Synth: dente de serra (rica em harmônicos) levemente desafinada, filtrada.
    synth: {
      partials: [
        [1, 0.6, "sawtooth", -7],
        [1, 0.6, "sawtooth", 7],
        [1, 0.25, "square"],
      ],
      attack: 0.01,
      decay: 0.35,
      sustain: 0.55,
      release: 0.3,
      filter: { cutoff: 6, sweep: 0.5, floor: 2.5, q: 4 },
    },
  };

  // Soma dos volumes dos harmônicos de cada timbre (para normalizar).
  for (const preset of Object.values(TIMBRES)) {
    preset.total = preset.partials.reduce((sum, [, level]) => sum + level, 0);
  }

  let ctx = null;
  let master = null;
  let timbre = "piano";
  let volume = 0.8;
  let sustain = false;
  const voices = new Map(); // nota MIDI → voz tocando
  const pedalled = new Set(); // notas soltas, mas seguradas pelo pedal

  const frequency = (midi) => 440 * 2 ** ((midi - 69) / 12);

  /*
    O AudioContext só pode começar a tocar depois de um gesto do usuário
    (toque, clique, tecla): os navegadores bloqueiam páginas que fazem
    barulho sozinhas. Por isso ele nasce "preguiçoso", no primeiro toque.
    latencyHint "interactive" pede o menor atraso possível entre o toque
    e o som — essencial num instrumento.
  */
  function unlock() {
    if (!ctx) {
      const AudioContext = window.AudioContext || window.webkitAudioContext;
      if (!AudioContext) return null;
      ctx = new AudioContext({ latencyHint: "interactive" });
      /*
        O compressor abaixa o volume quando muitas notas somam ao mesmo
        tempo: sem ele, um acorde de 6 notas passaria do máximo e
        "estouraria" (distorção por clipping).
      */
      const compressor = ctx.createDynamicsCompressor();
      compressor.threshold.value = -12;
      compressor.knee.value = 12;
      compressor.ratio.value = 6;
      master = ctx.createGain();
      master.gain.value = volume;
      master.connect(compressor).connect(ctx.destination);
    }
    if (ctx.state === "suspended") ctx.resume();
    return ctx;
  }

  function noteOn(midi, velocity = 0.8) {
    if (!unlock()) return;
    // A mesma nota de novo: a voz antiga termina rapidinho e nasce outra.
    if (voices.has(midi)) stopVoice(voices.get(midi), 0.03);
    pedalled.delete(midi);

    const preset = TIMBRES[timbre];
    const now = ctx.currentTime;
    const f = frequency(midi);
    /*
      Notas agudas morrem mais depressa num piano de verdade (cordas
      curtas): a queda é proporcional à raiz da razão entre o Dó central
      e esta nota.
    */
    const decay = preset.decay * Math.sqrt(261.63 / f);

    // Envelope: o volume da voz, automatizado no tempo do AudioContext.
    const amp = ctx.createGain();
    const peak = 0.4 * velocity;
    amp.gain.setValueAtTime(0, now);
    amp.gain.linearRampToValueAtTime(peak, now + preset.attack);
    if (preset.decay) {
      // setTargetAtTime: aproximação exponencial, como um som natural que se apaga.
      amp.gain.setTargetAtTime(
        peak * preset.sustain,
        now + preset.attack,
        decay,
      );
    }

    let output = amp;
    if (preset.filter) {
      const { cutoff, sweep, floor = 1.2, q = 0.7 } = preset.filter;
      const filter = ctx.createBiquadFilter();
      filter.type = "lowpass";
      filter.Q.value = q;
      // O corte é medido em múltiplos da própria nota: igual em qualquer altura.
      filter.frequency.setValueAtTime(Math.min(f * cutoff, 18000), now);
      filter.frequency.setTargetAtTime(Math.min(f * floor, 18000), now, sweep);
      amp.connect(filter);
      output = filter;
    }
    output.connect(master);

    const oscillators = preset.partials.map(
      ([multiple, level, type, detune = 0]) => {
        const osc = ctx.createOscillator();
        osc.type = type;
        osc.frequency.value = f * multiple;
        osc.detune.value = detune; // em cents (1/100 de semitom)
        const gain = ctx.createGain();
        // Divide pela soma dos volumes: todo timbre sai com a mesma força total.
        gain.gain.value = level / preset.total;
        osc.connect(gain).connect(amp);
        osc.start(now);
        return osc;
      },
    );

    voices.set(midi, { amp, oscillators, output, release: preset.release });
  }

  // Soltar a tecla: com o pedal, a nota fica soando até ele ser solto.
  function noteOff(midi) {
    const voice = voices.get(midi);
    if (!voice) return;
    if (sustain) return void pedalled.add(midi);
    voices.delete(midi);
    stopVoice(voice, voice.release);
  }

  /*
    Release: cancela o que estava agendado, parte do volume ATUAL e cai
    até zero. Os osciladores param depois, quando já não se ouvem —
    parar na hora faria um "clique" (o som cortado no meio da onda).
  */
  function stopVoice(voice, release) {
    const now = ctx.currentTime;
    const gain = voice.amp.gain;
    gain.cancelScheduledValues(now);
    gain.setValueAtTime(gain.value, now);
    gain.setTargetAtTime(0, now, release / 3);
    for (const osc of voice.oscillators) osc.stop(now + release * 2);
    // Desliga a voz do grafo quando o último oscilador terminar.
    voice.oscillators[0].onended = () => voice.output.disconnect();
    for (const [midi, v] of voices) if (v === voice) voices.delete(midi);
  }

  // Pedal de sustentação: ao soltar, as notas seguradas por ele terminam.
  function setSustain(on) {
    sustain = on;
    if (on) return;
    for (const midi of pedalled) noteOff(midi);
    pedalled.clear();
  }

  // Volume geral: uma rampa curta evita um estalo ao mexer no controle.
  function setVolume(value) {
    volume = value;
    if (master) master.gain.setTargetAtTime(value, ctx.currentTime, 0.02);
  }

  function setTimbre(name) {
    if (TIMBRES[name]) timbre = name;
  }

  // Silêncio total (ex.: a página foi para o fundo).
  function stopAll() {
    pedalled.clear();
    for (const voice of [...voices.values()]) stopVoice(voice, 0.05);
  }

  window.Synth = {
    TIMBRES: Object.keys(TIMBRES),
    unlock,
    noteOn,
    noteOff,
    setSustain,
    setVolume,
    setTimbre,
    stopAll,
  };
})();
