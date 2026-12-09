class PhonePCM extends AudioWorkletProcessor {
  constructor() {
    super(); this.phase = 0; this.sum = 0; this.count = 0; this.offset = 0;
    this.buffer = new ArrayBuffer(8000); this.view = new DataView(this.buffer);
  }
  process(inputs) {
    const channel = inputs[0]?.[0];
    if (!channel) return true;
    for (let i = 0; i < channel.length; i++) {
      this.sum += channel[i]; this.count++; this.phase += 8000;
      if (this.phase >= sampleRate) {
        this.phase -= sampleRate;
        const sample = Math.max(-1, Math.min(1, this.sum / this.count));
        this.view.setInt16(this.offset * 2, Math.round(sample * 32767), true);
        this.offset++; this.sum = 0; this.count = 0;
        if (this.offset === 4000) {
          this.port.postMessage(this.buffer, [this.buffer]);
          this.buffer = new ArrayBuffer(8000); this.view = new DataView(this.buffer); this.offset = 0;
        }
      }
    }
    return true;
  }
}
registerProcessor('phone-pcm', PhonePCM);
