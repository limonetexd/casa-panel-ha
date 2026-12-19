// Hoja "Resúmenes": elige qué burbujas automáticas se ven arriba y crea las tuyas.
// Una burbuja tuya puede juntar varias entidades (p. ej. "Ventiladores") o ser solo
// una (p. ej. la batería del móvil: entonces muestra su valor).
import { mdiDeleteOutline } from '@mdi/js';
import { useMemo, useState } from 'react';
import {
  deleteCustomSummary,
  saveCustomSummary,
  setSummaryStyle,
  toggleSummary,
  useLayout,
  type CustomSummary,
} from '../dashboard/layout';
import { friendlyName, kindFor } from '../dashboard/model';
import { useMdiPath, useTileIcon } from '../ha/icons';
import { useEntities } from '../ha/store';
import { ColorStyleEditor } from './ColorStyleEditor';
import { Icon } from './Icon';
import { Sheet } from './Sheet';
import { BUILTIN_SUMMARIES } from './Summaries';

interface Props {
  open: boolean;
  onClose: () => void;
}

type Draft = Omit<CustomSummary, 'id'> & { id?: string };

const EMPTY_DRAFT: Draft = { title: '', icon: 'mdi:star-outline', entities: [] };

export function SummariesSheet({ open, onClose }: Props) {
  const layout = useLayout();
  const [draft, setDraft] = useState<Draft | null>(null);
  const [styleOpen, setStyleOpen] = useState<string | null>(null);
  const hidden = new Set(layout.summaries.hidden);

  return (
    <Sheet
      open={open}
      title={draft ? (draft.id ? 'Editar resumen' : 'Nuevo resumen') : 'Resúmenes'}
      onClose={() => {
        // "Listo" también guarda lo que estabas creando (antes se perdía si no pulsabas "Guardar").
        if (draft && draft.title.trim() && draft.entities.length > 0) {
          saveCustomSummary({ ...draft, title: draft.title.trim() });
        }
        setDraft(null);
        onClose();
      }}
    >
      {draft ? (
        <SummaryForm draft={draft} onChange={setDraft} onDone={() => setDraft(null)} />
      ) : (
        <div className="form">
          <div className="field">
            <span className="field__label">Automáticos</span>
            <ul className="entity-list">
              {BUILTIN_SUMMARIES.map((s) => {
                const style = layout.summaries.style[s.id] ?? {};
                const open = styleOpen === s.id;
                return (
                  <li key={s.id}>
                    <div className="entity-row entity-row--toggle">
                      <button type="button" className="entity-row__open" onClick={() => setStyleOpen(open ? null : s.id)}>
                        <span
                          className="entity-row__icon"
                          style={style.color ? { background: style.color, color: '#ffffff' } : undefined}
                        />
                        <span className="entity-row__text">
                          <span className="entity-row__name">{s.title}</span>
                          <span className="entity-row__meta">Toca para elegir el color</span>
                        </span>
                      </button>
                      <button
                        type="button"
                        className={`switch${hidden.has(s.id) ? '' : ' is-on'}`}
                        role="switch"
                        aria-checked={!hidden.has(s.id)}
                        aria-label={`Mostrar ${s.title}`}
                        onClick={() => toggleSummary(s.id)}
                      >
                        <span className="switch__knob" />
                      </button>
                    </div>
                    {open && (
                      <div className="style-panel">
                        <ColorStyleEditor
                          color={style.color}
                          alwaysColor={style.alwaysColor}
                          onChange={(patch) => setSummaryStyle(s.id, patch)}
                        />
                      </div>
                    )}
                  </li>
                );
              })}
            </ul>
          </div>

          <div className="field">
            <span className="field__label">Tuyos</span>
            <ul className="entity-list">
              {layout.summaries.custom.map((s) => (
                <li key={s.id}>
                  <div className="entity-row entity-row--toggle">
                    <button type="button" className="entity-row__open" onClick={() => setDraft(s)}>
                      <span className="entity-row__icon">
                        <MdiIcon name={s.icon} />
                      </span>
                      <span className="entity-row__text">
                        <span className="entity-row__name">{s.title}</span>
                        <span className="entity-row__meta">
                          {s.entities.length === 1 ? '1 entidad' : `${s.entities.length} entidades`}
                        </span>
                      </span>
                    </button>
                    <button
                      type="button"
                      className="icon-button danger"
                      aria-label={`Borrar ${s.title}`}
                      onClick={() => deleteCustomSummary(s.id)}
                    >
                      <Icon path={mdiDeleteOutline} size={22} />
                    </button>
                  </div>
                </li>
              ))}
            </ul>
            <button type="button" className="primary" onClick={() => setDraft({ ...EMPTY_DRAFT })}>
              Crear resumen
            </button>
          </div>
        </div>
      )}
    </Sheet>
  );
}

function SummaryForm({ draft, onChange, onDone }: { draft: Draft; onChange: (d: Draft) => void; onDone: () => void }) {
  const entities = useEntities();
  const [query, setQuery] = useState('');
  const chosen = new Set(draft.entities);

  const candidates = useMemo(() => {
    const q = query.trim().toLowerCase();
    return Object.values(entities)
      .filter((e) => kindFor(e, e.entity_id))
      .map((e) => ({ id: e.entity_id, name: friendlyName(e, e.entity_id) }))
      .filter((c) => chosen.has(c.id) || !q || c.name.toLowerCase().includes(q) || c.id.includes(q))
      // Las elegidas arriba.
      .sort((a, b) => Number(chosen.has(b.id)) - Number(chosen.has(a.id)) || a.name.localeCompare(b.name, 'es'))
      .slice(0, 60);
    // `chosen` se recalcula a partir de draft.entities en cada render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [entities, query, draft.entities]);

  const toggle = (id: string) =>
    onChange({
      ...draft,
      entities: chosen.has(id) ? draft.entities.filter((x) => x !== id) : [...draft.entities, id],
    });

  return (
    <div className="form">
      <label className="field">
        <span className="field__label">Nombre</span>
        <input value={draft.title} placeholder="Ventiladores, Móvil…" onChange={(e) => onChange({ ...draft, title: e.target.value })} />
      </label>
      <div className="field">
        <span className="field__label">Icono</span>
        <div className="icon-input">
          <span className="icon-input__preview">
            <MdiIcon name={draft.icon} />
          </span>
          <input value={draft.icon} placeholder="mdi:fan" onChange={(e) => onChange({ ...draft, icon: e.target.value.trim() })} />
        </div>
      </div>
      <div className="field">
        <span className="field__label">Color</span>
        <ColorStyleEditor
          color={draft.color}
          alwaysColor={draft.alwaysColor}
          onChange={(patch) => onChange({ ...draft, ...patch })}
        />
      </div>      <div className="field">
        <span className="field__label">
          Entidades ({draft.entities.length}) · toca para elegir. Con una sola, la burbuja enseña su valor
        </span>
        <input className="search" type="search" placeholder="Buscar en Home Assistant…" value={query} onChange={(e) => setQuery(e.target.value)} />
        <ul className="entity-list">
          {candidates.map((c) => (
            <li key={c.id}>
              <button type="button" className={`entity-row${chosen.has(c.id) ? ' is-chosen' : ''}`} onClick={() => toggle(c.id)}>
                <EntityIcon id={c.id} />
                <span className="entity-row__text">
                  <span className="entity-row__name">{c.name}</span>
                  <span className="entity-row__meta">{c.id}</span>
                </span>
                <span className={`check${chosen.has(c.id) ? ' is-on' : ''}`} aria-hidden="true">
                  {chosen.has(c.id) ? '✓' : ''}
                </span>
              </button>
            </li>
          ))}
        </ul>
      </div>
      <div className="button-row button-row--footer">
        <button type="button" onClick={onDone}>
          Cancelar
        </button>
        <button
          type="button"
          className="primary"
          disabled={!draft.title.trim() || draft.entities.length === 0}
          onClick={() => {
            saveCustomSummary({ ...draft, title: draft.title.trim() });
            onDone();
          }}
        >
          {/* Antes no decía por qué no se podía guardar: faltaba elegir alguna entidad. */}
          {!draft.title.trim() ? 'Ponle nombre' : draft.entities.length === 0 ? 'Elige una entidad' : 'Guardar'}
        </button>
      </div>
    </div>
  );
}

function MdiIcon({ name }: { name: string }) {
  const path = useMdiPath(name);
  return path ? <Icon path={path} size={22} /> : null;
}

function EntityIcon({ id }: { id: string }) {
  const entities = useEntities();
  const e = entities[id];
  const path = useTileIcon((e?.attributes.icon as string | undefined) ?? null, e, id, false);
  return (
    <span className="entity-row__icon">
      <Icon path={path} size={22} />
    </span>
  );
}
