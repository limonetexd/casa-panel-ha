// Ajustes: fondo de la página y conexión (modo demo o tu Home Assistant con token).
import { useState } from 'react';
import type { PageBackground } from '../App';
import { setSyncEnabled, useSyncEnabled, useSyncStatus, type SyncStatus } from '../dashboard/layout';
import { activeConnectionKind, chooseConnection, hasLocalProfile, MODE, saveConnection, switchToDemo } from '../ha/store';
import { setShowHomeName, useShowHomeName } from '../ui/prefs';
import { Sheet } from './Sheet';

interface Props {
  open: boolean;
  background: PageBackground;
  onBackground: (bg: PageBackground) => void;
  onClose: () => void;
}

const BACKGROUNDS: { value: PageBackground; label: string }[] = [
  { value: 'wallpaper', label: 'Color' },
  { value: 'ha', label: 'Tema de HA' },
  { value: 'white', label: 'Blanco' },
];

function syncText(mode: 'demo' | 'live', on: boolean, status: SyncStatus) {
  if (mode === 'demo') return 'No disponible en modo demo';
  if (!on) return 'Desactivada: este dispositivo va aparte';
  switch (status) {
    case 'ok':
      return 'Sincronizado con Home Assistant';
    case 'syncing':
    case 'connecting':
      return 'Sincronizando…';
    case 'error':
      return 'No se pudo sincronizar (se reintenta solo)';
    default:
      return '';
  }
}

export function SettingsSheet({ open, background, onBackground, onClose }: Props) {
  const [url, setUrl] = useState('');
  const [token, setToken] = useState('');
  const kind = activeConnectionKind();
  const showTitle = useShowHomeName();
  const syncOn = useSyncEnabled();
  const status = useSyncStatus();

  return (
    <Sheet open={open} title="Ajustes" onClose={onClose}>
      <div className="form">
        <div className="field">
          <span className="field__label">Fondo</span>
          <div className="segmented settings-segmented">
            {BACKGROUNDS.map((b) => (
              <button
                key={b.value}
                type="button"
                className={background === b.value ? 'is-active' : ''}
                onClick={() => onBackground(b.value)}
              >
                <span className="segmented__label">{b.label}</span>
              </button>
            ))}
          </div>
        </div>

        <div className="field">
          <div className="entity-row entity-row--toggle">
            <span className="entity-row__text">
              <span className="entity-row__name">Mostrar el nombre de la casa</span>
              <span className="entity-row__meta">El título de arriba (por ejemplo "Casa"). Solo en este dispositivo</span>
            </span>
            <button
              type="button"
              className={`switch${showTitle ? ' is-on' : ''}`}
              role="switch"
              aria-checked={showTitle}
              aria-label="Mostrar el nombre de la casa"
              onClick={() => setShowHomeName(!showTitle)}
            >
              <span className="switch__knob" />
            </button>
          </div>
        </div>

        <div className="field">
          <span className="field__label">Sincronización</span>
          <div className="entity-row entity-row--toggle">
            <span className="entity-row__text">
              <span className="entity-row__name">Sincronizar este dispositivo</span>
              <span className="entity-row__meta">{syncText(MODE, syncOn, status)}</span>
            </span>
            <button
              type="button"
              className={`switch${syncOn && MODE === 'live' ? ' is-on' : ''}`}
              role="switch"
              aria-checked={syncOn && MODE === 'live'}
              aria-label="Sincronizar este dispositivo"
              disabled={MODE !== 'live'}
              onClick={() => setSyncEnabled(!syncOn)}
            >
              <span className="switch__knob" />
            </button>
          </div>
          <p className="field__hint">
            Con la sincronización, tus tarjetas, habitaciones y resúmenes son los mismos en todos tus
            dispositivos (se guardan en tu Home Assistant). Si la desactivas aquí, este dispositivo
            usa su propia configuración, aparte.
          </p>
        </div>

        {kind === 'session' ? (
          <div className="field">
            <span className="field__label">Conexión</span>
            <p className="field__text">
              Conectado con tu sesión de Home Assistant. Esta versión no guarda ningún token: usa la
              misma sesión con la que entras en HA.
            </p>
            <div className="button-row">
              <button type="button" onClick={switchToDemo}>
                Probar modo demo
              </button>
            </div>
          </div>
        ) : (
        <div className="field">
          <span className="field__label">Conexión</span>
          <p className="field__text">
            {kind === 'demo'
              ? 'Ahora estás en modo demo (una casa de ejemplo). Elige una conexión para usar tus cosas.'
              : kind === 'custom'
                ? 'Usando una dirección que has puesto a mano en este dispositivo.'
                : kind === 'local'
                  ? 'Conectado por la red de casa (local).'
                  : 'Conectado desde fuera de casa.'}
          </p>
          <div className="segmented settings-segmented">
            <button
              type="button"
              className={kind === 'remote' ? 'is-active' : ''}
              onClick={() => chooseConnection('remote')}
            >
              <span className="segmented__label">Fuera de casa</span>
            </button>
            <button
              type="button"
              className={kind === 'local' ? 'is-active' : ''}
              disabled={!hasLocalProfile()}
              title={hasLocalProfile() ? undefined : 'Falta VITE_HA_URL y VITE_HA_TOKEN en el .env'}
              onClick={() => chooseConnection('local')}
            >
              <span className="segmented__label">Local</span>
            </button>
          </div>
          <details className="field__more">
            <summary>Usar otra dirección y token</summary>
          <label className="field">
            <span className="field__label">Dirección de Home Assistant</span>
            <input
              value={url}
              onChange={(e) => setUrl(e.target.value)}
              placeholder="http://192.168.1.50:8123"
              inputMode="url"
              autoComplete="off"
            />
          </label>
          <label className="field">
            <span className="field__label">Token de larga duración</span>
            <input
              value={token}
              onChange={(e) => setToken(e.target.value)}
              placeholder="Perfil de HA → Seguridad → Crear token"
              type="password"
              autoComplete="off"
            />
          </label>
          <p className="field__hint">
            Se guarda solo en este navegador. Cualquiera con acceso a este dispositivo podría leerlo: úsalo
            solo en tu red de casa.
          </p>
          <div className="button-row">
            <button
              type="button"
              className="primary"
              disabled={!url.trim() || !token.trim()}
              onClick={() => saveConnection({ url: url.trim(), token: token.trim() })}
            >
              Conectar
            </button>
            {kind === 'demo' ? (
              <button type="button" onClick={() => saveConnection(null)}>
                Salir del modo demo
              </button>
            ) : (
              <button type="button" onClick={switchToDemo}>
                Probar modo demo
              </button>
            )}
          </div>
          </details>
        </div>
        )}
      </div>
    </Sheet>
  );
}
