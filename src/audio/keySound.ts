/**
 * Plays the notes from the computer keyboard and the on-screen keyboard, which have no sound
 * of their own. MIDI notes stay silent (the piano has its own speakers), and nothing plays
 * while listening through the microphone, so it doesn't hear the app (except in Free play,
 * where nothing is scored and keys that make no sound only confuse).
 */
import { subscribeNotes } from '../input/bus';
import { useInstrument, Instrument } from '../input/routing';
import { useSettings } from '../storage/settings';
import { startAudio, unlockAudio } from './audio';
import { InputSource, NoteEventType } from '../input/types';

let soundOverMic = false;

/** On-screen and computer keys sound even while the microphone listens (Free play). */
export function setKeySoundOverMic(on: boolean): void {
  soundOverMic = on;
}

export function startKeySound(): () => void {
  const sounding = new Set<number>();
  return subscribeNotes((event) => {
    if (event.source !== InputSource.Dev && event.source !== InputSource.Screen) return;
    if (event.type === NoteEventType.On) {
      if (!useSettings.getState().keySound) return;
      if (useInstrument.getState().instrument === Instrument.Mic && !soundOverMic) return;
      sounding.add(event.pitch);
      // The first key press also starts audio. Phones allow it only during the press itself,
      // so before anything asynchronous (loading the sound library).
      unlockAudio();
      void startAudio().then((audio) => audio.noteOn(event.pitch, event.velocity));
    } else if (sounding.delete(event.pitch)) {
      void startAudio().then((audio) => audio.noteOff(event.pitch));
    }
  });
}
