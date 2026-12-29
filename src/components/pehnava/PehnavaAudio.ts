/**
 * Lightweight zero-asset Web Audio synthesizer for the rolling metal shop shutter
 * and subtle boutique entrance chime. Always muted by default until the user enables sound.
 */

export function playShutterRollSound(durationMs = 1550): void {
  if (typeof window === "undefined") return;
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;

    const ctx = new AudioCtx();
    const durationSec = durationMs / 1000;
    const sampleRate = ctx.sampleRate;
    const bufferSize = Math.floor(sampleRate * durationSec);
    const buffer = ctx.createBuffer(1, bufferSize, sampleRate);
    const data = buffer.getChannelData(0);

    // Filtered noise modulated at mechanical slat cadence (~14 slats/sec)
    let last = 0;
    for (let i = 0; i < bufferSize; i += 1) {
      const t = i / sampleRate;
      const white = Math.random() * 2 - 1;
      last = (last + 0.06 * white) / 1.06;
      const slatPulse = 0.55 + 0.45 * Math.sin(2 * Math.PI * (12 + t * 4) * t);
      const env =
        t < 0.08
          ? t / 0.08
          : t > durationSec - 0.18
          ? Math.max(0, (durationSec - t) / 0.18)
          : 1;
      data[i] = last * slatPulse * env * 0.65;
    }

    const noise = ctx.createBufferSource();
    noise.buffer = buffer;

    const band = ctx.createBiquadFilter();
    band.type = "bandpass";
    band.frequency.setValueAtTime(340, ctx.currentTime);
    band.frequency.linearRampToValueAtTime(620, ctx.currentTime + durationSec);
    band.Q.setValueAtTime(1.4, ctx.currentTime);

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.08, ctx.currentTime);

    noise.connect(band);
    band.connect(gain);
    gain.connect(ctx.destination);
    noise.start();
    noise.stop(ctx.currentTime + durationSec);

    // Soft metallic end-stop clink
    setTimeout(() => {
      try {
        ctx.close();
      } catch {
        // Ignore
      }
    }, durationMs + 300);
  } catch {
    // Ignore autoplay / audio context restrictions silently
  }
}

export function playShopChime(): void {
  if (typeof window === "undefined") return;
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;

    const ctx = new AudioCtx();
    const freqs = [587.33, 880]; // Warm D5 -> A5 boutique door chime
    freqs.forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "sine";
      osc.frequency.setValueAtTime(freq, ctx.currentTime + idx * 0.09);
      gain.gain.setValueAtTime(0.001, ctx.currentTime + idx * 0.09);
      gain.gain.exponentialRampToValueAtTime(0.045, ctx.currentTime + idx * 0.09 + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + idx * 0.09 + 0.75);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(ctx.currentTime + idx * 0.09);
      osc.stop(ctx.currentTime + idx * 0.09 + 0.8);
    });
    setTimeout(() => {
      try {
        ctx.close();
      } catch {
        // Ignore
      }
    }, 1200);
  } catch {
    // Ignore
  }
}
