export type Pet = 'cat' | 'dog';

export type VoiceSettings = {
  ratePercent: number;
  toneDb: number;
};

export const voiceLimits = {
  ratePercent: { min: 55, max: 180 },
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
    if (!data || typeof data !== 'object' || !('ratePercent' in data) || !('toneDb' in data)) return;
    if (isSetting(data.ratePercent, voiceLimits.ratePercent) && isSetting(data.toneDb, voiceLimits.toneDb)) {
      return { ratePercent: data.ratePercent, toneDb: data.toneDb };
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
