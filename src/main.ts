import { playClip, recordClip, recordingLimitMs, type Recording, type Voice } from './audio';
import './styles.css';

declare const __APP_VERSION__: string;
declare const __BUILT_AT__: string;

type Phase = 'ready' | 'permission' | 'recording' | 'processing' | 'playing';
type Pet = 'cat' | 'dog';

const pets: Record<Pet, { name: string; voice: Voice }> = {
  cat: { name: 'Mochi', voice: { rate: 1.48, shelf: 'highshelf', frequency: 1400, gain: 2 } },
  dog: { name: 'Biscuit', voice: { rate: 0.79, shelf: 'lowshelf', frequency: 380, gain: 2 } },
};

const game = document.querySelector<HTMLElement>('.game')!;
const status = document.querySelector<HTMLElement>('#status')!;
const talk = document.querySelector<HTMLButtonElement>('#talk')!;
const talkLabel = document.querySelector<HTMLElement>('#talk-label')!;
const replay = document.querySelector<HTMLButtonElement>('#replay')!;
const choices = document.querySelector<HTMLFieldSetElement>('.pets')!;
const portrait = document.querySelector<HTMLElement>('.portrait')!;
const about = document.querySelector<HTMLDialogElement>('#about')!;
const updated = document.querySelector<HTMLTimeElement>('#updated')!;

let phase: Phase = 'ready';
let pet: Pet = 'cat';
let context: AudioContext | undefined;
let recording: Recording | undefined;
let clip: AudioBuffer | undefined;
let playback: AbortController | undefined;
let operation = 0;

game.style.setProperty('--recording-duration', `${recordingLimitMs}ms`);
document.querySelector<HTMLElement>('#version')!.textContent = __APP_VERSION__;
updated.dateTime = __BUILT_AT__;
updated.textContent = new Date(__BUILT_AT__).toLocaleString(undefined, {
  dateStyle: 'medium',
  timeStyle: 'short',
});

document.querySelector<HTMLButtonElement>('.about-button')!.addEventListener('click', () => {
  if (!about.open) about.showModal();
});

function show(next: Phase, message: string) {
  phase = next;
  game.dataset.phase = next;
  status.textContent = message;
  talk.disabled = next === 'permission' || next === 'processing';
  replay.disabled = next !== 'ready' || !clip;
  choices.disabled = next !== 'ready';
  const labels: Record<Phase, string> = {
    ready: `Talk to ${pets[pet].name}`,
    permission: 'Opening microphone…',
    recording: 'Done',
    processing: 'Getting ready…',
    playing: 'Stop playback',
  };
  talkLabel.textContent = labels[next];
}

function ready(message = `Say hello to ${pets[pet].name}!`) {
  show('ready', message);
}

function microphoneMessage(error: unknown): string {
  if (error instanceof DOMException) {
    if (error.name === 'NotAllowedError') return 'Allow microphone access, then tap Talk again.';
    if (error.name === 'NotFoundError') return 'Connect a microphone, then tap Talk again.';
    if (error.name === 'NotReadableError') return 'The microphone is busy. Try again in a moment.';
  }
  return 'The microphone couldn’t record. Try again.';
}

async function echo() {
  if (!context || !clip) return;
  const current = ++operation;
  const controller = new AbortController();
  playback = controller;
  show('playing', `${pets[pet].name} is talking!`);
  try {
    await playClip(context, clip, pets[pet].voice, controller.signal, (level) => {
      portrait.style.setProperty('--mouth-open', String(level));
    });
    if (current === operation) ready('Say something else or tap Replay!');
  } catch {
    if (current === operation) ready('Playback was interrupted. Tap Replay to try again.');
  } finally {
    if (playback === controller) playback = undefined;
  }
}

async function talkToPet() {
  if (!navigator.mediaDevices?.getUserMedia || !window.MediaRecorder || !window.AudioContext) {
    ready('Microphone recording needs a supported browser and a secure page.');
    return;
  }

  const current = ++operation;
  let stream: MediaStream | undefined;
  try {
    context ??= new AudioContext();
    void context.resume().catch(() => {});
    show('permission', 'Allow microphone access to talk.');
    stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    if (current !== operation) return;
    if (document.hidden) {
      ready();
      return;
    }

    recording = recordClip(stream, finishRecording);
    show('recording', `${pets[pet].name} is listening…`);
    const data = await recording.result;
    if (current !== operation) return;
    if (!data.size) {
      ready('Try saying a few words first!');
      return;
    }
    const decoded = await context.decodeAudioData(await data.arrayBuffer());
    if (current !== operation) return;
    if (decoded.duration < 0.12) {
      ready('Try saying a few words first!');
      return;
    }
    clip = decoded;
    await echo();
  } catch (error) {
    if (current === operation) {
      ready(phase === 'processing' ? 'That clip couldn’t play. Try saying a few words again.' : microphoneMessage(error));
    }
  } finally {
    stream?.getTracks().forEach((track) => track.stop());
    if (current === operation) recording = undefined;
  }
}

function finishRecording() {
  if (phase !== 'recording' || !recording) return;
  void context?.resume().catch(() => {});
  show('processing', `${pets[pet].name} is getting ready…`);
  const finished = recording;
  recording = undefined;
  finished.stop();
}

choices.addEventListener('change', (event) => {
  if (phase !== 'ready' || !(event.target instanceof HTMLInputElement)) return;
  pet = event.target.value === 'dog' ? 'dog' : 'cat';
  game.dataset.pet = pet;
  ready(clip ? `Tap Replay to hear ${pets[pet].name}!` : undefined);
});

talk.addEventListener('click', () => {
  if (phase === 'ready') void talkToPet();
  if (phase === 'recording') finishRecording();
  if (phase === 'playing') playback?.abort();
});

replay.addEventListener('click', () => {
  if (phase === 'ready') void echo();
});

function cancelActivity() {
  if (phase === 'ready') return;
  operation += 1;
  recording?.stop();
  recording = undefined;
  playback?.abort();
  portrait.style.setProperty('--mouth-open', '0');
  ready();
}

window.addEventListener('pagehide', cancelActivity);
document.addEventListener('visibilitychange', () => {
  if (document.hidden && phase === 'recording') cancelActivity();
});
