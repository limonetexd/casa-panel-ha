// La aplicación: une el panel, la capa del control y las hojas (editar, añadir, ajustes).
// Estado de INTERFAZ (qué está abierto, si estás editando) separado del estado de
// las ENTIDADES (src/ha/store.ts) y de tu configuración (src/dashboard/layout.ts).
import { useMotionValue } from 'motion/react';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { AddSheet } from './components/AddSheet';
import { Dashboard, type Filter } from './components/Dashboard';
import { DetailOverlay } from './components/DetailOverlay';
import { EditSheet } from './components/EditSheet';
import { SectionsSheet } from './components/SectionsSheet';
import { SettingsSheet } from './components/SettingsSheet';
import { SummariesSheet } from './components/SummariesSheet';
import { useDashboard } from './dashboard/model';
import type { Rect } from './ui/geometry';
import { measureTile } from './ui/tileRegistry';

/** Fondo de página: fondo de color (para ver el material), el del tema HA o blanco puro. */
export type PageBackground = 'wallpaper' | 'ha' | 'white';
const BACKGROUNDS: PageBackground[] = ['wallpaper', 'ha', 'white'];

function readBackground(): PageBackground {
  try {
    const saved = localStorage.getItem('hass-page-bg');
    return BACKGROUNDS.includes(saved as PageBackground) ? (saved as PageBackground) : 'wallpaper';
  } catch {
    return 'wallpaper';
  }
}

interface Opened {
  id: string;
  /** Dónde estaba la tarjeta al tocarla (de ahí sale la animación). */
  from: Rect | null;
  /** Centro de la pantalla en el momento de abrir (hacia ahí se hunde el panel). */
  origin: { x: number; y: number };
}

export default function App() {
  const { sections, order, all } = useDashboard();
  const [opened, setOpened] = useState<Opened | null>(null);
  const [background, setBackground] = useState<PageBackground>(readBackground);
  const [editing, setEditing] = useState(false);
  const [editId, setEditId] = useState<string | null>(null);
  /** undefined = hoja cerrada; null = añadir en su zona de HA; string = en esa zona. */
  const [addArea, setAddArea] = useState<string | null | undefined>(undefined);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [sectionsOpen, setSectionsOpen] = useState(false);
  const [summariesOpen, setSummariesOpen] = useState(false);
  const [filter, setFilter] = useState<Filter>(null);
  /** 0 = todo cerrado, 1 = control abierto. Lo comparten panel y capa. */
  const progress = useMotionValue(0);

  useEffect(() => {
    document.documentElement.dataset.bg = background;
    try {
      localStorage.setItem('hass-page-bg', background);
    } catch {
      // Sin almacenamiento (modo privado): no pasa nada.
    }
  }, [background]);

  const open = useCallback((id: string) => {
    // La tarjeta se mide AQUÍ, en el momento exacto del toque (antes de que cambie nada).
    const from = measureTile(id);
    setOpened(
      (current) =>
        current ?? {
          id,
          from,
          origin: { x: document.documentElement.clientWidth / 2, y: window.innerHeight / 2 },
        },
    );
  }, []);
  const closed = useCallback(() => setOpened(null), []);

  const openCfg = opened ? all.find((e) => e.entityId === opened.id) : undefined;
  const shown = useMemo(() => new Set(all.map((c) => c.entityId)), [all]);

  return (
    <>
      <div className="wallpaper" aria-hidden="true" />
      <Dashboard
        sections={sections}
        openId={opened?.id ?? null}
        origin={opened?.origin ?? null}
        editing={editing}
        filter={filter}
        onFilter={setFilter}
        progress={progress}
        onOpen={open}
        onEdit={setEditId}
        onAdd={setAddArea}
        onSections={() => setSectionsOpen(true)}
        onSummaries={() => setSummariesOpen(true)}
        onToggleEditing={() => setEditing((e) => !e)}
        onSettings={() => setSettingsOpen(true)}
      />
      {openCfg && opened && (
        <DetailOverlay
          key={openCfg.entityId}
          cfg={openCfg}
          progress={progress}
          origin={opened.origin}
          from={opened.from}
          onClosed={closed}
        />
      )}
      <EditSheet entityId={editId} sections={sections} order={order} onClose={() => setEditId(null)} />
      <AddSheet open={addArea !== undefined} areaId={addArea ?? null} shown={shown} onClose={() => setAddArea(undefined)} />
      <SectionsSheet open={sectionsOpen} onClose={() => setSectionsOpen(false)} />
      <SummariesSheet open={summariesOpen} onClose={() => setSummariesOpen(false)} />
      <SettingsSheet
        open={settingsOpen}
        background={background}
        onBackground={setBackground}
        onClose={() => setSettingsOpen(false)}
      />
    </>
  );
}
