// Burbujas de resumen de arriba (como en Casa y como los "Resúmenes" de HA):
// Luces, Garaje y puertas, Persianas, Seguridad, Clima, Multimedia.
// Se calculan en vivo con TODAS las entidades de HA, no solo las del panel.
import {
  mdiBlindsHorizontal,
  mdiGarage,
  mdiLightbulbGroup,
  mdiPlayCircleOutline,
  mdiPlus,
  mdiShieldHomeOutline,
  mdiThermometer,
} from '@mdi/js';
import type { HassEntities, HassEntity } from 'home-assistant-js-websocket';
import { AnimatePresence, motion } from 'motion/react';
import { useLayoutEffect, useMemo, useRef, useState } from 'react';
import { kindFor, type EntityConfig } from '../dashboard/model';
import { useLayout, type CustomSummary, type Layout } from '../dashboard/layout';
import { isOn, rgba, stateText, tintColor } from '../ha/format';
import { useMdiPath } from '../ha/icons';
import { useEntities, useMeta } from '../ha/store';
import { ruleColor, summaryRuleColor } from '../config/colorRules';
import { Icon } from './Icon';

interface Summary {
  id: string;
  title: string;
  text: string;
  /** Dibujo del icono (las automáticas)… */
  icon: string;
  /** …o nombre "mdi:..." (las tuyas). */
  iconName?: string;
  /** Color del icono cuando hay algo "activo". */
  color: string;
  active: boolean;
  /** Círculo relleno de este color (tu color o el de una regla de código). */
  fill?: string | null;
  /** Sin nada activo pero con color "aunque esté apagado": solo el icono de ese color (como Casa). */
  tint?: string | null;
  /** Burbuja informativa (una sola entidad): no hace nada al tocarla. */
  inert?: boolean;
  /** Muestra un valor, no un estado encendido/apagado: su color se ve siempre. */
  neutral?: boolean;
}

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

const ALARM_TEXT: Record<string, string> = {
  disarmed: 'Desconectada',
  armed_home: 'En casa',
  armed_away: 'Fuera de casa',
  armed_night: 'Noche',
  armed_vacation: 'Vacaciones',
  armed_custom_bypass: 'Activada',
  arming: 'Activándose…',
  pending: 'Pendiente',
  triggered: '¡Disparada!',
};

function compute(entities: HassEntities, excluded: Set<string>): Summary[] {
  // No cuentan las entidades ocultas en HA ni las que has quitado del panel
  // (p. ej. la "luz" de un abridor de garaje que siempre está encendida).
  const list = Object.values(entities).filter((e) => !excluded.has(e.entity_id));
  const byDomain = (d: string) => list.filter((e) => e.entity_id.startsWith(d + '.'));
  const available = (e: HassEntity) => e.state !== 'unavailable' && e.state !== 'unknown';
  const out: Summary[] = [];

  const lights = byDomain('light').filter(available);
  if (lights.length) {
    const on = lights.filter((e) => e.state === 'on').length;
    out.push({
      id: 'luces',
      title: 'Luces',
      text: on ? plural(on, 'encendida', 'encendidas') : 'Todas apagadas',
      icon: mdiLightbulbGroup,
      color: '#ffc107',
      active: on > 0,
    });
  }

  const covers = byDomain('cover').filter(available);
  const doors = covers.filter((e) => ['garage', 'gate', 'door'].includes(String(e.attributes.device_class)));
  if (doors.length) {
    const open = doors.filter((e) => e.state !== 'closed').length;
    out.push({
      id: 'puertas',
      title: 'Garaje y puertas',
      text: open ? plural(open, 'abierta', 'abiertas') : 'Todo cerrado',
      icon: mdiGarage,
      color: '#926bc7',
      active: open > 0,
    });
  }
  const blinds = covers.filter((e) => !doors.includes(e));
  if (blinds.length) {
    const open = blinds.filter((e) => e.state !== 'closed').length;
    out.push({
      id: 'persianas',
      title: 'Persianas',
      text: open ? plural(open, 'abierta', 'abiertas') : 'Todas cerradas',
      icon: mdiBlindsHorizontal,
      color: '#926bc7',
      active: open > 0,
    });
  }

  const alarm = byDomain('alarm_control_panel')[0];
  const locks = byDomain('lock').filter(available);
  if (alarm || locks.length) {
    const unlocked = locks.filter((e) => e.state === 'unlocked').length;
    const text = alarm
      ? (ALARM_TEXT[alarm.state] ?? alarm.state)
      : unlocked
        ? plural(unlocked, 'abierta', 'abiertas')
        : 'Todo cerrado';
    out.push({
      id: 'seguridad',
      title: 'Seguridad',
      text,
      icon: mdiShieldHomeOutline,
      color: alarm?.state === 'triggered' ? '#f44336' : '#009688',
      active: Boolean(alarm && alarm.state !== 'disarmed') || unlocked > 0,
    });
  }

  const temps = byDomain('sensor')
    .filter((e) => e.attributes.device_class === 'temperature' && available(e))
    .map((e) => Number(e.state))
    .filter((n) => Number.isFinite(n));
  if (temps.length) {
    const fmt = (n: number) => n.toLocaleString('es', { maximumFractionDigits: 1 });
    const min = Math.min(...temps);
    const max = Math.max(...temps);
    out.push({
      id: 'clima',
      title: 'Clima',
      text: min === max ? `${fmt(min)} °C` : `${fmt(min)} – ${fmt(max)} °C`,
      icon: mdiThermometer,
      color: '#ff9800',
      active: true,
    });
  }

  const media = byDomain('media_player').filter(available);
  if (media.length) {
    const playing = media.filter((e) => e.state === 'playing').length;
    out.push({
      id: 'multimedia',
      title: 'Multimedia',
      text: playing ? plural(playing, 'reproduciendo', 'reproduciendo') : 'Nada sonando',
      icon: mdiPlayCircleOutline,
      color: '#03a9f4',
      active: playing > 0,
    });
  }

  return out;
}

/** Las burbujas automáticas (para poder ocultarlas en la hoja de resúmenes). */
export const BUILTIN_SUMMARIES = [
  { id: 'luces', title: 'Luces' },
  { id: 'puertas', title: 'Garaje y puertas' },
  { id: 'persianas', title: 'Persianas' },
  { id: 'seguridad', title: 'Seguridad' },
  { id: 'clima', title: 'Clima' },
  { id: 'multimedia', title: 'Multimedia' },
];

/** Burbuja tuya: si tiene UNA entidad, muestra su estado (p. ej. "Móvil · 64 %"). */
function computeCustom(def: CustomSummary, entities: HassEntities): Summary {
  const list = def.entities.map((id) => entities[id]).filter((e): e is HassEntity => Boolean(e));
  const base = { id: def.id, title: def.title, icon: '', iconName: def.icon };
  if (list.length === 0) return { ...base, text: 'Sin datos', color: '#ffffff', active: false };
  const asCfg = (e: HassEntity) =>
    ({
      entityId: e.entity_id,
      kind: kindFor(e, e.entity_id) ?? 'sensor',
      name: def.title,
      area: '',
      icon: null,
      color: null,
      size: '2x1',
      related: [e.entity_id],
    }) as EntityConfig;
  if (list.length === 1) {
    // Una sola entidad: burbuja INFORMATIVA (una batería, una temperatura…): enseña su
    // valor y no hace nada al tocarla.
    const cfg = asCfg(list[0]);
    const on = isOn(cfg, list[0]);
    return {
      ...base,
      text: stateText(cfg, list[0], false),
      color: rgba(tintColor(cfg, list[0])),
      active: on,
      inert: true,
      // Un valor (batería, temperatura…) no está "encendido": su color se ve siempre.
      neutral: cfg.kind === 'sensor' && !list[0].entity_id.startsWith('binary_sensor.'),
    };
  }
  const on = list.filter((e) => isOn(asCfg(e), e)).length;
  return {
    ...base,
    text: on ? plural(on, 'activo', 'activos') : 'Todo apagado',
    color: rgba(tintColor(asCfg(list[0]), list[0])),
    active: on > 0,
  };
}

/** Todas las burbujas en el orden en que se ven: automáticas (menos las ocultas) y las tuyas. */
function computeAll(entities: HassEntities, meta: Record<string, { hidden: boolean }>, layout: Layout) {
  const excluded = new Set<string>();
  for (const [id, m] of Object.entries(meta)) if (m.hidden) excluded.add(id);
  for (const [id, o] of Object.entries(layout.overrides)) if (o.hidden) excluded.add(id);
  const hidden = new Set(layout.summaries.hidden);

  /**
   * Color, como en Casa: con algo activo, círculo relleno de tu color (o el de tu regla de
   * código). Sin nada activo, si pediste color "aunque esté apagado" (o es una regla o un
   * valor), solo el icono va de color, sin relleno.
   */
  const withFill = (s: Summary, color: string | undefined, alwaysColor: boolean | undefined, rule: string | null) => {
    const c = rule ?? color ?? null;
    const fill = c && s.active ? c : null;
    return { ...s, fill, tint: !fill && c && (rule || alwaysColor || s.neutral) ? c : null };
  };

  const builtin = compute(entities, excluded)
    .filter((s) => !hidden.has(s.id))
    .map((s) => {
      const st = layout.summaries.style[s.id];
      return withFill(s, st?.color, st?.alwaysColor, summaryRuleColor(s.title, entities));
    });
  const custom = layout.summaries.custom.map((def) => {
    const s = computeCustom(def, entities);
    // Una sola entidad: puede mandar la regla de color de esa entidad (colorRules.ts).
    const single = def.entities.length === 1 ? entities[def.entities[0]] : undefined;
    return withFill(s, def.color, def.alwaysColor, summaryRuleColor(def.title, entities) ?? ruleColor(single, entities));
  });
  return [...builtin, ...custom];
}

/** ¿Esta tarjeta sale al filtrar por la burbuja `id`? */
export function matchesSummary(cfg: EntityConfig, id: string, layout: Layout): boolean {
  const custom = layout.summaries.custom.find((s) => s.id === id);
  if (custom) return cfg.related.some((r) => custom.entities.includes(r)) || custom.entities.includes(cfg.entityId);
  return summaryOf(cfg) === id;
}

/** A qué burbuja pertenece una tarjeta (para el filtro al tocar una burbuja). */
export function summaryOf(cfg: Pick<EntityConfig, 'kind' | 'entityId'>): string | null {
  if (cfg.kind === 'lock' || cfg.kind === 'alarm') return 'seguridad';
  if (cfg.kind === 'light') return 'luces';
  if (cfg.kind === 'garage') return 'puertas';
  if (cfg.kind === 'blind') return 'persianas';
  if (cfg.entityId.startsWith('media_player.')) return 'multimedia';
  if (cfg.kind === 'weather') return 'clima';
  if (cfg.kind === 'sensor' && /temperatur/i.test(cfg.entityId)) return 'clima';
  return null;
}

const CHIP_SPRING = { type: 'spring', visualDuration: 0.35, bounce: 0.15 } as const;

interface Props {
  /** Burbuja activa (filtro), o null. */
  active: string | null;
  onToggle: (id: string) => void;
  /** En modo editar sale una burbuja más para elegir/crear burbujas. */
  editing: boolean;
  onEditSummaries: () => void;
}

export function Summaries({ active, onToggle, editing, onEditSummaries }: Props) {
  const entities = useEntities();
  const meta = useMeta();
  const layout = useLayout();
  const summaries = useMemo(() => computeAll(entities, meta, layout), [entities, meta, layout]);
  if (!summaries.length && !editing) return null;

  return (
    <div className="summaries" role="toolbar" aria-label="Resúmenes">
      <AnimatePresence initial={false}>
        {summaries.map((s) => (
          <SummaryChip key={s.id} s={s} active={active === s.id} onToggle={onToggle} />
        ))}
        {editing && (
          <motion.button
            key="__editar"
            type="button"
            className="summary summary--edit"
            initial={{ opacity: 0, scale: 0.9 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0, scale: 0.9 }}
            transition={CHIP_SPRING}
            onClick={onEditSummaries}
          >
            <span className="summary__row">
              <span className="summary__icon">
                <Icon path={mdiPlus} size={20} />
              </span>
              <span className="summary__text">
                <span className="summary__title">Resúmenes</span>
                <span className="summary__value">Elegir y crear</span>
              </span>
            </span>
          </motion.button>
        )}
      </AnimatePresence>
    </div>
  );
}

function SummaryIcon({ s }: { s: Summary }) {
  const custom = useMdiPath(s.iconName ?? null);
  return <Icon path={custom ?? s.icon ?? mdiPlus} size={20} />;
}

function ChipContent({ s }: { s: Summary }) {
  return (
    <>
      <span className="summary__icon">
        <SummaryIcon s={s} />
      </span>
      <span className="summary__text">
        <span className="summary__title">{s.title}</span>
        <span className="summary__value">{s.text}</span>
      </span>
    </>
  );
}

/**
 * Una burbuja. Cuando cambia el texto, el nuevo aparece EN EL MISMO SITIO (fundido, sin
 * subir ni bajar) y la burbuja cambia de ancho poco a poco: medimos una copia invisible
 * del contenido nuevo y animamos el ancho hasta esa medida.
 */
function SummaryChip({ s, active, onToggle }: { s: Summary; active: boolean; onToggle: (id: string) => void }) {
  const measure = useRef<HTMLSpanElement>(null);
  const [width, setWidth] = useState<number | undefined>(undefined);

  useLayoutEffect(() => {
    const el = measure.current;
    if (!el) return;
    // offsetWidth no se ve afectado por escalas (ni por el panel que se hunde al abrir).
    // +2: el borde de 1 px a cada lado de la burbuja.
    const update = () => setWidth(el.offsetWidth + 2);
    update();
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // Las burbujas informativas (una sola entidad) son un cuadro, no un botón.
  const Shell = s.inert ? motion.div : motion.button;
  return (
    <Shell
      {...(s.inert ? {} : { type: 'button' as const, 'aria-pressed': active, onClick: () => onToggle(s.id) })}
      className={`summary${active && !s.inert ? ' is-active' : ''}${s.inert ? ' summary--inert' : ''}`}
      initial={{ opacity: 0, scale: 0.9 }}
      animate={{ opacity: 1, scale: 1, width }}
      exit={{ opacity: 0, scale: 0.9 }}
      transition={CHIP_SPRING}
      whileTap={s.inert ? undefined : { scale: 0.95 }}
    >
      {/* Copia invisible para medir el ancho que necesita el texto actual. */}
      <span className="summary__row summary__row--measure" ref={measure} aria-hidden="true">
        <ChipContent s={s} />
      </span>
      <span className="summary__row">
        <span
          className="summary__icon"
          style={
            s.fill
              ? { background: s.fill, color: '#ffffff', boxShadow: `0 0 10px ${s.fill}66` }
              : { color: s.tint ?? (s.active ? s.color : undefined) }
          }
        >
          <SummaryIcon s={s} />
        </span>
        <span className="summary__text">
          <span className="summary__title">{s.title}</span>
          {/* Valor: el viejo y el nuevo ocupan la misma celda y se funden en el sitio. */}
          <span className="summary__value-slot">
            <AnimatePresence initial={false}>
              <motion.span
                key={s.text}
                className="summary__value"
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                transition={{ duration: 0.25 }}
              >
                {s.text}
              </motion.span>
            </AnimatePresence>
          </span>
        </span>
      </span>
    </Shell>
  );
}
