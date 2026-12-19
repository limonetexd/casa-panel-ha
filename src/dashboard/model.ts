// De Home Assistant a tarjetas: decide qué entidades salen, en qué zona, con
// qué nombre/icono/color/tamaño, mezclando lo que dice HA con tus cambios del
// modo editar. Si cambias algo en HA (un nombre, un área), se refleja solo.
//
// Reglas:
// - Todo lo que se puede controlar (luces, persianas, enchufes…) y el tiempo se
//   añade solo, tenga área o no (lo que no tiene área va a "Otros").
// - Los sensores se añaden solos si tienen área. Los de un mismo aparato (p. ej.
//   la impresora y sus tintas) se juntan en UNA tarjeta.
// - Lo oculto o "de diagnóstico" en HA no se añade.
// - Las habitaciones vacías no se dibujan.
import type { HassEntities, HassEntity } from 'home-assistant-js-websocket';
import { useMemo } from 'react';
import type { RGB } from '../ha/format';
import { useAreas, useEntities, useMeta, useRegistryLoaded, type AreaInfo, type EntityMeta } from '../ha/store';
import { useLayout, type Layout, type TileSize } from './layout';

/** Tipos de tarjeta que sabe dibujar el panel. */
export type EntityKind =
  | 'light'
  | 'blind'
  | 'garage'
  | 'lock'
  | 'switch'
  | 'action'
  | 'alarm'
  | 'climate'
  | 'sensor'
  | 'weather'
  | 'camera';

export interface EntityConfig {
  entityId: string;
  name: string;
  kind: EntityKind;
  area: string;
  /** Icono "mdi:..." (tuyo o de HA), o null para el de por defecto. */
  icon: string | null;
  /** Color elegido por ti, o null para el de HA. */
  color: RGB | null;
  size: TileSize;
  /** Círculo de color aunque esté apagada (lo eliges en modo editar). */
  alwaysColor: boolean;
  /** Cámaras: accesorio (lock, botón…) que se maneja debajo de la imagen al abrirla. */
  accessory: string | null;
  /** Sensores del mismo aparato que se ven al abrir la tarjeta (p. ej. las tintas). */
  related: string[];
}

export interface Section {
  id: string;
  name: string;
  icon: string | null;
  items: EntityConfig[];
}

/** Aparatos que se encienden/apagan con un botón redondo. */
const SWITCH_DOMAINS = ['switch', 'input_boolean', 'fan', 'media_player', 'humidifier', 'siren', 'vacuum', 'water_heater'];
/** Cosas que se "ejecutan" con un toque (no tienen encendido/apagado). */
const ACTION_DOMAINS = ['scene', 'script', 'button', 'input_button'];
/** Dominios que se añaden solos al panel (lo que se puede controlar). */
const AUTO_DOMAINS = ['light', 'cover', 'lock', 'alarm_control_panel', 'climate', 'weather', 'camera', ...SWITCH_DOMAINS];
/** Dominios internos de HA que nunca tiene sentido poner como tarjeta. */
const NEVER = ['persistent_notification', 'zone', 'sun', 'conversation', 'tts', 'stt', 'wake_word', 'event', 'update', 'image', 'tag'];

const COVER_SET_POSITION = 4;
const isInfoKind = (k: EntityKind) =>
  k === 'sensor' || k === 'weather' || k === 'alarm' || k === 'climate' || k === 'camera';
/** Tarjetas que al abrirse muestran un panel (tiempo, sensores, alarma, termostato). */
export const isInfo = (cfg: Pick<EntityConfig, 'kind'>) => isInfoKind(cfg.kind);

/**
 * Qué tarjeta usar para cada entidad. Cualquier cosa de HA se puede poner:
 * lo que no tiene control propio se muestra como información (su estado).
 */
export function kindFor(e: HassEntity | undefined, entityId: string): EntityKind | null {
  const domain = entityId.split('.')[0];
  if (NEVER.includes(domain)) return null;
  if (domain === 'light') return 'light';
  if (domain === 'cover') {
    const dc = e?.attributes.device_class as string | undefined;
    const features = Number(e?.attributes.supported_features ?? 0);
    if (dc === 'garage' || dc === 'gate' || dc === 'door' || !(features & COVER_SET_POSITION)) return 'garage';
    return 'blind';
  }
  if (domain === 'lock') return 'lock';
  if (domain === 'alarm_control_panel') return 'alarm';
  if (domain === 'climate') return 'climate';
  if (domain === 'weather') return 'weather';
  if (domain === 'camera') return 'camera';
  if (ACTION_DOMAINS.includes(domain)) return 'action';
  if (SWITCH_DOMAINS.includes(domain)) return 'switch';
  return 'sensor';
}

const OTHER_AREA: AreaInfo = { id: '__otros', name: 'Otros', icon: 'mdi:home-outline' };

/** Grupos cuando HA no nos deja leer las áreas (usuario sin permisos de admin). */
const SECURITY_AREA: AreaInfo = { id: '__seguridad', name: 'Seguridad', icon: 'mdi:shield-home-outline' };
const INFO_AREA: AreaInfo = { id: '__info', name: 'Información', icon: 'mdi:information-outline' };
const DEVICES_AREA: AreaInfo = { id: '__dispositivos', name: 'Dispositivos', icon: 'mdi:power-plug' };
/** Las cámaras sin habitación van a su propia sección, la primera (como en Casa). */
const CAMERAS_AREA: AreaInfo = { id: '__camaras', name: 'Cámaras', icon: 'mdi:cctv' };
const KIND_AREAS: Record<EntityKind, AreaInfo> = {
  camera: CAMERAS_AREA,
  light: { id: '__luces', name: 'Luces', icon: 'mdi:lightbulb-group' },
  blind: { id: '__persianas', name: 'Persianas', icon: 'mdi:window-shutter' },
  garage: { id: '__puertas', name: 'Puertas y garaje', icon: 'mdi:garage' },
  lock: SECURITY_AREA,
  alarm: SECURITY_AREA,
  switch: DEVICES_AREA,
  action: DEVICES_AREA,
  climate: INFO_AREA,
  sensor: INFO_AREA,
  weather: INFO_AREA,
};

function hexToRgb(hex: string): RGB | null {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex);
  if (!m) return null;
  const n = parseInt(m[1], 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

/** Nombre sin el nombre del área (o del aparato) delante: "Salón Lámpara" -> "Lámpara". */
function stripPrefix(raw: string, prefix: string | null | undefined) {
  if (prefix && raw.toLowerCase().startsWith(prefix.toLowerCase() + ' ')) {
    const rest = raw.slice(prefix.length + 1).trim();
    return rest.charAt(0).toUpperCase() + rest.slice(1);
  }
  return raw;
}

export function friendlyName(e: HassEntity | undefined, entityId: string) {
  return (e?.attributes.friendly_name as string | undefined) ?? entityId;
}

/**
 * Qué entidades salen solas, y cómo se agrupan los sensores por aparato.
 * Devuelve: id de la tarjeta -> ids de los sensores que muestra al abrirse.
 */
function autoIncluded(entities: HassEntities, meta: Record<string, EntityMeta>, registry: boolean) {
  const tiles = new Map<string, string[]>();
  const byDevice = new Map<string, string[]>();

  for (const id of Object.keys(entities)) {
    const kind = kindFor(entities[id], id);
    if (!kind) continue;
    const m = meta[id];
    if (registry && m?.hidden) continue;
    const domain = id.split('.')[0];
    // Escenas, scripts, botones y entidades "raras": solo si las añades tú (si no, serían muchísimas).
    if (kind !== 'sensor' && !AUTO_DOMAINS.includes(domain)) continue;
    if (kind === 'sensor' && domain !== 'sensor' && domain !== 'binary_sensor') continue;
    if (kind === 'sensor') {
      // Sensores: solo si tienen área (si no, serían cientos: batería, señal…).
      if (registry && !m?.area) continue;
      if (m?.device) {
        const list = byDevice.get(m.device) ?? [];
        list.push(id);
        byDevice.set(m.device, list);
        continue;
      }
    }
    tiles.set(id, [id]);
  }

  // Un aparato con varios sensores = una tarjeta. La principal es la que no es un número
  // (p. ej. "Impresora: inactiva"); si todas son números, la primera.
  for (const ids of byDevice.values()) {
    ids.sort();
    const main = ids.find((id) => Number.isNaN(Number(entities[id]?.state))) ?? ids[0];
    tiles.set(main, [main, ...ids.filter((id) => id !== main)]);
  }
  return tiles;
}

export function buildSections(
  entities: HassEntities,
  areas: AreaInfo[],
  meta: Record<string, EntityMeta>,
  registry: boolean,
  layout: Layout,
): { sections: Section[]; order: string[]; all: EntityConfig[] } {
  const tiles = autoIncluded(entities, meta, registry);
  for (const id of layout.added) if (!tiles.has(id)) tiles.set(id, [id]);
  const areaById = new Map(areas.map((a) => [a.id, a]));

  const configs: EntityConfig[] = [];
  for (const [id, related] of tiles) {
    const e = entities[id];
    // Aún cargando (o borrada en HA): no la mostramos con el nombre feo "switch.xxx".
    if (!e) continue;
    const kind = kindFor(e, id);
    const o = layout.overrides[id] ?? {};
    if (!kind || o.hidden) continue;
    const m = meta[id];
    const haArea = registry ? (m?.area ?? (kind === 'camera' ? CAMERAS_AREA.id : null)) : KIND_AREAS[kind].id;
    const area = o.area ?? haArea ?? OTHER_AREA.id;
    const grouped = related.length > 1 && m?.deviceName;
    const baseName = grouped ? m.deviceName! : friendlyName(e, id);
    configs.push({
      entityId: id,
      name: o.name || stripPrefix(baseName, haArea ? areaById.get(haArea)?.name : undefined),
      kind,
      area,
      icon: o.icon || (e.attributes.icon as string | undefined) || null,
      color: o.color ? hexToRgb(o.color) : null,
      // Las cámaras salen grandes por defecto (la foto necesita sitio).
      size: o.size ?? (kind === 'camera' ? '4x4' : '2x1'),
      alwaysColor: o.alwaysColor ?? false,
      accessory: o.accessory || null,
      related,
    });
  }

  // Orden: el tuyo primero; las demás detrás (primero lo que se controla, luego info, por nombre).
  const pos = new Map(layout.order.map((id, i) => [id, i]));
  configs.sort((a, b) => {
    const pa = pos.get(a.entityId) ?? Infinity;
    const pb = pos.get(b.entityId) ?? Infinity;
    if (pa !== pb) return pa - pb;
    const ia = isInfoKind(a.kind) ? 1 : 0;
    const ib = isInfoKind(b.kind) ? 1 : 0;
    if (ia !== ib) return ia - ib;
    return a.name.localeCompare(b.name, 'es');
  });

  const hiddenAreas = new Set(layout.hiddenAreas ?? []);
  const seen = new Set<string>();
  const sectionAreas = [
    CAMERAS_AREA,
    ...(registry ? areas : Object.values(KIND_AREAS)),
    ...layout.customAreas,
    OTHER_AREA,
  ].filter((a) => {
    if (seen.has(a.id)) return false;
    seen.add(a.id);
    return true;
  });
  // Tu orden de secciones primero; las que no estén en él, detrás y en su orden normal.
  const areaPos = new Map((layout.areaOrder ?? []).map((id, i) => [id, i]));
  const ordered = sectionAreas
    .map((a, i) => ({ a, i }))
    .sort((x, y) => (areaPos.get(x.a.id) ?? Infinity) - (areaPos.get(y.a.id) ?? Infinity) || x.i - y.i)
    .map((x) => x.a);
  const sections = ordered
    .filter((a) => !hiddenAreas.has(a.id))
    .map((a) => ({ id: a.id, name: a.name, icon: a.icon, items: configs.filter((c) => c.area === a.id) }))
    // Habitaciones vacías: fuera.
    .filter((s) => s.items.length > 0);

  return { sections, order: configs.map((c) => c.entityId), all: configs };
}

/** Las secciones del panel, recalculadas cuando cambia HA o tu configuración. */
export function useDashboard() {
  const entities = useEntities();
  const areas = useAreas();
  const meta = useMeta();
  const registry = useRegistryLoaded();
  const layout = useLayout();
  return useMemo(
    () => buildSections(entities, areas, meta, registry, layout),
    [entities, areas, meta, registry, layout],
  );
}

/** Todas las zonas con tarjetas, para la hoja "Secciones" (incluye las que has quitado). */
export function useSectionChoices(): { id: string; name: string; icon: string | null; count: number; shown: boolean }[] {
  const entities = useEntities();
  const areas = useAreas();
  const meta = useMeta();
  const registry = useRegistryLoaded();
  const layout = useLayout();
  return useMemo(() => {
    const { sections } = buildSections(entities, areas, meta, registry, { ...layout, hiddenAreas: [] });
    const hidden = new Set(layout.hiddenAreas ?? []);
    return sections.map((s) => ({
      id: s.id,
      name: s.name,
      icon: s.icon,
      count: s.items.length,
      shown: !hidden.has(s.id),
    }));
  }, [entities, areas, meta, registry, layout]);
}

/** Zonas a las que puedes mover una tarjeta en el modo editar. */
export function useAreaChoices(): AreaInfo[] {
  const areas = useAreas();
  const registry = useRegistryLoaded();
  const layout = useLayout();
  return useMemo(() => {
    const list = registry ? [...areas] : Object.values(KIND_AREAS).filter((a, i, all) => all.findIndex((b) => b.id === a.id) === i);
    return [CAMERAS_AREA, ...list, ...layout.customAreas, OTHER_AREA].filter(
      (a, i, all) => all.findIndex((b) => b.id === a.id) === i,
    );
  }, [areas, registry, layout.customAreas]);
}
