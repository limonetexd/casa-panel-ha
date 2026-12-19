// Hoja "Habitaciones": crea tus propias habitaciones (secciones) y muestra u
// oculta las que vienen de Home Assistant. Para meter tarjetas en una habitación
// tuya: modo editar → toca la tarjeta → "Zona".
import { mdiChevronDown, mdiChevronUp, mdiDeleteOutline } from '@mdi/js';
import { useState } from 'react';
import {
  createArea,
  deleteArea,
  moveArea,
  resetAreaOrder,
  showAllAreas,
  toggleArea,
  updateArea,
  useLayout,
} from '../dashboard/layout';
import { useSectionChoices } from '../dashboard/model';
import { useMdiPath } from '../ha/icons';
import { Icon } from './Icon';
import { Sheet } from './Sheet';

interface Props {
  open: boolean;
  onClose: () => void;
}

export function SectionsSheet({ open, onClose }: Props) {
  const layout = useLayout();
  const areas = useSectionChoices();
  const [name, setName] = useState('');
  const order = areas.map((a) => a.id);
  const customIds = new Set(layout.customAreas.map((a) => a.id));
  const fromHa = areas.filter((a) => !customIds.has(a.id));
  const anyHidden = fromHa.some((a) => !a.shown);

  return (
    <Sheet open={open} title="Habitaciones" onClose={onClose}>
      <div className="form">
        <div className="field">
          <span className="field__label">Orden de las secciones</span>
          <p className="field__text">Sube o baja una sección para colocarla donde quieras (por ejemplo Garaje antes que Despacho).</p>
          <ul className="entity-list">
            {areas.map((a, i) => (
              <li key={a.id}>
                <div className="entity-row entity-row--toggle">
                  <span className="entity-row__icon">
                    <AreaIcon icon={a.icon} />
                  </span>
                  <span className="entity-row__text">
                    <span className="entity-row__name">{a.name}</span>
                    {!a.shown && <span className="entity-row__meta">Oculta</span>}
                  </span>
                  <button
                    type="button"
                    className="icon-button"
                    aria-label={`Subir ${a.name}`}
                    disabled={i === 0}
                    onClick={() => moveArea(a.id, -1, order)}
                  >
                    <Icon path={mdiChevronUp} size={22} />
                  </button>
                  <button
                    type="button"
                    className="icon-button"
                    aria-label={`Bajar ${a.name}`}
                    disabled={i === areas.length - 1}
                    onClick={() => moveArea(a.id, 1, order)}
                  >
                    <Icon path={mdiChevronDown} size={22} />
                  </button>
                </div>
              </li>
            ))}
          </ul>
          {layout.areaOrder.length > 0 && (
            <div className="button-row">
              <button type="button" onClick={resetAreaOrder}>
                Orden normal
              </button>
            </div>
          )}
        </div>

        <div className="field">
          <span className="field__label">Tus habitaciones</span>
          <p className="field__text">
            Crea una y luego, en modo editar, toca una tarjeta y cambia su "Zona" para meterla dentro.
          </p>
          <ul className="entity-list">
            {layout.customAreas.map((a) => (
              <li key={a.id}>
                <div className="entity-row entity-row--toggle">
                  <span className="entity-row__icon">
                    <AreaIcon icon={a.icon} />
                  </span>
                  <span className="entity-row__text entity-row__text--inputs">
                    <input
                      className="inline-input"
                      value={a.name}
                      aria-label="Nombre de la habitación"
                      onChange={(e) => updateArea(a.id, { name: e.target.value })}
                    />
                    <input
                      className="inline-input inline-input--small"
                      value={a.icon}
                      aria-label="Icono (mdi:...)"
                      onChange={(e) => updateArea(a.id, { icon: e.target.value.trim() })}
                    />
                  </span>
                  <button
                    type="button"
                    className="icon-button danger"
                    aria-label={`Borrar ${a.name}`}
                    onClick={() => deleteArea(a.id)}
                  >
                    <Icon path={mdiDeleteOutline} size={22} />
                  </button>
                </div>
              </li>
            ))}
          </ul>
          <form
            className="icon-input"
            onSubmit={(e) => {
              e.preventDefault();
              if (!name.trim()) return;
              createArea(name);
              setName('');
            }}
          >
            <input value={name} placeholder="Nueva habitación (p. ej. Terraza)" onChange={(e) => setName(e.target.value)} />
            <button type="submit" className="primary" disabled={!name.trim()}>
              Crear
            </button>
          </form>
        </div>

        <div className="field">
          <span className="field__label">De Home Assistant</span>
          <ul className="entity-list">
            {fromHa.map((a) => (
              <li key={a.id}>
                <div className="entity-row entity-row--toggle">
                  <span className="entity-row__icon">
                    <AreaIcon icon={a.icon} />
                  </span>
                  <span className="entity-row__text">
                    <span className="entity-row__name">{a.name}</span>
                    <span className="entity-row__meta">{a.count === 1 ? '1 tarjeta' : `${a.count} tarjetas`}</span>
                  </span>
                  <button
                    type="button"
                    className={`switch${a.shown ? ' is-on' : ''}`}
                    role="switch"
                    aria-checked={a.shown}
                    aria-label={`${a.shown ? 'Ocultar' : 'Mostrar'} ${a.name}`}
                    onClick={() => toggleArea(a.id)}
                  >
                    <span className="switch__knob" />
                  </button>
                </div>
              </li>
            ))}
          </ul>
          {anyHidden && (
            <div className="button-row">
              <button type="button" onClick={showAllAreas}>
                Mostrar todas
              </button>
            </div>
          )}
        </div>
      </div>
    </Sheet>
  );
}

function AreaIcon({ icon }: { icon: string | null }) {
  const path = useMdiPath(icon);
  return path ? <Icon path={path} size={22} /> : null;
}
