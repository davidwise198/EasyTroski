/* ---------------------------------------------------------------------------
 * Generates EasyTroski's four notification tones as tiny PCM WAV files.
 *
 * Run with: node scripts/gen-notification-tones.cjs
 * Output:   assets/sounds/{request,success,alert,complete}.wav
 *
 * The tones are synthesised here (sine segments with a short fade to avoid
 * clicks) so the repository carries no third-party audio and no download step.
 * 16 kHz mono 16-bit keeps each file roughly 5-14 KB.
 * ------------------------------------------------------------------------- */

const fs = require("fs");
const path = require("path");

const SAMPLE_RATE = 16000;
const AMPLITUDE = 0.38;
const FADE_MS = 8;

/** [frequency in Hz (0 = silence), duration in ms] */
const TONES = {
  // Two rising pips — "something needs you now" (new booking request).
  request: [
    [784, 130],
    [0, 60],
    [1046, 170],
  ],
  // Short rising pair — a seat is yours / payment landed.
  success: [
    [659, 90],
    [0, 40],
    [988, 150],
  ],
  // Low descending pair — declined, expired, released.
  alert: [
    [311, 150],
    [0, 50],
    [233, 220],
  ],
  // Three-note rise — the ride is finished.
  complete: [
    [523, 90],
    [0, 35],
    [784, 90],
    [0, 35],
    [1046, 170],
  ],
};

function renderSamples(segments) {
  const samples = [];
  const fade = Math.round((SAMPLE_RATE * FADE_MS) / 1000);
  for (const [freq, ms] of segments) {
    const count = Math.round((SAMPLE_RATE * ms) / 1000);
    for (let i = 0; i < count; i++) {
      if (freq <= 0) {
        samples.push(0);
        continue;
      }
      const envelope = Math.min(1, i / fade, (count - 1 - i) / fade);
      const value = Math.sin((2 * Math.PI * freq * i) / SAMPLE_RATE);
      samples.push(Math.round(32767 * AMPLITUDE * envelope * value));
    }
  }
  return samples;
}

function toWav(samples) {
  const dataSize = samples.length * 2;
  const buf = Buffer.alloc(44 + dataSize);
  buf.write("RIFF", 0, "ascii");
  buf.writeUInt32LE(36 + dataSize, 4);
  buf.write("WAVE", 8, "ascii");
  buf.write("fmt ", 12, "ascii");
  buf.writeUInt32LE(16, 16);
  buf.writeUInt16LE(1, 20); // PCM
  buf.writeUInt16LE(1, 22); // mono
  buf.writeUInt32LE(SAMPLE_RATE, 24);
  buf.writeUInt32LE(SAMPLE_RATE * 2, 28); // byte rate
  buf.writeUInt16LE(2, 32); // block align
  buf.writeUInt16LE(16, 34); // bits per sample
  buf.write("data", 36, "ascii");
  buf.writeUInt32LE(dataSize, 40);
  samples.forEach((sample, index) => {
    const clamped = Math.max(-32768, Math.min(32767, sample));
    buf.writeInt16LE(clamped, 44 + index * 2);
  });
  return buf;
}

const outDir = path.join(__dirname, "..", "assets", "sounds");
fs.mkdirSync(outDir, { recursive: true });

for (const [name, segments] of Object.entries(TONES)) {
  const file = path.join(outDir, `${name}.wav`);
  fs.writeFileSync(file, toWav(renderSamples(segments)));
  console.log(`${name}.wav  ${fs.statSync(file).size} bytes`);
}
