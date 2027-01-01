import { playClip, recordClip, recordingLimitMs, type Recording, type Voice } from './audio';
import { loadVoiceSettings, saveVoiceSettings, voiceLimits, type Pet, type VoiceSettings } from './voice-settings';
import './styles.css';

declare const __APP_VERSION__: string;
declare const __BUILT_AT__: string;

type Phase = 'ready' | 'permission' | 'recording' | 'processing' | 'playing';

const pets: Record<Pet, { name: string; voice: Voice }> = {
  cat: { name: 'Mochi', voice: { pitchRatio: 1.48, shelf: 'highshelf', frequency: 1400, gain: 2, toneDb: 0 } },
  dog: { name: 'Biscuit', voice: { pitchRatio: 0.79, shelf: 'lowshelf', frequency: 380, gain: 2, toneDb: 0 } },
};

const game = document.querySelector<HTMLElement>('.game')!;
const status = document.querySelector<HTMLElement>('#status')!;
const talk = document.querySelector<HTMLButtonElement>('#talk')!;
const talkLabel = document.querySelector<HTMLElement>('#talk-label')!;
const replay = document.querySelector<HTMLButtonElement>('#replay')!;
const choices = document.querySelector<HTMLFieldSetElement>('.pets')!;
const voiceEditor = document.querySelector<HTMLFieldSetElement>('.voice-settings')!;
const voiceTitle = document.querySelector<HTMLElement>('#voice-title')!;
const pitch = document.querySelector<HTMLInputElement>('#voice-pitch')!;
const tone = document.querySelector<HTMLInputElement>('#voice-tone')!;
const pitchValue = document.querySelector<HTMLElement>('#voice-pitch-value')!;
const toneValue = document.querySelector<HTMLElement>('#voice-tone-value')!;
const saveStatus = document.querySelector<HTMLElement>('#voice-save-status')!;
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

const voiceSettings: Record<Pet, VoiceSettings> = {
  cat: loadVoiceSettings('cat') ?? defaultVoiceSettings('cat'),
  dog: loadVoiceSettings('dog') ?? defaultVoiceSettings('dog'),
};

pitch.min = String(voiceLimits.pitchPercent.min);
pitch.max = String(voiceLimits.pitchPercent.max);
tone.min = String(voiceLimits.toneDb.min);
tone.max = String(voiceLimits.toneDb.max);
renderVoiceEditor();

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
  voiceEditor.disabled = next !== 'ready';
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

function defaultVoiceSettings(selectedPet: Pet): VoiceSettings {
  const voice = pets[selectedPet].voice;
  return { pitchPercent: Math.round(voice.pitchRatio * 100), toneDb: voice.toneDb };
}

function renderVoiceEditor() {
  const { pitchPercent, toneDb } = voiceSettings[pet];
  voiceTitle.textContent = `${pets[pet].name}’s voice`;
  pitch.value = String(pitchPercent);
  tone.value = String(toneDb);
  pitchValue.textContent = `${pitchPercent}%`;
  toneValue.textContent = `${toneDb > 0 ? '+' : ''}${toneDb} dB`;
  pitch.setAttribute('aria-valuetext', `${pitchPercent} percent of original pitch`);
  tone.setAttribute('aria-valuetext', toneDb === 0 ? 'Original tone' : `${Math.abs(toneDb)} decibels ${toneDb > 0 ? 'brighter' : 'muffled'}`);
}

function saveCurrentVoice() {
  saveStatus.textContent = saveVoiceSettings(pet, voiceSettings[pet])
    ? 'Saved in this browser.'
    : 'Settings could not be saved.';
  if (clip) ready('Tap Replay to hear this voice!');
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
  const { pitchPercent, toneDb } = voiceSettings[pet];
  const voice = { ...pets[pet].voice, pitchRatio: pitchPercent / 100, toneDb };
  try {
    await playClip(context, clip, voice, controller.signal, (level) => {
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
  saveStatus.textContent = '';
  renderVoiceEditor();
  ready(clip ? `Tap Replay to hear ${pets[pet].name}!` : undefined);
});

voiceEditor.addEventListener('input', () => {
  if (phase !== 'ready') return;
  voiceSettings[pet] = { pitchPercent: pitch.valueAsNumber, toneDb: tone.valueAsNumber };
  saveStatus.textContent = '';
  renderVoiceEditor();
});

voiceEditor.addEventListener('change', () => {
  if (phase === 'ready') saveCurrentVoice();
});

document.querySelector<HTMLButtonElement>('#reset-voice')!.addEventListener('click', () => {
  voiceSettings[pet] = defaultVoiceSettings(pet);
  renderVoiceEditor();
  saveCurrentVoice();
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
