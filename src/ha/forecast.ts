// Previsión del tiempo compartida: la tarjeta grande del panel y la vista abierta
// usan la misma, se pide una vez y se refresca cada 20 minutos.
import { useEffect, useState } from 'react';
import { fetchForecast, type ForecastDay, type ForecastType } from './store';

const REFRESH_MS = 20 * 60_000;
const cache = new Map<string, { at: number; data: ForecastDay[]; pending?: Promise<ForecastDay[]> }>();

function load(entityId: string, type: ForecastType): Promise<ForecastDay[]> {
  const key = `${entityId}|${type}`;
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < REFRESH_MS) return Promise.resolve(hit.data);
  if (hit?.pending) return hit.pending;
  const pending = fetchForecast(entityId, type).then((data) => {
    cache.set(key, { at: Date.now(), data });
    return data;
  });
  cache.set(key, { at: hit?.at ?? 0, data: hit?.data ?? [], pending });
  return pending;
}

export function useForecast(entityId: string | null, type: ForecastType): ForecastDay[] {
  const key = entityId ? `${entityId}|${type}` : '';
  const [data, setData] = useState<ForecastDay[]>(() => (key ? (cache.get(key)?.data ?? []) : []));
  useEffect(() => {
    if (!entityId) return;
    let alive = true;
    const run = () => load(entityId, type).then((d) => alive && setData(d));
    run();
    const t = window.setInterval(run, REFRESH_MS);
    return () => {
      alive = false;
      window.clearInterval(t);
    };
  }, [entityId, type]);
  return data;
}
