export type Pet = 'cat' | 'dog';

export type VoiceSettings = {
  pitchPercent: number;
  toneDb: number;
};

export const voiceLimits = {
  pitchPercent: { min: 55, max: 180 },
  toneDb: { min: -12, max: 12 },
};

function storageKey(pet: Pet): string {
  return `echo-pets.voice.${pet}`;
}

function isSetting(value: unknown, limits: { min: number; max: number }): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value >= limits.min && value <= limits.max;
}

export function loadVoiceSettings(pet: Pet): VoiceSettings | undefined {
  try {
    const saved = localStorage.getItem(storageKey(pet));
    if (saved === null) return;
    const data: unknown = JSON.parse(saved);
    if (!data || typeof data !== 'object') return;
    const { pitchPercent, ratePercent, toneDb } = data as Record<string, unknown>;
    // Earlier versions saved this pitch ratio as part of their playback speed.
    const pitch = pitchPercent ?? ratePercent;
    if (isSetting(pitch, voiceLimits.pitchPercent) && isSetting(toneDb, voiceLimits.toneDb)) {
      return { pitchPercent: pitch, toneDb };
    }
  } catch {
    // The built-in voice is available when storage is blocked or the saved value is unreadable.
  }
}

export function saveVoiceSettings(pet: Pet, settings: VoiceSettings): boolean {
  try {
    localStorage.setItem(storageKey(pet), JSON.stringify(settings));
    return true;
  } catch {
    return false;
  }
}
