// ─────────────────────────────────────────────────────────────
//  REGLAS DE COLOR (por código, sin pantalla de ajustes).
//
//  Cada regla dice: "para ESTA entidad, el círculo de la tarjeta es de ESTE color".
//  La función recibe la entidad (su estado y atributos) y todas las demás, y
//  devuelve un color "#rrggbb" o null (= sin color especial).
//  Con color, la tarjeta se colorea aunque esté apagada.
//
//  Ejemplo: batería del móvil en rojo, naranja o verde según cuánto le quede.
//  Para usarlo con tu móvil, cambia el entity_id por el tuyo.
// ─────────────────────────────────────────────────────────────
import type { HassEntities, HassEntity } from 'home-assistant-js-websocket';

export interface ColorRule {
  /** entity_id exacto, o un patrón con * (p. ej. "sensor.*_bateria"). */
  entity: string;
  color: (entity: HassEntity, all: HassEntities) => string | null;
}

export const COLOR_RULES: ColorRule[] = [
  {
    entity: 'sensor.bateria_movil',
    color: (e) => {
      const pct = Number(e.state);
      if (!Number.isFinite(pct)) return null;
      if (pct < 20) return '#f44336'; // rojo
      if (pct < 50) return '#ff9800'; // naranja
      return '#4caf50'; // verde
    },
  },
  // Otro ejemplo (descomenta y cambia el id): puerta en rojo si lleva abierta.
  // { entity: 'binary_sensor.puerta_entrada', color: (e) => (e.state === 'on' ? '#f44336' : null) },
];

// ─────────────────────────────────────────────────────────────
//  REGLAS DE COLOR PARA LAS BURBUJAS DE ARRIBA.
//  `summary` es el nombre de la burbuja tal como se ve ("Luces", "Móvil"…).
//  La función recibe todas las entidades y devuelve un color o null.
//  (Una burbuja tuya de UNA sola entidad usa además las reglas de arriba.)
// ─────────────────────────────────────────────────────────────
export interface SummaryColorRule {
  summary: string;
  color: (all: HassEntities) => string | null;
}

export const SUMMARY_COLOR_RULES: SummaryColorRule[] = [
  // Ejemplo: la burbuja "Seguridad" en rojo si la alarma está disparada.
  {
    summary: 'Seguridad',
    color: (all) =>
      Object.values(all).some((e) => e.entity_id.startsWith('alarm_control_panel.') && e.state === 'triggered')
        ? '#f44336'
        : null,
  },
];

/** El color que dan tus reglas para una burbuja, o null. */
export function summaryRuleColor(title: string, all: HassEntities): string | null {
  for (const rule of SUMMARY_COLOR_RULES) {
    if (rule.summary.toLowerCase() === title.toLowerCase()) {
      try {
        const c = rule.color(all);
        if (c) return c;
      } catch {
        // nada
      }
    }
  }
  return null;
}

const matches = (pattern: string, id: string) =>
  pattern.includes('*')
    ? new RegExp('^' + pattern.split('*').map((s) => s.replace(/[.+?^${}()|[\]\\]/g, '\\$&')).join('.*') + '$').test(id)
    : pattern === id;

/** El color que dan tus reglas para una entidad, o null. */
export function ruleColor(entity: HassEntity | undefined, all: HassEntities): string | null {
  if (!entity) return null;
  for (const rule of COLOR_RULES) {
    if (matches(rule.entity, entity.entity_id)) {
      try {
        const c = rule.color(entity, all);
        if (c) return c;
      } catch {
        // Una regla con un error no debe romper el panel.
      }
    }
  }
  return null;
}
