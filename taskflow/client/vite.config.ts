import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

export default defineConfig({
  plugins: [react(), tailwindcss()],
  // In development, /api goes to the Express server, so the browser sees a single origin.
  server: { proxy: { '/api': 'http://localhost:3000' } },
});
