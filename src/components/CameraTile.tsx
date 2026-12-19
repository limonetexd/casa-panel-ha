// Cámaras, como en Casa:
// - En el panel: una foto que se refresca sola. Como mucho UNA petición cada 10 s por
//   cámara (aunque la tarjeta se recoloque, filtres o la abras). El contador ("ahora",
//   "2 s", "3 s"…) cuenta desde la última foto que llegó, y sigue contando hasta que
//   llegue la siguiente.
// - Al tocarla: se abre en grande con el directo de HA (una imagen MJPEG, sin
//   reproductor). Si la cámara no da directo, se queda la foto que se va refrescando.
import type { HassEntity } from 'home-assistant-js-websocket';
import { mdiCctv } from '@mdi/js';
import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { friendlyName, kindFor, type EntityConfig } from '../dashboard/model';
import { pressAccessory } from '../ha/actions';
import { isOn, isUnavailable, stateText, tileLook } from '../ha/format';
import { useTileIcon } from '../ha/icons';
import { haBaseUrl, useEntity, usePending } from '../ha/store';
import { Icon } from './Icon';

/** Cada cuánto se pide una foto nueva (y nunca más a menudo). */
const REFRESH_MS = 10_000;
/** Si una foto tarda más que esto, se da por perdida y se reintenta en el siguiente turno. */
const GIVE_UP_MS = 15_000;

// ── Fotos compartidas por cámara ─────────────────────────────────
interface Snap {
  src: string | null;
  loadedAt: number | null;
  failed: boolean;
}
const EMPTY: Snap = { src: null, loadedAt: null, failed: false };

const snaps = new Map<string, Snap>();
const urls = new Map<string, string | null>();
const lastTry = new Map<string, number>();
const inflight = new Set<string>();
const subscribers = new Map<string, Set<() => void>>();
let ticker: number | undefined;
let listeningVisibility = false;

/** La foto de la cámara, ya con la dirección completa de HA. */
function pictureUrl(e: HassEntity | undefined): string | null {
  if (isUnavailable(e)) return null;
  const pic = e?.attributes.entity_picture;
  if (typeof pic !== 'string' || !pic) return null;
  if (/^(data:|https?:)/.test(pic)) return pic;
  const base = haBaseUrl();
  return base ? `${base}${pic}` : pic;
}

/** Misma foto con una marca de tiempo, para que el navegador no use la de caché. */
function fresh(url: string): string {
  if (url.startsWith('data:')) return url;
  return `${url}${url.includes('?') ? '&' : '?'}_=${Date.now()}`;
}

function setSnap(id: string, patch: Partial<Snap>) {
  snaps.set(id, { ...(snaps.get(id) ?? EMPTY), ...patch });
  subscribers.get(id)?.forEach((l) => l());
}

function load(id: string) {
  const url = urls.get(id);
  if (!url || inflight.has(id)) return;
  inflight.add(id);
  lastTry.set(id, Date.now());
  const img = new Image();
  const next = fresh(url);
  const finish = (ok: boolean) => {
    if (!inflight.has(id)) return;
    inflight.delete(id);
    window.clearTimeout(giveUp);
    img.onload = img.onerror = null;
    if (ok) setSnap(id, { src: next, loadedAt: Date.now(), failed: false });
    else {
      img.src = '';
      setSnap(id, { failed: true });
    }
  };
  const giveUp = window.setTimeout(() => finish(false), GIVE_UP_MS);
  img.onload = () => finish(true);
  img.onerror = () => finish(false);
  img.src = next;
}

/** Una vez por segundo: pide foto a las cámaras visibles cuya última petición fue hace ≥ 10 s. */
function tick() {
  if (document.visibilityState !== 'visible') return;
  const now = Date.now();
  for (const id of subscribers.keys()) {
    if (now - (lastTry.get(id) ?? 0) >= REFRESH_MS) load(id);
  }
}

function subscribe(id: string, listener: () => void) {
  let set = subscribers.get(id);
  if (!set) subscribers.set(id, (set = new Set()));
  set.add(listener);
  if (ticker === undefined) {
    ticker = window.setInterval(tick, 1000);
    // Al volver a la app, si ya tocaba, foto enseguida (sin esperar al siguiente segundo).
    if (!listeningVisibility) {
      listeningVisibility = true;
      document.addEventListener('visibilitychange', tick);
    }
  }
  // Primera vez (o hace ≥ 10 s): foto ya, sin esperar al siguiente segundo.
  queueMicrotask(tick);
  return () => {
    set.delete(listener);
    if (set.size === 0) subscribers.delete(id);
    if (subscribers.size === 0 && ticker !== undefined) {
      window.clearInterval(ticker);
      ticker = undefined;
    }
  };
}

/** La foto actual de una cámara (compartida entre la tarjeta y la vista grande). */
export function useSnapshot(entityId: string, entity: HassEntity | undefined) {
  // La dirección lleva un token que HA cambia cada pocos minutos: se guarda siempre la última.
  const url = pictureUrl(entity);
  urls.set(entityId, url);
  const sub = useCallback((l: () => void) => subscribe(entityId, l), [entityId]);
  const snap = useSyncExternalStore(sub, () => snaps.get(entityId) ?? EMPTY);
  return { ...snap, hasPicture: url !== null };
}

/** "ahora", "2 s", "1 min". */
export function ageText(sec: number): string {
  if (sec < 2) return 'ahora';
  if (sec < 60) return `${sec} s`;
  return `${Math.floor(sec / 60)} min`;
}

/** Segundos desde `since`, actualizado cada segundo. */
function useAge(since: number | null): string {
  const [, force] = useState(0);
  useEffect(() => {
    if (since === null) return;
    const t = window.setInterval(() => force((n) => n + 1), 1000);
    return () => window.clearInterval(t);
  }, [since]);
  if (since === null) return '';
  return ageText(Math.max(0, Math.floor((Date.now() - since) / 1000)));
}

function NoImage({ entity, hasPicture }: { entity?: HassEntity; hasPicture: boolean }) {
  return (
    <div className="camera__empty">
      <Icon path={mdiCctv} size={32} />
      <span>{isUnavailable(entity) ? 'Sin respuesta' : hasPicture ? 'Cargando…' : 'Sin imagen'}</span>
    </div>
  );
}

/** La tarjeta del panel. */
export function CameraTile({ cfg, entity }: { cfg: EntityConfig; entity?: HassEntity }) {
  const { src, loadedAt, hasPicture } = useSnapshot(cfg.entityId, entity);
  const age = useAge(loadedAt);
  return (
    <>
      {src && hasPicture ? (
        <img key={src} className="camera__img" src={src} alt="" draggable={false} />
      ) : (
        <NoImage entity={entity} hasPicture={hasPicture} />
      )}
      <span className="camera__name">{cfg.name}</span>
      {src && age && <span className="camera__age">{age}</span>}
    </>
  );
}

/**
 * Botón bajo la cámara para manejar un accesorio (p. ej. el lock que abre el portal).
 * Se ve como una tarjeta de Casa: círculo con el icono, nombre y estado.
 */
export function CameraAccessory({ entityId }: { entityId: string }) {
  const entity = useEntity(entityId);
  const pending = usePending(entityId);
  const kind = kindFor(entity, entityId) ?? 'switch';
  const fake = { entityId, kind } as EntityConfig;
  const on = isOn(fake, entity);
  const icon = useTileIcon((entity?.attributes.icon as string | undefined) ?? null, entity, entityId, on);
  const look = tileLook({ ...fake, color: null, alwaysColor: false } as EntityConfig, entity);
  const unavailable = isUnavailable(entity);
  return (
    <button
      type="button"
      className={`accessory ${on ? 'tile--on' : 'tile--off'}`}
      style={{ background: look.tileBg }}
      disabled={unavailable}
      onClick={() => pressAccessory(entityId, entity)}
    >
      <span className="tile__icon" style={{ background: look.circleBg, color: look.iconColor, boxShadow: look.circleHalo }}>
        <Icon path={icon} size={24} />
      </span>
      <span className="tile__text">
        <span className="tile__name">{friendlyName(entity, entityId)}</span>
        <span className="tile__state">
          {kind === 'action' && !unavailable ? 'Pulsar' : stateText(fake, entity, pending)}
        </span>
      </span>
    </button>
  );
}

/** Directo MJPEG de HA (funciona con cualquier navegador en un simple <img>). */
function streamUrl(entityId: string, entity: HassEntity | undefined): string | null {
  const base = haBaseUrl();
  const token = entity?.attributes.access_token;
  if (!base || typeof token !== 'string' || isUnavailable(entity)) return null;
  return `${base}/api/camera_proxy_stream/${entityId}?token=${encodeURIComponent(token)}`;
}

/** La vista grande al tocar la cámara: directo encima, la última foto debajo. */
export function CameraLive({ cfg, entity }: { cfg: EntityConfig; entity?: HassEntity }) {
  const { src, loadedAt, hasPicture } = useSnapshot(cfg.entityId, entity);
  const age = useAge(loadedAt);
  // La dirección del directo se fija al abrir: si cambiara, el vídeo se cortaría.
  const [live] = useState(() => streamUrl(cfg.entityId, entity));
  const [liveOk, setLiveOk] = useState<boolean | null>(live ? null : false);
  const liveRef = useRef<HTMLImageElement>(null);

  // Algunos navegadores no avisan cuando llega el primer fotograma del directo:
  // si en 4 s no ha dado error, damos el directo por bueno.
  useEffect(() => {
    if (liveOk !== null) return;
    const t = window.setTimeout(() => setLiveOk((v) => (v === null ? true : v)), 4000);
    return () => window.clearTimeout(t);
  }, [liveOk]);

  // Al cerrar, cortamos la conexión del directo (si no, algunos navegadores la dejan abierta).
  useEffect(() => {
    const el = liveRef.current;
    return () => {
      if (el) el.src = '';
    };
  }, []);

  return (
    <div className="camera-live">
      {src && hasPicture ? (
        <img className="camera__img" src={src} alt="" draggable={false} />
      ) : (
        <NoImage entity={entity} hasPicture={hasPicture} />
      )}
      {live && liveOk !== false && (
        <img
          ref={liveRef}
          className="camera__img camera__img--live"
          src={live}
          alt=""
          draggable={false}
          onLoad={() => setLiveOk(true)}
          onError={() => setLiveOk(false)}
        />
      )}
      <span className="camera__age">
        {liveOk ? (
          <>
            <span className="camera__dot" /> En directo
          </>
        ) : liveOk === null ? (
          'Conectando…'
        ) : age ? (
          `Foto · ${age}`
        ) : (
          ''
        )}
      </span>
    </div>
  );
}
