import { create } from 'zustand';
import { Course, TheoryAnswer } from '../content/courses';
import { SheetNotation } from '../content/lessons';
import type { NamingSystem } from '../i18n/naming';
import { DEFAULT_VOLUMES } from '../audio/volume';
import type { MidiChoice } from '../input/midi/pick';
import { InputMode } from '../input/types';
import type { VocalRange } from '../engine/vocalRange';
import { KeyHeight, KeysShown, Theme } from '../ui/appearance';
import { MetronomeChoice } from '../ui/metronomeChoice';
import { ViewChoice } from '../ui/viewChoice';
import { db } from './db';

export interface Settings {
  /** The first-launch setup was finished or skipped. */
  firstLaunchDone: boolean;
  /** What's being practiced, the piano, the voice or theory: the app's sections follow it. */
  course: Course;
  /** How Theory's questions are answered; null until Theory is opened (see `chooseCourse`). */
  theoryAnswer: TheoryAnswer | null;
  /** null = follow the browser's language. */
  language: string | null;
  /** null = the default for the current language. */
  namingSystem: NamingSystem | null;
  showOctave: boolean;
  /** Sheet music level to start with when a lesson doesn't set one. */
  sheetNotation: SheetNotation;
  /** How exercises show the music at the start: as each one usually does, or always the same. */
  exerciseView: ViewChoice;
  devKeyboard: boolean;
  /** Piano sound for the computer and on-screen keyboards. */
  keySound: boolean;
  /** Clicks are played this much earlier to make up for output delay the browser misses, ms. */
  soundTimingMs: number;
  /** The timing measured for each sound output, by its name; followed as outputs change. */
  soundTimings: Record<string, number>;
  /** The output to play through while it's connected; null for the system's default. */
  soundOutputId: string | null;
  /** Metronome clicks, 0–100 %. */
  metronomeVolume: number;
  /** Whether exercises start with the metronome on: as each one usually does, always or never. */
  exerciseMetronome: MetronomeChoice;
  /** The app's piano (autoplay, the other hand, computer and on-screen keys), 0–100 %. */
  pianoVolume: number;
  /**
   * The MIDI keyboard picked in Settings; null uses whichever is connected. (Replaces the old
   * `midiInputId`/`midiInputName`, which remembered the first keyboard found, not a choice.)
   */
  midiChoice: MidiChoice | null;
  /** Which instrument the app listens to (PLAN.md §8 Settings). */
  inputMode: InputMode;
  micEnabled: boolean;
  /** The microphone to use (Settings → Microphone and speakers); null for the default. */
  micDeviceId: string | null;
  /** Measured background level, dBFS. */
  micNoiseFloorDb: number;
  /** How far above the noise a sound must be to count, dB. */
  micSensitivityDb: number;
  /** Extra delay to subtract from microphone notes, from calibration, ms. */
  micLatencyMs: number;
  /**
   * The browser takes the app's own sound out of the microphone (echo cancellation), to try
   * singing along through speakers; it may bend musical tones, so it's off unless chosen.
   */
  micEchoCancellation: boolean;
  /**
   * Singing with headphones, the microphone doesn't hear the app: waiting for each note, the app
   * can play it while it's sung.
   */
  headphones: boolean;
  /** Light, dark, or the computer's setting. */
  theme: Theme;
  /** How tall the on-screen keyboard's keys are. */
  keyHeight: KeyHeight;
  /** How many keys the on-screen keyboard shows around the music. */
  keysShown: KeysShown;
  /** The latest vocal range test (Settings → Voice); null until one is done. */
  vocalRange: VocalRange | null;
  /** The language songs' words are sung in, when a song has them (null: the app's language). */
  lyricsLanguage: string | null;
  /** The sidebar shows only its icons (on a wide window; a narrow one hides it anyway). */
  sidebarCollapsed: boolean;
}

export const DEFAULT_SETTINGS: Settings = {
  firstLaunchDone: false,
  course: Course.Piano,
  theoryAnswer: null,
  language: null,
  namingSystem: null,
  showOctave: false,
  sheetNotation: SheetNotation.Names,
  exerciseView: ViewChoice.Auto,
  devKeyboard: true,
  keySound: true,
  soundTimingMs: 0,
  soundTimings: {},
  soundOutputId: null,
  metronomeVolume: DEFAULT_VOLUMES.metronome,
  exerciseMetronome: MetronomeChoice.Auto,
  pianoVolume: DEFAULT_VOLUMES.piano,
  midiChoice: null,
  inputMode: InputMode.Auto,
  micEnabled: false,
  micDeviceId: null,
  micNoiseFloorDb: -65,
  micSensitivityDb: 12,
  micLatencyMs: 0,
  micEchoCancellation: false,
  headphones: false,
  theme: Theme.System,
  keyHeight: KeyHeight.Normal,
  keysShown: KeysShown.Fit,
  vocalRange: null,
  lyricsLanguage: null,
  sidebarCollapsed: false,
};

const SETTINGS_KEY = 'app';

export const useSettings = create<Settings>(() => DEFAULT_SETTINGS);

/** The app listens to the voice: in its course, or in Theory when answering by singing. */
export const sings = ({ course, theoryAnswer }: Pick<Settings, 'course' | 'theoryAnswer'>) =>
  course === Course.Voice || (course === Course.Theory && theoryAnswer === TheoryAnswer.Sing);

export async function loadSettings(): Promise<Settings> {
  try {
    const row = await db.settings.get(SETTINGS_KEY);
    const settings = { ...DEFAULT_SETTINGS, ...(row?.value as Partial<Settings> | undefined) };
    useSettings.setState(settings, true);
  } catch (error) {
    console.error('Could not load settings; using defaults', error);
  }
  return useSettings.getState();
}

export function updateSettings(patch: Partial<Settings>): void {
  useSettings.setState(patch);
  db.settings.put({ key: SETTINGS_KEY, value: useSettings.getState() }).catch((error: unknown) => {
    console.error('Could not save settings', error);
  });
}

/** Moves to a course. Theory's answers start as the course it was opened from. */
export function chooseCourse(next: Course): void {
  const { course, theoryAnswer } = useSettings.getState();
  const firstTheory = next === Course.Theory && theoryAnswer === null;
  const answer = course === Course.Voice ? TheoryAnswer.Sing : TheoryAnswer.Play;
  updateSettings({ course: next, ...(firstTheory ? { theoryAnswer: answer } : {}) });
}
