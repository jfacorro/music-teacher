import { create } from 'zustand';
import { emitPedal, HeldNotes } from '../bus';
import { parseMidiMessage, MidiMessageKind } from './parse';
import { InputSource } from '../types';
import { pickMidiDevice, type MidiChoice, type MidiDevice } from './pick';

export type { MidiChoice, MidiDevice } from './pick';

export const MidiAccessState = {
  Unsupported: 'unsupported',
  Idle: 'idle',
  Requesting: 'requesting',
  Granted: 'granted',
  Denied: 'denied',
} as const;
export type MidiAccessState = (typeof MidiAccessState)[keyof typeof MidiAccessState];

/**
 * - none: no keyboard is connected
 * - busy: the port couldn't be opened, typically because another app holds it (Windows)
 * - disconnected: the chosen keyboard isn't plugged in and no other is; reconnects automatically
 */
export const MidiConnection = {
  None: 'none',
  Connecting: 'connecting',
  Connected: 'connected',
  Busy: 'busy',
  Disconnected: 'disconnected',
} as const;
export type MidiConnection = (typeof MidiConnection)[keyof typeof MidiConnection];

interface MidiState {
  access: MidiAccessState;
  devices: MidiDevice[];
  /** The keyboard picked in Settings; null uses whichever is connected. */
  choice: MidiChoice | null;
  /** The keyboard the app listens to (or tries to). */
  deviceId: string | null;
  deviceName: string | null;
  /** The chosen keyboard isn't connected, so another one is used meanwhile. */
  fallback: boolean;
  connection: MidiConnection;
  sustain: boolean;
}

export function isMidiSupported(): boolean {
  return typeof navigator !== 'undefined' && typeof navigator.requestMIDIAccess === 'function';
}

export const useMidi = create<MidiState>(() => ({
  access: isMidiSupported() ? MidiAccessState.Idle : MidiAccessState.Unsupported,
  devices: [],
  choice: null,
  deviceId: null,
  deviceName: null,
  fallback: false,
  connection: MidiConnection.None,
  sustain: false,
}));

let access: MIDIAccess | null = null;
let port: MIDIInput | null = null;
const held = new HeldNotes(InputSource.Midi);
let onChoice: ((choice: MidiChoice | null) => void) | undefined;

/** Restores the remembered choice and registers how to persist a new one. */
export function configureMidi(options: {
  choice: MidiChoice | null;
  onChoice: (choice: MidiChoice | null) => void;
}): void {
  useMidi.setState({ choice: options.choice });
  onChoice = options.onChoice;
}

/** Whether MIDI was already allowed, so we can connect without prompting. */
export async function midiPermission(): Promise<PermissionState | 'unknown'> {
  try {
    const status = await navigator.permissions.query({ name: 'midi' as PermissionName });
    return status.state;
  } catch {
    return 'unknown';
  }
}

export async function enableMidi(): Promise<void> {
  if (!isMidiSupported()) {
    useMidi.setState({ access: MidiAccessState.Unsupported });
    return;
  }
  if (access) return;
  useMidi.setState({ access: MidiAccessState.Requesting });
  try {
    access = await navigator.requestMIDIAccess({ sysex: false });
  } catch (error) {
    console.warn('MIDI access was not granted', error);
    useMidi.setState({ access: MidiAccessState.Denied });
    return;
  }
  access.addEventListener('statechange', handleStateChange);
  useMidi.setState({ access: MidiAccessState.Granted, devices: listDevices() });
  await connectPreferred();
}

/** Listen to this keyboard from now on, or (null) to whichever is connected. */
export async function chooseMidiDevice(id: string | null): Promise<void> {
  const device = id === null ? undefined : useMidi.getState().devices.find((d) => d.id === id);
  const choice = device ? { id: device.id, name: device.name } : null;
  useMidi.setState({ choice });
  onChoice?.(choice);
  // Automatic keeps the keyboard in use; a choice switches to it.
  await connectPreferred(choice !== null);
}

export function retryMidiConnection(): void {
  void connectPreferred(true);
}

function listDevices(): MidiDevice[] {
  if (!access) return [];
  return [...access.inputs.values()].map((input) => ({
    id: input.id,
    name: input.name ?? input.id,
    manufacturer: input.manufacturer ?? '',
    available: input.state === MidiConnection.Connected,
  }));
}

/**
 * Connects to the chosen keyboard, or another one while it isn't plugged in. Leaves an open port
 * alone when it's still the one to use, unless `reopen` (to retry a busy port).
 */
async function connectPreferred(reopen = false): Promise<void> {
  const { choice, deviceId, connection } = useMidi.getState();
  const pick = pickMidiDevice(listDevices(), choice, port?.id ?? deviceId);
  if (!pick) {
    closePort();
    useMidi.setState({
      deviceId: null,
      deviceName: choice?.name ?? null,
      fallback: false,
      connection: choice ? MidiConnection.Disconnected : MidiConnection.None,
    });
    return;
  }
  useMidi.setState({ fallback: pick.fallback });
  // Opening a port also sends state changes: don't start over while it's being opened.
  const settled = connection !== MidiConnection.Disconnected && connection !== MidiConnection.None;
  if (pick.device.id === deviceId && settled && !reopen) return;
  await openDevice(pick.device.id);
}

async function openDevice(id: string): Promise<void> {
  if (!access) return;
  const input = access.inputs.get(id);
  closePort();
  useMidi.setState({ deviceId: id, deviceName: input?.name ?? id });
  if (!input || input.state !== MidiConnection.Connected) {
    useMidi.setState({ connection: MidiConnection.Disconnected });
    return;
  }
  useMidi.setState({ connection: MidiConnection.Connecting });
  try {
    await input.open();
  } catch (error) {
    console.warn(`Could not open MIDI input "${input.name}"`, error);
    useMidi.setState({ connection: MidiConnection.Busy });
    return;
  }
  // Another choice may have been made while this one was opening.
  if (useMidi.getState().deviceId !== id) {
    input.close().catch(() => {});
    return;
  }
  if (input.connection !== 'open') {
    useMidi.setState({ connection: MidiConnection.Busy });
    return;
  }
  input.addEventListener('midimessage', handleMessage);
  port = input;
  useMidi.setState({ connection: MidiConnection.Connected });
}

function closePort(): void {
  if (!port) return;
  port.removeEventListener('midimessage', handleMessage);
  held.releaseAll();
  setSustain(false);
  // Closing frees the device for other apps (Windows allows one app per device).
  port.close().catch(() => {});
  port = null;
}

/** The pedal went down or up (only changes count: a pedal may send values in between). */
function setSustain(down: boolean, time = performance.now()): void {
  if (useMidi.getState().sustain === down) return;
  useMidi.setState({ sustain: down });
  emitPedal({ down, time, source: InputSource.Midi });
}

function handleStateChange(event: MIDIConnectionEvent): void {
  if (event.port?.type !== 'input') return;
  useMidi.setState({ devices: listDevices() });
  if (port && event.port.id === port.id && event.port.state === MidiConnection.Disconnected) {
    // Unplugged: the port is gone, so only forget it (closing it would fail).
    port.removeEventListener('midimessage', handleMessage);
    held.releaseAll();
    setSustain(false);
    port = null;
    useMidi.setState({ connection: MidiConnection.Disconnected });
  }
  // Switch to another keyboard if this one went away, and back when the chosen one returns.
  void connectPreferred();
}

function handleMessage(event: MIDIMessageEvent): void {
  const message = event.data && parseMidiMessage(event.data);
  if (!message) return;
  switch (message.kind) {
    case MidiMessageKind.NoteOn:
      held.on(message.note, message.velocity, event.timeStamp);
      break;
    case MidiMessageKind.NoteOff:
      held.off(message.note, event.timeStamp);
      break;
    case MidiMessageKind.Sustain:
      setSustain(message.down, event.timeStamp);
      break;
  }
}
