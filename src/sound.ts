/** Tiny synthesized "bonk" so we ship no audio files. */
export class Sounds {
  private ctx: AudioContext | null = null;
  private last = 0;
  enabled = true;
  volume = 0.5;

  impact(speed: number) {
    if (!this.enabled || this.volume <= 0) return;
    const now = performance.now();
    if (now - this.last < 45) return; // avoid buzzing on rapid contacts
    this.last = now;
    try {
      this.ctx ??= new AudioContext();
    } catch {
      return;
    }
    const ac = this.ctx;
    if (ac.state === "suspended") void ac.resume();
    const t = ac.currentTime;
    const loud = Math.min(1, speed / 2500) * this.volume * 0.6;
    const osc = ac.createOscillator();
    const gain = ac.createGain();
    osc.type = "sine";
    const f = 180 + Math.min(220, speed / 12);
    osc.frequency.setValueAtTime(f, t);
    osc.frequency.exponentialRampToValueAtTime(f * 0.55, t + 0.12);
    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.exponentialRampToValueAtTime(Math.max(0.0002, loud), t + 0.005);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.16);
    osc.connect(gain).connect(ac.destination);
    osc.start(t);
    osc.stop(t + 0.18);
  }
}
