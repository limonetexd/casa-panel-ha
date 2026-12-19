// Iconos: los de HA vienen como texto ("mdi:lamp"). Aquí los convertimos en dibujo.
// El paquete con TODOS los iconos es grande, así que solo se descarga si hace falta
// (la primera vez que aparece un icono que no está en la lista básica de abajo).
import {
  mdiAlarmLight,
  mdiApple,
  mdiBlindsHorizontal,
  mdiBlindsHorizontalClosed,
  mdiDoorClosed,
  mdiDoorOpen,
  mdiFan,
  mdiGarage,
  mdiGarageOpen,
  mdiGate,
  mdiGateOpen,
  mdiHomeOutline,
  mdiLightbulb,
  mdiLightbulbOutline,
  mdiPowerPlug,
  mdiPowerPlugOff,
  mdiSpeaker,
  mdiTelevision,
  mdiToggleSwitch,
  mdiToggleSwitchOff,
  mdiWindowShutter,
  mdiWindowShutterOpen,
  mdiBattery,
  mdiCctv,
  mdiEye,
  mdiFlash,
  mdiGauge,
  mdiMotionSensor,
  mdiThermometer,
  mdiWaterPercent,
  mdiWeatherCloudy,
  mdiWeatherFog,
  mdiWeatherHail,
  mdiWeatherLightning,
  mdiWeatherLightningRainy,
  mdiWeatherNight,
  mdiWeatherPartlyCloudy,
  mdiWeatherPouring,
  mdiWeatherRainy,
  mdiWeatherSnowy,
  mdiWeatherSnowyRainy,
  mdiWeatherSunny,
  mdiWeatherWindy,
  mdiWeatherWindyVariant,
  mdiWindowClosed,
  mdiWindowOpen,
  mdiAccount,
  mdiGestureTapButton,
  mdiLock,
  mdiLockOpenVariant,
  mdiPalette,
  mdiRobotVacuum,
  mdiScriptTextPlay,
  mdiShieldHome,
  mdiShieldOffOutline,
  mdiThermostat,
} from '@mdi/js';

/** Icono para cada condición del tiempo de HA. */
const WEATHER_ICONS: Record<string, string> = {
  'clear-night': mdiWeatherNight,
  cloudy: mdiWeatherCloudy,
  fog: mdiWeatherFog,
  hail: mdiWeatherHail,
  lightning: mdiWeatherLightning,
  'lightning-rainy': mdiWeatherLightningRainy,
  partlycloudy: mdiWeatherPartlyCloudy,
  pouring: mdiWeatherPouring,
  rainy: mdiWeatherRainy,
  snowy: mdiWeatherSnowy,
  'snowy-rainy': mdiWeatherSnowyRainy,
  sunny: mdiWeatherSunny,
  windy: mdiWeatherWindy,
  'windy-variant': mdiWeatherWindyVariant,
};

export const weatherIcon = (condition: string) => WEATHER_ICONS[condition] ?? mdiWeatherPartlyCloudy;
import type { HassEntity } from 'home-assistant-js-websocket';
import { useEffect, useReducer } from 'react';

let all: Record<string, string> | null = null;
let loading: Promise<void> | null = null;
const waiters = new Set<() => void>();

function loadAll() {
  if (!loading) {
    loading = import('@mdi/js').then((m) => {
      all = m as unknown as Record<string, string>;
      waiters.forEach((w) => w());
    });
  }
}

/** "mdi:garage-open" -> "mdiGarageOpen" */
function keyFor(name: string) {
  const bare = name.replace(/^mdi:/, '');
  return 'mdi' + bare.replace(/(^|-)(\w)/g, (_, __, c: string) => c.toUpperCase());
}

/** Devuelve el dibujo de un icono "mdi:..." (null mientras carga o si no existe). */
export function useMdiPath(name: string | null | undefined): string | null {
  const [, force] = useReducer((x: number) => x + 1, 0);
  useEffect(() => {
    if (!name || all) return;
    waiters.add(force);
    loadAll();
    return () => {
      waiters.delete(force);
    };
  }, [name]);
  if (!name || !all) return null;
  return all[keyFor(name)] ?? null;
}

/** El icono de una tarjeta: el tuyo o el de HA si existe; si no, el de por defecto. */
export function useTileIcon(icon: string | null, e: HassEntity | undefined, entityId: string, on: boolean) {
  return useMdiPath(icon) ?? defaultIcon(e, entityId, on);
}

/** Icono por defecto según el tipo de entidad y su estado (como hace HA). */
export function defaultIcon(e: HassEntity | undefined, entityId: string, on: boolean): string {
  const domain = entityId.split('.')[0];
  const dc = e?.attributes.device_class as string | undefined;
  switch (domain) {
    case 'light':
      return on ? mdiLightbulb : mdiLightbulbOutline;
    case 'cover':
      if (dc === 'garage') return on ? mdiGarageOpen : mdiGarage;
      if (dc === 'gate') return on ? mdiGateOpen : mdiGate;
      if (dc === 'door') return on ? mdiDoorOpen : mdiDoorClosed;
      if (dc === 'blind') return on ? mdiBlindsHorizontal : mdiBlindsHorizontalClosed;
      return on ? mdiWindowShutterOpen : mdiWindowShutter;
    case 'media_player':
      if (dc === 'speaker') return mdiSpeaker;
      if (dc === 'receiver') return mdiApple;
      return mdiTelevision;
    case 'fan':
      return mdiFan;
    case 'switch':
      return dc === 'outlet' ? (on ? mdiPowerPlug : mdiPowerPlugOff) : on ? mdiToggleSwitch : mdiToggleSwitchOff;
    case 'input_boolean':
      return on ? mdiToggleSwitch : mdiToggleSwitchOff;
    case 'alarm_control_panel':
      return e?.state === 'disarmed' ? mdiShieldOffOutline : e?.state === 'triggered' ? mdiAlarmLight : mdiShieldHome;
    case 'lock':
      return on ? mdiLockOpenVariant : mdiLock;
    case 'camera':
      return mdiCctv;
    case 'climate':
      return mdiThermostat;
    case 'scene':
      return mdiPalette;
    case 'script':
      return mdiScriptTextPlay;
    case 'button':
    case 'input_button':
      return mdiGestureTapButton;
    case 'vacuum':
      return mdiRobotVacuum;
    case 'person':
    case 'device_tracker':
      return mdiAccount;
    case 'weather':
      return weatherIcon(e?.state ?? '');
    case 'binary_sensor':
      if (dc === 'door' || dc === 'garage_door') return on ? mdiDoorOpen : mdiDoorClosed;
      if (dc === 'window') return on ? mdiWindowOpen : mdiWindowClosed;
      if (dc === 'motion' || dc === 'occupancy' || dc === 'presence') return on ? mdiMotionSensor : mdiEye;
      return on ? mdiToggleSwitch : mdiToggleSwitchOff;
    case 'sensor':
      if (dc === 'temperature') return mdiThermometer;
      if (dc === 'humidity') return mdiWaterPercent;
      if (dc === 'power' || dc === 'energy' || dc === 'current' || dc === 'voltage') return mdiFlash;
      if (dc === 'battery') return mdiBattery;
      return mdiGauge;
    default:
      return mdiHomeOutline;
  }
}
