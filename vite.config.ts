import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  server: {
    // Servidor de desarrollo
    host: true,
    port: 5173,
    strictPort: true,
    allowedHosts: true,
  },
  preview: {
    // Servidor de vista previa
    host: true,
    port: 5173,
    strictPort: true,
    allowedHosts: true,
  },
});
