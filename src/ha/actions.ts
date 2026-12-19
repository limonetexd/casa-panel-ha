// Órdenes que mandamos a Home Assistant (encender, brillo, abrir garaje…).
import type { HassEntity } from 'home-assistant-js-websocket';
import type { EntityConfig } from '../dashboard/model';
import { domainOf, isOn } from './format';
import { callHA } from './store';

/** Lo que hace el círculo del icono: encender/apagar, abrir/cerrar o ejecutar. */
export function toggle(cfg: EntityConfig, e?: HassEntity) {
  const domain = domainOf(cfg.entityId);
  if (cfg.kind === 'garage' || cfg.kind === 'blind' || cfg.kind === 'lock') {
    setGarage(cfg, !isOn(cfg, e));
    return;
  }
  if (cfg.kind === 'action') {
    runAction(cfg.entityId);
    return;
  }
  if (domain === 'vacuum') {
    callHA('vacuum', isOn(cfg, e) ? 'return_to_base' : 'start', {}, cfg.entityId, { showPending: true });
    return;
  }
  callHA(domain, 'toggle', {}, cfg.entityId, { showPending: true });
}

/** Abrir/cerrar: garajes, persianas, cerraduras (abrir = desbloquear) o interruptores. */
export function setGarage(cfg: EntityConfig, open: boolean) {
  const domain = domainOf(cfg.entityId);
  if (domain === 'cover') {
    callHA('cover', open ? 'open_cover' : 'close_cover', {}, cfg.entityId, { showPending: true });
  } else if (domain === 'lock') {
    callHA('lock', open ? 'unlock' : 'lock', {}, cfg.entityId, { showPending: true });
  } else {
    // switch.*, input_boolean.*… -> encendido = abierto
    callHA(domain, open ? 'turn_on' : 'turn_off', {}, cfg.entityId, { showPending: true });
  }
}

/**
 * El botón de accesorio de una cámara (p. ej. el lock que abre el portal).
 * Cerradura: abre (desbloquea) o, si ya está abierta, cierra. Botones, scripts y escenas se
 * ejecutan; persianas y garajes se abren/cierran; lo demás se enciende/apaga.
 */
export function pressAccessory(entityId: string, e?: HassEntity) {
  const domain = domainOf(entityId);
  if (domain === 'lock') callHA('lock', e?.state === 'locked' ? 'unlock' : 'lock', {}, entityId, { showPending: true });
  else if (domain === 'cover')
    callHA('cover', e?.state === 'open' || e?.state === 'opening' ? 'close_cover' : 'open_cover', {}, entityId, {
      showPending: true,
    });
  else if (['button', 'input_button', 'script', 'scene'].includes(domain)) runAction(entityId);
  else callHA(domain, 'toggle', {}, entityId, { showPending: true });
}

/** Escenas, scripts y botones: se ejecutan con un toque. */
export function runAction(entityId: string) {
  const domain = domainOf(entityId);
  if (domain === 'button' || domain === 'input_button') callHA(domain, 'press', {}, entityId);
  else callHA(domain, 'turn_on', {}, entityId);
}

export type AlarmMode = 'disarm' | 'arm_home' | 'arm_away' | 'arm_night';

export function setAlarm(entityId: string, mode: AlarmMode, code?: string) {
  callHA('alarm_control_panel', `alarm_${mode}`, code ? { code } : {}, entityId, { showPending: true });
}

export function setClimateTemp(entityId: string, temperature: number) {
  callHA('climate', 'set_temperature', { temperature }, entityId);
}

export function setClimateMode(entityId: string, mode: string) {
  callHA('climate', 'set_hvac_mode', { hvac_mode: mode }, entityId, { showPending: true });
}

export function setBrightness(entityId: string, pct: number) {
  if (pct <= 0) callHA('light', 'turn_off', {}, entityId);
  else callHA('light', 'turn_on', { brightness_pct: Math.round(pct) }, entityId);
}

export function setPosition(entityId: string, pct: number) {
  callHA('cover', 'set_cover_position', { position: Math.round(pct) }, entityId);
}

export function setColorTemp(entityId: string, kelvin: number) {
  callHA('light', 'turn_on', { color_temp_kelvin: kelvin }, entityId);
}

export function setRgb(entityId: string, rgb: [number, number, number]) {
  callHA('light', 'turn_on', { rgb_color: rgb }, entityId);
}
