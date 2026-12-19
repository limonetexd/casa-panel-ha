// MODO DEMO: una casa de ejemplo que se comporta como Home Assistant.
// Se usa cuando no hay URL y token reales, o si eliges "Modo demo" en ajustes.
import type { HassEntities, HassEntity } from 'home-assistant-js-websocket';
import { kelvinToRgb, type RGB } from './format';
import type { AreaInfo, EntityMeta } from './store';

type Emit = (entities: HassEntities) => void;
export type DemoCall = (
  domain: string,
  service: string,
  data: Record<string, unknown>,
  entityId: string,
) => void;

function entity(id: string, state: string, attributes: Record<string, unknown>, minutesAgo: number): HassEntity {
  const when = new Date(Date.now() - minutesAgo * 60_000).toISOString();
  return {
    entity_id: id,
    state,
    attributes,
    last_changed: when,
    last_updated: when,
    context: { id: 'demo', user_id: null, parent_id: null },
  };
}

const lightAttrs = (name: string, on: boolean, brightness: number, kelvin: number, icon?: string) => ({
  friendly_name: name,
  icon,
  supported_color_modes: ['color_temp', 'hs'],
  min_color_temp_kelvin: 2000,
  max_color_temp_kelvin: 6500,
  color_mode: on ? 'color_temp' : null,
  brightness: on ? brightness : null,
  color_temp_kelvin: on ? kelvin : null,
  rgb_color: on ? kelvinToRgb(kelvin) : null,
});

interface LightMemory {
  brightness: number;
  mode: 'color_temp' | 'hs';
  kelvin: number;
  rgb: RGB;
}

const AREAS: AreaInfo[] = [
  { id: 'garaje', name: 'Garaje', icon: 'mdi:garage' },
  { id: 'habitacion', name: 'Mi habitación', icon: 'mdi:bed' },
  { id: 'cocina', name: 'Cocina', icon: 'mdi:stove' },
  { id: 'salon', name: 'Salón', icon: 'mdi:sofa-outline' },
  { id: 'despacho', name: 'Despacho', icon: 'mdi:desk' },
  // Sin nada dentro: el panel la quita sola.
  { id: 'trastero', name: 'Trastero', icon: 'mdi:archive-outline' },
];

/** Foto de ejemplo de la cámara (un dibujo, para no depender de ninguna imagen). */
const DEMO_PICTURE =
  'data:image/svg+xml;utf8,' +
  encodeURIComponent(
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 320 180"><defs><linearGradient id="g" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#7fa6d6"/><stop offset="1" stop-color="#d8b890"/></linearGradient></defs><rect width="320" height="180" fill="url(#g)"/><rect x="40" y="30" width="90" height="110" fill="#b9a58c"/><rect x="190" y="14" width="70" height="126" fill="#d9d2c4"/><rect y="140" width="320" height="40" fill="#6b6258"/><circle cx="160" cy="92" r="16" fill="#3b2f2a"/><rect x="138" y="106" width="44" height="60" rx="10" fill="#e9eef5"/></svg>`,
  );

const PRINTER = { area: 'despacho', hidden: false, device: 'dev_impresora', deviceName: 'Impresora' };

const META: Record<string, EntityMeta> = {
  'camera.portal': { area: null, hidden: false },
  'cover.garaje': { area: 'garaje', hidden: false },
  'cover.portal': { area: 'garaje', hidden: false },
  'light.lampara': { area: 'habitacion', hidden: false },
  'light.techo_habitacion': { area: 'habitacion', hidden: false },
  'cover.persiana_habitacion': { area: 'habitacion', hidden: false },
  'sensor.temperatura_habitacion': { area: 'habitacion', hidden: false },
  'media_player.tele_samsung': { area: 'cocina', hidden: false },
  'light.cocina': { area: 'cocina', hidden: false },
  'light.lampara_pie': { area: 'salon', hidden: false },
  'switch.ventilador': { area: 'salon', hidden: false },
  'media_player.apple_tv': { area: 'salon', hidden: false },
  'sensor.temperatura_salon': { area: 'salon', hidden: false },
  'alarm_control_panel.alarma': { area: null, hidden: false },
  'switch.enchufe_terraza': { area: null, hidden: false },
  'weather.casa': { area: null, hidden: false },
  'lock.puerta_principal': { area: 'salon', hidden: false },
  'climate.salon': { area: 'salon', hidden: false },
  'scene.peli': { area: 'salon', hidden: false },
  'sensor.bateria_movil': { area: null, hidden: false },
  'binary_sensor.puerta_entrada': { area: 'salon', hidden: false },
  'sensor.impresora': PRINTER,
  'sensor.impresora_tinta_negra': PRINTER,
  'sensor.impresora_tinta_cian': PRINTER,
  'sensor.impresora_tinta_magenta': PRINTER,
  'sensor.impresora_tinta_amarilla': PRINTER,
};

const ink = (name: string, value: number) => ({
  friendly_name: `Impresora ${name}`,
  unit_of_measurement: '%',
  icon: 'mdi:water',
  value,
});

export function createDemo(emit: Emit) {
  let entities: HassEntities = {
    'cover.garaje': entity('cover.garaje', 'closed', { friendly_name: 'Garaje', device_class: 'garage' }, 42),
    'cover.portal': entity('cover.portal', 'unavailable', { friendly_name: 'Portal', device_class: 'gate' }, 300),
    'light.lampara': entity('light.lampara', 'on', lightAttrs('Lámpara', true, 204, 2700, 'mdi:lamp'), 7),
    'light.techo_habitacion': entity(
      'light.techo_habitacion',
      'off',
      lightAttrs('Mi habitación Luz del techo', false, 255, 4000, 'mdi:ceiling-light'),
      95,
    ),
    'cover.persiana_habitacion': entity(
      'cover.persiana_habitacion',
      'open',
      { friendly_name: 'Persiana', device_class: 'shutter', current_position: 60, supported_features: 15 },
      20,
    ),
    'sensor.temperatura_habitacion': entity(
      'sensor.temperatura_habitacion',
      '21.4',
      { friendly_name: 'Temperatura', device_class: 'temperature', unit_of_measurement: '°C' },
      2,
    ),
    'media_player.tele_samsung': entity(
      'media_player.tele_samsung',
      'off',
      { friendly_name: 'Tele Samsung', device_class: 'tv' },
      180,
    ),
    'light.cocina': entity('light.cocina', 'off', lightAttrs('Cocina', false, 255, 4000, 'mdi:light-recessed'), 60),
    'light.lampara_pie': entity(
      'light.lampara_pie',
      'off',
      lightAttrs('Lámpara de pie', false, 128, 2700, 'mdi:floor-lamp'),
      3,
    ),
    'switch.ventilador': entity('switch.ventilador', 'off', { friendly_name: 'Ventilador', icon: 'mdi:fan' }, 12),
    'media_player.apple_tv': entity(
      'media_player.apple_tv',
      'playing',
      { friendly_name: 'Apple TV', device_class: 'receiver', icon: 'mdi:apple' },
      25,
    ),
    'sensor.temperatura_salon': entity(
      'sensor.temperatura_salon',
      '22.8',
      { friendly_name: 'Temperatura salón', device_class: 'temperature', unit_of_measurement: '°C' },
      4,
    ),
    'alarm_control_panel.alarma': entity(
      'alarm_control_panel.alarma',
      'disarmed',
      // Pide código para desconectar (como muchas alarmas); para activar, no.
      { friendly_name: 'Alarma', code_format: 'number', code_arm_required: false, supported_features: 7 },
      600,
    ),
    'camera.portal': entity(
      'camera.portal',
      'idle',
      { friendly_name: 'Portal', entity_picture: DEMO_PICTURE },
      1,
    ),
    'switch.enchufe_terraza': entity(
      'switch.enchufe_terraza',
      'off',
      { friendly_name: 'Enchufe terraza', icon: 'mdi:power-socket-eu' },
      800,
    ),
    'weather.casa': entity(
      'weather.casa',
      'partlycloudy',
      {
        friendly_name: 'Tiempo',
        temperature: 21.4,
        temperature_unit: '°C',
        humidity: 58,
        wind_speed: 12,
        wind_speed_unit: 'km/h',
        pressure: 1016,
        pressure_unit: 'hPa',
      },
      30,
    ),
    'lock.puerta_principal': entity('lock.puerta_principal', 'locked', { friendly_name: 'Puerta principal' }, 90),
    'climate.salon': entity(
      'climate.salon',
      'heat',
      {
        friendly_name: 'Termostato',
        current_temperature: 20.5,
        temperature: 21.5,
        target_temp_step: 0.5,
        min_temp: 7,
        max_temp: 30,
        hvac_modes: ['off', 'heat', 'cool', 'auto'],
        hvac_action: 'heating',
      },
      15,
    ),
    'scene.peli': entity('scene.peli', 'unknown', { friendly_name: 'Modo peli', icon: 'mdi:movie-open' }, 900),
    'sensor.bateria_movil': entity(
      'sensor.bateria_movil',
      '64',
      { friendly_name: 'Batería móvil', unit_of_measurement: '%', device_class: 'battery' },
      5,
    ),
    'binary_sensor.puerta_entrada': entity(
      'binary_sensor.puerta_entrada',
      'off',
      { friendly_name: 'Puerta de entrada', device_class: 'door' },
      55,
    ),
    'sensor.impresora': entity('sensor.impresora', 'idle', { friendly_name: 'Impresora', icon: 'mdi:printer' }, 140),
    ...Object.fromEntries(
      (
        [
          ['negra', 'Tinta negra', 64],
          ['cian', 'Tinta cian', 35],
          ['magenta', 'Tinta magenta', 80],
          ['amarilla', 'Tinta amarilla', 12],
        ] as const
      ).map(([id, name, value]) => {
        const { value: v, ...attrs } = ink(name, value);
        return [`sensor.impresora_tinta_${id}`, entity(`sensor.impresora_tinta_${id}`, String(v), attrs, 600)];
      }),
    ),
  };

  const memory: Record<string, LightMemory> = {};
  for (const id of Object.keys(entities)) {
    if (!id.startsWith('light.')) continue;
    const a = entities[id].attributes;
    const kelvin = (a.color_temp_kelvin as number | null) ?? 2700;
    memory[id] = { brightness: (a.brightness as number | null) ?? 200, mode: 'color_temp', kelvin, rgb: kelvinToRgb(kelvin) };
  }

  const coverTimers: Record<string, number> = {};

  function update(id: string, state: string, attrs: Record<string, unknown> = {}) {
    const prev = entities[id];
    const now = new Date().toISOString();
    entities = {
      ...entities,
      [id]: {
        ...prev,
        state,
        attributes: { ...prev.attributes, ...attrs },
        last_updated: now,
        last_changed: prev.state !== state ? now : prev.last_changed,
      },
    };
    emit(entities);
  }

  function lightOn(id: string, data: Record<string, unknown>) {
    const m = memory[id];
    if (typeof data.brightness_pct === 'number') m.brightness = Math.max(1, Math.round(data.brightness_pct * 2.55));
    if (typeof data.color_temp_kelvin === 'number') {
      m.mode = 'color_temp';
      m.kelvin = data.color_temp_kelvin;
      m.rgb = kelvinToRgb(m.kelvin);
    }
    if (Array.isArray(data.rgb_color)) {
      m.mode = 'hs';
      m.rgb = data.rgb_color as RGB;
    }
    update(id, 'on', {
      brightness: m.brightness,
      color_mode: m.mode,
      color_temp_kelvin: m.mode === 'color_temp' ? m.kelvin : null,
      rgb_color: m.rgb,
    });
  }

  function lightOff(id: string) {
    update(id, 'off', { brightness: null, color_mode: null, color_temp_kelvin: null, rgb_color: null });
  }

  /** Mueve una persiana/garaje hasta `target` (0-100) poco a poco. */
  function moveCover(id: string, target: number) {
    window.clearTimeout(coverTimers[id]);
    const hasPosition = typeof entities[id].attributes.current_position === 'number';
    // Sin posición: "abriéndose" cuenta como abierta (antes, cerrar mientras se abría no hacía nada).
    const st = entities[id].state;
    const from = hasPosition
      ? (entities[id].attributes.current_position as number)
      : st === 'open' || st === 'opening'
        ? 100
        : 0;
    if (from === target) return;
    const opening = target > from;
    const duration = hasPosition ? Math.abs(target - from) * 25 : 2500;
    update(id, opening ? 'opening' : 'closing');
    coverTimers[id] = window.setTimeout(() => {
      update(id, target > 0 ? 'open' : 'closed', hasPosition ? { current_position: target } : {});
    }, duration);
  }

  const call: DemoCall = (domain, service, data, id) => {
    const e = entities[id];
    if (!e || e.state === 'unavailable') return;
    // Pequeño retraso para imitar la red.
    window.setTimeout(() => {
      const state = entities[id].state;
      const isOn = state !== 'off' && state !== 'closed' && state !== 'standby';
      if (domain === 'light') {
        if (service === 'turn_on') lightOn(id, data);
        else if (service === 'turn_off') lightOff(id);
        else if (service === 'toggle') {
          if (isOn) lightOff(id);
          else lightOn(id, {});
        }
      } else if (domain === 'cover') {
        if (service === 'open_cover') moveCover(id, 100);
        else if (service === 'close_cover') moveCover(id, 0);
        else if (service === 'toggle') moveCover(id, isOn ? 0 : 100);
        else if (service === 'set_cover_position' && typeof data.position === 'number') moveCover(id, data.position);
      } else if (domain === 'lock') {
        update(id, service === 'unlock' ? 'unlocking' : 'locking');
        window.setTimeout(() => update(id, service === 'unlock' ? 'unlocked' : 'locked'), 900);
      } else if (domain === 'alarm_control_panel') {
        const states: Record<string, string> = {
          alarm_disarm: 'disarmed',
          alarm_arm_home: 'armed_home',
          alarm_arm_away: 'armed_away',
          alarm_arm_night: 'armed_night',
        };
        if (states[service]) update(id, states[service]);
      } else if (domain === 'climate') {
        if (service === 'set_temperature' && typeof data.temperature === 'number') update(id, state, { temperature: data.temperature });
        if (service === 'set_hvac_mode' && typeof data.hvac_mode === 'string') {
          const mode = data.hvac_mode;
          update(id, mode, { hvac_action: mode === 'off' ? 'idle' : mode === 'cool' ? 'cooling' : 'heating' });
        }
      } else if (domain === 'scene' || domain === 'script') {
        update(id, 'unknown', { last_triggered: new Date().toISOString() });
      } else if (domain === 'media_player') {
        if (service === 'turn_on' || (service === 'toggle' && !isOn)) update(id, 'on');
        else update(id, 'off');
      } else if (service === 'turn_on') {
        update(id, 'on');
      } else if (service === 'turn_off') {
        update(id, 'off');
      } else if (service === 'toggle') {
        update(id, isOn ? 'off' : 'on');
      }
    }, 120);
  };

  // Primer envío de datos, como hace Home Assistant al conectar.
  window.setTimeout(() => emit(entities), 250);
  /** Previsión inventada para los próximos 5 días. */
  const forecast = (type: 'daily' | 'hourly') => {
    if (type === 'hourly') {
      const start = new Date();
      start.setMinutes(0, 0, 0);
      return Array.from({ length: 24 }, (_, i) => {
        const hour = (start.getHours() + i + 1) % 24;
        const night = hour < 7 || hour > 20;
        const rain = hour >= 15 && hour <= 18;
        return {
          datetime: new Date(start.getTime() + (i + 1) * 3_600_000).toISOString(),
          condition: rain ? 'rainy' : night ? 'clear-night' : 'partlycloudy',
          temperature: Math.round(16 + 6 * Math.sin(((hour - 9) / 24) * Math.PI * 2)),
          precipitation_probability: rain ? 60 + (hour % 3) * 10 : 5,
        };
      });
    }
    const conditions = ['partlycloudy', 'sunny', 'cloudy', 'rainy', 'sunny', 'partlycloudy', 'lightning-rainy'];
    const rain = [35, 5, 20, 80, 0, 10, 70];
    // El primero es HOY (como en HA): así la tarjeta grande puede enseñar la lluvia de hoy.
    return conditions.map((condition, i) => ({
      datetime: new Date(Date.now() + i * 86_400_000).toISOString(),
      condition,
      temperature: 22 - i + (i % 2),
      templow: 13 - (i % 3),
      precipitation_probability: rain[i],
    }));
  };

  return { call, forecast, areas: AREAS, meta: META, homeName: 'Casa demo' };
}
