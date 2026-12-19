// ─────────────────────────────────────────────────────────────
//  CONEXIONES POR DEFECTO a tu Home Assistant.
//
//  - "remote" (por defecto): la dirección de fuera de casa (https).
//  - "local": la de dentro de casa. Se lee del archivo .env (VITE_HA_URL y VITE_HA_TOKEN).
//
//  En Ajustes eliges cuál usar en cada dispositivo. Si prefieres no dejar el token
//  aquí, bórralo y ponlo en el .env como VITE_HA_URL_REMOTE y VITE_HA_TOKEN_REMOTE
//  (lo del .env manda sobre esto).
//  OJO: sea donde sea, el token acaba dentro de la página compilada, así que el panel
//  no debe publicarse a gente en la que no confíes.
// ─────────────────────────────────────────────────────────────
export type ConnectionKind = 'remote' | 'local';

/**
 * Versión para meter DENTRO de Home Assistant (`npm run build:ha`, carpeta www).
 * Esa carpeta la puede descargar cualquiera sin iniciar sesión, así que esta versión
 * NO lleva ningún token: usa tu propia sesión de Home Assistant.
 */
export const HA_BUILD = import.meta.env.MODE === 'ha';

export interface Connection {
  url: string;
  token: string;
}

const REMOTE_DEFAULT: Connection = {
  // Pon aquí tu dirección o, mejor, usa VITE_HA_URL_REMOTE y VITE_HA_TOKEN_REMOTE en el .env.
  url: 'https://tu-home-assistant.example',
  token: 'EJEMPLO',
};

const clean = (v: string | undefined) => (v ?? '').trim();
const isExample = (token: string) => !token || token.startsWith('EJEMPLO');

/** Las conexiones disponibles (la local solo si está en el .env). */
export function connectionProfiles(): Partial<Record<ConnectionKind, Connection>> {
  // Dentro de HA no hay tokens (el compilador quita todo lo de abajo de esa versión).
  if (HA_BUILD) return {};
  const remoteUrl = clean(import.meta.env.VITE_HA_URL_REMOTE);
  const remoteToken = clean(import.meta.env.VITE_HA_TOKEN_REMOTE);
  const localUrl = clean(import.meta.env.VITE_HA_URL);
  const localToken = clean(import.meta.env.VITE_HA_TOKEN);
  const profiles: Partial<Record<ConnectionKind, Connection>> = {
    remote: {
      url: remoteUrl || REMOTE_DEFAULT.url,
      token: !isExample(remoteToken) ? remoteToken : REMOTE_DEFAULT.token,
    },
  };
  if (localUrl && !isExample(localToken)) profiles.local = { url: localUrl, token: localToken };
  return profiles;
}

const CHOICE_KEY = 'hass-conn-choice';

export function readConnectionChoice(): ConnectionKind {
  try {
    return localStorage.getItem(CHOICE_KEY) === 'local' ? 'local' : 'remote';
  } catch {
    return 'remote';
  }
}

export function writeConnectionChoice(kind: ConnectionKind) {
  try {
    localStorage.setItem(CHOICE_KEY, kind);
  } catch {
    // nada
  }
}
