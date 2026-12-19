// Hoja para añadir entidades de Home Assistant al panel, con buscador.
import { AnimatePresence, motion } from 'motion/react';
import { useMemo, useState } from 'react';
import { addTile } from '../dashboard/layout';
import { kindFor } from '../dashboard/model';
import { isOn } from '../ha/format';
import { useTileIcon } from '../ha/icons';
import { useAreas, useEntities, useMeta } from '../ha/store';
import { Icon } from './Icon';
import { Sheet } from './Sheet';

interface Props {
  open: boolean;
  /** Zona donde se añadirá (null = la que tenga en HA). */
  areaId: string | null;
  /** Entidades que ya están en el panel. */
  shown: Set<string>;
  onClose: () => void;
}

export function AddSheet({ open, areaId, shown, onClose }: Props) {
  const entities = useEntities();
  const meta = useMeta();
  const areas = useAreas();
  const [query, setQuery] = useState('');

  const candidates = useMemo(() => {
    const q = query.trim().toLowerCase();
    const areaName = new Map(areas.map((a) => [a.id, a.name]));
    return Object.values(entities)
      .filter((e) => !shown.has(e.entity_id) && kindFor(e, e.entity_id))
      .map((e) => ({
        id: e.entity_id,
        name: (e.attributes.friendly_name as string | undefined) ?? e.entity_id,
        area: areaName.get(meta[e.entity_id]?.area ?? '') ?? 'Sin zona',
      }))
      .filter((c) => !q || c.name.toLowerCase().includes(q) || c.id.includes(q) || c.area.toLowerCase().includes(q))
      .sort((a, b) => a.name.localeCompare(b.name, 'es'))
      .slice(0, 80);
  }, [entities, meta, areas, shown, query]);

  return (
    <Sheet open={open} title="Añadir al panel" onClose={onClose}>
      <input
        className="search"
        type="search"
        placeholder="Buscar en Home Assistant…"
        value={query}
        onChange={(e) => setQuery(e.target.value)}
      />
      <ul className="entity-list">
        <AnimatePresence initial={false}>
          {candidates.map((c) => (
            <motion.li
              key={c.id}
              layout
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, x: 40, transition: { duration: 0.2 } }}
              transition={{ type: 'spring', visualDuration: 0.3, bounce: 0.1 }}
            >
              <button type="button" className="entity-row" onClick={() => addTile(c.id, areaId ?? meta[c.id]?.area ?? null)}>
                <EntityIcon id={c.id} />
                <span className="entity-row__text">
                  <span className="entity-row__name">{c.name}</span>
                  <span className="entity-row__meta">
                    {c.area} · {c.id}
                  </span>
                </span>
                <span className="entity-row__add" aria-hidden="true">
                  +
                </span>
              </button>
            </motion.li>
          ))}
        </AnimatePresence>
        {candidates.length === 0 && <li className="entity-list__empty">No hay más entidades que añadir.</li>}
      </ul>
    </Sheet>
  );
}

function EntityIcon({ id }: { id: string }) {
  const entities = useEntities();
  const e = entities[id];
  const kind = kindFor(e, id) ?? 'switch';
  const on = isOn({ kind }, e);
  const path = useTileIcon((e?.attributes.icon as string | undefined) ?? null, e, id, on);
  return (
    <span className="entity-row__icon">
      <Icon path={path} size={22} />
    </span>
  );
}
