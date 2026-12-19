// TUS CAMBIOS del modo editar: nombres, colores, iconos, tamaños, orden,
// tarjetas añadidas u ocultas. Se guardan en este navegador (uno para el modo
// demo y otro para tu HA real) y nunca cambian nada dentro de Home Assistant.
import { useSyncExternalStore } from 'react';
import { canSyncUserData, getUserData, MODE, onConnected, setUserData } from '../ha/store';

/** 2×1 normal · 2×2 grande · 4×4 grande a todo el ancho de la sección. */
export type TileSize = '2x1' | '2x2' | '4x4';

export interface TileOverride {
  name?: string;
  /** Icono "mdi:..." */
  icon?: string;
  /** Color "#rrggbb" */
  color?: string;
  size?: TileSize;
  /** Mover a otra zona (id de área de HA). */
  area?: string;
  hidden?: boolean;
  /** Mostrar el círculo de color aunque esté apagada. */
  alwaysColor?: boolean;
  /** Cámaras: entidad que se controla desde su vista grande (p. ej. el lock que abre el portal). */
  accessory?: string;
}

export interface Layout {
  overrides: Record<string, TileOverride>;
  /** Orden de las tarjetas (las que no están aquí van al final, en el orden de HA). */
  order: string[];
  /** Entidades que has añadido a mano. */
  added: string[];
  /** Secciones (áreas de HA) que has quitado del panel. */
  hiddenAreas: string[];
  /** Orden de las secciones (ids de zona). Las que no estén aquí van detrás, en su orden normal. */
  areaOrder: string[];
  /** Habitaciones que has creado tú (no existen en HA). */
  customAreas: CustomArea[];
  /** Burbujas de arriba: cuáles de las automáticas ocultas y las que has creado. */
  summaries: { hidden: string[]; custom: CustomSummary[]; style: Record<string, SummaryStyle> };
  /** Cuándo se cambió por última vez (para sincronizar: gana lo más reciente). */
  updatedAt?: number;
}

export interface CustomArea {
  id: string;
  name: string;
  /** Icono "mdi:..." */
  icon: string;
}

/** Burbuja tuya: un nombre, un icono y las entidades que resume (puede ser solo una). */
export interface CustomSummary {
  id: string;
  title: string;
  icon: string;
  entities: string[];
  /** Color del círculo "#rrggbb" (opcional). */
  color?: string;
  /** Mantener el color aunque no haya nada activo. */
  alwaysColor?: boolean;
}

/** Color de una burbuja AUTOMÁTICA (las tuyas lo llevan dentro). */
export interface SummaryStyle {
  color?: string;
  alwaysColor?: boolean;
}

const KEY = `hass-layout-${MODE}`;
/** Clave dentro de los datos de usuario de Home Assistant (la comparten tus dispositivos). */
const REMOTE_KEY = 'casa_dashboard_layout';
const SYNC_PREF_KEY = 'hass-sync';
const EMPTY: Layout = {
  overrides: {},
  order: [],
  added: [],
  hiddenAreas: [],
  areaOrder: [],
  customAreas: [],
  summaries: { hidden: [], custom: [], style: {} },
};

const newId = (prefix: string) => `${prefix}${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;

/** Rellena los campos que no tengan configuraciones guardadas con versiones anteriores. */
function normalize(saved: Partial<Layout> | null | undefined): Layout {
  if (!saved || typeof saved !== 'object') return EMPTY;
  return {
    ...EMPTY,
    ...saved,
    overrides: saved.overrides ?? {},
    order: saved.order ?? [],
    added: saved.added ?? [],
    hiddenAreas: saved.hiddenAreas ?? [],
    areaOrder: saved.areaOrder ?? [],
    customAreas: saved.customAreas ?? [],
    summaries: {
      hidden: saved.summaries?.hidden ?? [],
      custom: saved.summaries?.custom ?? [],
      style: saved.summaries?.style ?? {},
    },
  };
}

function read(): Layout {
  try {
    const raw = localStorage.getItem(KEY);
    return raw ? normalize(JSON.parse(raw) as Partial<Layout>) : EMPTY;
  } catch {
    return EMPTY;
  }
}

let layout = read();
const listeners = new Set<() => void>();

function saveLocal() {
  try {
    localStorage.setItem(KEY, JSON.stringify(layout));
  } catch {
    // Sin almacenamiento: los cambios duran hasta recargar.
  }
}

/**
 * Cuenta los cambios hechos POR TI en este dispositivo (no los que llegan de otro
 * dispositivo por la sincronización). Sirve para animar solo lo que tú cambias.
 */
let editVersion = 0;
export const useEditVersion = () =>
  useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => {
        listeners.delete(l);
      };
    },
    () => editVersion,
  );

function commit(next: Layout) {
  // updatedAt: así, cuando dos dispositivos difieren, gana el cambio más reciente.
  editVersion += 1;
  layout = { ...next, updatedAt: Date.now() };
  saveLocal();
  listeners.forEach((l) => l());
  schedulePush();
}

// ── Sincronización entre dispositivos (con tu Home Assistant) ────────────────
// - Con sesión en HA (modo real), la configuración se guarda también en HA y todos
//   tus dispositivos ven la misma. Un dispositivo nuevo la coge al abrir el panel.
// - En Ajustes puedes desactivarlo en un dispositivo: entonces usa solo su copia.
export type SyncStatus = 'demo' | 'off' | 'connecting' | 'syncing' | 'ok' | 'error';

function readSyncPref(): boolean {
  try {
    return localStorage.getItem(SYNC_PREF_KEY) !== 'off';
  } catch {
    return true;
  }
}

let syncEnabled = MODE === 'live' && readSyncPref();
let syncStatus: SyncStatus = MODE === 'demo' ? 'demo' : syncEnabled ? 'connecting' : 'off';
const syncListeners = new Set<() => void>();

function setStatus(s: SyncStatus) {
  if (syncStatus === s) return;
  syncStatus = s;
  syncListeners.forEach((l) => l());
}

export function useSyncStatus(): SyncStatus {
  return useSyncExternalStore(
    (l) => {
      syncListeners.add(l);
      return () => {
        syncListeners.delete(l);
      };
    },
    () => syncStatus,
  );
}

let pushTimer: number | undefined;

function schedulePush() {
  if (!syncEnabled) return;
  window.clearTimeout(pushTimer);
  pushTimer = window.setTimeout(push, 600);
}

async function push() {
  if (!syncEnabled || !canSyncUserData()) return;
  setStatus('syncing');
  const ok = await setUserData(REMOTE_KEY, layout);
  setStatus(ok ? 'ok' : 'error');
}

/**
 * Compara la copia de HA con la de este dispositivo.
 * `preferRemote`: al activar la sincronización en un dispositivo, manda lo de HA.
 */
/**
 * ¿Ya sabemos qué configuración usar al arrancar? (la de HA o la de este dispositivo).
 * Hasta entonces el panel no se dibuja: antes salía con la copia vieja y al llegar la de
 * HA las tarjetas cambiaban de sitio con animación (y a veces se quedaban duplicadas).
 */
let firstPullDone = !syncEnabled;
function markFirstPull() {
  if (firstPullDone) return;
  firstPullDone = true;
  syncListeners.forEach((l) => l());
}
export function useFirstSyncDone(): boolean {
  return useSyncExternalStore(
    (l) => {
      syncListeners.add(l);
      return () => {
        syncListeners.delete(l);
      };
    },
    () => firstPullDone,
  );
}

async function pull(preferRemote = false) {
  if (!syncEnabled || !canSyncUserData()) return;
  try {
    await pullInner(preferRemote);
  } catch (err) {
    console.warn('No pude leer la configuración guardada en HA', err);
    setStatus('error');
  } finally {
    markFirstPull();
  }
}

async function pullInner(preferRemote: boolean) {
  setStatus('syncing');
  const remote = await getUserData<Partial<Layout> & { updatedAt?: number }>(REMOTE_KEY);
  if (!syncEnabled) return;
  const remoteAt = remote?.updatedAt ?? 0;
  const localAt = layout.updatedAt ?? 0;
  if (remote && (preferRemote || remoteAt > localAt)) {
    // HA tiene lo más nuevo (o este dispositivo es nuevo): lo adoptamos.
    // (Se compara ya normalizado: si no, el orden de las claves hacía creer que
    // había cambios cada medio minuto y el panel se recalculaba entero.)
    const next = { ...normalize(remote), updatedAt: remoteAt || Date.now() };
    if (JSON.stringify(next) !== JSON.stringify(layout)) {
      layout = next;
      saveLocal();
      listeners.forEach((l) => l());
    }
    setStatus('ok');
  } else if (!remote && JSON.stringify({ ...layout, updatedAt: undefined }) !== JSON.stringify(EMPTY)) {
    // HA aún no tiene nada y este dispositivo ya tenía configuración (de antes de existir
    // la sincronización): se sube tal cual para que los demás dispositivos la reciban.
    if (!layout.updatedAt) layout = { ...layout, updatedAt: Date.now() };
    saveLocal();
    await push();
  } else if (localAt > remoteAt) {
    // Este dispositivo tiene lo más nuevo (o HA aún no tiene nada): lo subimos.
    await push();
  } else {
    setStatus('ok');
  }
}

/** Se llama una vez al arrancar la aplicación. */
export function initLayoutSync() {
  if (MODE !== 'live') return;
  onConnected(() => {
    if (syncEnabled) pull();
  });
  // Cambios hechos en otro dispositivo: se recogen al volver a esta pestaña y cada medio minuto.
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') pull();
  });
  window.setInterval(() => {
    if (document.visibilityState === 'visible') pull();
  }, 30_000);
}

export function useSyncEnabled(): boolean {
  return useSyncExternalStore(
    (l) => {
      syncListeners.add(l);
      return () => {
        syncListeners.delete(l);
      };
    },
    () => syncEnabled,
  );
}

/** Activa o desactiva la sincronización en ESTE dispositivo. */
export function setSyncEnabled(on: boolean) {
  if (MODE !== 'live') return;
  syncEnabled = on;
  try {
    localStorage.setItem(SYNC_PREF_KEY, on ? 'on' : 'off');
  } catch {
    // nada
  }
  if (on) {
    setStatus('connecting');
    syncListeners.forEach((l) => l());
    // Al volver a sincronizar, este dispositivo se une a lo que haya en HA.
    pull(true);
  } else {
    window.clearTimeout(pushTimer);
    setStatus('off');
    syncListeners.forEach((l) => l());
  }
}
export function useLayout(): Layout {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => {
        listeners.delete(l);
      };
    },
    () => layout,
  );
}

export function updateTile(entityId: string, patch: TileOverride) {
  const current = layout.overrides[entityId] ?? {};
  const merged: TileOverride = { ...current, ...patch };
  // Quitar campos vacíos (= volver a lo que diga HA).
  for (const k of Object.keys(merged) as (keyof TileOverride)[]) {
    if (merged[k] === undefined || merged[k] === '') delete merged[k];
  }
  commit({ ...layout, overrides: { ...layout.overrides, [entityId]: merged } });
}

export function resetTile(entityId: string) {
  const overrides = { ...layout.overrides };
  delete overrides[entityId];
  commit({ ...layout, overrides });
}

export function addTile(entityId: string, area: string | null) {
  const added = layout.added.includes(entityId) ? layout.added : [...layout.added, entityId];
  const current = layout.overrides[entityId] ?? {};
  const override: TileOverride = { ...current, hidden: false };
  if (area) override.area = area;
  commit({
    ...layout,
    added,
    order: [...layout.order.filter((id) => id !== entityId), entityId],
    overrides: { ...layout.overrides, [entityId]: override },
  });
}

export function hideTile(entityId: string) {
  updateTile(entityId, { hidden: true });
}

// ── Secciones: mostrar u ocultar habitaciones completas ─────────
export function toggleArea(id: string) {
  const set = new Set(layout.hiddenAreas ?? []);
  if (set.has(id)) set.delete(id);
  else set.add(id);
  commit({ ...layout, hiddenAreas: [...set] });
}

/**
 * Mueve una sección una posición arriba (-1) o abajo (1).
 * `current` son los ids de todas las secciones tal como se ven ahora.
 */
export function moveArea(id: string, dir: -1 | 1, current: string[]) {
  const list = [...current];
  const i = list.indexOf(id);
  const j = i + dir;
  if (i < 0 || j < 0 || j >= list.length) return;
  [list[i], list[j]] = [list[j], list[i]];
  commit({ ...layout, areaOrder: list });
}

/** Vuelve al orden normal de las secciones. */
export function resetAreaOrder() {
  commit({ ...layout, areaOrder: [] });
}

/** Restaura todas las secciones (vuelve a mostrar las que habías quitado). */
export function showAllAreas() {
  commit({ ...layout, hiddenAreas: [] });
}

// ── Habitaciones propias ─────────────────────────────────────────
/** Crea una habitación tuya y devuelve su id (empieza vacía: mueve tarjetas a ella al editarlas). */
export function createArea(name: string, icon = 'mdi:home-outline'): string {
  const id = newId('__mia_');
  commit({ ...layout, customAreas: [...layout.customAreas, { id, name: name.trim() || 'Nueva', icon }] });
  return id;
}

export function updateArea(id: string, patch: Partial<Omit<CustomArea, 'id'>>) {
  commit({
    ...layout,
    customAreas: layout.customAreas.map((a) => (a.id === id ? { ...a, ...patch } : a)),
  });
}

/** Borra una habitación tuya. Sus tarjetas vuelven a la zona que tengan en HA. */
export function deleteArea(id: string) {
  const overrides: Record<string, TileOverride> = {};
  for (const [entityId, o] of Object.entries(layout.overrides)) {
    if (o.area === id) {
      const rest = { ...o };
      delete rest.area;
      overrides[entityId] = rest;
    } else overrides[entityId] = o;
  }
  commit({ ...layout, overrides, customAreas: layout.customAreas.filter((a) => a.id !== id) });
}

// ── Burbujas de arriba ───────────────────────────────────────────
export function toggleSummary(id: string) {
  const hidden = new Set(layout.summaries.hidden);
  if (hidden.has(id)) hidden.delete(id);
  else hidden.add(id);
  commit({ ...layout, summaries: { ...layout.summaries, hidden: [...hidden] } });
}

/** Color y "sin apagar" de una burbuja automática. */
export function setSummaryStyle(id: string, patch: SummaryStyle) {
  const merged: SummaryStyle = { ...(layout.summaries.style[id] ?? {}), ...patch };
  if (!merged.color) delete merged.color;
  if (!merged.alwaysColor) delete merged.alwaysColor;
  commit({ ...layout, summaries: { ...layout.summaries, style: { ...layout.summaries.style, [id]: merged } } });
}

export function saveCustomSummary(summary: Omit<CustomSummary, 'id'> & { id?: string }) {
  const id = summary.id ?? newId('mio_');
  const next: CustomSummary = { ...summary, id };
  const exists = layout.summaries.custom.some((s) => s.id === id);
  commit({
    ...layout,
    summaries: {
      ...layout.summaries,
      custom: exists ? layout.summaries.custom.map((s) => (s.id === id ? next : s)) : [...layout.summaries.custom, next],
    },
  });
}

export function deleteCustomSummary(id: string) {
  commit({
    ...layout,
    summaries: { ...layout.summaries, custom: layout.summaries.custom.filter((s) => s.id !== id) },
  });
}

/**
 * Mueve una tarjeta un puesto antes (-1) o después (+1) dentro de su zona.
 * `fullOrder` es el orden actual de TODAS las tarjetas visibles.
 */
export function moveTile(entityId: string, sameAreaIds: string[], dir: -1 | 1, fullOrder: string[]) {
  const i = sameAreaIds.indexOf(entityId);
  const neighbour = sameAreaIds[i + dir];
  if (i < 0 || !neighbour) return;
  const order = [...fullOrder];
  const a = order.indexOf(entityId);
  const b = order.indexOf(neighbour);
  [order[a], order[b]] = [order[b], order[a]];
  commit({ ...layout, order });
}
