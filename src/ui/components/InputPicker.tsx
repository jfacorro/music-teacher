import { IconChevronDown } from '@tabler/icons-react';
import { useTranslation } from 'react-i18next';
import { useMic, MicStatus } from '../../input/mic/micInput';
import {
  chooseMidiDevice,
  enableMidi,
  useMidi,
  MidiAccessState,
  MidiConnection,
} from '../../input/midi/midiInput';
import { INPUT_MODES, useInstrument, InputMode, Instrument } from '../../input/routing';
import { enableMic, setInputMode } from '../../preferences';
import { sings, useSettings } from '../../storage/settings';

const DotState = {
  Ok: 'ok',
  Pending: 'pending',
  Problem: 'problem',
  Off: 'off',
} as const;
type DotState = (typeof DotState)[keyof typeof DotState];

interface Badge {
  text: string;
  state: DotState;
}

/** Until the browser grants MIDI access, the badge shows the access state. */
const MIDI_ACCESS_BADGES = {
  [MidiAccessState.Unsupported]: { key: 'midiBadge.unsupported', state: DotState.Off },
  [MidiAccessState.Idle]: { key: 'midiBadge.off', state: DotState.Off },
  [MidiAccessState.Requesting]: { key: 'midiBadge.connecting', state: DotState.Pending },
  [MidiAccessState.Denied]: { key: 'midiBadge.denied', state: DotState.Problem },
} as const satisfies Record<
  Exclude<MidiAccessState, typeof MidiAccessState.Granted>,
  { key: string; state: DotState }
>;

/** Once it's granted, the badge shows the keyboard's connection. */
const MIDI_CONNECTION_DOTS: Record<MidiConnection, DotState> = {
  [MidiConnection.None]: DotState.Off,
  [MidiConnection.Connecting]: DotState.Pending,
  [MidiConnection.Connected]: DotState.Ok,
  [MidiConnection.Busy]: DotState.Problem,
  [MidiConnection.Disconnected]: DotState.Problem,
};

/** Menu values that pick one MIDI keyboard among several. */
const MIDI_PREFIX = 'midi:';

const MIC_DOTS: Record<MicStatus, DotState> = {
  [MicStatus.On]: DotState.Ok,
  [MicStatus.Starting]: DotState.Pending,
  [MicStatus.Denied]: DotState.Problem,
  [MicStatus.Error]: DotState.Problem,
  [MicStatus.Unsupported]: DotState.Off,
  [MicStatus.Off]: DotState.Off,
};

/**
 * Always in the header: which instrument the app listens to, with its status, and a menu to
 * switch between MIDI, the microphone and automatic. Choosing one turns it on if needed. With
 * several MIDI keyboards plugged in, the menu lists each, and picking one remembers it.
 */
export function InputPicker() {
  const { t } = useTranslation();
  const mode = useSettings((s) => s.inputMode);
  const instrument = useInstrument((s) => s.instrument);
  const access = useMidi((s) => s.access);
  const connection = useMidi((s) => s.connection);
  const deviceName = useMidi((s) => s.deviceName);
  const deviceId = useMidi((s) => s.deviceId);
  const devices = useMidi((s) => s.devices);
  const micStatus = useMic((s) => s.status);
  const singing = useSettings(sings);

  const midi: Badge =
    access !== MidiAccessState.Granted
      ? { text: t(MIDI_ACCESS_BADGES[access].key), state: MIDI_ACCESS_BADGES[access].state }
      : {
          text:
            connection === MidiConnection.Connected
              ? (deviceName ?? t('inputPicker.midi'))
              : t(`midiBadge.${connection}`),
          state: MIDI_CONNECTION_DOTS[connection],
        };
  const mic: Badge = { text: t(`micBadge.${micStatus}`), state: MIC_DOTS[micStatus] };

  // Automatic mode shows what it's listening to right now.
  const active = instrument === Instrument.Midi ? midi : instrument === Instrument.Mic ? mic : null;
  const labels: Record<InputMode, string> = {
    [InputMode.Auto]: t('inputPicker.auto', { status: active?.text ?? t('inputPicker.nothing') }),
    [InputMode.Midi]: midi.text,
    [InputMode.Mic]: mic.text,
  };
  const state =
    mode === InputMode.Midi
      ? midi.state
      : mode === InputMode.Mic
        ? mic.state
        : (active?.state ?? DotState.Off);

  // With several keyboards plugged in, each is its own choice in the menu.
  const keyboards =
    access === MidiAccessState.Granted ? devices.filter((device) => device.available) : [];
  const perKeyboard = keyboards.length > 1;
  const value = mode === InputMode.Midi && perKeyboard ? `${MIDI_PREFIX}${deviceId ?? ''}` : mode;

  const choose = (next: string) => {
    if (next.startsWith(MIDI_PREFIX)) {
      setInputMode(InputMode.Midi);
      void chooseMidiDevice(next.slice(MIDI_PREFIX.length));
      return;
    }
    pickMode(next as InputMode);
  };

  const pickMode = (next: InputMode) => {
    setInputMode(next);
    if (
      next === InputMode.Midi &&
      (access === MidiAccessState.Idle || access === MidiAccessState.Denied)
    )
      void enableMidi();
    if (next === InputMode.Mic && micStatus !== MicStatus.On && micStatus !== MicStatus.Starting)
      void enableMic();
  };

  // Singing is heard through the microphone only: the picker shows it, and turns it on.
  if (singing) {
    const listening = micStatus === MicStatus.On || micStatus === MicStatus.Starting;
    return (
      <button
        type="button"
        className={`input-picker input-picker--button input-picker--${mic.state}`}
        title={listening ? t('inputPicker.voiceOn') : t('inputPicker.voiceOff')}
        aria-label={`${mic.text}. ${listening ? t('inputPicker.voiceOn') : t('inputPicker.voiceOff')}`}
        disabled={listening}
        onClick={() => void enableMic()}
      >
        <span className="input-picker__dot" aria-hidden="true" />
        <span className="input-picker__text">{mic.text}</span>
      </button>
    );
  }

  return (
    <label className={`input-picker input-picker--${state}`}>
      <span className="input-picker__dot" aria-hidden="true" />
      <select
        aria-label={t('inputPicker.label')}
        value={value}
        onChange={(e) => choose(e.target.value)}
      >
        {INPUT_MODES.map((option) =>
          option === InputMode.Midi && perKeyboard ? (
            keyboards.map((device) => (
              <option key={device.id} value={`${MIDI_PREFIX}${device.id}`}>
                {device.id === deviceId && connection !== MidiConnection.Connected
                  ? midi.text
                  : device.name}
              </option>
            ))
          ) : (
            <option key={option} value={option}>
              {labels[option]}
            </option>
          ),
        )}
      </select>
      {/* Shown instead of the select's own arrow when only the dot shows (a narrow window). */}
      <IconChevronDown className="input-picker__chevron" size={14} aria-hidden="true" />
    </label>
  );
}
