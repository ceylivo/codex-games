export class AudioEngine {
  private context?: AudioContext;
  private engine?: OscillatorNode;
  private engineSub?: OscillatorNode;
  private engineGain?: GainNode;
  private engineFilter?: BiquadFilterNode;
  private driftNoise?: AudioBufferSourceNode;
  private driftGain?: GainNode;
  private driftFilter?: BiquadFilterNode;
  private master?: GainNode;
  private enabled = true;
  private currentGear = 1;

  unlock(volume: number): void {
    if (!this.context) {
      const Context = window.AudioContext;
      if (!Context) return;
      this.context = new Context();
      this.master = this.context.createGain();
      this.master.gain.value = Math.max(0, Math.min(1, volume));
      this.master.connect(this.context.destination);

      this.engineFilter = this.context.createBiquadFilter();
      this.engineFilter.type = "lowpass";
      this.engineFilter.frequency.value = 1150;
      this.engineFilter.Q.value = 0.62;
      this.engineGain = this.context.createGain();
      this.engineGain.gain.value = 0.0001;
      this.engineGain.connect(this.master);

      this.engine = this.context.createOscillator();
      this.engine.type = "sawtooth";
      this.engine.frequency.value = 44;
      this.engine.connect(this.engineFilter);
      this.engineFilter.connect(this.engineGain);
      this.engine.start();

      this.engineSub = this.context.createOscillator();
      this.engineSub.type = "triangle";
      this.engineSub.frequency.value = 22;
      const subGain = this.context.createGain();
      subGain.gain.value = 0.28;
      this.engineSub.connect(subGain);
      subGain.connect(this.engineGain);
      this.engineSub.start();

      const buffer = this.context.createBuffer(1, this.context.sampleRate, this.context.sampleRate);
      const data = buffer.getChannelData(0);
      let seed = 0x7a31;
      for (let i = 0; i < data.length; i++) {
        seed = (seed * 1664525 + 1013904223) >>> 0;
        data[i] = ((seed >>> 8) / 0x800000 - 1) * 0.32;
      }
      this.driftNoise = this.context.createBufferSource();
      this.driftNoise.buffer = buffer;
      this.driftNoise.loop = true;
      this.driftFilter = this.context.createBiquadFilter();
      this.driftFilter.type = "bandpass";
      this.driftFilter.frequency.value = 1150;
      this.driftFilter.Q.value = 0.7;
      this.driftGain = this.context.createGain();
      this.driftGain.gain.value = 0.0001;
      this.driftNoise.connect(this.driftFilter);
      this.driftFilter.connect(this.driftGain);
      this.driftGain.connect(this.master);
      this.driftNoise.start();
    }
    void this.context?.resume();
    this.enabled = true;
  }

  setVolume(value: number): void {
    if (this.master && this.context) {
      this.master.gain.setTargetAtTime(Math.max(0, Math.min(1, value)), this.context.currentTime, 0.08);
    }
  }

  update(speedKmh: number, drifting: boolean, gear = 1): void {
    if (!this.context || !this.engine || !this.engineSub || !this.engineGain || !this.enabled) return;
    const now = this.context.currentTime;
    const speed = Math.max(0, speedKmh);
    const baseFrequency = 43 + speed * 1.18 + (gear - 1) * 4.5;
    this.engine.frequency.setTargetAtTime(baseFrequency, now, 0.09);
    this.engineSub.frequency.setTargetAtTime(baseFrequency * 0.5, now, 0.1);
    this.engineFilter?.frequency.setTargetAtTime(720 + Math.min(speed / 180, 1) * 1250, now, 0.14);
    this.engineGain.gain.setTargetAtTime(0.012 + Math.min(speed / 220, 1) * 0.042, now, 0.11);
    this.driftGain?.gain.setTargetAtTime(drifting ? 0.022 + Math.min(speed / 160, 1) * 0.026 : 0.0001, now, drifting ? 0.055 : 0.16);
    this.driftFilter?.frequency.setTargetAtTime(760 + Math.min(speed / 120, 1) * 1200, now, 0.12);
    if (gear !== this.currentGear) {
      this.currentGear = gear;
      this.blip(gear > 1 ? 640 : 430, 0.045);
    }
  }

  blip(frequency = 520, duration = 0.07): void {
    if (!this.context || !this.master || !this.enabled) return;
    const oscillator = this.context.createOscillator();
    const gain = this.context.createGain();
    oscillator.type = "sine";
    oscillator.frequency.value = frequency;
    gain.gain.setValueAtTime(0.055, this.context.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, this.context.currentTime + duration);
    oscillator.connect(gain);
    gain.connect(this.master);
    oscillator.start();
    oscillator.stop(this.context.currentTime + duration);
  }

  dispose(): void {
    this.enabled = false;
    this.driftNoise?.stop();
    void this.context?.close();
  }
}
