// Contenido de las tarjetas que al abrirse muestran un panel:
// - el tiempo ("Ahora" y "Previsión"),
// - un aparato con varios sensores (p. ej. la impresora y sus tintas),
// - la alarma (botones de modo),
// - el termostato (temperatura objetivo y modo).
import { mdiHomeOutline, mdiShieldOffOutline, mdiWalk, mdiWeatherNight } from '@mdi/js';
import type { HassEntity } from 'home-assistant-js-websocket';
import { AnimatePresence, motion } from 'motion/react';
import { useState } from 'react';
import { friendlyName, type EntityConfig } from '../dashboard/model';
import { setAlarm, setClimateMode, setClimateTemp, type AlarmMode } from '../ha/actions';
import { CLIMATE_MODE, sensorValue, WEATHER_TEXT, weatherTemp } from '../ha/format';
import { useForecast } from '../ha/forecast';
import { useTileIcon, weatherIcon } from '../ha/icons';
import { useEntities } from '../ha/store';
import { CameraLive } from './CameraTile';
import { Icon } from './Icon';

/** Tamaño de la tarjeta abierta según lo que tiene que enseñar. */
export function infoCardSize(cfg: EntityConfig, vw: number, vh = window.innerHeight) {
  if (cfg.kind === 'camera') {
    // 16:9 tan grande como quepa (dejando sitio al título de arriba).
    // Deja sitio arriba (título) y abajo (botón de accesorio). Si el navegador aún no ha
    // medido bien la ventana (alto muy pequeño), no se limita por alto.
    const room = vh >= 400 ? ((vh - 280) * 16) / 9 : Infinity;
    const w = Math.round(Math.max(240, Math.min(760, vw - 32, room)));
    return { w, h: Math.round((w * 9) / 16) };
  }
  const w = Math.min(360, vw - 32);
  if (cfg.kind === 'weather') return { w, h: 360 };
  if (cfg.kind === 'alarm') return { w, h: 312 };
  if (cfg.kind === 'climate') return { w, h: 300 };
  if (cfg.related.length <= 1) return { w, h: 180 };
  return { w, h: Math.min(470, 76 + cfg.related.length * 50) };
}

export function InfoContent({ cfg, entity }: { cfg: EntityConfig; entity?: HassEntity }) {
  if (cfg.kind === 'weather') return <WeatherInfo entityId={cfg.entityId} entity={entity} />;
  if (cfg.kind === 'alarm') return <AlarmPanel entityId={cfg.entityId} entity={entity} />;
  if (cfg.kind === 'climate') return <ClimatePanel entityId={cfg.entityId} entity={entity} />;
  if (cfg.kind === 'camera') return <CameraLive cfg={cfg} entity={entity} />;
  if (cfg.related.length <= 1) {
    return (
      <div className="info info--single">
        <span className="info__big">{sensorValue(entity)}</span>
      </div>
    );
  }
  return <SensorList cfg={cfg} />;
}

// ── Sensores de un aparato ───────────────────────────────────────
function SensorList({ cfg }: { cfg: EntityConfig }) {
  const entities = useEntities();
  return (
    <ul className="info info--list">
      {cfg.related.map((id) => (
        <SensorRow key={id} id={id} entity={entities[id]} prefix={cfg.name} />
      ))}
    </ul>
  );
}

function SensorRow({ id, entity, prefix }: { id: string; entity?: HassEntity; prefix: string }) {
  const icon = useTileIcon((entity?.attributes.icon as string | undefined) ?? null, entity, id, false);
  // "Impresora Tinta negra" -> "Tinta negra"
  let name = friendlyName(entity, id);
  if (name.toLowerCase().startsWith(prefix.toLowerCase() + ' ')) name = name.slice(prefix.length + 1);
  name = name.charAt(0).toUpperCase() + name.slice(1);
  const n = Number(entity?.state);
  const pct = entity?.attributes.unit_of_measurement === '%' && Number.isFinite(n) ? Math.max(0, Math.min(100, n)) : null;

  return (
    <li className="info__row">
      <span className="info__row-icon">
        <Icon path={icon} size={20} />
      </span>
      <span className="info__row-main">
        <span className="info__row-top">
          <span className="info__row-name">{name}</span>
          <span className="info__row-value">{sensorValue(entity)}</span>
        </span>
        {pct !== null && (
          <span className="info__bar">
            <span className={`info__bar-fill${pct <= 15 ? ' is-low' : ''}`} style={{ width: `${pct}%` }} />
          </span>
        )}
      </span>
    </li>
  );
}

// ── Tiempo ───────────────────────────────────────────────────────
const dayName = new Intl.DateTimeFormat('es', { weekday: 'short' });
const hourName = new Intl.DateTimeFormat('es', { hour: '2-digit' });

/** Lluvia de HOY: la de la previsión diaria (si la integración la da). */
export function todayRain(daily: { precipitation_probability?: number }[]): number | null {
  const p = daily[0]?.precipitation_probability;
  return typeof p === 'number' ? Math.round(p) : null;
}

function WeatherInfo({ entityId, entity }: { entityId: string; entity?: HassEntity }) {
  const [view, setView] = useState<'now' | 'forecast'>('now');
  const daily = useForecast(entityId, 'daily');
  const hourly = useForecast(entityId, 'hourly');

  return (
    <div className="info info--weather">
      {/* Cambiar de vista: "Ahora" (para mirar antes de salir) o "Previsión". */}
      <div className="info__tabs" role="tablist">
        {/* Una sola píldora que se desliza de una pestaña a la otra (antes daba saltos). */}
        <motion.span
          className="info__tab-pill"
          initial={false}
          animate={{ x: view === 'now' ? '0%' : '100%' }}
          transition={{ type: 'spring', visualDuration: 0.3, bounce: 0.15 }}
        />
        {(['now', 'forecast'] as const).map((v) => (
          <button
            key={v}
            type="button"
            role="tab"
            aria-selected={view === v}
            className={view === v ? 'is-active' : ''}
            onClick={() => setView(v)}
          >
            <span className="info__tab-label">{v === 'now' ? 'Ahora' : 'Previsión'}</span>
          </button>
        ))}
      </div>
      <AnimatePresence mode="wait" initial={false}>
        <motion.div
          key={view}
          className="info__view"
          initial={{ opacity: 0, scale: 0.98 }}
          animate={{ opacity: 1, scale: 1 }}
          exit={{ opacity: 0, scale: 0.98 }}
          transition={{ duration: 0.18 }}
        >
          {view === 'now' ? <WeatherNow entity={entity} daily={daily} hourly={hourly} /> : <WeatherForecast daily={daily} />}
        </motion.div>
      </AnimatePresence>
    </div>
  );
}

function WeatherNow({
  entity,
  daily,
  hourly,
}: {
  entity?: HassEntity;
  daily: ReturnType<typeof useForecast>;
  hourly: ReturnType<typeof useForecast>;
}) {
  const a = entity?.attributes ?? {};
  const rain = todayRain(daily);
  const today = daily[0];
  const details: [string, string][] = [];
  if (rain !== null) details.push(['Lluvia hoy', `${rain} %`]);
  if (typeof a.humidity === 'number') details.push(['Humedad', `${Math.round(a.humidity)} %`]);
  if (typeof a.wind_speed === 'number') details.push(['Viento', `${Math.round(a.wind_speed)} ${a.wind_speed_unit ?? 'km/h'}`]);

  return (
    <>
      <div className="info__weather-now">
        <span className="info__big">{weatherTemp(entity)}</span>
        <span className="info__sub">
          {WEATHER_TEXT[entity?.state ?? ''] ?? entity?.state}
          {today && typeof today.templow === 'number' && ` · ${Math.round(today.temperature)}° / ${Math.round(today.templow)}°`}
        </span>
      </div>
      {details.length > 0 && (
        <div className="info__details">
          {details.map(([k, v]) => (
            <span key={k} className="info__detail">
              <span className="info__detail-k">{k}</span>
              <span className="info__detail-v">{v}</span>
            </span>
          ))}
        </div>
      )}
      {/* Próximas horas: lo útil por la noche o antes de salir. */}
      {hourly.length > 0 && (
        <div className="info__hours">
          {hourly.slice(0, 8).map((h) => (
            <span key={h.datetime} className="info__day">
              <span className="info__day-name">{hourName.format(new Date(h.datetime))}h</span>
              <Icon path={weatherIcon(h.condition)} size={20} />
              <span className="info__day-temp">{Math.round(h.temperature)}°</span>
              {typeof h.precipitation_probability === 'number' && h.precipitation_probability >= 20 && (
                <span className="info__rain">{Math.round(h.precipitation_probability)}%</span>
              )}
            </span>
          ))}
        </div>
      )}
    </>
  );
}

function WeatherForecast({ daily }: { daily: ReturnType<typeof useForecast> }) {
  if (daily.length === 0) return <p className="info__empty">Tu integración del tiempo no da previsión.</p>;
  const days = daily.slice(0, 7);
  // Escala común de la semana para las barras (como en la app Tiempo de iOS).
  const lows = days.map((d) => d.templow ?? d.temperature);
  const min = Math.min(...lows);
  const max = Math.max(...days.map((d) => d.temperature));
  const span = Math.max(1, max - min);
  return (
    <ul className="info__days">
      {days.map((d, i) => {
        const low = d.templow ?? d.temperature;
        return (
          <li key={d.datetime} className="info__day-row">
            <span className="info__day-row-name">{i === 0 ? 'Hoy' : dayName.format(new Date(d.datetime)).replace('.', '')}</span>
            <Icon path={weatherIcon(d.condition)} size={22} />
            <span className="info__rain info__rain--fixed">
              {typeof d.precipitation_probability === 'number' && d.precipitation_probability >= 10
                ? `${Math.round(d.precipitation_probability)}%`
                : ''}
            </span>
            <span className="info__day-low">{Math.round(low)}°</span>
            <span className="info__range">
              <span
                className="info__range-fill"
                style={{ left: `${((low - min) / span) * 100}%`, right: `${((max - d.temperature) / span) * 100}%` }}
              />
            </span>
            <span className="info__day-temp">{Math.round(d.temperature)}°</span>
          </li>
        );
      })}
    </ul>
  );
}

// ── Alarma ───────────────────────────────────────────────────────
const ALARM_FEATURES: { mode: AlarmMode; state: string; label: string; bit: number; icon: string }[] = [
  { mode: 'disarm', state: 'disarmed', label: 'Desconectada', bit: 0, icon: mdiShieldOffOutline },
  { mode: 'arm_home', state: 'armed_home', label: 'En casa', bit: 1, icon: mdiHomeOutline },
  { mode: 'arm_away', state: 'armed_away', label: 'Fuera de casa', bit: 2, icon: mdiWalk },
  { mode: 'arm_night', state: 'armed_night', label: 'Noche', bit: 4, icon: mdiWeatherNight },
];

/**
 * Alarma, como en Casa: una lista de modos (el activo en blanco). Si tu alarma pide
 * código, al elegir un modo aparece un teclado; y siempre puedes mandar "Sin código".
 */
function AlarmPanel({ entityId, entity }: { entityId: string; entity?: HassEntity }) {
  const [asking, setAsking] = useState<AlarmMode | null>(null);
  const [code, setCode] = useState('');
  const a = entity?.attributes ?? {};
  const features = Number(a.supported_features ?? 7);
  const hasCode = Boolean(a.code_format);
  // HA: desactivar con código siempre que haya código; activar solo si "code_arm_required".
  const needsCode = (mode: AlarmMode) => hasCode && (mode === 'disarm' || a.code_arm_required !== false);
  const modes = ALARM_FEATURES.filter((m) => m.bit === 0 || features & m.bit);

  const choose = (mode: AlarmMode) => {
    if (needsCode(mode)) {
      setCode('');
      setAsking(mode);
    } else setAlarm(entityId, mode);
  };
  const send = (withCode: boolean) => {
    if (asking) setAlarm(entityId, asking, withCode ? code : undefined);
    setAsking(null);
    setCode('');
  };

  return (
    <div className="info info--alarm">
      <AnimatePresence mode="wait" initial={false}>
        {asking ? (
          <motion.div
            key="keypad"
            className="alarm__keypad"
            initial={{ opacity: 0, scale: 0.97 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0, scale: 0.97 }}
            transition={{ duration: 0.18 }}
          >
            <div className="alarm__dots" aria-label={`${code.length} cifras`}>
              {code.length === 0 ? <span className="alarm__hint">Código</span> : '•'.repeat(code.length)}
            </div>
            <div className="alarm__keys">
              {['1', '2', '3', '4', '5', '6', '7', '8', '9', '⌫', '0', '✓'].map((k) => (
                <button
                  key={k}
                  type="button"
                  className={`alarm__key${k === '✓' ? ' alarm__key--ok' : ''}`}
                  disabled={k === '✓' && code.length === 0}
                  onClick={() => {
                    if (k === '⌫') setCode((c) => c.slice(0, -1));
                    else if (k === '✓') send(true);
                    else setCode((c) => (c + k).slice(0, 12));
                  }}
                >
                  {k}
                </button>
              ))}
            </div>
            <div className="alarm__actions">
              <button type="button" onClick={() => setAsking(null)}>
                Cancelar
              </button>
              <button type="button" onClick={() => send(false)}>
                Sin código
              </button>
            </div>
          </motion.div>
        ) : (
          <motion.ul
            key="modes"
            className="alarm__modes"
            initial={{ opacity: 0, scale: 0.97 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0, scale: 0.97 }}
            transition={{ duration: 0.18 }}
          >
            {modes.map((m) => {
              const active = entity?.state === m.state;
              return (
                <li key={m.mode}>
                  <button type="button" className={`alarm__mode${active ? ' is-active' : ''}`} onClick={() => choose(m.mode)}>
                    <Icon path={m.icon} size={22} />
                    <span>{m.label}</span>
                    {active && <span className="alarm__check">✓</span>}
                  </button>
                </li>
              );
            })}
          </motion.ul>
        )}
      </AnimatePresence>
    </div>
  );
}

// ── Termostato ───────────────────────────────────────────────────
function ClimatePanel({ entityId, entity }: { entityId: string; entity?: HassEntity }) {
  const a = entity?.attributes ?? {};
  const step = typeof a.target_temp_step === 'number' ? a.target_temp_step : 0.5;
  const target = typeof a.temperature === 'number' ? a.temperature : null;
  const modes: string[] = Array.isArray(a.hvac_modes) ? a.hvac_modes : [];
  const change = (delta: number) => {
    if (target === null) return;
    const min = typeof a.min_temp === 'number' ? a.min_temp : 5;
    const max = typeof a.max_temp === 'number' ? a.max_temp : 35;
    setClimateTemp(entityId, Math.min(max, Math.max(min, Math.round((target + delta) / step) * step)));
  };

  return (
    <div className="info info--controls">
      <div className="info__climate">
        <button type="button" className="info__round" onClick={() => change(-step)} aria-label="Bajar">
          −
        </button>
        <span className="info__climate-target">
          <span className="info__big">{target === null ? '—' : `${target.toLocaleString('es')}°`}</span>
          {typeof a.current_temperature === 'number' && (
            <span className="info__sub">Ahora {a.current_temperature.toLocaleString('es')} °C</span>
          )}
        </span>
        <button type="button" className="info__round" onClick={() => change(step)} aria-label="Subir">
          +
        </button>
      </div>
      {modes.length > 0 && (
        <div className="info__modes">
          {modes.map((m) => (
            <button
              key={m}
              type="button"
              className={`info__mode${entity?.state === m ? ' is-active' : ''}`}
              onClick={() => setClimateMode(entityId, m)}
            >
              {CLIMATE_MODE[m] ?? m}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
