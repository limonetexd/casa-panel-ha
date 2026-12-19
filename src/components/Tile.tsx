// Tarjeta de una entidad en el panel.
// - Tocar el círculo del icono: enciende/apaga (solo el círculo se hunde).
// - Tocar el resto: abre el control (la tarjeta se transforma).
// - En modo editar: la tarjeta tiembla como en el iPhone y al tocarla se edita.
import type { HassEntity } from 'home-assistant-js-websocket';
import { motion } from 'motion/react';
import { useCallback, useLayoutEffect, useRef, type Ref, type RefObject } from 'react';
import { registerTile } from '../ui/tileRegistry';
import { ruleColor } from '../config/colorRules';
import { isInfo, type EntityConfig } from '../dashboard/model';
import { toggle } from '../ha/actions';
import { isUnavailable, stateText, tileLook, WEATHER_TEXT } from '../ha/format';
import { useForecast } from '../ha/forecast';
import { useTileIcon, weatherIcon } from '../ha/icons';
import { useEntities, useEntity, usePending } from '../ha/store';
import { CameraTile } from './CameraTile';
import { tileHeight, TILE_RADIUS } from '../ui/geometry';
import { Icon } from './Icon';
import { todayRain } from './InfoContent';

interface Props {
  cfg: EntityConfig;
  /** true mientras su control está abierto: el hueco se queda reservado. */
  hidden: boolean;
  editing: boolean;
  /** Animar reordenamientos (filtro, tamaño, orden). Apagado con un control abierto. */
  animateLayout: boolean;
  /** Para que cada tarjeta tiemble con un ritmo un poco distinto. */
  index: number;
  onOpen: (entityId: string) => void;
  onEdit: (entityId: string) => void;
  /** Lo usa la animación de salida (AnimatePresence "popLayout") para sacar la tarjeta al instante. */
  ref?: Ref<HTMLDivElement>;
}

/** El tiempo en grande se dibuja sin círculo: solo el icono, más limpio. */
export const isBigWeather = (cfg: EntityConfig) => cfg.kind === 'weather' && cfg.size !== '2x1';

/** Aspecto de la tarjeta, incluidas tus reglas de color (src/config/colorRules.ts). */
export function useLook(cfg: EntityConfig, entity?: HassEntity) {
  const all = useEntities();
  return tileLook(cfg, entity, ruleColor(entity, all));
}

/** Muelle de los reordenamientos. Sin animar: se colocan al instante (duración 0). */
const LAYOUT_SPRING = { type: 'spring', visualDuration: 0.38, bounce: 0.12 } as const;
const INSTANT = { duration: 0 } as const;

export function Tile({ cfg, hidden, editing, animateLayout, index, onOpen, onEdit, ref: outerRef }: Props) {
  // La tarjeta se apunta en el registro al aparecer (ver tileRegistry.ts).
  const elRef = useRef<HTMLDivElement | null>(null);
  const setRef = useCallback(
    (el: HTMLDivElement | null) => {
      elRef.current = el;
      if (typeof outerRef === 'function') outerRef(el);
      else if (outerRef) (outerRef as RefObject<HTMLDivElement | null>).current = el;
    },
    [outerRef],
  );
  useLayoutEffect(() => (elRef.current ? registerTile(cfg.entityId, elRef.current) : undefined), [cfg.entityId]);
  const entity = useEntity(cfg.entityId);
  const pending = usePending(cfg.entityId);
  const look = useLook(cfg, entity);
  const unavailable = isUnavailable(entity);
  const icon = useTileIcon(cfg.icon, entity, cfg.entityId, look.on);
  const tall = cfg.size !== '2x1';
  const wide = cfg.size === '4x4';
  const bigWeather = isBigWeather(cfg);
  const camera = cfg.kind === 'camera';

  const activate = () => (editing ? onEdit(cfg.entityId) : onOpen(cfg.entityId));

  return (
    <motion.div
      // Cambiar tamaño, orden o filtro se anima (las demás tarjetas se apartan).
      // Lo que llega solo (HA, sincronización, carga) se coloca al instante, sin animar:
      // esas animaciones a medias eran las que dejaban tarjetas desplazadas o "duplicadas".
      // (`layout` siempre activo; solo cambia la duración: apagarlo a mitad también las atascaba.)
      layout
      initial={animateLayout ? { opacity: 0, scale: 0.85 } : false}
      exit={animateLayout ? { opacity: 0, scale: 0.85 } : undefined}
      transition={{
        layout: animateLayout ? LAYOUT_SPRING : INSTANT,
        opacity: { duration: 0.2 },
        scale: { type: 'spring', visualDuration: 0.3, bounce: 0.15 },
        rotate: editing
          ? { duration: 0.26 + (index % 3) * 0.03, repeat: Infinity, ease: 'easeInOut' }
          : { duration: 0.15 },
      }}
      ref={setRef}
      // La animación de abrir/cerrar busca la tarjeta por este atributo (ver tileRegistry.ts).
      data-entity-id={cfg.entityId}
      className={`tile squircle ${look.on ? 'tile--on' : 'tile--off'}${tall ? ' tile--tall' : ''}${
        wide ? ' tile--wide' : ''
      }${bigWeather ? ' tile--weather' : ''}${camera ? ' tile--camera' : ''}${unavailable ? ' tile--unavailable' : ''}${
        // Oculta mientras su control está abierto (con clase: la librería de animación a
        // veces se comía el "visibility" del style y la tarjeta asomaba por detrás).
        hidden ? ' tile--hidden' : ''
      }`}
      role="button"
      tabIndex={0}
      aria-label={`${cfg.name}: ${editing ? 'editar' : camera ? 'ver en directo' : 'abrir control'}`}
      style={{
        height: tileHeight(cfg.size),
        borderRadius: TILE_RADIUS,
        background: look.tileBg,
      }}
      animate={editing ? { opacity: 1, scale: 1, rotate: [-0.7, 0.7, -0.7] } : { opacity: 1, scale: 1, rotate: 0 }}
      onClick={activate}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          activate();
        }
      }}
    >
      {camera ? (
        <CameraTile cfg={cfg} entity={entity} />
      ) : (
        <>
      <motion.button
        type="button"
        className={`tile__icon${bigWeather ? ' tile__icon--bare' : ''}`}
        aria-label={`${cfg.name}: ${look.on ? 'apagar' : 'encender'}`}
        style={bigWeather ? undefined : { background: look.circleBg, color: look.iconColor, boxShadow: look.circleHalo }}
        whileTap={editing ? undefined : { scale: 0.86 }}
        transition={{ type: 'spring', stiffness: 700, damping: 32 }}
        onClick={(e) => {
          if (editing) return; // en modo editar, el toque edita la tarjeta
          e.stopPropagation();
          // Información (tiempo, sensores): no hay nada que encender, así que se abre.
          if (isInfo(cfg)) onOpen(cfg.entityId);
          else if (!unavailable) toggle(cfg, entity);
        }}
        onKeyDown={(e) => e.stopPropagation()}
      >
        {/* Mismo tamaño que en la animación de abrir: así el icono no "salta". */}
        <Icon path={icon} size={24} />
      </motion.button>
      <TileBody cfg={cfg} entity={entity} pending={pending} />
        </>
      )}
    </motion.div>
  );
}

/** Lo de dentro de la tarjeta (sin el círculo). La animación de abrir usa lo mismo. */
export function TileBody({ cfg, entity, pending }: { cfg: EntityConfig; entity?: HassEntity; pending: boolean }) {
  if (isBigWeather(cfg)) return <WeatherTileBody entityId={cfg.entityId} entity={entity} wide={cfg.size === '4x4'} />;
  return <TileText name={cfg.name} state={stateText(cfg, entity, pending)} />;
}

const hourName = new Intl.DateTimeFormat('es', { hour: '2-digit' });
const deg = (n: number) => `${Math.round(n)}°`;

/**
 * El tiempo en grande, al estilo del widget de iOS: temperatura grande arriba a la
 * derecha y, abajo, el cielo, máx/mín y lluvia de hoy. En 4×4 además las próximas horas.
 */
function WeatherTileBody({ entityId, entity, wide }: { entityId: string; entity?: HassEntity; wide: boolean }) {
  const daily = useForecast(entityId, 'daily');
  const hourly = useForecast(wide ? entityId : null, 'hourly');
  const today = daily[0];
  const rain = todayRain(daily);
  const t = entity?.attributes.temperature;

  return (
    <>
      <span className="wtile__temp">{typeof t === 'number' ? deg(t) : '—'}</span>
      <div className="wtile__bottom">
        {wide && hourly.length > 0 && (
          <div className="wtile__hours">
            {hourly.slice(0, 6).map((h) => (
              <span key={h.datetime} className="wtile__hour">
                <span className="wtile__hour-name">{hourName.format(new Date(h.datetime))}</span>
                <Icon path={weatherIcon(h.condition)} size={18} />
                <span>{deg(h.temperature)}</span>
              </span>
            ))}
          </div>
        )}
        <span className="wtile__cond">{WEATHER_TEXT[entity?.state ?? ''] ?? entity?.state}</span>
        <span className="wtile__range">
          {today && typeof today.templow === 'number' && `Máx. ${deg(today.temperature)}  Mín. ${deg(today.templow)}`}
          {rain !== null && rain > 0 && <span className="wtile__rain">{`  ☂ ${rain} %`}</span>}
        </span>
      </div>
    </>
  );
}

/** Nombre + estado. Se reutiliza dentro de la forma que se transforma. */
export function TileText({ name, state }: { name: string; state: string }) {
  return (
    <div className="tile__text">
      <span className="tile__name">{name}</span>
      <span className="tile__state">{state}</span>
    </div>
  );
}
