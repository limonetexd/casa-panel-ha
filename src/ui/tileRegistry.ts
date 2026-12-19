// Mide dónde está una tarjeta en pantalla justo antes de abrir o cerrar su control.
// Cada tarjeta se apunta aquí al aparecer. Si una tarjeta se mueve de habitación, durante
// un instante hay DOS en la página (la vieja saliendo y la nueva): nos quedamos siempre con
// la más reciente (antes a veces se medía la vieja y la animación salía de otro sitio).
import type { Rect } from './geometry';

const tiles = new Map<string, HTMLElement>();

export function registerTile(entityId: string, el: HTMLElement) {
  tiles.set(entityId, el);
  return () => {
    if (tiles.get(entityId) === el) tiles.delete(entityId);
  };
}

/**
 * Dónde están, DENTRO de la tarjeta, el centro del círculo y el principio del texto.
 * Se mide de verdad (no con medidas fijas): así la animación sale exactamente de ahí
 * (antes salía 1 px desplazada por el borde de la tarjeta y se notaba un saltito).
 */
export interface TileParts {
  iconCx: number;
  iconCy: number;
  textX: number;
}

export function measureTileParts(entityId: string): TileParts | null {
  const el = findTile(entityId);
  const icon = el?.querySelector<HTMLElement>('.tile__icon');
  if (!el || !icon) return null;
  const t = el.getBoundingClientRect();
  const i = icon.getBoundingClientRect();
  if (t.width < 1 || i.width < 1) return null;
  const text = el.querySelector<HTMLElement>('.tile__text');
  const x = text ? text.getBoundingClientRect().left - t.left : i.right - t.left + 10;
  return { iconCx: i.left + i.width / 2 - t.left, iconCy: i.top + i.height / 2 - t.top, textX: x };
}

function findTile(entityId: string): HTMLElement | null {
  const registered = tiles.get(entityId);
  return registered && registered.isConnected
    ? registered
    : document.querySelector<HTMLElement>(`[data-entity-id="${CSS.escape(entityId)}"]`);
}

export function measureTile(entityId: string): Rect | null {
  const registered = tiles.get(entityId);
  const el =
    registered && registered.isConnected
      ? registered
      : document.querySelector<HTMLElement>(`[data-entity-id="${CSS.escape(entityId)}"]`);
  if (!el) return null;
  const r = el.getBoundingClientRect();
  // Una tarjeta sin tamaño (oculta o aún sin dibujar) no sirve para animar desde ella.
  if (r.width < 1 || r.height < 1) return null;
  return { x: r.left, y: r.top, w: r.width, h: r.height };
}
