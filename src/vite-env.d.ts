/// <reference types="vite/client" />

// Variables del archivo .env que usa el panel.
interface ImportMetaEnv {
  readonly VITE_HA_URL?: string;
  readonly VITE_HA_TOKEN?: string;
  readonly VITE_HA_URL_REMOTE?: string;
  readonly VITE_HA_TOKEN_REMOTE?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
