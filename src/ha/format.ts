// Cómo se traduce el estado crudo de Home Assistant a lo que ve la persona:
// textos al estilo de la app Casa, colores y "Hace X minutos".
import type { HassEntity } from 'home-assistant-js-websocket';
import type { EntityConfig } from '../dashboard/model';

export type RGB = [number, number, number];

/** Colores de estado del tema por defecto de HA. */
const HA_AMBER: RGB = [255, 193, 7];
const HA_PURPLE: RGB = [146, 107, 199];
const HA_LIGHT_BLUE: RGB = [3, 169, 244];
const HA_RED: RGB = [244, 67, 54];
const HA_ORANGE: RGB = [255, 152, 0];

export const domainOf = (entityId: string) => entityId.split('.')[0];

export function isUnavailable(e?: HassEntity): boolean {
  return !e || e.state === 'unavailable' || e.state === 'unknown';
}

/** "Encendida" para luces/aparatos, "Abierta" para garajes y persianas. */
export function isOn(cfg: Pick<EntityConfig, 'kind'>, e?: HassEntity): boolean {
  if (!e || isUnavailable(e)) return false;
  if (cfg.kind === 'light') return e.state === 'on';
  if (cfg.kind === 'switch') return !['off', 'standby', 'idle', 'closed', 'docked'].includes(e.state);
  // Cerradura: se colorea cuando está ABIERTA (es lo que te interesa ver).
  if (cfg.kind === 'lock') return e.state === 'unlocked' || e.state === 'unlocking' || e.state === 'open';
  if (cfg.kind === 'alarm') return e.state !== 'disarmed';
  if (cfg.kind === 'climate') return e.state !== 'off';
  if (cfg.kind === 'action' || cfg.kind === 'camera') return false;
  // Información: solo un sensor binario "activo" (puerta abierta, movimiento…) se colorea.
  if (cfg.kind === 'weather') return false;
  if (cfg.kind === 'sensor') return domainOf(e.entity_id) === 'binary_sensor' && e.state === 'on';
  return e.state === 'open' || e.state === 'opening' || e.state === 'on';
}

export const LOCK_TEXT: Record<string, string> = {
  locked: 'Cerrada',
  unlocked: 'Abierta',
  locking: 'Cerrando…',
  unlocking: 'Abriendo…',
  jammed: 'Atascada',
  open: 'Abierta',
  opening: 'Abriendo…',
};

export const ALARM_TEXT: Record<string, string> = {
  disarmed: 'Desconectada',
  armed_home: 'En casa',
  armed_away: 'Fuera de casa',
  armed_night: 'Noche',
  armed_vacation: 'Vacaciones',
  armed_custom_bypass: 'Activada',
  arming: 'Activándose…',
  disarming: 'Desconectando…',
  pending: 'Pendiente',
  triggered: '¡Disparada!',
};

export const CLIMATE_MODE: Record<string, string> = {
  off: 'Apagado',
  heat: 'Calor',
  cool: 'Frío',
  heat_cool: 'Calor/frío',
  auto: 'Automático',
  dry: 'Deshumidificar',
  fan_only: 'Ventilador',
};

const CLIMATE_ACTION: Record<string, string> = {
  heating: 'Calentando',
  cooling: 'Enfriando',
  idle: 'En reposo',
  drying: 'Secando',
  fan: 'Ventilando',
};

// ── Información: sensores y tiempo ─────────────────────────────
const fmtNumber = (n: number) => n.toLocaleString('es', { maximumFractionDigits: Math.abs(n) < 100 ? 1 : 0 });

/** Estados de sensores con texto (impresoras, aparatos…) traducidos. */
const SENSOR_TEXT: Record<string, string> = {
  idle: 'Inactiva',
  printing: 'Imprimiendo',
  processing: 'Procesando',
  stopped: 'Detenida',
  paused: 'En pausa',
  error: 'Error',
  ready: 'Lista',
  offline: 'Desconectada',
  charging: 'Cargando',
  discharging: 'Descargando',
  home: 'En casa',
  not_home: 'Fuera',
};

/** Textos de sensores binarios según su tipo, como HA ("Abierta", "Detectado"…). */
const BINARY_TEXT: Record<string, [string, string]> = {
  door: ['Abierta', 'Cerrada'],
  window: ['Abierta', 'Cerrada'],
  garage_door: ['Abierta', 'Cerrada'],
  opening: ['Abierto', 'Cerrado'],
  motion: ['Movimiento', 'Sin movimiento'],
  occupancy: ['Ocupado', 'Libre'],
  presence: ['En casa', 'Fuera'],
  moisture: ['Mojado', 'Seco'],
  smoke: ['¡Humo!', 'Sin humo'],
  problem: ['Problema', 'Correcto'],
  connectivity: ['Conectado', 'Desconectado'],
  battery: ['Batería baja', 'Batería bien'],
  lock: ['Abierto', 'Cerrado'],
};

/** Valor legible de cualquier sensor: "21,4 °C", "64 %", "Imprimiendo"… */
export function sensorValue(e: HassEntity | undefined): string {
  if (!e || isUnavailable(e)) return 'Sin respuesta';
  if (domainOf(e.entity_id) === 'binary_sensor') {
    const pair = BINARY_TEXT[String(e.attributes.device_class)] ?? ['Activado', 'Desactivado'];
    return e.state === 'on' ? pair[0] : pair[1];
  }
  const n = Number(e.state);
  const unit = e.attributes.unit_of_measurement as string | undefined;
  if (e.state !== '' && Number.isFinite(n)) return unit ? `${fmtNumber(n)} ${unit}` : fmtNumber(n);
  const text = SENSOR_TEXT[e.state] ?? e.state.replace(/_/g, ' ');
  return text.charAt(0).toUpperCase() + text.slice(1);
}

/** Condiciones del tiempo de HA en español. */
export const WEATHER_TEXT: Record<string, string> = {
  'clear-night': 'Despejado',
  cloudy: 'Nublado',
  exceptional: 'Excepcional',
  fog: 'Niebla',
  hail: 'Granizo',
  lightning: 'Tormenta',
  'lightning-rainy': 'Tormenta con lluvia',
  partlycloudy: 'Parcialmente nublado',
  pouring: 'Lluvia fuerte',
  rainy: 'Lluvia',
  snowy: 'Nieve',
  'snowy-rainy': 'Aguanieve',
  sunny: 'Soleado',
  windy: 'Viento',
  'windy-variant': 'Viento y nubes',
};

export function weatherTemp(e: HassEntity | undefined): string {
  const t = e?.attributes.temperature;
  const unit = (e?.attributes.temperature_unit as string | undefined) ?? '°C';
  return typeof t === 'number' ? `${fmtNumber(t)} ${unit}` : '';
}

/** Posición de una persiana de 0 (cerrada) a 100 (abierta). */
export function positionPct(e?: HassEntity): number {
  if (!e || isUnavailable(e)) return 0;
  const p = e.attributes.current_position;
  if (typeof p === 'number') return p;
  return e.state === 'closed' ? 0 : 100;
}

/** Brillo de 0 a 100 (0 si está apagada). */
export function brightnessPct(e?: HassEntity): number {
  if (!e || e.state !== 'on') return 0;
  const b = e.attributes.brightness;
  if (typeof b !== 'number') return 100;
  return Math.max(1, Math.round((b / 255) * 100));
}

export function stateText(cfg: EntityConfig, e: HassEntity | undefined, pending: boolean): string {
  if (!e || isUnavailable(e)) return 'Sin respuesta';
  if (pending) return 'Actualizando…';
  if (cfg.kind === 'sensor') return sensorValue(e);
  if (cfg.kind === 'lock') return LOCK_TEXT[e.state] ?? e.state;
  if (cfg.kind === 'alarm') return ALARM_TEXT[e.state] ?? e.state;
  if (cfg.kind === 'camera') return e.state === 'recording' ? 'Grabando' : e.state === 'streaming' ? 'En directo' : 'Cámara';
  if (cfg.kind === 'action') {
    const d = domainOf(e.entity_id);
    return d === 'scene' ? 'Escena' : d === 'script' ? (e.state === 'on' ? 'Ejecutándose…' : 'Script') : 'Pulsar';
  }
  if (cfg.kind === 'climate') {
    const cur = e.attributes.current_temperature;
    const action = CLIMATE_ACTION[String(e.attributes.hvac_action)] ?? CLIMATE_MODE[e.state] ?? e.state;
    return typeof cur === 'number' ? `${fmtNumber(cur)} °C · ${action}` : action;
  }
  if (cfg.kind === 'weather') {
    const cond = WEATHER_TEXT[e.state] ?? e.state;
    const t = weatherTemp(e);
    return t ? `${t} · ${cond}` : cond;
  }
  if (cfg.kind === 'light') {
    return e.state === 'on' ? `${brightnessPct(e)}%` : 'Apagada';
  }
  if (cfg.kind === 'switch') {
    if (e.state === 'playing') return 'Reproduciendo';
    if (e.state === 'paused') return 'En pausa';
    return isOn(cfg, e) ? 'Encendido' : 'Apagado';
  }
  if (cfg.kind === 'blind' && e.state === 'open') {
    const p = positionPct(e);
    return p >= 100 ? 'Abierta' : `${p}%`;
  }
  switch (e.state) {
    case 'open':
    case 'on':
      return 'Abierta';
    case 'closed':
    case 'off':
      return 'Cerrada';
    case 'opening':
      return 'Abriendo…';
    case 'closing':
      return 'Cerrando…';
    default:
      return e.state;
  }
}

function saturation([r, g, b]: RGB): number {
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  return max === 0 ? 0 : (max - min) / max;
}

/** Color "de la entidad": el de la bombilla, o el de HA si es casi blanco. */
export function tintColor(cfg: Pick<EntityConfig, 'kind' | 'color' | 'entityId'>, e?: HassEntity): RGB {
  if (cfg.color) return cfg.color;
  if (cfg.kind === 'garage' || cfg.kind === 'blind' || cfg.kind === 'sensor') return HA_PURPLE;
  if (cfg.kind === 'lock' || cfg.kind === 'alarm') return HA_RED;
  if (cfg.kind === 'climate') return e?.attributes.hvac_action === 'cooling' || e?.state === 'cool' ? HA_LIGHT_BLUE : HA_ORANGE;
  if (cfg.kind === 'weather') return HA_LIGHT_BLUE;
  if (cfg.kind === 'switch') return domainOf(cfg.entityId) === 'media_player' ? HA_LIGHT_BLUE : HA_AMBER;
  const rgb = e?.attributes.rgb_color;
  if (Array.isArray(rgb) && rgb.length === 3 && saturation(rgb as RGB) >= 0.18) {
    return rgb as RGB;
  }
  return HA_AMBER;
}

export const rgba = (c: RGB, a = 1) => `rgba(${c[0]}, ${c[1]}, ${c[2]}, ${a})`;

export function hexToRgb(hex: string): RGB | null {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex.trim());
  if (!m) return null;
  const n = parseInt(m[1], 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

const mixWhite = (c: RGB, t: number): RGB =>
  c.map((v) => Math.round(v + (255 - v) * t)) as RGB;

/** Color del relleno del slider de luz en la vista de detalle. */
export function lightFillColor(e?: HassEntity): string {
  const rgb = e?.attributes.rgb_color;
  if (Array.isArray(rgb) && rgb.length === 3 && saturation(rgb as RGB) >= 0.18) {
    return rgba(mixWhite(rgb as RGB, 0.2));
  }
  return 'rgb(255, 230, 160)';
}

/** Icono sobre el relleno: blanco si el relleno tiene color, gris si es casi blanco (como Casa). */
export function lightIconColor(e?: HassEntity): string {
  const rgb = e?.attributes.rgb_color;
  const colored = Array.isArray(rgb) && rgb.length === 3 && saturation(rgb as RGB) >= 0.18;
  return colored ? '#ffffff' : '#8e8e93';
}

/**
 * Aspecto de la tarjeta, como en Casa:
 * - Encendida: tarjeta blanca opaca; solo el círculo lleva un halo sutil del color.
 * - Apagada: tarjeta de material translúcido y todo monocromo.
 */
export interface TileLook {
  on: boolean;
  tileBg: string;
  circleBg: string;
  circleHalo: string;
  iconColor: string;
}

export function tileLook(cfg: EntityConfig, e?: HassEntity, special?: string | null): TileLook {
  const on = isOn(cfg, e);
  // Color aunque esté apagada: por tu regla de código (special) o por la opción del modo editar.
  const specialRgb = special ? hexToRgb(special) : null;
  // Como en Casa: apagada, el círculo sigue gris y solo el icono lleva el color (sin relleno).
  if (!on && !isUnavailable(e) && (specialRgb || cfg.alwaysColor)) {
    const c = specialRgb ?? tintColor(cfg, e);
    return {
      on,
      tileBg: 'var(--material)',
      circleBg: 'var(--off-circle)',
      circleHalo: '0 0 0 0 rgba(0, 0, 0, 0)',
      iconColor: rgba(c),
    };
  }
  if (on && specialRgb) {
    return {
      on,
      tileBg: 'var(--card-on)',
      circleBg: rgba(specialRgb),
      circleHalo: `0 0 14px 0 ${rgba(specialRgb, 0.45)}`,
      iconColor: '#ffffff',
    };
  }
  if (!on) {
    return {
      on,
      tileBg: 'var(--material)',
      circleBg: 'var(--off-circle)',
      circleHalo: '0 0 0 0 rgba(0, 0, 0, 0)',
      iconColor: 'var(--off-icon)',
    };
  }
  // Encendida (como Casa): círculo del color de la entidad con el icono en blanco.
  const c = tintColor(cfg, e);
  return {
    on,
    tileBg: 'var(--card-on)',
    circleBg: rgba(c),
    circleHalo: `0 0 14px 0 ${rgba(c, 0.45)}`,
    iconColor: '#ffffff',
  };
}

/** Kelvin -> RGB aproximado (algoritmo de Tanner Helland). */
export function kelvinToRgb(kelvin: number): RGB {
  const t = kelvin / 100;
  let r: number;
  let g: number;
  let b: number;
  if (t <= 66) {
    r = 255;
    g = 99.4708025861 * Math.log(t) - 161.1195681661;
    b = t <= 19 ? 0 : 138.5177312231 * Math.log(t - 10) - 305.0447927307;
  } else {
    r = 329.698727446 * Math.pow(t - 60, -0.1332047592);
    g = 288.1221695283 * Math.pow(t - 60, -0.0755148492);
    b = 255;
  }
  const c = (v: number) => Math.max(0, Math.min(255, Math.round(v)));
  return [c(r), c(g), c(b)];
}

const rtf = new Intl.RelativeTimeFormat('es', { numeric: 'auto' });

/** "Hace un momento", "Hace 5 minutos", "Hace 2 horas"… */
export function timeAgo(iso: string, now: number): string {
  const seconds = (now - Date.parse(iso)) / 1000;
  if (!Number.isFinite(seconds)) return '';
  if (seconds < 45) return 'Hace un momento';
  const minutes = Math.round(seconds / 60);
  let text: string;
  if (minutes < 60) text = rtf.format(-minutes, 'minute');
  else if (minutes < 60 * 24) text = rtf.format(-Math.round(minutes / 60), 'hour');
  else text = rtf.format(-Math.round(minutes / 1440), 'day');
  return text.charAt(0).toUpperCase() + text.slice(1);
}
