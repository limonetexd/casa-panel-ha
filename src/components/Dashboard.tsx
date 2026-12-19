// El panel: cabecera, burbujas de resumen, secciones por zona y botón de ajustes.
// Responsive como HA: solo cambia cuántas secciones caben por fila;
// el tamaño de las tarjetas es siempre el mismo.
import { mdiCheck, mdiChevronRight, mdiCogOutline, mdiHomeGroup, mdiPencilOutline, mdiPlus } from '@mdi/js';
import { AnimatePresence, LayoutGroup, motion, useTransform, type MotionValue } from 'motion/react';
import { useEffect, useMemo, useState } from 'react';
import type { Section } from '../dashboard/model';
import {
  useActionError,
  useConnError,
  useConnNotice,
  useEntities,
  useHomeName,
  useRegistryTried,
  useStatus,
  type ConnStatus,
} from '../ha/store';
import { useMdiPath } from '../ha/icons';
import { BACKGROUND_SCALE, TILE_HEIGHT, TILE_RADIUS } from '../ui/geometry';
import { Icon } from './Icon';
import { matchesSummary, Summaries } from './Summaries';
import { useEditVersion, useFirstSyncDone, useLayout } from '../dashboard/layout';
import { useShowHomeName } from '../ui/prefs';
import { Tile } from './Tile';

/** Filtro activo: por burbuja (Luces, Persianas…) o por zona (tocando su título). */
export type Filter = { kind: 'summary' | 'area'; id: string } | null;

const isAreaFilter = (f: Filter, id: string) => f?.kind === 'area' && f.id === id;

/** Muelle de los reordenamientos (filtrar, cambiar tamaño u orden). */
const LAYOUT_SPRING = { type: 'spring', visualDuration: 0.38, bounce: 0.12 } as const;
const INSTANT = { duration: 0 } as const;

/**
 * ¿Ya se puede dibujar el panel? Esperamos a tener los estados, las habitaciones de HA y
 * la configuración sincronizada. Antes se dibujaba con lo que hubiera y, al llegar el
 * resto, las tarjetas cambiaban de habitación de golpe (entraban con animación y a veces
 * se quedaban duplicadas). Si algo tarda demasiado, se dibuja igual a los 6 s.
 */
function useBootReady() {
  const entitiesLoaded = Object.keys(useEntities()).length > 0;
  const registryTried = useRegistryTried();
  const synced = useFirstSyncDone();
  const status = useStatus();
  const [timedOut, setTimedOut] = useState(false);
  useEffect(() => {
    const t = window.setTimeout(() => setTimedOut(true), 6000);
    return () => window.clearTimeout(t);
  }, []);
  const [ready, setReady] = useState(false);
  // Una vez listo, se queda listo (una reconexión no debe esconder el panel).
  if (!ready && (timedOut || status === 'error' || (entitiesLoaded && registryTried && synced))) setReady(true);
  return ready;
}

const STATUS_TEXT: Record<ConnStatus, string | null> = {
  connecting: 'Conectando…',
  reconnecting: 'Reconectando…',
  connected: null,
  demo: 'Modo demo',
  error: 'Sin conexión',
};

interface Props {
  sections: Section[];
  openId: string | null;
  /** Centro de la pantalla al abrir (en coordenadas de pantalla). */
  origin: { x: number; y: number } | null;
  editing: boolean;
  filter: Filter;
  onFilter: (f: Filter) => void;
  progress: MotionValue<number>;
  onOpen: (entityId: string) => void;
  onEdit: (entityId: string) => void;
  onAdd: (areaId: string | null) => void;
  onSections: () => void;
  onSummaries: () => void;
  onToggleEditing: () => void;
  onSettings: () => void;
}

export function Dashboard({
  sections,
  openId,
  origin,
  editing,
  filter,
  onFilter,
  progress,
  onOpen,
  onEdit,
  onAdd,
  onSections,
  onSummaries,
  onToggleEditing,
  onSettings,
}: Props) {
  const layout = useLayout();
  // Solo se anima lo que cambias TÚ (filtro, modo editar, tamaño, orden, añadir…), durante
  // un momento después del cambio. Lo que llega solo (HA, la sincronización, la carga) se
  // coloca al instante: esas animaciones eran las que dejaban tarjetas descolocadas o
  // "duplicadas". Con un control abierto tampoco se anima (el panel está encogido).
  const editVersion = useEditVersion();
  const changeKey = `${filter?.kind ?? ''}:${filter?.id ?? ''}|${editing}|${editVersion}`;
  const [prevKey, setPrevKey] = useState(changeKey);
  const [userChange, setUserChange] = useState(false);
  if (prevKey !== changeKey) {
    setPrevKey(changeKey);
    setUserChange(true);
  }
  useEffect(() => {
    if (!userChange) return;
    const t = window.setTimeout(() => setUserChange(false), 900);
    return () => window.clearTimeout(t);
  }, [userChange, changeKey]);
  const animateLayout = openId === null && userChange;
  const ready = useBootReady();
  const visible = useMemo(() => {
    let list = sections;
    // En modo editar se ven también tus habitaciones vacías (para poder llenarlas).
    if (editing) {
      const shown = new Set(sections.map((s) => s.id));
      const empty = layout.customAreas.filter((a) => !shown.has(a.id)).map((a) => ({ ...a, items: [] }));
      list = [...sections, ...empty];
    }
    if (!filter) return list;
    if (filter.kind === 'area') return list.filter((s) => s.id === filter.id);
    return list
      .map((s) => ({ ...s, items: s.items.filter((c) => matchesSummary(c, filter.id, layout)) }))
      .filter((s) => s.items.length > 0);
  }, [sections, filter, editing, layout]);
  const status = useStatus();
  const error = useConnError();
  const homeName = useHomeName();
  const showTitle = useShowHomeName();
  const notice = useConnNotice();
  const actionError = useActionError();
  // Hasta que HA mande los estados no decimos "no hay nada" (antes parpadeaba al cargar).
  const loaded = Object.keys(useEntities()).length > 0;
  // Al abrir: el panel se hunde hacia atrás (se encoge un 6 %),
  // y cabecera y botón inferior se desvanecen.
  const scale = useTransform(progress, [0, 1], [1, BACKGROUND_SCALE], { clamp: false });
  const chromeOpacity = useTransform(progress, [0, 0.5], [1, 0]);
  const statusText = STATUS_TEXT[status];
  // El punto hacia el que se hunde es el centro de la pantalla (contando el scroll).
  const transformOrigin = origin ? `${origin.x}px ${window.scrollY + origin.y}px` : '50% 50%';
  let tileIndex = 0;

  return (
    <>
      <motion.div className="page" style={{ scale, transformOrigin }}>
        {(showTitle || statusText || editing) && (
        <motion.header className="topbar" style={{ opacity: chromeOpacity }}>
          {showTitle && <h1 className="topbar__title">{homeName}</h1>}
          {statusText && <span className={`chip chip--${status}`}>{statusText}</span>}
          <span className="topbar__spacer" />
          <AnimatePresence initial={false}>
            {editing && (
              <motion.button
                key="sections"
                type="button"
                className="round-button"
                initial={{ opacity: 0, scale: 0.6 }}
                animate={{ opacity: 1, scale: 1 }}
                exit={{ opacity: 0, scale: 0.6 }}
                onClick={onSections}
                aria-label="Mostrar u ocultar habitaciones"
              >
                <Icon path={mdiHomeGroup} />
              </motion.button>
            )}
            {editing && (
              <motion.button
                key="add"
                type="button"
                className="round-button"
                initial={{ opacity: 0, scale: 0.6 }}
                animate={{ opacity: 1, scale: 1 }}
                exit={{ opacity: 0, scale: 0.6 }}
                onClick={() => onAdd(null)}
                aria-label="Añadir al panel"
              >
                <Icon path={mdiPlus} />
              </motion.button>
            )}
          </AnimatePresence>
        </motion.header>
        )}

        {error && <div className="banner">{error}</div>}
        {!error && notice && <div className="banner banner--info">{notice}</div>}
        {actionError && <div className="banner">{actionError}</div>}

        {/* Las burbujas se quedan y se desenfocan con el fondo (antes desaparecían). */}
        <div>
          <Summaries
            active={filter?.kind === 'summary' ? filter.id : null}
            onToggle={(id) =>
              onFilter(filter?.kind === 'summary' && filter.id === id ? null : { kind: 'summary', id })
            }
            editing={editing}
            onEditSummaries={onSummaries}
          />
        </div>

        <LayoutGroup>
        <main className="sections">
          <AnimatePresence initial={false} mode="popLayout">
          {ready && visible.map((section) => (
            <motion.section
              className="section"
              key={section.id}
              layout
              initial={animateLayout ? { opacity: 0, scale: 0.96 } : false}
              animate={{ opacity: 1, scale: 1 }}
              exit={animateLayout ? { opacity: 0, scale: 0.96 } : undefined}
              transition={animateLayout ? LAYOUT_SPRING : INSTANT}
            >
              <motion.button
                type="button"
                layout="position"
                transition={animateLayout ? LAYOUT_SPRING : INSTANT}
                className="section__title"
                onClick={() => onFilter(isAreaFilter(filter, section.id) ? null : { kind: 'area', id: section.id })}
                aria-pressed={isAreaFilter(filter, section.id)}
              >
                <AreaIcon icon={section.icon} />
                <span>{section.name}</span>
                <motion.span
                  className="section__chevron"
                  animate={{ rotate: isAreaFilter(filter, section.id) ? 90 : 0 }}
                  transition={LAYOUT_SPRING}
                >
                  <Icon path={mdiChevronRight} size={22} />
                </motion.span>
              </motion.button>
              <div className="section__grid">
                <AnimatePresence initial={false} mode="popLayout">
                  {section.items.map((cfg) => (
                    <Tile
                      key={cfg.entityId}
                      cfg={cfg}
                      index={tileIndex++}
                      hidden={openId === cfg.entityId}
                      editing={editing}
                      animateLayout={animateLayout}
                      onOpen={onOpen}
                      onEdit={onEdit}
                    />
                  ))}
                </AnimatePresence>
                <AnimatePresence>
                  {editing && (
                    <motion.button
                      key="add"
                      type="button"
                      className="tile tile--add squircle"
                      style={{ height: TILE_HEIGHT, borderRadius: TILE_RADIUS }}
                      initial={{ opacity: 0, scale: 0.9 }}
                      animate={{ opacity: 1, scale: 1 }}
                      exit={{ opacity: 0, scale: 0.9 }}
                      onClick={() => onAdd(section.id)}
                    >
                      <Icon path={mdiPlus} size={20} />
                      <span>Añadir</span>
                    </motion.button>
                  )}
                </AnimatePresence>
              </div>
            </motion.section>
          ))}
          </AnimatePresence>
          {filter && visible.length === 0 && (
            <div className="empty">
              <p>No hay tarjetas de este tipo en el panel.</p>
              <button type="button" className="primary" onClick={() => onFilter(null)}>
                Mostrar todo
              </button>
            </div>
          )}
          {sections.length === 0 && loaded && ready && (
            <div className="empty">
              <p>No hay nada en el panel todavía.</p>
              <button type="button" className="primary" onClick={() => onAdd(null)}>
                Añadir desde Home Assistant
              </button>
            </div>
          )}
        </main>
        </LayoutGroup>
      </motion.div>

      <motion.div className="fabs" style={{ opacity: chromeOpacity }}>
        <motion.button
          type="button"
          className={`fab${editing ? ' fab--active' : ''}`}
          onClick={onToggleEditing}
          aria-label={editing ? 'Terminar de editar' : 'Editar panel'}
          whileTap={{ scale: 0.9 }}
        >
          <Icon path={editing ? mdiCheck : mdiPencilOutline} />
        </motion.button>
        <motion.button type="button" className="fab" onClick={onSettings} aria-label="Ajustes" whileTap={{ scale: 0.9 }}>
          <Icon path={mdiCogOutline} />
        </motion.button>
      </motion.div>
    </>
  );
}

function AreaIcon({ icon }: { icon: string | null }) {
  const path = useMdiPath(icon);
  return path ? <Icon path={path} size={20} /> : null;
}
