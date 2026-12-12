// Scale Hero capture worklet (docs/scale-hero.md, "Audio pipeline").
//
// Deliberately tiny and plain JS: Next.js does not bundle AudioWorklet
// modules, so this file only copies the mic's samples into 512-sample blocks,
// stamps each block with the AudioContext frame of its first sample, and hands
// it to the pitch worker over the MessagePort it is given. All the analysis
// lives in lib/scale-hero/ (bundled into the worker), where the build check
// can test it.
const BLOCK = 512;

class ShCapture extends AudioWorkletProcessor {
  constructor() {
    super();
    this.out = null; // MessagePort to the pitch worker
    this.buf = new Float32Array(BLOCK);
    this.fill = 0;
    this.startFrame = 0;
    this.port.onmessage = (e) => {
      if (e.data && e.data.type === "port") this.out = e.data.port;
    };
  }

  process(inputs) {
    const input = inputs[0];
    const ch = input && input[0];
    if (!ch || !this.out) return true;
    for (let i = 0; i < ch.length; i++) {
      if (this.fill === 0) this.startFrame = currentFrame + i;
      this.buf[this.fill++] = ch[i];
      if (this.fill === BLOCK) {
        const block = this.buf;
        this.out.postMessage({ frame: this.startFrame, samples: block }, [block.buffer]);
        this.buf = new Float32Array(BLOCK);
        this.fill = 0;
      }
    }
    return true;
  }
}

registerProcessor("sh-capture", ShCapture);
