// EL ALMACÉN (store): guarda lo que llega de Home Assistant (estados, áreas,
// nombre de la casa) y avisa a los componentes que lo usan. Es independiente de
// la interfaz: qué control está abierto o si estás editando NO se guarda aquí.
import {
  callService,
  createConnection,
  createLongLivedTokenAuth,
  ERR_CANNOT_CONNECT,
  ERR_INVALID_AUTH,
  getAuth,
  subscribeEntities,
  type AuthData,
  type Connection,
  type HassEntities,
  type HassEntity,
} from 'home-assistant-js-websocket';
import { useSyncExternalStore } from 'react';
import {
  connectionProfiles,
  HA_BUILD,
  readConnectionChoice,
  writeConnectionChoice,
  type ConnectionKind,
} from '../config/connections';
import { createDemo, type DemoCall } from './demo';

export type ConnStatus = 'connecting' | 'connected' | 'reconnecting' | 'demo' | 'error';

export interface AreaInfo {
  id: string;
  name: string;
  /** Icono de HA tipo "mdi:sofa", o null. */
  icon: string | null;
}

/** Lo que sabemos de cada entidad por el registro de HA. */
export interface EntityMeta {
  area: string | null;
  /** Dispositivo al que pertenece (p. ej. la impresora) y su nombre. */
  device?: string | null;
  deviceName?: string | null;
  /** Oculta en HA o de diagnóstico/configuración: no se añade sola. */
  hidden: boolean;
}

interface Snapshot {
  status: ConnStatus;
  error: string | null;
  /** Aviso informativo (p. ej. "usando la conexión local"). */
  notice: string | null;
  /** Último error al mandar una orden a HA (se borra solo a los 8 s). */
  actionError: string | null;
  homeName: string;
  entities: HassEntities;
  areas: AreaInfo[];
  meta: Record<string, EntityMeta>;
  /** false si no pudimos leer el registro (usuario sin permisos de admin). */
  registry: boolean;
  /** Ya intentamos leer el registro (haya salido bien o no): las zonas ya no cambiarán de golpe. */
  registryTried: boolean;
  /** Entidades a las que hemos mandado una orden y aún no han respondido. */
  pending: Record<string, true>;
}

let snap: Snapshot = {
  status: 'connecting',
  error: null,
  notice: null,
  actionError: null,
  homeName: 'Casa',
  entities: {},
  areas: [],
  meta: {},
  registry: false,
  registryTried: false,
  pending: {},
};
const listeners = new Set<() => void>();

function emit(patch: Partial<Snapshot>) {
  snap = { ...snap, ...patch };
  listeners.forEach((l) => l());
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

// ── Hooks que usan los componentes ──────────────────────────────
export const useStatus = () => useSyncExternalStore(subscribe, () => snap.status);
export const useConnError = () => useSyncExternalStore(subscribe, () => snap.error);
export const useConnNotice = () => useSyncExternalStore(subscribe, () => snap.notice);
export const useActionError = () => useSyncExternalStore(subscribe, () => snap.actionError);
export const useHomeName = () => useSyncExternalStore(subscribe, () => snap.homeName);
export const useEntities = () => useSyncExternalStore(subscribe, () => snap.entities);
export const useAreas = () => useSyncExternalStore(subscribe, () => snap.areas);
export const useMeta = () => useSyncExternalStore(subscribe, () => snap.meta);
export const useRegistryLoaded = () => useSyncExternalStore(subscribe, () => snap.registry);
export const useRegistryTried = () => useSyncExternalStore(subscribe, () => snap.registryTried);
export const useEntity = (id: string): HassEntity | undefined =>
  useSyncExternalStore(subscribe, () => snap.entities[id]);
export const usePending = (id: string): boolean =>
  useSyncExternalStore(subscribe, () => snap.pending[id] === true);

// ── "Actualizando…" ─────────────────────────────────────────────
// Solo se muestra si HA tarda más de 400 ms en responder (así no parpadea).
const waiting = new Map<string, { ref: HassEntity | undefined; timers: number[] }>();

function withoutPending(id: string, pending: Record<string, true>) {
  if (!pending[id]) return pending;
  const next = { ...pending };
  delete next[id];
  return next;
}

function stopWaiting(id: string) {
  waiting.get(id)?.timers.forEach((t) => window.clearTimeout(t));
  waiting.delete(id);
}

function startWaiting(id: string) {
  stopWaiting(id);
  const show = window.setTimeout(() => {
    if (waiting.has(id)) emit({ pending: { ...snap.pending, [id]: true } });
  }, 400);
  const giveUp = window.setTimeout(() => {
    stopWaiting(id);
    emit({ pending: withoutPending(id, snap.pending) });
  }, 10_000);
  waiting.set(id, { ref: snap.entities[id], timers: [show, giveUp] });
}

function setEntities(entities: HassEntities) {
  let pending = snap.pending;
  for (const [id, w] of waiting) {
    if (entities[id] !== w.ref) {
      stopWaiting(id);
      pending = withoutPending(id, pending);
    }
  }
  emit({ entities, pending });
}

// ── Credenciales: .env o las que guardes desde el panel ─────────
export interface SavedConnection {
  url: string;
  token: string;
}

const CONN_KEY = 'hass-connection';
const DEMO_KEY = 'hass-force-demo';

function readSaved(): SavedConnection | null {
  try {
    const raw = localStorage.getItem(CONN_KEY);
    return raw ? (JSON.parse(raw) as SavedConnection) : null;
  } catch {
    return null;
  }
}

/** Guarda URL y token en este navegador y recarga para conectar. */
export function saveConnection(c: SavedConnection | null) {
  try {
    if (c) localStorage.setItem(CONN_KEY, JSON.stringify(c));
    else localStorage.removeItem(CONN_KEY);
    localStorage.removeItem(DEMO_KEY);
  } catch {
    // Sin almacenamiento: no se puede guardar.
  }
  window.location.reload();
}

/** Fuerza el modo demo aunque haya credenciales (y recarga). */
export function switchToDemo() {
  try {
    localStorage.setItem(DEMO_KEY, '1');
  } catch {
    // nada
  }
  window.location.reload();
}

function demoForced(): boolean {
  try {
    return localStorage.getItem(DEMO_KEY) === '1';
  } catch {
    return false;
  }
}

function credentials(): SavedConnection | null {
  if (demoForced()) return null;
  // 1) Una dirección y token que hayas puesto a mano en Ajustes.
  const saved = readSaved();
  if (saved?.url && saved.token) return saved;
  // 2) Si no, la que elijas en Ajustes: fuera de casa (por defecto) o local.
  const profiles = connectionProfiles();
  return profiles[readConnectionChoice()] ?? profiles.remote ?? null;
}

/** Conexiones a probar, por orden: la elegida y, si no responde, la otra. */
function connectionCandidates(first: SavedConnection): { label: string; url: string; token: string }[] {
  const saved = readSaved();
  const profiles = connectionProfiles();
  const choice = readConnectionChoice();
  const order: ConnectionKind[] = choice === 'local' ? ['local', 'remote'] : ['remote', 'local'];
  const label: Record<ConnectionKind, string> = { remote: 'Fuera de casa', local: 'Local' };
  // La tuya a mano primero, pero si falla también se prueban las de siempre
  // (antes, con una dirección guardada a mano, no había plan B).
  const here = sameOriginCandidate();
  const list = [
    ...(saved?.url && saved.token ? [{ label: 'Personalizada', ...saved }] : []),
    // Si el panel está servido por el propio Home Assistant (dentro de /local/), la
    // conexión a esa MISMA dirección es la más fiable: Chrome a veces corta el websocket
    // hacia tu Home Assistant cuando la página es de otra dirección (p. ej. otro subdominio).
    ...(here ? [here] : []),
    ...order.flatMap((k) => (profiles[k] ? [{ label: label[k], ...profiles[k]! }] : [])),
  ].filter((c, i, all) => all.findIndex((d) => norm(d.url) === norm(c.url) && d.token === c.token) === i);
  // Sin perfiles (no debería pasar): al menos la que ya habíamos calculado.
  return list.length ? list : [{ label: 'Fuera de casa', ...first }];
}

const norm = (u: string) => u.trim().replace(/\/+$/, '');

/** La conexión a la misma dirección desde la que se abrió el panel, si es la de tu HA. */
function sameOriginCandidate(): { label: string; url: string; token: string } | null {
  const here = window.location.origin;
  const profiles = connectionProfiles();
  if (profiles.remote && norm(profiles.remote.url) === here) return { label: 'Fuera de casa', ...profiles.remote };
  if (profiles.local && norm(profiles.local.url) === here) return { label: 'Local', ...profiles.local };
  // Servido desde la carpeta www de HA (/local/…) en otra dirección (p. ej. :8123):
  // https = la de fuera de casa; http = la local.
  if (window.location.pathname.startsWith('/local/')) {
    const p = window.location.protocol === 'https:' ? profiles.remote : (profiles.local ?? profiles.remote);
    if (p) return { label: 'Esta dirección', url: here, token: p.token };
  }
  return null;
}

/**
 * Prueba el websocket "a pelo" (sin token) para explicar por qué falla la conexión:
 * - ok: se abre y HA contesta (el fallo anterior fue puntual).
 * - cerrado: se abre pero se cierra enseguida.
 * - sin-abrir: ni siquiera se llega a abrir (el proxy/HA lo rechaza al empezar, o la red lo bloquea).
 */
type Probe = 'ok' | 'cerrado' | 'sin-abrir';

function probeWebsocket(url: string): Promise<Probe> {
  return new Promise((resolve) => {
    let ws: WebSocket | undefined;
    let opened = false;
    let finished = false;
    const done = (r: Probe) => {
      if (finished) return;
      finished = true;
      window.clearTimeout(timer);
      try {
        ws?.close();
      } catch {
        // nada
      }
      resolve(r);
    };
    const timer = window.setTimeout(() => done(opened ? 'cerrado' : 'sin-abrir'), 6000);
    try {
      ws = new WebSocket(`${url.replace(/^http/, 'ws')}/api/websocket`);
    } catch {
      done('sin-abrir');
      return;
    }
    ws.onopen = () => {
      opened = true;
    };
    ws.onmessage = () => done('ok');
    ws.onclose = () => done(opened ? 'cerrado' : 'sin-abrir');
  });
}

const PROBE_TEXT: Record<Probe, string> = {
  ok: 'el websocket SÍ se abre desde este dispositivo y HA contesta, así que el fallo fue puntual: recarga la página.',
  cerrado: 'el websocket se abre pero se cierra al instante (lo corta HA o el proxy).',
  'sin-abrir':
    'el navegador no consigue abrir el websocket: el proxy o HA lo rechazan nada más empezar, o esta red lo bloquea.',
};

/** Qué conexión se está usando: la tuya a mano, la de fuera de casa o la local. */
export function activeConnectionKind(): 'custom' | ConnectionKind | 'demo' | 'session' {
  if (demoForced()) return 'demo';
  if (HA_BUILD) return 'session';
  if (readSaved()) return 'custom';
  const profiles = connectionProfiles();
  const choice = readConnectionChoice();
  return profiles[choice] ? choice : 'remote';
}

/** ¿Hay conexión local configurada en el .env? */
export const hasLocalProfile = () => Boolean(connectionProfiles().local);

/** Elige "fuera de casa" o "local" en este dispositivo (y recarga). */
export function chooseConnection(kind: ConnectionKind) {
  writeConnectionChoice(kind);
  saveConnection(null);
}
/** 'demo' o 'live'. Se decide al arrancar (antes de dibujar nada). */
export const MODE: 'demo' | 'live' = HA_BUILD ? (demoForced() ? 'demo' : 'live') : credentials() ? 'live' : 'demo';

// ── Versión dentro de HA: tu propia sesión, sin tokens guardados en el panel ──
/** Donde guarda HA su sesión en el navegador (la compartimos: misma dirección). */
const HA_TOKENS_KEY = 'hassTokens';

function loadHaTokens(): AuthData | null {
  try {
    const raw = localStorage.getItem(HA_TOKENS_KEY);
    return raw ? (JSON.parse(raw) as AuthData) : null;
  } catch {
    return null;
  }
}

function saveHaTokens(data: AuthData | null) {
  try {
    if (data) localStorage.setItem(HA_TOKENS_KEY, JSON.stringify(data));
  } catch {
    // Sin almacenamiento: la sesión dura lo que la pestaña.
  }
}

/**
 * La conexión con tu sesión de Home Assistant:
 * 1) Dentro del dashboard de HA (iframe): la MISMA conexión que ya tiene HA abierta
 *    (funciona igual en el navegador y en la app del móvil, sin volver a entrar).
 * 2) Abierto suelto en la dirección de HA (…/local/casa/): tu sesión de HA en este
 *    navegador; si no hay, te lleva a la pantalla de entrar de HA y vuelve.
 */
async function haSessionConnection(): Promise<Connection> {
  try {
    if (window.parent !== window) {
      const parentHass = (window.parent as unknown as { hassConnection?: Promise<{ conn: Connection }> })
        .hassConnection;
      if (parentHass) {
        const { conn: parentConn } = await parentHass;
        if (parentConn) return parentConn;
      }
    }
  } catch {
    // El "padre" es de otra dirección: no podemos usar su conexión.
  }
  const auth = await getAuth({ hassUrl: window.location.origin, loadTokens: async () => loadHaTokens(), saveTokens: saveHaTokens });
  // Al volver de la pantalla de entrar, quitamos el código de la barra de direcciones.
  if (window.location.search.includes('auth_callback')) {
    window.history.replaceState(null, '', window.location.pathname);
  }
  return createConnection({ auth });
}

// ── Registro de HA: áreas y a qué área pertenece cada entidad ───
interface AreaEntry {
  area_id: string;
  name: string;
  icon: string | null;
}
interface DeviceEntry {
  id: string;
  area_id: string | null;
  name: string | null;
  name_by_user: string | null;
}
interface EntityEntry {
  entity_id: string;
  area_id: string | null;
  device_id: string | null;
  hidden_by: string | null;
  disabled_by: string | null;
  entity_category: string | null;
}

async function loadRegistry(c: Connection) {
  try {
    const [areas, devices, entities] = await Promise.all([
      c.sendMessagePromise<AreaEntry[]>({ type: 'config/area_registry/list' }),
      c.sendMessagePromise<DeviceEntry[]>({ type: 'config/device_registry/list' }),
      c.sendMessagePromise<EntityEntry[]>({ type: 'config/entity_registry/list' }),
    ]);
    const deviceById = new Map(devices.map((d) => [d.id, d]));
    const meta: Record<string, EntityMeta> = {};
    for (const e of entities) {
      if (e.disabled_by) continue;
      const device = e.device_id ? deviceById.get(e.device_id) : undefined;
      meta[e.entity_id] = {
        area: e.area_id ?? device?.area_id ?? null,
        hidden: Boolean(e.hidden_by || e.entity_category),
        device: e.device_id,
        deviceName: device ? (device.name_by_user ?? device.name) : null,
      };
    }
    emit({
      areas: areas.map((a) => ({ id: a.area_id, name: a.name, icon: a.icon })),
      meta,
      registry: true,
      registryTried: true,
    });
  } catch (err) {
    // Sin permisos de administrador: agruparemos por tipo en vez de por área.
    console.warn('No pude leer el registro de áreas de HA', err);
    emit({ registry: false, registryTried: true });
  }
}

// ── Conexión ────────────────────────────────────────────────────
let conn: Connection | null = null;
let baseUrl: string | null = null;
let demoCall: DemoCall | null = null;
let demoForecast: ((type: ForecastType) => ForecastDay[]) | null = null;

export async function startConnection() {
  if (HA_BUILD && MODE === 'live') {
    try {
      conn = await haSessionConnection();
    } catch (err) {
      console.warn('No pude conectar con tu sesión de Home Assistant', err);
      emit({
        status: 'error',
        error:
          err === ERR_INVALID_AUTH
            ? 'Tu sesión de Home Assistant ha caducado: recarga la página para volver a entrar.'
            : `No puedo conectar con Home Assistant (${String(err)}).`,
      });
      return;
    }
    baseUrl = window.location.origin;
    await setupConnection(conn, null);
    return;
  }

  const creds = credentials();

  if (!creds) {
    const demo = createDemo(setEntities);
    demoCall = demo.call;
    demoForecast = demo.forecast;
    emit({ status: 'demo', homeName: demo.homeName, areas: demo.areas, meta: demo.meta, registry: true, registryTried: true });
    return;
  }

  // Probamos las conexiones por orden: la que tengas elegida y, si esa no responde, la otra
  // (fuera de casa ↔ local). Así el panel funciona desde casa aunque falle una.
  const candidates = connectionCandidates(creds);
  const failures: string[] = [];
  let used: { label: string; url: string } | null = null;
  /** Cuántas se saltaron solo por ser http en una página https (eso no es un fallo que avisar). */
  let skippedOnly = 0;
  for (const cand of candidates) {
    const candUrl = cand.url.trim().replace(/\/+$/, '');
    // Una página https (p. ej. otro subdominio, o dentro de HA) NO puede abrir una
    // conexión sin cifrar (http/ws): el navegador la bloquea siempre. Ni lo intentamos.
    if (window.location.protocol === 'https:' && candUrl.startsWith('http:')) {
      failures.push(
        `${cand.label} (${candUrl}): el navegador no deja usar una dirección http desde una página https. Desde aquí solo vale la de fuera de casa (https).`,
      );
      skippedOnly += 1;
      continue;
    }
    try {
      conn = await createConnection({ auth: createLongLivedTokenAuth(candUrl, cand.token.trim()) });
      used = { label: cand.label, url: candUrl };
      break;
    } catch (err) {
      console.warn(`Conexión "${cand.label}" (${candUrl}) fallida:`, err);
      if (err === ERR_INVALID_AUTH) {
        failures.push(`${cand.label} (${candUrl}): el token no es válido.`);
      } else if (err === ERR_CANNOT_CONNECT) {
        // Probamos el websocket a pelo para saber en qué punto exacto falla.
        const probe = await probeWebsocket(candUrl);
        failures.push(
          `${cand.label} (${candUrl}): no conecta; ${PROBE_TEXT[probe]} (Panel abierto desde ${window.location.origin})`,
        );
      } else {
        failures.push(`${cand.label} (${candUrl}): ${String(err)}`);
      }
    }
  }
  if (!used || !conn) {
    emit({ status: 'error', error: failures.join('\n') });
    return;
  }
  baseUrl = used.url;
  const notice =
    candidates[0].label !== used.label && failures.length > skippedOnly
      ? `Usando la conexión «${used.label.toLowerCase()}» porque falló la otra:\n${failures.join('\n')}`
      : null;
  await setupConnection(conn, notice);
}

/** Con la conexión ya abierta: estados, registro de áreas y avisos de reconexión. */
async function setupConnection(c: Connection, notice: string | null) {
  try {
    emit({ status: 'connected', error: null, notice });
    c.addEventListener('disconnected', () => emit({ status: 'reconnecting' }));
    c.addEventListener('ready', () => {
      emit({ status: 'connected', error: null });
      loadRegistry(c);
    });
    c.addEventListener('reconnect-error', () =>
      emit({
        status: 'error',
        error: HA_BUILD
          ? 'Se perdió la sesión de Home Assistant: recarga la página.'
          : 'Se perdió la conexión y el token ya no es válido.',
      }),
    );
    subscribeEntities(c, setEntities);
    readyListeners.forEach((cb) => cb());

    c.sendMessagePromise<{ location_name?: string }>({ type: 'get_config' })
      .then((cfg) => cfg.location_name && emit({ homeName: cfg.location_name }))
      .catch(() => undefined);

    // Si cambias áreas o entidades en HA, el panel se actualiza solo.
    await loadRegistry(c);
    let timer: number | undefined;
    const reload = () => {
      window.clearTimeout(timer);
      timer = window.setTimeout(() => loadRegistry(c), 500);
    };
    for (const type of ['area_registry_updated', 'device_registry_updated', 'entity_registry_updated']) {
      c.subscribeEvents(reload, type).catch(() => undefined);
    }
  } catch (err) {
    let error = `Error al conectar: ${String(err)}`;
    if (err === ERR_INVALID_AUTH) {
      error = 'El token no es válido. Crea uno nuevo en tu perfil de Home Assistant.';
    } else if (err === ERR_CANNOT_CONNECT) {
      error = `No puedo conectar con ${baseUrl}. Revisa la dirección y que estés en la misma red.`;
    }
    emit({ status: 'error', error });
  }
}

// ── Datos del usuario en Home Assistant (para sincronizar la configuración) ──
// HA guarda por usuario un pequeño almacén clave/valor que comparten todos sus
// dispositivos (el mismo que usa su propia app). Lo usamos para que tu panel sea el
// mismo en el móvil, la tablet y el ordenador. Solo funciona con una conexión real.
const readyListeners = new Set<() => void>();

/** Avisa cuando la conexión con HA está lista (y ya, si lo estaba). */
export function onConnected(cb: () => void): () => void {
  if (conn) cb();
  readyListeners.add(cb);
  return () => {
    readyListeners.delete(cb);
  };
}

export const canSyncUserData = () => conn !== null;

/**
 * Lee un dato de usuario de HA. null = HA no tiene nada guardado.
 * Si falla la lectura, LANZA el error (no devuelve null): si no, se confundiría
 * "no se pudo leer" con "no hay nada" y se podría pisar lo que hay en HA.
 */
export async function getUserData<T>(key: string): Promise<T | null> {
  if (!conn) throw new Error('Sin conexión con Home Assistant');
  const res = await conn.sendMessagePromise<{ value: T | null }>({ type: 'frontend/get_user_data', key });
  return res.value ?? null;
}

export async function setUserData(key: string, value: unknown): Promise<boolean> {
  if (!conn) return false;
  try {
    await conn.sendMessagePromise({ type: 'frontend/set_user_data', key, value });
    return true;
  } catch (err) {
    console.warn('No pude guardar los datos de usuario en HA', err);
    return false;
  }
}

/** Previsión del tiempo: un día. */
export interface ForecastDay {
  datetime: string;
  condition: string;
  temperature: number;
  templow?: number;
  /** Probabilidad de lluvia (%), si tu integración del tiempo la da. */
  precipitation_probability?: number;
}

export type ForecastType = 'daily' | 'hourly';

/** Pide a HA la previsión (por días o por horas) de una entidad weather.* (o la inventa en modo demo). */
export async function fetchForecast(entityId: string, type: ForecastType = 'daily'): Promise<ForecastDay[]> {
  if (demoForecast) return demoForecast(type);
  if (!conn) return [];
  try {
    const res = (await callService(conn, 'weather', 'get_forecasts', { type }, { entity_id: entityId }, true)) as {
      response?: Record<string, { forecast?: ForecastDay[] }>;
    };
    return res.response?.[entityId]?.forecast ?? [];
  } catch {
    return [];
  }
}

/** Llama a un servicio de HA (o al simulador en modo demo). */
export function callHA(
  domain: string,
  service: string,
  data: Record<string, unknown>,
  entityId: string,
  options: { showPending?: boolean } = {},
) {
  if (options.showPending) startWaiting(entityId);
  if (demoCall) {
    demoCall(domain, service, data, entityId);
    return;
  }
  if (!conn) return;
  callService(conn, domain, service, data, { entity_id: entityId }).catch((err) => {
    console.error(`Fallo en ${domain}.${service}`, err);
    stopWaiting(entityId);
    // Antes el fallo era mudo (p. ej. una cerradura que pide código): ahora se ve el motivo.
    const reason = (err as { message?: string } | null)?.message ?? String(err);
    window.clearTimeout(actionErrorTimer);
    actionErrorTimer = window.setTimeout(() => emit({ actionError: null }), 8000);
    emit({
      pending: withoutPending(entityId, snap.pending),
      actionError: `Home Assistant no ha podido hacer «${domain}.${service}» en ${entityId}: ${reason}`,
    });
  });
}

let actionErrorTimer: number | undefined;

/** Dirección de HA a la que estamos conectados (null en modo demo). */
export const haBaseUrl = () => baseUrl;
