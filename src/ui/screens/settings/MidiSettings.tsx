import { useId } from 'react';
import { useTranslation } from 'react-i18next';
import {
  chooseMidiDevice,
  enableMidi,
  retryMidiConnection,
  useMidi,
  MidiAccessState,
  MidiConnection,
} from '../../../input/midi/midiInput';
import { findChosen } from '../../../input/midi/pick';

export function MidiSettings() {
  const { t } = useTranslation('screens');
  const access = useMidi((s) => s.access);
  const devices = useMidi((s) => s.devices);
  const choice = useMidi((s) => s.choice);
  const deviceName = useMidi((s) => s.deviceName);
  const fallback = useMidi((s) => s.fallback);
  const connection = useMidi((s) => s.connection);
  const sustain = useMidi((s) => s.sustain);
  const deviceId = useId();

  const device = deviceName ?? '';
  // The chosen keyboard as listed now (its id may have changed since it was chosen).
  const chosen = findChosen(devices, choice);
  const several = devices.filter((d) => d.available).length > 1;

  return (
    <section className="card">
      <h2>{t('settings.midi.heading')}</h2>

      {access === MidiAccessState.Unsupported && (
        <p className="notice notice--problem">{t('settings.midi.unsupported')}</p>
      )}

      {(access === MidiAccessState.Idle ||
        access === MidiAccessState.Requesting ||
        access === MidiAccessState.Denied) && (
        <>
          <p>{t('settings.midi.intro')}</p>
          {access === MidiAccessState.Denied && (
            <p className="notice notice--problem">{t('settings.midi.denied')}</p>
          )}
          <button
            type="button"
            className="button button--primary"
            disabled={access === MidiAccessState.Requesting}
            onClick={() => void enableMidi()}
          >
            {access === MidiAccessState.Requesting
              ? t('settings.midi.requesting')
              : t('settings.midi.enable')}
          </button>
        </>
      )}

      {access === MidiAccessState.Granted && (
        <>
          {(devices.length > 0 || choice) && (
            <div className="field">
              <label htmlFor={deviceId}>{t('settings.midi.device')}</label>
              <select
                id={deviceId}
                value={choice ? (chosen?.id ?? choice.id) : ''}
                onChange={(e) => void chooseMidiDevice(e.target.value || null)}
              >
                <option value="">{t('settings.midi.automatic')}</option>
                {choice && !chosen && (
                  <option value={choice.id} disabled>
                    {t('settings.midi.disconnectedOption', { device: choice.name })}
                  </option>
                )}
                {devices.map((d) => (
                  <option key={d.id} value={d.id} disabled={!d.available}>
                    {d.available
                      ? d.name
                      : t('settings.midi.disconnectedOption', { device: d.name })}
                  </option>
                ))}
              </select>
              {several && !choice && (
                <span className="muted">{t('settings.midi.severalHint')}</span>
              )}
            </div>
          )}

          {fallback && choice && connection !== MidiConnection.Disconnected && (
            <p className="notice" role="status">
              {t('settings.midi.fallback', { chosen: choice.name, device })}
            </p>
          )}
          {connection === MidiConnection.Connected && (
            <p className="notice notice--ok" role="status">
              {t('settings.midi.connected', { device })}
            </p>
          )}
          {connection === MidiConnection.Connecting && (
            <p className="notice" role="status">
              {t('settings.midi.connecting', { device })}
            </p>
          )}
          {connection === MidiConnection.None && (
            <p className="notice">{t('settings.midi.noDevices')}</p>
          )}
          {connection === MidiConnection.Disconnected && (
            <p className="notice notice--problem" role="status">
              {t('settings.midi.disconnected', { device })}
            </p>
          )}
          {connection === MidiConnection.Busy && (
            <>
              <p className="notice notice--problem" role="status">
                {t('settings.midi.busy', { device })}
              </p>
              <button type="button" className="button" onClick={retryMidiConnection}>
                {t('settings.midi.retry')}
              </button>
            </>
          )}

          {connection === MidiConnection.Connected && (
            <p className="muted">
              {t('settings.midi.sustain', { state: sustain ? 'down' : 'up' })}
            </p>
          )}
        </>
      )}
    </section>
  );
}
