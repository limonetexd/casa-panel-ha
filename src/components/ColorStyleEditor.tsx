// Elegir el color de algo (como en las tarjetas): una paleta de colores de HA, un color
// propio con el selector, "sin color", y la opción de mantener el color aunque esté apagado.
import { HA_COLORS } from '../ui/palette';

interface Props {
  color?: string;
  alwaysColor?: boolean;
  onChange: (patch: { color?: string; alwaysColor?: boolean }) => void;
  /** Texto del interruptor (por defecto, el de las tarjetas). */
  alwaysLabel?: string;
}

export function ColorStyleEditor({ color, alwaysColor, onChange, alwaysLabel = 'Color aunque esté apagado' }: Props) {
  return (
    <div className="field">
      <div className="chips-row">
        <button
          type="button"
          className={`color-dot color-dot--auto${color ? '' : ' is-active'}`}
          style={{ background: 'rgba(118,118,128,0.5)' }}
          onClick={() => onChange({ color: undefined })}
          aria-label="Sin color"
          title="Sin color"
        >
          –
        </button>
        {HA_COLORS.map((c) => (
          <button
            key={c}
            type="button"
            className={`color-dot${color === c ? ' is-active' : ''}`}
            style={{ background: c }}
            onClick={() => onChange({ color: c })}
            aria-label={`Color ${c}`}
          />
        ))}
        <label className="color-dot color-dot--custom" aria-label="Color personalizado">
          <input type="color" value={color ?? '#ffc107'} onChange={(e) => onChange({ color: e.target.value })} />
        </label>
      </div>
      <div className="entity-row entity-row--toggle">
        <span className="entity-row__text">
          <span className="entity-row__name">{alwaysLabel}</span>
          <span className="entity-row__meta">El círculo se queda de color siempre</span>
        </span>
        <button
          type="button"
          className={`switch${alwaysColor ? ' is-on' : ''}`}
          role="switch"
          aria-checked={Boolean(alwaysColor)}
          aria-label={alwaysLabel}
          disabled={!color}
          onClick={() => onChange({ alwaysColor: !alwaysColor })}
        >
          <span className="switch__knob" />
        </button>
      </div>
    </div>
  );
}
