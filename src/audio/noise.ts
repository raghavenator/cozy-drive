/** Four seconds of looping soft (pink-ish) noise. */
export function createNoise(ctx: AudioContext): AudioBuffer {
  return fill(ctx, 4, (data) => {
    let a = 0;
    let b = 0;
    for (let i = 0; i < data.length; i++) {
      const white = Math.random() * 2 - 1;
      a = 0.985 * a + white * 0.12;
      b = 0.8 * b + white * 0.2;
      data[i] = (a + b + white * 0.12) * 0.6;
    }
  });
}

/** Scattered tiny grains: the crunch of packed snow or gravel. */
export function createCrackle(ctx: AudioContext): AudioBuffer {
  return fill(ctx, 3, (data) => {
    for (let grain = 0; grain < 1500; grain++) {
      const start = Math.floor(Math.random() * (data.length - 1200));
      const length = 60 + Math.random() * 700;
      const loud = Math.random() ** 2.5 * 0.8;
      for (let i = 0; i < length; i++) data[start + i] += (Math.random() * 2 - 1) * loud * Math.exp((-5 * i) / length);
    }
  });
}

/** A source that loops forever. */
export function loop(ctx: AudioContext, buffer: AudioBuffer, rate = 1): AudioBufferSourceNode {
  const source = new AudioBufferSourceNode(ctx, { buffer, loop: true, playbackRate: rate });
  source.start(0, Math.random() * buffer.duration);
  return source;
}

/** Plays a file on a loop through the mixer. */
export function loopFile(ctx: AudioContext, url: string, output: AudioNode): void {
  const element = new Audio(url);
  element.loop = true;
  ctx.createMediaElementSource(element).connect(output);
  void element.play();
}

function fill(ctx: AudioContext, seconds: number, write: (data: Float32Array) => void): AudioBuffer {
  const buffer = ctx.createBuffer(1, Math.floor(seconds * ctx.sampleRate), ctx.sampleRate);
  const data = buffer.getChannelData(0);
  write(data);
  // Blend the end into the start, so the loop has no click.
  const blend = Math.floor(0.05 * ctx.sampleRate);
  for (let i = 0; i < blend; i++) {
    const t = i / blend;
    data[data.length - blend + i] = data[data.length - blend + i] * (1 - t) + data[i] * t;
  }
  return buffer;
}
