import { describe, expect, it } from 'vitest';
import { findChosen, pickMidiDevice, type MidiDevice } from './pick';

const device = (id: string, name: string, available = true): MidiDevice => ({
  id,
  name,
  manufacturer: '',
  available,
});

const casio = device('a', 'CASIO USB-MIDI');
const pads = device('b', 'MPK mini');

describe('pickMidiDevice', () => {
  it('uses the first connected device when nothing is chosen', () => {
    expect(pickMidiDevice([casio, pads], null, null)).toEqual({ device: casio, fallback: false });
  });

  it('keeps the current device when nothing is chosen', () => {
    expect(pickMidiDevice([casio, pads], null, 'b')).toEqual({ device: pads, fallback: false });
  });

  it('uses the chosen device, whatever the order', () => {
    expect(pickMidiDevice([casio, pads], { id: 'b', name: 'MPK mini' }, 'a')).toEqual({
      device: pads,
      fallback: false,
    });
  });

  it('finds the chosen device by name when its id changed', () => {
    const moved = device('c', 'MPK mini');
    expect(pickMidiDevice([casio, moved], { id: 'b', name: 'MPK mini' }, null)?.device).toBe(moved);
  });

  it('never trusts an id that now names another keyboard', () => {
    const swapped = [device('b', 'CASIO USB-MIDI'), device('a', 'MPK mini')];
    expect(pickMidiDevice(swapped, { id: 'b', name: 'MPK mini' }, null)?.device).toBe(swapped[1]);
  });

  it('tells apart two keyboards with the same name by id', () => {
    const one = device('x1', 'USB MIDI');
    const two = device('x2', 'USB MIDI');
    expect(pickMidiDevice([one, two], { id: 'x2', name: 'USB MIDI' }, null)?.device).toBe(two);
  });

  it('falls back to another keyboard while the chosen one is unplugged', () => {
    const gone = device('b', 'MPK mini', false);
    expect(pickMidiDevice([casio, gone], { id: 'b', name: 'MPK mini' }, null)).toEqual({
      device: casio,
      fallback: true,
    });
  });

  it('returns nothing when no keyboard is connected', () => {
    expect(pickMidiDevice([device('a', 'CASIO', false)], null, null)).toBeNull();
    expect(pickMidiDevice([], { id: 'a', name: 'CASIO' }, null)).toBeNull();
  });
});

describe('findChosen', () => {
  it('finds the chosen device even when it is unplugged', () => {
    const gone = device('b', 'MPK mini', false);
    expect(findChosen([casio, gone], { id: 'b', name: 'MPK mini' })).toBe(gone);
    expect(findChosen([casio, pads], null)).toBeUndefined();
  });
});
