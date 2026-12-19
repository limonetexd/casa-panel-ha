// Preferencias de ESTE dispositivo (no se sincronizan): se guardan en el navegador.
import { useSyncExternalStore } from 'react';

const KEY_TITLE = 'hass-show-title';
const listeners = new Set<() => void>();

function read(): boolean {
  try {
    return localStorage.getItem(KEY_TITLE) === 'on';
  } catch {
    return false;
  }
}

let showTitle = read();

/** ¿Se ve el nombre de la casa arriba ("Casa")? Por defecto no. */
export function useShowHomeName(): boolean {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => {
        listeners.delete(l);
      };
    },
    () => showTitle,
  );
}

export function setShowHomeName(on: boolean) {
  showTitle = on;
  try {
    localStorage.setItem(KEY_TITLE, on ? 'on' : 'off');
  } catch {
    // nada
  }
  listeners.forEach((l) => l());
}
