import stretchModuleUrl from 'signalsmith-stretch?url';

export const recordingLimitMs = 10_000;

export type Voice = {
  pitchRatio: number;
  shelf: BiquadFilterType;
  frequency: number;
  gain: number;
  toneDb: number;
};

export type Recording = {
  stop: () => void;
  result: Promise<Blob>;
};

export function recordClip(stream: MediaStream, onLimit: () => void): Recording {
  const recorder = new MediaRecorder(stream);
  const chunks: Blob[] = [];

  const stop = () => {
    if (recorder.state !== 'inactive') recorder.stop();
    stream.getTracks().forEach((track) => track.stop());
  };

  const result = new Promise<Blob>((resolve, reject) => {
    recorder.addEventListener('dataavailable', (event) => {
      if (event.data.size) chunks.push(event.data);
    });
    recorder.addEventListener('stop', () => {
      resolve(new Blob(chunks, { type: recorder.mimeType }));
    }, { once: true });
    recorder.addEventListener('error', reject, { once: true });
    recorder.start();
  });

  const timeout = window.setTimeout(onLimit, recordingLimitMs);
  return {
    stop,
    result: result.finally(() => {
      window.clearTimeout(timeout);
      stop();
    }),
  };
}

async function shiftPitch(clip: AudioBuffer, pitchRatio: number, signal: AbortSignal): Promise<AudioBuffer> {
  if (pitchRatio === 1) return clip;

  const { default: createStretch } = await import(/* @vite-ignore */ stretchModuleUrl) as typeof import('signalsmith-stretch');
  signal.throwIfAborted();
  createStretch.moduleUrl = stretchModuleUrl;

  // The worklet compensates for its own latency. Render exactly the original frame count.
  const offline = new OfflineAudioContext(clip.numberOfChannels, clip.length, clip.sampleRate);
  const stretch = await createStretch(offline, {
    numberOfInputs: 0,
    numberOfOutputs: 1,
    outputChannelCount: [clip.numberOfChannels],
  });
  try {
    signal.throwIfAborted();
    const samples = Array.from({ length: clip.numberOfChannels }, (_, channel) => clip.getChannelData(channel).slice());
    await stretch.addBuffers(samples, samples.map((channel) => channel.buffer));
    await stretch.start({ input: 0, output: 0, rate: 1, semitones: 12 * Math.log2(pitchRatio) });
    signal.throwIfAborted();
    stretch.connect(offline.destination);
    return await offline.startRendering();
  } finally {
    stretch.disconnect();
    stretch.port.close();
  }
}

export async function playClip(
  context: AudioContext,
  clip: AudioBuffer,
  voice: Voice,
  signal: AbortSignal,
  onLevel: (level: number) => void,
): Promise<void> {
  await context.resume();
  if (signal.aborted) return;
  const pitchedClip = await shiftPitch(clip, voice.pitchRatio, signal);
  if (signal.aborted) return;

  const source = context.createBufferSource();
  source.buffer = pitchedClip;

  const filter = context.createBiquadFilter();
  filter.type = voice.shelf;
  filter.frequency.value = voice.frequency;
  filter.gain.value = voice.gain;

  const tone = context.createBiquadFilter();
  tone.type = 'highshelf';
  tone.frequency.value = 1300;
  tone.gain.value = voice.toneDb;

  const volume = context.createGain();
  volume.gain.value = 0.8 / 10 ** (Math.max(0, voice.toneDb) / 20);
  const analyser = context.createAnalyser();
  analyser.fftSize = 512;
  source.connect(filter).connect(tone).connect(volume).connect(analyser).connect(context.destination);

  let frame = 0;
  const samples = new Float32Array(analyser.fftSize);
  const updateLevel = () => {
    analyser.getFloatTimeDomainData(samples);
    const rms = Math.sqrt(samples.reduce((sum, sample) => sum + sample * sample, 0) / samples.length);
    onLevel(Math.min(rms * 7, 1));
    frame = requestAnimationFrame(updateLevel);
  };

  const stop = () => source.stop();
  try {
    await new Promise<void>((resolve) => {
      source.addEventListener('ended', () => resolve(), { once: true });
      signal.addEventListener('abort', stop, { once: true });
      source.start();
      updateLevel();
    });
  } finally {
    cancelAnimationFrame(frame);
    signal.removeEventListener('abort', stop);
    source.disconnect();
    filter.disconnect();
    tone.disconnect();
    volume.disconnect();
    analyser.disconnect();
    onLevel(0);
  }
}
