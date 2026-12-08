import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { MidiChoice } from './pick';

/** Just enough of the Web MIDI API: ports that can be plugged in, unplugged and opened. */
class FakeAccess extends EventTarget {
  inputs = new Map<string, FakeInput>();

  plug(input: FakeInput): void {
    input.state = 'connected';
    this.inputs.set(input.id, input);
    this.changed(input);
  }

  unplug(id: string): void {
    const input = this.inputs.get(id)!;
    input.state = 'disconnected';
    input.connection = 'closed';
    this.changed(input);
  }

  changed(input: FakeInput): void {
    this.dispatchEvent(Object.assign(new Event('statechange'), { port: input }));
  }
}

class FakeInput extends EventTarget {
  type = 'input';
  manufacturer = '';
  state = 'connected';
  connection = 'closed';
  opened = 0;

  readonly id: string;
  readonly name: string;
  private readonly access: FakeAccess;

  constructor(id: string, name: string, access: FakeAccess) {
    super();
    this.id = id;
    this.name = name;
    this.access = access;
  }

  open(): Promise<this> {
    this.opened += 1;
    this.connection = 'open';
    // Real browsers report the port's new connection state as it opens.
    this.access.changed(this);
    return Promise.resolve(this);
  }

  close(): Promise<this> {
    this.connection = 'closed';
    return Promise.resolve(this);
  }
}

let access: FakeAccess;
let casio: FakeInput;
let pads: FakeInput;

beforeEach(() => {
  vi.resetModules();
  access = new FakeAccess();
  casio = new FakeInput('a', 'CASIO USB-MIDI', access);
  pads = new FakeInput('b', 'MPK mini', access);
  vi.stubGlobal('navigator', { requestMIDIAccess: () => Promise.resolve(access) });
});

afterEach(() => vi.unstubAllGlobals());

async function start(choice: MidiChoice | null, ...inputs: FakeInput[]) {
  for (const input of inputs) access.inputs.set(input.id, input);
  const midi = await import('./midiInput');
  const saved: (MidiChoice | null)[] = [];
  midi.configureMidi({ choice, onChoice: (c) => saved.push(c) });
  await midi.enableMidi();
  await settle();
  return { ...midi, saved, state: () => midi.useMidi.getState() };
}

const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

describe('choosing the MIDI keyboard', () => {
  it('uses the first keyboard found when none is chosen', async () => {
    const { state } = await start(null, casio, pads);
    expect(state()).toMatchObject({ deviceId: 'a', connection: 'connected', fallback: false });
    expect(casio.opened).toBe(1);
  });

  it('uses the chosen keyboard, even when listed second', async () => {
    const { state } = await start({ id: 'b', name: 'MPK mini' }, casio, pads);
    expect(state()).toMatchObject({ deviceId: 'b', connection: 'connected' });
    expect(casio.opened).toBe(0);
  });

  it('switches keyboards and remembers the choice', async () => {
    const { chooseMidiDevice, saved, state } = await start(null, casio, pads);
    await chooseMidiDevice('b');
    await settle();
    expect(state()).toMatchObject({ deviceId: 'b', connection: 'connected' });
    expect(casio.connection).toBe('closed');
    expect(saved).toEqual([{ id: 'b', name: 'MPK mini' }]);
  });

  it('going back to automatic keeps the keyboard in use', async () => {
    const { chooseMidiDevice, saved, state } = await start(
      { id: 'b', name: 'MPK mini' },
      casio,
      pads,
    );
    await chooseMidiDevice(null);
    await settle();
    expect(state()).toMatchObject({ choice: null, deviceId: 'b', connection: 'connected' });
    expect(pads.opened).toBe(1);
    expect(saved).toEqual([null]);
  });

  it('uses another keyboard while the chosen one is unplugged, and returns to it', async () => {
    const { state } = await start({ id: 'b', name: 'MPK mini' }, casio, pads);
    access.unplug('b');
    await settle();
    expect(state()).toMatchObject({ deviceId: 'a', connection: 'connected', fallback: true });

    access.plug(pads);
    await settle();
    expect(state()).toMatchObject({ deviceId: 'b', connection: 'connected', fallback: false });
    expect(casio.connection).toBe('closed');
  });

  it('waits for the chosen keyboard when nothing else is plugged in', async () => {
    const { state } = await start({ id: 'b', name: 'MPK mini' });
    expect(state()).toMatchObject({ deviceName: 'MPK mini', connection: 'disconnected' });
    access.plug(pads);
    await settle();
    expect(state()).toMatchObject({ deviceId: 'b', connection: 'connected' });
  });

  it('finds the chosen keyboard by name when its id moved to another one', async () => {
    const swappedCasio = new FakeInput('b', 'CASIO USB-MIDI', access);
    const swappedPads = new FakeInput('a', 'MPK mini', access);
    const { state } = await start({ id: 'b', name: 'MPK mini' }, swappedCasio, swappedPads);
    expect(state()).toMatchObject({ deviceId: 'a', deviceName: 'MPK mini' });
  });
});
