export class AudioEngine {
  private context?: AudioContext;
  private engine?: OscillatorNode;
  private engineGain?: GainNode;
  private master?: GainNode;
  private enabled = true;

  unlock(volume: number): void {
    if (!this.context) {
      const Context = window.AudioContext;
      if (!Context) return;
      this.context = new Context();
      this.master = this.context.createGain();
      this.master.gain.value = volume;
      this.master.connect(this.context.destination);
      this.engine = this.context.createOscillator();
      this.engine.type = "sawtooth";
      this.engine.frequency.value = 48;
      this.engineGain = this.context.createGain();
      this.engineGain.gain.value = 0.015;
      this.engine.connect(this.engineGain);
      this.engineGain.connect(this.master);
      this.engine.start();
    }
    void this.context?.resume();
    this.enabled = true;
  }

  setVolume(value: number): void {
    if (this.master) this.master.gain.setTargetAtTime(Math.max(0, Math.min(1, value)), this.context!.currentTime, 0.08);
  }

  update(speedKmh: number, drifting: boolean): void {
    if (!this.context || !this.engine || !this.engineGain || !this.enabled) return;
    const now = this.context.currentTime;
    this.engine.frequency.setTargetAtTime(42 + speedKmh * 1.65, now, 0.06);
    this.engineGain.gain.setTargetAtTime(0.012 + Math.min(speedKmh / 220, 1) * 0.055 + (drifting ? 0.018 : 0), now, 0.09);
  }

  blip(frequency = 520, duration = 0.07): void {
    if (!this.context || !this.master) return;
    const oscillator = this.context.createOscillator();
    const gain = this.context.createGain();
    oscillator.type = "sine";
    oscillator.frequency.value = frequency;
    gain.gain.setValueAtTime(0.09, this.context.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, this.context.currentTime + duration);
    oscillator.connect(gain);
    gain.connect(this.master);
    oscillator.start();
    oscillator.stop(this.context.currentTime + duration);
  }

  dispose(): void {
    this.enabled = false;
    void this.context?.close();
  }
}