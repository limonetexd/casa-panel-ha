// LA TRANSFORMACIÓN tarjeta -> control (y vuelta), copiada de tu vídeo de Casa.
//
// Cómo funciona, en sencillo:
// - Hay UN número, `progress`, que va de 0 (tarjeta) a 1 (control abierto) con un muelle
//   (spring): arranca rápido y frena suave, nunca en línea recta.
// - Todo se calcula a partir de ese número, así que todo va sincronizado:
//   · el fondo de la tarjeta crece hasta ser la pastilla,
//   · en una luz encendida, la tarjeta blanca ES el relleno: baja hasta el brillo y deja ver la pista,
//   · en el garaje, la tarjeta se encoge hasta ser el pulgar,
//   · el texto de la tarjeta viaja DENTRO de la forma mientras se desvanece,
//   · el círculo del icono no cambia de forma: viaja con el icono y se desvanece,
//   · el panel de detrás se hunde un 6 % y se desenfoca.
// - Animamos ancho/alto de verdad (no "estiramos" con escala): esquinas e icono nunca se deforman.
// - La tarjeta real queda oculta (con su hueco reservado) mientras su entidad esté abierta.
import { animate, motion, useMotionValue, useTransform, type MotionValue } from 'motion/react';
import { useCallback, useEffect, useLayoutEffect, useRef, useState, type PointerEvent } from 'react';
import { isInfo, type EntityConfig } from '../dashboard/model';
import { InfoContent, infoCardSize } from './InfoContent';
import { setBrightness, setGarage, setPosition, toggle } from '../ha/actions';
import { useTileIcon } from '../ha/icons';
import {
  positionPct,
  brightnessPct,
  isUnavailable,
  lightFillColor,
  lightIconColor,
  rgba,
  stateText,
  timeAgo,
  tintColor,
} from '../ha/format';
import { useEntity, usePending } from '../ha/store';
import {
  BACKGROUND_SCALE,
  BUTTON_SIZE,
  clamp,
  EXTRAS_GAP,
  EXTRAS_H,
  garageInner,
  ICON_CIRCLE,
  ICON_SIZE,
  lerp,
  PILL_H,
  PILL_ICON_BOTTOM,
  PILL_RADIUS,
  PILL_W,
  pillRect,
  TILE_PAD,
  TILE_RADIUS,
  TITLE_GAP,
  TITLE_H,
  type Rect,
} from '../ui/geometry';
import { createThrottle } from '../ui/throttle';
import { measureTile, measureTileParts, type TileParts } from '../ui/tileRegistry';
import { CameraAccessory, CameraTile } from './CameraTile';
import { Icon } from './Icon';
import { LightSwatches } from './LightSwatches';
import { isBigWeather, TileBody, useLook } from './Tile';

// Muelles medidos en tu vídeo: abrir ≈ 0,3 s, cerrar ≈ 0,2 s.
// Con un pequeño rebote al llegar, tanto al abrir como al cerrar.
const OPEN_SPRING = { type: 'spring', visualDuration: 0.34, bounce: 0.2 } as const;
const CLOSE_SPRING = { type: 'spring', visualDuration: 0.28, bounce: 0.14 } as const;
/** Para cambios de valor con el control abierto y al soltar el dedo. */
const VALUE_SPRING = { type: 'spring', visualDuration: 0.3, bounce: 0.15 } as const;

/** Rebote de la pastilla cuando la sueltas después de estirarla. */
const STRETCH_SPRING = { type: 'spring', visualDuration: 0.4, bounce: 0.35 } as const;
/** Al estirarse, la pastilla se estrecha este tanto por cada píxel que se alarga. */
const STRETCH_NARROW = 0.12;
/** Máximo estirón hacia arriba y hacia abajo (px). */
const STRETCH_MAX_UP = TITLE_GAP - 12;
const STRETCH_MAX_DOWN = 36;
/** Si el dedo se mueve menos que esto, cuenta como toque (no como arrastre). */
const TAP_SLOP = 10;

/** Cuánto crece el icono del garaje en el control (24 px -> ~34 px, como en Casa). */
const GARAGE_ICON_SCALE = 1.42;

const TRACK_COLOR ='rgba(60, 60, 67, 0.42)';
/** Esquinas de la tarjeta de información abierta. */
const INFO_RADIUS = 34;
/** Dónde queda el icono en la tarjeta de información (centro, arriba a la izquierda). */
const INFO_ICON = 36;
const TEXT_LEFT = TILE_PAD + ICON_CIRCLE + 10;

type Phase = 'opening' | 'open' | 'closing';

interface Drag {
  pointerId: number;
  startY: number;
  startValue: number;
  moved: boolean;
}

interface Props {
  cfg: EntityConfig;
  progress: MotionValue<number>;
  /** Centro (en pantalla) hacia el que se hunde el panel de fondo. */
  origin: { x: number; y: number };
  /** Dónde estaba la tarjeta al tocarla (medido en el momento del toque). */
  from: Rect | null;
  onClosed: () => void;
}

function useNow(everyMs: number) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = window.setInterval(() => setNow(Date.now()), everyMs);
    return () => window.clearInterval(t);
  }, [everyMs]);
  return now;
}

/**
 * Goma elástica de iOS: cuanto más tiras más allá del borde, menos se estira.
 * Devuelve cuántos píxeles se alarga la pastilla (con signo: negativo = hacia arriba).
 */
function rubber(overflow: number) {
  const amount = (1 - 1 / ((Math.abs(overflow) * 0.55) / 120 + 1)) * 120;
  // Tope para no tapar el título (arriba) ni los colores (abajo).
  return overflow < 0 ? -Math.min(amount, STRETCH_MAX_UP) : Math.min(amount, STRETCH_MAX_DOWN);
}

/**
 * Física de interruptor: hasta la mitad el pulgar se resiste (avanza menos que el dedo)
 * y pasada la mitad tira hacia el otro lado (avanza más). u va de 0 (abierta) a 1 (cerrada).
 */
function switchCurve(u: number) {
  return u < 0.5 ? 2 * u * u : 1 - 2 * (1 - u) * (1 - u);
}

/** Inversa de switchCurve: de la posición del pulgar a la del dedo. */
function switchCurveInverse(f: number) {
  return f < 0.5 ? Math.sqrt(f / 2) : 1 - Math.sqrt((1 - f) / 2);
}

export function DetailOverlay({ cfg, progress, origin, from, onClosed }: Props) {
  const entity = useEntity(cfg.entityId);
  const pending = usePending(cfg.entityId);
  const now = useNow(30_000);
  const isLight = cfg.kind === 'light';
  /** Luz y persiana: pastilla con relleno que arrastras. */
  const isSlider = isLight || cfg.kind === 'blind';
  /** Aparatos (tele, enchufe…): un botón redondo, como la tele en Casa. */
  const isButton = cfg.kind === 'switch' || cfg.kind === 'action';
  /** Tiempo y sensores: una tarjeta grande de información (sin controles). */
  const isInfoCard = isInfo(cfg);
  const isCamera = cfg.kind === 'camera';
  const hasAccessory = isCamera && Boolean(cfg.accessory);
  /** Garaje, portal, cerradura: el interruptor con pulgar. */
  const isGarage = !isSlider && !isButton && !isInfoCard;
  const [infoSize] = useState(() => infoCardSize(cfg, window.innerWidth));
  const target = isButton
    ? { w: BUTTON_SIZE, h: BUTTON_SIZE }
    : isInfoCard
      ? infoSize
      : { w: PILL_W, h: PILL_H };
  const targetRadius = isButton ? BUTTON_SIZE / 2 : isInfoCard ? INFO_RADIUS : PILL_RADIUS;
  const tall = cfg.size !== '2x1';
  const bigWeather = isBigWeather(cfg);
  const unavailable = isUnavailable(entity);
  const look = useLook(cfg, entity);

  // ── Geometría: de dónde sale (tarjeta) y adónde va (pastilla) ──
  // La tarjeta se mide al abrir (con el panel a tamaño normal) y otra vez al cerrar,
  // por si se movió mientras tanto (p. ej. si la abriste en mitad de un filtro).
  const [initialTile] = useState<Rect>(
    () =>
      from ??
      measureTile(cfg.entityId) ?? {
        x: window.innerWidth / 2 - 90,
        y: window.innerHeight / 2 - 31,
        w: 180,
        h: 62,
      },
  );
  const tileRef = useRef<Rect>(initialTile);
  const tile = tileRef.current;
  /** Centro real del círculo y principio del texto dentro de la tarjeta (medidos al abrir). */
  const [parts] = useState<TileParts>(
    () =>
      measureTileParts(cfg.entityId) ?? {
        iconCx: TILE_PAD + ICON_CIRCLE / 2,
        iconCy: cfg.size !== '2x1' ? TILE_PAD + ICON_CIRCLE / 2 : initialTile.h / 2,
        textX: TEXT_LEFT,
      },
  );
  /** Si la tarjeta empezó encendida, su fondo blanco es el que se convierte en relleno/pulgar. */
  const [startedOn] = useState(look.on);
  const [pill, setPill] = useState(() =>
    pillRect(window.innerWidth, window.innerHeight, isLight || hasAccessory, target.w, target.h),
  );
  const pillRef = useRef(pill);
  pillRef.current = pill;
  const tick = useMotionValue(0);

  // ── Valores en vivo (HA o tu dedo) ──
  const [localPct, setLocalPct] = useState<number | null>(null);
  const localPctRef = useRef<number | null>(null);
  localPctRef.current = localPct;
  const haValue = isLight
    ? brightnessPct(entity)
    : cfg.kind === 'blind'
      ? positionPct(entity)
      : look.on
        ? 100
        : 0;
  const pct = localPct ?? haValue;
  const on = isSlider ? pct > 0 : look.on;
  const garage = garageInner(look.on);
  const garageOpenRef = useRef(look.on);
  garageOpenRef.current = look.on;

  const dragRef = useRef<Drag | null>(null);
  const holdTimer = useRef<number | undefined>(undefined);
  const [throttle] = useState(() => createThrottle(200));
  const phase = useRef<Phase>('opening');

  /** Fracción de relleno de la luz (0-1) y posición del pulgar del garaje. */
  const fillFraction = useMotionValue(pct / 100);
  const thumbTop = useMotionValue(garage.y);
  /** Cuánto se estira la pastilla al pasarte del borde (px, negativo = arriba). */
  const stretch = useMotionValue(0);

  useEffect(() => {
    if (dragRef.current?.moved) fillFraction.set(pct / 100);
    else animate(fillFraction, pct / 100, VALUE_SPRING);
  }, [pct, fillFraction]);

  /** Botón redondo: 1 = encendido (blanco), 0 = apagado. Cambia con un fundido, no rellenando. */
  const buttonOn = useMotionValue(look.on ? 1 : 0);
  useEffect(() => {
    animate(buttonOn, look.on ? 1 : 0, { duration: 0.25, ease: 'easeOut' });
  }, [look.on, buttonOn]);
  const buttonFillOpacity = useTransform(() => lerp(startedOn ? 1 : 0, buttonOn.get(), progress.get()));

  // El botón redondo debe acabar en círculo perfecto, pero la tarjeta tiene esquinas
  // continuas (squircle). Cambiamos de una a otra a mitad de camino, donde no se nota,
  // en vez de en el último fotograma (antes daba un salto feo al cerrar).
  const shellRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!isButton) return;
    const apply = (v: number) => shellRef.current?.classList.toggle('squircle', v < 0.5);
    apply(progress.get());
    return progress.on('change', apply);
  }, [isButton, progress]);

  useEffect(() => {
    if (!dragRef.current?.moved) animate(thumbTop, garage.y, VALUE_SPRING);
  }, [garage.y, thumbTop]);

  // ── Todo sale de `progress` ────────────────────────────────────
  const p = () => {
    tick.get();
    return progress.get();
  };
  /** La tarjeta, encogida igual que el panel de fondo en este instante. */
  const tileAt = (t: number): Rect => {
    const s = lerp(1, BACKGROUND_SCALE, t);
    const r = tileRef.current;
    return {
      x: origin.x + (r.x - origin.x) * s,
      y: origin.y + (r.y - origin.y) * s,
      w: r.w * s,
      h: r.h * s,
    };
  };

  /**
   * Toda la geometría de un fotograma, calculada de una vez a partir de los valores
   * base (progreso, estiramiento, pulgar, relleno). Cada pieza la lee de aquí y no de
   * otra pieza: así ninguna llega un fotograma tarde (antes el icono iba un pelín detrás).
   * Se redondea a píxeles enteros para que forma e icono no "tiemblen" entre sí.
   */
  const geo = () => {
    const t = p();
    const st = stretch.get();
    const a = Math.abs(st);
    const from = tileAt(t);
    const pillPos = pillRef.current;

    // La forma. Al pasarte del borde se alarga hacia ese lado y se estrecha un poco.
    const w = Math.round(Math.max(0, lerp(from.w, target.w, t) - a * STRETCH_NARROW));
    const h = Math.round(Math.max(0, lerp(from.h, target.h, t) + a));
    const x = Math.round(lerp(from.x, pillPos.x, t) + (a * STRETCH_NARROW) / 2);
    const y = Math.round(lerp(from.y, pillPos.y, t) + Math.min(st, 0));

    // Luz: relleno a todo el ancho que sube desde abajo.
    // (El botón redondo no se rellena de abajo arriba: está siempre lleno y cambia de color.)
    const fillH = isButton ? h : Math.round(Math.max(0, lerp(startedOn ? 1 : 0, fillFraction.get(), t) * h));

    // Garaje: el pulgar sale de la tarjeta entera y acaba en media pastilla.
    const thumbX = Math.round(lerp(0, garage.x, t));
    const thumbW = Math.max(0, w - thumbX * 2);
    const thumbH = Math.round(Math.max(0, lerp(h, garage.h, t)));
    const thumbY = Math.round(lerp(0, thumbTop.get() + Math.max(st, 0), t));

    // Centro del icono (y del círculo). En la tarjeta 2×2 el icono está arriba a la izquierda.
    // El icono viaja en LÍNEA RECTA (en pantalla) desde el sitio exacto del círculo en la
    // tarjeta (medido) hasta su sitio en el control. Antes se calculaba dentro de la forma
    // mientras ésta crecía, y eso le hacía describir una curva (subía y luego bajaba, o al
    // cerrar llegaba "desde otro lado").
    const s0 = lerp(1, BACKGROUND_SCALE, t);
    const startX = from.x + parts.iconCx * s0;
    const startY = from.y + parts.iconCy * s0;
    // Dónde acaba (el control ya abierto, con su estiramiento si lo estás estirando).
    const xEnd = pillPos.x + (a * STRETCH_NARROW) / 2;
    const wEnd = target.w - a * STRETCH_NARROW;
    const yEnd = pillPos.y + Math.min(st, 0);
    const hEnd = target.h + a;
    const endX = isInfoCard ? xEnd + INFO_ICON : xEnd + wEnd / 2;
    const endY = isSlider
      ? yEnd + hEnd - PILL_ICON_BOTTOM
      : isButton
        ? yEnd + hEnd / 2
        : isInfoCard
          ? yEnd + INFO_ICON
          : // Garaje: el centro del pulgar (sigue a tu dedo cuando está abierto).
            yEnd + thumbTop.get() + Math.max(st, 0) + garage.h / 2;
    const cx = lerp(startX, endX, t) - x;
    const cy = lerp(startY, endY, t) - y;

    return {
      x,
      y,
      w,
      h,
      r: Math.max(0, lerp(TILE_RADIUS, targetRadius, t)),
      fillH,
      thumbX,
      thumbY,
      thumbW,
      thumbH,
      thumbR: Math.max(0, lerp(TILE_RADIUS, garage.r, t)),
      iconX: Math.round(cx - ICON_SIZE / 2),
      iconY: Math.round(cy - ICON_SIZE / 2),
      circleX: Math.round(cx - ICON_CIRCLE / 2),
      circleY: Math.round(cy - ICON_CIRCLE / 2),
    };
  };

  const shellX = useTransform(() => geo().x);
  const shellY = useTransform(() => geo().y);
  const shellW = useTransform(() => geo().w);
  const shellH = useTransform(() => geo().h);
  const shellR = useTransform(() => geo().r);
  const fillH = useTransform(() => geo().fillH);
  const thumbX = useTransform(() => geo().thumbX);
  const thumbY = useTransform(() => geo().thumbY);
  const thumbW = useTransform(() => geo().thumbW);
  const thumbH = useTransform(() => geo().thumbH);
  const thumbR = useTransform(() => geo().thumbR);
  const iconX = useTransform(() => geo().iconX);
  const iconY = useTransform(() => geo().iconY);
  const circleX = useTransform(() => geo().circleX);
  const circleY = useTransform(() => geo().circleY);

  // Fundidos, todos ligados al muelle (así abrir y cerrar son exactamente inversos).
  const fadeIn = useTransform(progress, [0, 1], [0, 1]);
  const fadeOut = useTransform(progress, [0, 1], [1, 0]);
  const circleOpacity = useTransform(progress, [0, 0.5], [1, 0]);
  // En las tarjetas de información el texto de la tarjeta se va antes, para que no
  // coincida con el contenido nuevo (antes parecía que la alarma salía duplicada).
  const tileTextOpacity = useTransform(progress, isInfoCard ? [0, 0.2] : [0, 0.35], [1, 0]);
  const titleOpacity = useTransform(progress, [0.45, 0.9], [0, 1]);
  // En las tarjetas de información, el contenido nuevo entra mientras sale el de la
  // tarjeta (fundido cruzado): así no se ve un momento una tarjeta vacía.
  const extrasOpacity = useTransform(progress, isInfoCard ? [0.3, 0.7] : [0.6, 1], [0, 1]);
  const cameraGhostOpacity = useTransform(progress, [0.3, 0.75], [1, 0]);
  // En el garaje el icono crece hasta el tamaño del de Casa (se escala: el dibujo no se pixela).
  const iconScale = useTransform(progress, [0, 1], [1, isGarage ? GARAGE_ICON_SCALE : 1], { clamp: false });
  const thumbOpacity = useTransform(progress, [0, 0.4], [startedOn ? 1 : 0, 1]);

  // ── Abrir ──────────────────────────────────────────────────────
  useLayoutEffect(() => {
    document.documentElement.classList.add('is-locked');
    return () => document.documentElement.classList.remove('is-locked');
  }, []);

  useEffect(() => {
    animate(progress, 1, OPEN_SPRING).then(() => {
      if (phase.current === 'opening') phase.current = 'open';
    });
  }, [progress]);

  // ── Cerrar (recorrido inverso) ─────────────────────────────────
  const close = useCallback(() => {
    phase.current = 'closing';
    dragRef.current = null;
    // Volver al sitio REAL de la tarjeta: la medimos ahora (con el panel encogido)
    // y deshacemos el encogido para saber dónde estará a tamaño normal.
    const r = measureTile(cfg.entityId);
    if (r) {
      const s = lerp(1, BACKGROUND_SCALE, progress.get());
      tileRef.current = {
        x: origin.x + (r.x - origin.x) / s,
        y: origin.y + (r.y - origin.y) / s,
        w: r.w / s,
        h: r.h / s,
      };
      tick.set(tick.get() + 1);
    }
    animate(progress, 0, {
      ...CLOSE_SPRING,
      // Último fotograma: se quita esta capa y la tarjeta real reaparece a la vez.
      onComplete: onClosed,
    });
  }, [onClosed, progress, cfg.entityId, origin, tick]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') close();
    };
    const onResize = () =>
      setPill(pillRect(window.innerWidth, window.innerHeight, isLight || hasAccessory, target.w, target.h));
    window.addEventListener('keydown', onKey);
    window.addEventListener('resize', onResize);
    return () => {
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('resize', onResize);
    };
  }, [close, isLight, hasAccessory, target.w, target.h]);

  useEffect(() => {
    tick.set(tick.get() + 1);
  }, [pill, tick]);

  useEffect(() => () => window.clearTimeout(holdTimer.current), []);

  // ── Gestos sobre la pastilla ───────────────────────────────────
  const sendValue = (value: number, final: boolean) => {
    const send = () =>
      isLight ? setBrightness(cfg.entityId, Math.round(value)) : setPosition(cfg.entityId, value);
    if (final) throttle.flush(send);
    else throttle.run(send);
  };

  const onPointerDown = (e: PointerEvent<HTMLDivElement>) => {
    // La tarjeta de información no tiene controles (se puede desplazar su lista).
    if (phase.current === 'closing' || unavailable || isInfoCard) return;
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // Algunos navegadores no dejan capturar el puntero; seguimos igual.
    }
    window.clearTimeout(holdTimer.current);
    dragRef.current = {
      pointerId: e.pointerId,
      startY: e.clientY,
      startValue: isSlider ? (localPctRef.current ?? haValue) : thumbTop.get(),
      moved: false,
    };
  };

  const onPointerMove = (e: PointerEvent<HTMLDivElement>) => {
    const d = dragRef.current;
    if (!d || d.pointerId !== e.pointerId) return;
    const dy = e.clientY - d.startY;
    if (!d.moved && Math.abs(dy) < 4) return;
    d.moved = true;
    if (isButton) return;
    if (isSlider) {
      const raw = d.startValue - (dy / PILL_H) * 100;
      const next = clamp(raw, 0, 100);
      setLocalPct(next);
      sendValue(next, false);
      // Lo que te pasas del 0 % o del 100 % estira la pastilla.
      stretch.set(rubber(((next - raw) / 100) * PILL_H));
    } else {
      // El pulgar sigue al dedo con física de interruptor…
      const top = garageInner(true).y;
      const range = garageInner(false).y - top;
      const startU = switchCurveInverse(clamp((d.startValue - top) / range, 0, 1));
      const rawU = startU + dy / range;
      const u = clamp(rawU, 0, 1);
      thumbTop.set(top + switchCurve(u) * range);
      // …y si te pasas del borde, la pastilla se estira en vez de dejarlo salir.
      stretch.set(rubber((rawU - u) * range));
    }
  };

  const onPointerUp = (e: PointerEvent<HTMLDivElement>) => {
    const d = dragRef.current;
    if (!d || d.pointerId !== e.pointerId) return;
    dragRef.current = null;
    // Al soltar, la pastilla estirada vuelve con un rebote.
    animate(stretch, 0, STRETCH_SPRING);

    if (isButton) {
      // Botón redondo: un toque enciende o apaga (o ejecuta la escena/script).
      toggle(cfg, entity);
      if (cfg.kind === 'action') {
        // No tiene "encendido": hace un destello blanco para confirmar que se ha pulsado.
        animate(buttonOn, 1, { duration: 0.12 }).then(() => animate(buttonOn, 0, { duration: 0.5 }));
      }
      return;
    }

    if (isSlider) {
      // Un toque sin arrastrar pone el valor a esa altura (como en Casa).
      const final = d.moved
        ? (localPctRef.current ?? d.startValue)
        : clamp(((pill.y + PILL_H - e.clientY) / PILL_H) * 100, 0, 100);
      setLocalPct(final);
      sendValue(final, true);
      holdTimer.current = window.setTimeout(() => setLocalPct(null), 1500);
      return;
    }

    // Un toque (aunque el dedo se mueva un poco) siempre abre/cierra.
    let open = !look.on;
    if (Math.abs(e.clientY - d.startY) >= TAP_SLOP) {
      const middle = (garageInner(true).y + garageInner(false).y) / 2;
      open = thumbTop.get() < middle;
    }
    // Suelta: el pulgar va con un muelle a su sitio y mandamos la orden si cambia.
    animate(thumbTop, garageInner(open).y, VALUE_SPRING);
    if (open !== look.on) setGarage(cfg, open);
    // Si HA no llega a cambiar de estado, el pulgar vuelve a donde diga HA.
    holdTimer.current = window.setTimeout(() => {
      if (!dragRef.current) animate(thumbTop, garageInner(garageOpenRef.current).y, VALUE_SPRING);
    }, 4000);
  };

  // ── Textos y colores ───────────────────────────────────────────
  const roundedPct = Math.round(pct);
  const titleState =
    isSlider && localPct !== null
      ? roundedPct > 0
        ? `${roundedPct}%`
        : isLight
          ? 'Apagada'
          : 'Cerrada'
      : stateText(cfg, entity, pending);
  const timeText = entity && !unavailable ? timeAgo(entity.last_changed, now) : '';

  const iconPath = useTileIcon(cfg.icon, entity, cfg.entityId, on);
  const endIconColor = unavailable
    ? '#9a9a9f'
    : isLight
      ? on
        ? lightIconColor(entity)
        : 'rgba(255, 255, 255, 0.75)'
      : isGarage
        ? on
          ? '#ffffff' // sobre el pulgar de color
          : rgba(tintColor(cfg, entity)) // cerrada: el icono lleva el color
        : on
          ? rgba(tintColor(cfg, entity)) // el mismo color que el círculo de la tarjeta
          : 'rgba(255, 255, 255, 0.92)';

  return (
    <div className="overlay">
      {/* Fondo: desenfoque + oscurecido progresivo. Tocarlo cierra. */}
      <motion.div className="overlay__backdrop" style={{ opacity: fadeIn }} onClick={close} />

      {/* La forma que se transforma: tarjeta -> pastilla. */}
      <motion.div
        ref={shellRef}
        className="morph squircle"
        role={isSlider ? 'slider' : isInfoCard ? 'group' : 'switch'}
        aria-label={cfg.name}
        aria-valuenow={isSlider ? roundedPct : undefined}
        aria-valuemin={isSlider ? 0 : undefined}
        aria-valuemax={isSlider ? 100 : undefined}
        aria-checked={isSlider || isInfoCard ? undefined : look.on}
        style={{ x: shellX, y: shellY, width: shellW, height: shellH, borderRadius: shellR }}
        onPointerDown={onPointerDown}
        onDragStart={(e) => e.preventDefault()}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
      >
        {/* Fondo de la tarjeta -> pista del control. */}
        <motion.div className="morph__layer" style={{ background: look.tileBg, opacity: fadeOut }} />
        <motion.div className="morph__layer" style={{ background: TRACK_COLOR, opacity: fadeIn }} />

        {isSlider || isButton ? (
          // Relleno: el blanco de la tarjeta -> color de la luz (o blanco en persianas/aparatos).
          <motion.div
            className={isButton ? 'morph__fill morph__fill--full' : 'morph__fill'}
            style={{ height: fillH, opacity: isButton ? buttonFillOpacity : 1 }}
          >
            <motion.div className="morph__fill-layer" style={{ background: 'var(--card-on)', opacity: fadeOut }} />
            <motion.div
              className="morph__fill-layer"
              style={{
                background: unavailable ? '#d4d4d8' : isLight ? lightFillColor(entity) : '#ffffff',
                opacity: fadeIn,
              }}
            />
          </motion.div>
        ) : isInfoCard ? (
          // Tiempo / sensores: el contenido aparece cuando la tarjeta ya casi ha crecido.
          <motion.div className={`info-card${isCamera ? ' info-card--camera' : ''}`} style={{ opacity: extrasOpacity }}>
            <InfoContent cfg={cfg} entity={entity} />
          </motion.div>
        ) : (
          // Pulgar del garaje.
          <motion.div
            className="morph__thumb squircle"
            style={{
              x: thumbX,
              y: thumbY,
              width: thumbW,
              height: thumbH,
              borderRadius: thumbR,
              opacity: thumbOpacity,
              // Como en Casa: abierta = del color de su interruptor (el círculo de la
              // tarjeta); cerrada = oscuro, más que la pista, con el icono de color.
              background: look.on ? rgba(tintColor(cfg, entity)) : 'rgba(0, 0, 0, 0.32)',
              boxShadow: look.on ? '0 2px 10px rgba(0, 0, 0, 0.16)' : 'none',
            }}
          >
            {/* Si la tarjeta estaba abierta (blanca), su blanco se funde con el color. */}
            {startedOn && <motion.div className="morph__fill-layer" style={{ background: 'var(--card-on)', opacity: fadeOut }} />}
          </motion.div>
        )}

        {/* Lo de dentro de la tarjeta (el MISMO dibujo que en el panel, sin el círculo):
            viaja dentro de la forma y se desvanece. Así no parece que quede otra tarjeta debajo. */}
        {isCamera ? (
          // Cámara: la misma foto de la tarjeta crece y se funde con la vista grande.
          <motion.div className="morph__camera tile--camera" style={{ opacity: cameraGhostOpacity }}>
            <CameraTile cfg={cfg} entity={entity} />
          </motion.div>
        ) : tall ? (
          <motion.div
            // Mismas clases que la tarjeta real (incluida la 4×4): si no, la temperatura del
            // tiempo salía más pequeña durante la animación y "saltaba" al terminar.
            className={`morph__ghost tile--tall${cfg.size === '4x4' ? ' tile--wide' : ''}${bigWeather ? ' tile--weather' : ''} ${look.on ? 'tile--on' : 'tile--off'}`}
            style={{ width: tile.w, height: tile.h, opacity: tileTextOpacity }}
          >
            <span className="morph__ghost-slot" />
            <TileBody cfg={cfg} entity={entity} pending={pending} />
          </motion.div>
        ) : (
          <motion.div
            className={`morph__tile-text ${look.on ? 'tile--on' : 'tile--off'}`}
            style={{ left: parts.textX, width: tile.w - parts.textX - TILE_PAD, height: tile.h, opacity: tileTextOpacity }}
          >
            <TileBody cfg={cfg} entity={entity} pending={pending} />
          </motion.div>
        )}

        {/* Círculo del icono: siempre redondo, viaja con el icono y se desvanece.
            (El tiempo en grande no tiene círculo.) */}
        {!bigWeather && !isCamera && (
          <motion.div
            className="morph__circle"
            style={{
              x: circleX,
              y: circleY,
              background: look.circleBg,
              boxShadow: look.circleHalo,
              opacity: circleOpacity,
            }}
          />
        )}

        {/* El icono: mismo tamaño siempre, sin caja alrededor. */}
        <motion.div
          className="morph__icon"
          style={{ x: iconX, y: iconY, scale: iconScale, display: isCamera ? 'none' : undefined }}
        >
          <motion.div className="morph__icon-layer" style={{ color: look.iconColor, opacity: fadeOut }}>
            <Icon path={iconPath} size={ICON_SIZE} />
          </motion.div>
          <motion.div className="morph__icon-layer" style={{ color: endIconColor, opacity: fadeIn }}>
            <Icon path={iconPath} size={ICON_SIZE} />
          </motion.div>
        </motion.div>
      </motion.div>

      {/* Título y estado del control (como el diálogo de HA). */}
      <motion.div
        className="detail-title"
        style={{ top: pill.y - TITLE_GAP - TITLE_H, height: TITLE_H, opacity: titleOpacity }}
      >
        <div className="detail-title__name">{cfg.name}</div>
        <div className="detail-title__state">{titleState}</div>
        {timeText && <div className="detail-title__time">{timeText}</div>}
      </motion.div>

      {hasAccessory && cfg.accessory && (
        <motion.div
          className="detail-extras"
          style={{ top: pill.y + target.h + EXTRAS_GAP, height: EXTRAS_H, opacity: extrasOpacity }}
        >
          <CameraAccessory entityId={cfg.accessory} />
        </motion.div>
      )}

      {isLight && (
        <motion.div
          className="detail-extras"
          style={{ top: pill.y + PILL_H + EXTRAS_GAP, height: EXTRAS_H, opacity: extrasOpacity }}
        >
          <LightSwatches entityId={cfg.entityId} entity={entity} />
        </motion.div>
      )}
    </div>
  );
}
