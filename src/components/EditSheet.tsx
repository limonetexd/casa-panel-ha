// Hoja para editar una tarjeta: nombre, icono, color, tamaño, zona y orden.
// Los cambios se ven al momento en el panel de detrás (con animación).
import { motion } from 'motion/react';
import { useRef } from 'react';
import { hideTile, moveTile, resetTile, updateTile, useLayout, type TileSize } from '../dashboard/layout';
import { useAreaChoices, type EntityConfig, type Section } from '../dashboard/model';
import { isOn, rgba, tintColor } from '../ha/format';
import { useMdiPath, useTileIcon } from '../ha/icons';
import { useEntities, useEntity } from '../ha/store';
import { Icon } from './Icon';
import { Sheet } from './Sheet';

/** Paleta de colores de Home Assistant. */
const COLORS = [
  '#ffc107', // amber
  '#ff9800', // orange
  '#ff6f22', // deep orange
  '#f44336', // red
  '#e91e63', // pink
  '#926bc7', // purple
  '#3f51b5', // indigo
  '#2196f3', // blue
  '#03a9f4', // light blue
  '#00bcd4', // cyan
  '#009688', // teal
  '#4caf50', // green
  '#8bc34a', // light green
];

/** Iconos rápidos (puedes escribir cualquier otro "mdi:..."). */
const QUICK_ICONS = [
  'mdi:lightbulb',
  'mdi:lamp',
  'mdi:floor-lamp',
  'mdi:ceiling-light',
  'mdi:led-strip-variant',
  'mdi:garage',
  'mdi:gate',
  'mdi:window-shutter',
  'mdi:television',
  'mdi:fan',
  'mdi:power-socket-eu',
  'mdi:speaker',
];

const SIZES: { value: TileSize; label: string }[] = [
  { value: '2x1', label: 'Normal 2×1' },
  { value: '2x2', label: 'Grande 2×2' },
  { value: '4x4', label: 'Ancha 4×4' },
];

interface Props {
  entityId: string | null;
  sections: Section[];
  order: string[];
  onClose: () => void;
}

export function EditSheet({ entityId, sections, order, onClose }: Props) {
  // Recordamos la última tarjeta para que el contenido no desaparezca mientras la hoja baja.
  const last = useRef<string | null>(null);
  if (entityId) last.current = entityId;
  const shownId = entityId ?? last.current;
  const cfg = shownId ? sections.flatMap((s) => s.items).find((c) => c.entityId === shownId) : undefined;
  return (
    <Sheet open={Boolean(entityId && cfg)} title="Editar tarjeta" onClose={onClose}>
      {cfg && <EditForm cfg={cfg} sections={sections} order={order} onClose={onClose} />}
    </Sheet>
  );
}

function EditForm({
  cfg,
  sections,
  order,
  onClose,
}: {
  cfg: EntityConfig;
  sections: Section[];
  order: string[];
  onClose: () => void;
}) {
  const entity = useEntity(cfg.entityId);
  const layout = useLayout();
  const areas = useAreaChoices();
  const o = layout.overrides[cfg.entityId] ?? {};
  const on = isOn(cfg, entity);
  const preview = useTileIcon(cfg.icon, entity, cfg.entityId, on);
  const autoColor = rgba(tintColor({ ...cfg, color: null }, entity));
  const sameArea = sections.find((s) => s.id === cfg.area)?.items.map((c) => c.entityId) ?? [];
  const index = sameArea.indexOf(cfg.entityId);
  const id = cfg.entityId;

  return (
    <div className="form">
      <p className="form__id">{id}</p>

      <label className="field">
        <span className="field__label">Nombre</span>
        <input
          value={o.name ?? ''}
          placeholder={(entity?.attributes.friendly_name as string | undefined) ?? cfg.name}
          onChange={(e) => updateTile(id, { name: e.target.value })}
        />
      </label>

      <div className="field">
        <span className="field__label">Icono</span>
        <div className="icon-input">
          <span className="icon-input__preview">
            <Icon path={preview} />
          </span>
          <input
            value={o.icon ?? ''}
            placeholder={(entity?.attributes.icon as string | undefined) ?? 'mdi:lightbulb'}
            onChange={(e) => updateTile(id, { icon: e.target.value.trim() })}
          />
        </div>
        <div className="chips-row">
          {QUICK_ICONS.map((name) => (
            <QuickIcon key={name} name={name} active={o.icon === name} onPick={() => updateTile(id, { icon: name })} />
          ))}
        </div>
        <a className="field__hint" href="https://pictogrammers.com/library/mdi/" target="_blank" rel="noreferrer">
          Ver todos los iconos (escribe su nombre como mdi:nombre)
        </a>
      </div>

      <div className="field">
        <span className="field__label">Color</span>
        <div className="chips-row">
          <button
            type="button"
            className={`color-dot color-dot--auto${o.color ? '' : ' is-active'}`}
            style={{ background: autoColor }}
            onClick={() => updateTile(id, { color: undefined })}
            aria-label="Color automático (el de Home Assistant)"
            title="Automático"
          >
            A
          </button>
          {COLORS.map((c) => (
            <button
              key={c}
              type="button"
              className={`color-dot${o.color === c ? ' is-active' : ''}`}
              style={{ background: c }}
              onClick={() => updateTile(id, { color: c })}
              aria-label={`Color ${c}`}
            />
          ))}
          <label className="color-dot color-dot--custom" aria-label="Color personalizado">
            <input type="color" value={o.color ?? '#ffc107'} onChange={(e) => updateTile(id, { color: e.target.value })} />
          </label>
        </div>
        <div className="entity-row entity-row--toggle">
          <span className="entity-row__text">
            <span className="entity-row__name">Color aunque esté apagada</span>
            <span className="entity-row__meta">El círculo se queda de color siempre</span>
          </span>
          <button
            type="button"
            className={`switch${o.alwaysColor ? ' is-on' : ''}`}
            role="switch"
            aria-checked={Boolean(o.alwaysColor)}
            aria-label="Color aunque esté apagada"
            onClick={() => updateTile(id, { alwaysColor: o.alwaysColor ? undefined : true })}
          >
            <span className="switch__knob" />
          </button>
        </div>
      </div>

      {cfg.kind === 'camera' && <AccessoryField id={id} value={o.accessory ?? ''} />}

      <div className="field">
        <span className="field__label">Tamaño</span>
        <div className="segmented">
          {SIZES.map((s) => (
            <button
              key={s.value}
              type="button"
              className={cfg.size === s.value ? 'is-active' : ''}
              onClick={() => updateTile(id, { size: s.value })}
            >
              {cfg.size === s.value && (
                <motion.span layoutId="size-pill" className="segmented__pill" transition={{ type: 'spring', visualDuration: 0.3, bounce: 0.2 }} />
              )}
              <span className="segmented__label">{s.label}</span>
            </button>
          ))}
        </div>
      </div>

      <label className="field">
        <span className="field__label">Zona</span>
        <select value={cfg.area} onChange={(e) => updateTile(id, { area: e.target.value })}>
          {areas.map((a) => (
            <option key={a.id} value={a.id}>
              {a.name}
            </option>
          ))}
        </select>
      </label>

      <div className="field">
        <span className="field__label">Orden</span>
        <div className="button-row">
          <button type="button" disabled={index <= 0} onClick={() => moveTile(id, sameArea, -1, order)}>
            ← Antes
          </button>
          <button type="button" disabled={index < 0 || index >= sameArea.length - 1} onClick={() => moveTile(id, sameArea, 1, order)}>
            Después →
          </button>
        </div>
      </div>

      <div className="button-row button-row--footer">
        <button type="button" onClick={() => resetTile(id)}>
          Restablecer
        </button>
        <button
          type="button"
          className="danger"
          onClick={() => {
            hideTile(id);
            onClose();
          }}
        >
          Quitar del panel
        </button>
      </div>
    </div>
  );
}

/** Cámaras: elige qué entidad (p. ej. un lock) sale como botón debajo de la imagen. */
function AccessoryField({ id, value }: { id: string; value: string }) {
  const entities = useEntities();
  const options = Object.values(entities)
    .filter((e) => ['lock', 'switch', 'button', 'input_button', 'script', 'scene', 'cover', 'input_boolean'].includes(e.entity_id.split('.')[0]))
    .map((e) => ({ id: e.entity_id, name: (e.attributes.friendly_name as string | undefined) ?? e.entity_id }))
    .sort((a, b) => a.name.localeCompare(b.name, 'es'));
  return (
    <label className="field">
      <span className="field__label">Accesorio bajo la cámara</span>
      <select value={value} onChange={(e) => updateTile(id, { accessory: e.target.value })}>
        <option value="">Ninguno</option>
        {value && !options.some((o) => o.id === value) && <option value={value}>{value}</option>}
        {options.map((o) => (
          <option key={o.id} value={o.id}>
            {o.name} ({o.id})
          </option>
        ))}
      </select>
      <span className="field__hint">Sale como botón al abrir la cámara, por ejemplo la cerradura que abre el portal.</span>
    </label>
  );
}

function QuickIcon({ name, active, onPick }: { name: string; active: boolean; onPick: () => void }) {
  const path = useMdiPath(name);
  return (
    <button type="button" className={`icon-choice${active ? ' is-active' : ''}`} onClick={onPick} aria-label={name} title={name}>
      {path && <Icon path={path} size={22} />}
    </button>
  );
}
