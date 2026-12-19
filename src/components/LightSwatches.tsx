// Círculos de color debajo del slider de luz: frío, neutro (frío + cálido),
// cálido y un color personalizado. Solo aparecen los que la luz soporta
// según Home Assistant (atributo supported_color_modes).
import type { HassEntity } from 'home-assistant-js-websocket';
import { useState } from 'react';
import { setColorTemp, setRgb } from '../ha/actions';
import { rgba, type RGB } from '../ha/format';
import { clamp } from '../ui/geometry';
import { createThrottle } from '../ui/throttle';

const COLOR_MODES = ['hs', 'xy', 'rgb', 'rgbw', 'rgbww'];

const PRESETS = [
  { label: 'Blanco frío', kelvin: 6500, swatch: '#eaf1ff' },
  { label: 'Blanco neutro', kelvin: 4000, swatch: '#fff3df' },
  { label: 'Blanco cálido', kelvin: 2700, swatch: '#ffd59a' },
];

const toHex = (c: RGB) => '#' + c.map((v) => v.toString(16).padStart(2, '0')).join('');
const fromHex = (hex: string): RGB => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)) as RGB;

interface Props {
  entityId: string;
  entity?: HassEntity;
}

export function LightSwatches({ entityId, entity }: Props) {
  const [throttle] = useState(() => createThrottle(250));
  if (!entity || entity.state === 'unavailable' || entity.state === 'unknown') return null;

  const a = entity.attributes;
  const modes: string[] = Array.isArray(a.supported_color_modes) ? a.supported_color_modes : [];
  const hasTemp = modes.includes('color_temp');
  const hasColor = modes.some((m) => COLOR_MODES.includes(m));
  if (!hasTemp && !hasColor) return null;

  const on = entity.state === 'on';
  const minK: number = typeof a.min_color_temp_kelvin === 'number' ? a.min_color_temp_kelvin : 2000;
  const maxK: number = typeof a.max_color_temp_kelvin === 'number' ? a.max_color_temp_kelvin : 6500;
  const rgb = Array.isArray(a.rgb_color) ? (a.rgb_color as RGB) : null;
  const inColorMode = on && COLOR_MODES.includes(a.color_mode);

  return (
    <div className="swatches">
      {hasTemp &&
        PRESETS.map((p) => {
          const kelvin = clamp(p.kelvin, minK, maxK);
          const active =
            on &&
            a.color_mode === 'color_temp' &&
            typeof a.color_temp_kelvin === 'number' &&
            Math.abs(a.color_temp_kelvin - kelvin) < 250;
          return (
            <button
              key={p.kelvin}
              type="button"
              className={`swatch${active ? ' swatch--active' : ''}`}
              style={{ background: p.swatch }}
              aria-label={p.label}
              onClick={() => setColorTemp(entityId, kelvin)}
            />
          );
        })}
      {hasColor && (
        <label
          className={`swatch swatch--custom${inColorMode ? ' swatch--active' : ''}`}
          style={inColorMode && rgb ? { background: rgba(rgb) } : undefined}
          aria-label="Color personalizado"
        >
          <input
            type="color"
            value={toHex(rgb ?? [255, 255, 255])}
            onChange={(e) => {
              const value = fromHex(e.target.value);
              throttle.run(() => setRgb(entityId, value));
            }}
          />
        </label>
      )}
    </div>
  );
}
