import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

// En local, Vite redirige /api a la API (D-F00-07); en la demo, la API sirve la web en el mismo origen.
export default defineConfig({
  plugins: [react()],
  server: {
    proxy: {
      '/api': {
        target: 'http://localhost:3000',
        // Vite solo lo añade por su cuenta cuando el proxy se escribe como texto (D-F01-07).
        changeOrigin: true,
        // Envía la IP del navegador en x-forwarded-for: la necesitan los límites de intentos (D-F01-07).
        xfwd: true,
      },
    },
  },
});
