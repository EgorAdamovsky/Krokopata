const BASE = `${import.meta.env.BASE_URL}audio/`;

const SFX_DEFS = {
  swing: [{ file: 'swing-whoosh.mp3', vol: 0.5, rate: [0.9, 1.05] }],
  dodge: [{ file: 'swing-whoosh.mp3', vol: 0.55, rate: [1.32, 1.5] }],
  bonk: [
    { file: 'shovel-bonk-1.mp3', vol: 1.0, rate: [0.94, 1.07] },
    { file: 'shovel-bonk-2.mp3', vol: 0.95, rate: [0.92, 1.06] },
  ],
  grunt: [{ file: 'croc-grunt.mp3', vol: 0.8, rate: [0.92, 1.08] }],
  sandThrow: [{ file: 'sand-throw.mp3', vol: 0.85, rate: [0.94, 1.08] }],
  sandHit: [{ file: 'sand-in-mouth.mp3', vol: 0.95, rate: [0.94, 1.06] }],
  hiss: [{ file: 'croc-hiss.mp3', vol: 0.8, rate: [0.9, 1.08] }],
  snap: [{ file: 'croc-snap.mp3', vol: 0.95, rate: [0.92, 1.06] }],
  hurt: [{ file: 'player-hurt.mp3', vol: 1.0, rate: [0.94, 1.04] }],
  splash: [{ file: 'splash-dive.mp3', vol: 0.85, rate: [0.92, 1.08] }],
  win: [{ file: 'win-jingle.mp3', vol: 0.8, rate: [1, 1] }],
  gameover: [{ file: 'gameover.mp3', vol: 0.85, rate: [1, 1] }],
};

const LOOP_DEFS = {
  ambience: { file: 'ambience.mp3', vol: 0.19 },
  music: { file: 'music.mp3', vol: 0.12 },
};

export class AudioManager {
  constructor() {
    this.muted = false;
    this.unlocked = false;
    this.templates = {};
    this.lastPlayed = {};
    this.loops = {};
    this.duck = 1;

    for (const [name, entries] of Object.entries(SFX_DEFS)) {
      this.templates[name] = entries.map((def) => {
        const audio = new Audio(BASE + def.file);
        audio.preload = 'auto';
        return { ...def, audio };
      });
    }

    for (const [name, def] of Object.entries(LOOP_DEFS)) {
      const audio = new Audio(BASE + def.file);
      audio.preload = 'auto';
      audio.loop = true;
      audio.volume = 0;
      this.loops[name] = { audio, baseVol: def.vol };
    }
  }

  unlock() {
    if (this.unlocked) return;
    this.unlocked = true;
    for (const loop of Object.values(this.loops)) {
      loop.audio.volume = this.muted ? 0 : loop.baseVol * this.duck;
      const p = loop.audio.play();
      if (p && p.catch) p.catch(() => {});
    }
  }

  play(name, opts = {}) {
    if (this.muted || !this.unlocked) return;
    const entries = this.templates[name];
    if (!entries) return;

    const now = performance.now();
    const minGap = opts.minGap ?? 22;
    if (now - (this.lastPlayed[name] || 0) < minGap) return;
    this.lastPlayed[name] = now;

    const def = opts.variant != null ? entries[opts.variant % entries.length] : entries[Math.floor(Math.random() * entries.length)];
    const rate = opts.rate ?? def.rate[0] + Math.random() * (def.rate[1] - def.rate[0]);
    const vol = Math.max(0, Math.min(1, (opts.vol ?? 1) * def.vol));

    try {
      const node = def.audio.cloneNode();
      node.volume = vol;
      node.playbackRate = rate;
      const p = node.play();
      if (p && p.catch) p.catch(() => {});
    } catch {
      /* звук — не повод ронять игру */
    }
  }

  setDuck(value) {
    this.duck = value;
    for (const loop of Object.values(this.loops)) {
      loop.audio.volume = this.muted ? 0 : loop.baseVol * this.duck;
    }
  }

  toggleMute() {
    this.muted = !this.muted;
    for (const loop of Object.values(this.loops)) {
      loop.audio.volume = this.muted ? 0 : loop.baseVol * this.duck;
    }
    return this.muted;
  }
}
