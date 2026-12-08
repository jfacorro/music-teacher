export interface MidiDevice {
  id: string;
  name: string;
  manufacturer: string;
  available: boolean;
}

/** The keyboard picked in Settings; null lets the app use whichever is connected. */
export interface MidiChoice {
  id: string;
  name: string;
}

export interface MidiPick {
  device: MidiDevice;
  /** The chosen keyboard isn't connected, so another one is used meanwhile. */
  fallback: boolean;
}

/**
 * The chosen device among these: by id and name, then by name alone, never by id alone. Some
 * systems number ports in the order they were plugged in, so an id can come back naming a
 * different keyboard.
 */
export function findChosen<T extends MidiDevice>(
  devices: readonly T[],
  choice: MidiChoice | null,
): T | undefined {
  if (!choice) return undefined;
  return (
    devices.find((device) => device.id === choice.id && device.name === choice.name) ??
    devices.find((device) => device.name === choice.name)
  );
}

/**
 * The chosen device if it's connected, else another connected one (keeping the current one if it
 * still is, so the app doesn't jump between keyboards).
 */
export function pickMidiDevice(
  devices: readonly MidiDevice[],
  choice: MidiChoice | null,
  currentId: string | null,
): MidiPick | null {
  const available = devices.filter((device) => device.available);
  const chosen = findChosen(available, choice);
  if (chosen) return { device: chosen, fallback: false };
  const other = available.find((device) => device.id === currentId) ?? available[0];
  return other ? { device: other, fallback: choice !== null } : null;
}
