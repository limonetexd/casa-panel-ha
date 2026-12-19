// Medidas fijas del diseño (iguales en móvil y escritorio) y
// las cuentas que usa la transformación tarjeta -> control.

/**
 * Esquinas continuas tipo Apple con la propiedad CSS `corner-shape`.
 * Con curvatura continua la esquina "parece" más pequeña, por eso
 * el radio sube un poco cuando el navegador la soporta.
 */
export const SUPPORTS_CORNER_SHAPE =
  typeof CSS !== 'undefined' && CSS.supports('corner-shape', 'superellipse(1.6)');

// Medidas tomadas de tus capturas de la app Casa (iPhone, en puntos).
export const TILE_HEIGHT = 62;
/** Hueco entre tarjetas (igual que --tile-gap en styles.css). */
export const TILE_GAP = 11;
/** Tarjeta grande 2×2: dos filas de alto. */
export const TILE_HEIGHT_TALL = TILE_HEIGHT * 2 + TILE_GAP;
/** Tarjeta 4×4: todo el ancho de la sección y tres filas de alto. */
export const TILE_HEIGHT_XL = TILE_HEIGHT * 3 + TILE_GAP * 2;

export function tileHeight(size: '2x1' | '2x2' | '4x4') {
  return size === '4x4' ? TILE_HEIGHT_XL : size === '2x2' ? TILE_HEIGHT_TALL : TILE_HEIGHT;
}
export const TILE_RADIUS = SUPPORTS_CORNER_SHAPE ? 20 : 16;
export const TILE_PAD = 10;
export const ICON_CIRCLE = 42;
export const ICON_SIZE = 24;

export const PILL_W = 122;
export const PILL_H = 342;
export const PILL_RADIUS = SUPPORTS_CORNER_SHAPE ? 44 : 36;
/** Distancia del centro del icono al borde inferior de la pastilla (luz). */
export const PILL_ICON_BOTTOM = 41;

/** Espacio para título/estado encima de la pastilla. */
export const TITLE_H = 84;
export const TITLE_GAP = 44;
/** Espacio para los círculos de color debajo de la pastilla (solo luces). */
export const EXTRAS_GAP = 48;
export const EXTRAS_H = 56;

export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** Forma interior (círculo del icono / relleno / pulgar) y centro del icono. */
export interface InnerLayout extends Rect {
  r: number;
  /** Centro del icono, relativo al contenedor. */
  ix: number;
  iy: number;
}

/** Cuánto "se hunde" el panel de fondo al abrir un control (medido en tu vídeo: ~6 %). */
export const BACKGROUND_SCALE = 0.94;

export const lerp =(a: number, b: number, t: number) => a + (b - a) * t;
export const clamp = (v: number, min: number, max: number) => Math.min(max, Math.max(min, v));

/** Dónde queda la pastilla: centrada, con el título encima. */
export function pillRect(vw: number, vh: number, withExtras: boolean, w = PILL_W, h = PILL_H): Rect {
  const extras = withExtras ? EXTRAS_GAP + EXTRAS_H : 0;
  const total = TITLE_H + TITLE_GAP + h + extras;
  const top = Math.max(16, (vh - total) / 2) + TITLE_H + TITLE_GAP;
  return { x: Math.round((vw - w) / 2), y: Math.round(top), w, h };
}

/** Botón redondo de los aparatos (tele, enchufe…), medido en tu captura de la tele: ~113 pt. */
export const BUTTON_SIZE = 116;

/** Garaje: pulgar de media altura arriba (abierta) o abajo (cerrada); icono dentro. */
export function garageInner(open: boolean): InnerLayout {
  const inset = 6;
  const w = PILL_W - inset * 2;
  const h = Math.round((PILL_H - inset * 3) / 2);
  const y = open ? inset : PILL_H - inset - h;
  return { x: inset, y, w, h, r: PILL_RADIUS - inset, ix: inset + w / 2, iy: y + h / 2 };
}
