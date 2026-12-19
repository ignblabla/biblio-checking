import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

// En local, Vite redirige /api a la API (D-F00-07); en la demo, la API sirve la web en el mismo origen.
export default defineConfig({
  plugins: [react()],
  server: {
    proxy: {
      '/api': 'http://localhost:3000',
    },
  },
});
