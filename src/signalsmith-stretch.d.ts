declare module 'signalsmith-stretch' {
  interface StretchNode extends AudioWorkletNode {
    addBuffers(samples: Float32Array[], transfer: Transferable[]): Promise<number>;
    start(options: { input: number; output: number; rate: number; semitones: number }): Promise<unknown>;
  }

  const createStretch: {
    (context: BaseAudioContext, options: AudioWorkletNodeOptions): Promise<StretchNode>;
    moduleUrl: string;
  };

  export default createStretch;
}
