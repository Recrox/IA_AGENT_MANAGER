// The jukebox: every tune is written note by note, a sixteenth at a time. No recording, no download.
const curve = Float32Array.from({ length: 1025 }, (_, i) => Math.tanh((i / 512 - 1) * 7));

function tone(audio, out, at, { type = 'triangle', from, to = from, slide, length, volume, attack = 0.004, cut, detune = 0, dirty }) {
  const voice = new OscillatorNode(audio, { type, frequency: from, detune });
  const gain = new GainNode(audio, { gain: 0 });
  voice.frequency.setValueAtTime(from, at);
  voice.frequency.exponentialRampToValueAtTime(to, at + (slide ?? length));
  gain.gain.setValueAtTime(0, at);
  gain.gain.linearRampToValueAtTime(dirty ? 1 : volume, at + attack);
  gain.gain.exponentialRampToValueAtTime(0.001, at + length);
  let last = voice.connect(gain);
  // Distortion comes after the envelope, so the note growls until it dies.
  if (dirty) last = last.connect(new WaveShaperNode(audio, { curve })).connect(new GainNode(audio, { gain: volume }));
  if (cut) last = last.connect(new BiquadFilterNode(audio, { type: 'lowpass', frequency: cut }));
  last.connect(out);
  voice.start(at);
  voice.stop(at + length);
}
const noises = new WeakMap();
function noise(audio, out, at, { length, volume, cut }) {
  if (!noises.has(audio)) {
    const buffer = audio.createBuffer(1, audio.sampleRate / 2, audio.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    noises.set(audio, buffer);
  }
  const source = new AudioBufferSourceNode(audio, { buffer: noises.get(audio) });
  const gain = new GainNode(audio, { gain: 0 });
  gain.gain.setValueAtTime(volume, at);
  gain.gain.exponentialRampToValueAtTime(0.001, at + length);
  source.connect(new BiquadFilterNode(audio, { type: 'highpass', frequency: cut })).connect(gain).connect(out);
  source.start(at);
  source.stop(at + length);
}
const up = (root, semitones) => root * 2 ** (semitones / 12);
const ROOTS = [220, 174.61, 261.63, 196]; // A minor, F, C, G

// Two bars per chord, in semitones above A.
const LEAD = [[12, 12, 15, 12, 19, 15, 12, 10], [8, 8, 12, 8, 15, 12, 8, 12], [15, 15, 19, 15, 22, 19, 15, 19], [10, 10, 14, 10, 17, 14, 17, 19]];

export const STATIONS = [
  { name: 'House du couchant', bpm: 118, play(audio, out, step, at) {
    const root = ROOTS[Math.floor(step / 16) % 4];
    if (step % 4 === 0) tone(audio, out, at, { type: 'sine', from: 140, to: 45, length: 0.22, volume: 0.5 });
    if (step % 4 === 2) { tone(audio, out, at, { from: root / 2, length: 0.2, volume: 0.26 }); noise(audio, out, at, { length: 0.05, volume: 0.07, cut: 7000 }); }
    if ([0, 3, 6, 8, 11, 14].includes(step % 16)) tone(audio, out, at, { from: root * [1, 1.5, 2, 1.5][step % 4] * 2, length: 0.25, volume: 0.09 });
  } },
  { name: 'Hardstyle', bpm: 150, play(audio, out, step, at) {
    const chord = Math.floor(step / 32) % 4;
    const root = [55, 43.65, 65.41, 49][chord];
    // Eight bars of kicks, then a four-bar break where the melody is alone, and the drop.
    const bar = Math.floor(step / 16) % 24;
    const calm = bar >= 16 && bar < 20;
    if (!calm && step % 4 === 0) {
      tone(audio, out, at, { type: 'sine', from: 330, to: root, slide: 0.07, length: 0.33, volume: 0.42, attack: 0.001, dirty: true, cut: 5000 });
      noise(audio, out, at, { length: 0.02, volume: 0.2, cut: 3000 });
    }
    if (!calm && step % 4 === 2) { tone(audio, out, at, { type: 'sawtooth', from: root * 2, length: 0.17, volume: 0.17, dirty: true, cut: 900 }); noise(audio, out, at, { length: 0.06, volume: 0.12, cut: 8000 }); }
    if (!calm && step % 8 === 4) noise(audio, out, at, { length: 0.14, volume: 0.16, cut: 1800 });
    if (bar >= 20 && bar < 21 && step % 2 === 0) noise(audio, out, at, { length: 0.08, volume: 0.05 + (step % 16) * 0.012, cut: 1500 });
    if (step % 2 === 0) {
      const pitch = up(220, LEAD[chord][(step / 2) % 8]);
      for (const detune of [-14, 0, 14]) tone(audio, out, at, { type: 'sawtooth', from: pitch, detune, length: calm ? 0.34 : 0.2, volume: calm ? 0.075 : 0.06, cut: calm ? 2600 : 4200 });
    }
  } },
  { name: 'Hardcore', bpm: 180, play(audio, out, step, at) {
    const bar = Math.floor(step / 16) % 16;
    const calm = bar === 14;
    const root = [55, 55, 65.41, 48.99][Math.floor(bar / 2) % 4];
    // Every fourth bar ends in a roll: the kick doubles, then doubles again.
    const roll = bar % 4 === 3 && step % 16 >= 8;
    if (!calm && (step % 4 === 0 || (roll && (step % 2 === 0 || step % 16 >= 12)))) {
      tone(audio, out, at, { type: 'triangle', from: 420, to: root * 0.9, slide: 0.05, length: roll ? 0.12 : 0.3, volume: 0.36, attack: 0.001, dirty: true, cut: 7000 });
      noise(audio, out, at, { length: 0.015, volume: 0.18, cut: 2500 });
    }
    if (!calm && step % 4 === 2) noise(audio, out, at, { length: 0.05, volume: 0.15, cut: 8500 });
    if (!calm && step % 8 === 4) noise(audio, out, at, { length: 0.1, volume: 0.16, cut: 2000 });
    // The "hoover": detuned saws that slide up into each note.
    if ([0, 3, 6, 10, 12].includes(step % 16)) {
      const pitch = up(root * 4, [0, 3, 0, -2, 7][[0, 3, 6, 10, 12].indexOf(step % 16)]);
      for (const detune of [-25, 0, 25]) tone(audio, out, at, { type: 'sawtooth', from: pitch * 0.8, to: pitch, slide: 0.05, detune, length: calm ? 0.4 : 0.22, volume: calm ? 0.1 : 0.075, cut: 3600 });
    }
    if (calm && step % 2 === 0) noise(audio, out, at, { length: 0.07, volume: 0.04 + (step % 16) * 0.012, cut: 1500 });
  } },
  { name: 'Lo-fi', bpm: 76, play(audio, out, step, at) {
    const bar = Math.floor(step / 16) % 4;
    const root = [146.83, 130.81, 110, 116.54][bar];
    const late = step % 2 ? 0.035 : 0;
    if (step % 16 === 0) for (const third of bar === 0 || bar === 2 ? [0, 3, 7, 10, 14] : [0, 4, 7, 11, 14]) tone(audio, out, at, { from: up(root, third), length: 2.6, volume: 0.06, attack: 0.03, cut: 1300 });
    if ([0, 7, 10].includes(step % 16)) tone(audio, out, at + late, { type: 'sine', from: 95, to: 42, length: 0.24, volume: 0.42 });
    if ([0, 10].includes(step % 16)) tone(audio, out, at, { type: 'sine', from: root / 2, length: 0.6, volume: 0.22 });
    if (step % 8 === 4) noise(audio, out, at, { length: 0.13, volume: 0.09, cut: 1200 });
    if (step % 2 === 0) noise(audio, out, at + late, { length: 0.03, volume: 0.03, cut: 7000 });
    if ([3, 6, 13].includes(step % 16)) tone(audio, out, at + late, { from: up(root * 2, [7, 10, 14][step % 3]), length: 0.7, volume: 0.05, cut: 1600 });
  } },
  { name: 'Synthwave', bpm: 104, play(audio, out, step, at) {
    const root = ROOTS[Math.floor(step / 16) % 4];
    if (step % 8 === 0) tone(audio, out, at, { type: 'sine', from: 150, to: 46, length: 0.25, volume: 0.5 });
    if (step % 8 === 4) { noise(audio, out, at, { length: 0.24, volume: 0.17, cut: 900 }); tone(audio, out, at, { from: 210, to: 140, length: 0.12, volume: 0.16 }); }
    if (step % 2 === 0) tone(audio, out, at, { type: 'sawtooth', from: root / 4, length: 0.2, volume: 0.2, cut: 700 });
    tone(audio, out, at, { type: 'square', from: root * [1, 1.5, 2, 3, 2, 1.5][step % 6] * 2, length: 0.13, volume: 0.03, cut: 2800 });
    if (step % 16 === 0) for (const part of [1, 1.5, 2]) tone(audio, out, at, { type: 'sawtooth', from: root * part, length: 2.1, volume: 0.035, attack: 0.15, cut: 1100, detune: 8 });
  } },
];

export function createMusic() {
  let out = null;
  let master = null;
  let next = 0;
  let step = 0;
  const saved = { station: 0, everywhere: false, volume: 6 };
  try {
    const last = JSON.parse(localStorage.getItem('musique'));
    // Saved by name, so a new tune in the list never changes the choice.
    const station = STATIONS.findIndex(({ name }) => name === last.name);
    Object.assign(saved, { station: Math.max(0, station), everywhere: last.everywhere === true });
    if (Number.isInteger(last.volume) && last.volume >= 0 && last.volume <= 10) saved.volume = last.volume;
  } catch { /* first visit, or storage refused */ }
  const save = () => { try { localStorage.setItem('musique', JSON.stringify({ ...saved, name: STATIONS[saved.station].name })); } catch { /* kept until the page closes */ } };
  return {
    get station() { return STATIONS[saved.station]; },
    get everywhere() { return saved.everywhere; },
    // From 0 to 10.
    get volume() { return saved.volume; },
    turn(by) { saved.volume = Math.min(10, Math.max(0, saved.volume + by)); save(); },
    change() { saved.station = (saved.station + 1) % STATIONS.length; step = 0; save(); },
    spread() { saved.everywhere = !saved.everywhere; save(); },
    // Called at every frame: writes the notes of the next instants.
    play(audio, presence) {
      if (!out) {
        out = new GainNode(audio, { gain: presence });
        master = new GainNode(audio, { gain: 0 });
        out.connect(new DynamicsCompressorNode(audio, { threshold: -14, ratio: 6 })).connect(master).connect(audio.destination);
      }
      out.gain.setTargetAtTime(presence, audio.currentTime, 0.1);
      master.gain.setTargetAtTime(saved.volume * 0.105, audio.currentTime, 0.03);
      const { bpm, play } = STATIONS[saved.station];
      for (next = Math.max(next, audio.currentTime + 0.03); next < audio.currentTime + 0.15; next += 15 / bpm) play(audio, out, step++, next);
    },
  };
}
