import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { viteSingleFile } from 'vite-plugin-singlefile';

// `--mode demo`: API yerine tarayıcıda çalışan örnek veriyle tek dosyalık önizleme üretir.
export default defineConfig(({ mode }) => ({
  plugins: mode === 'demo' ? [react(), viteSingleFile()] : [react()],
  define: { __DEMO__: JSON.stringify(mode === 'demo') },
  build: { outDir: mode === 'demo' ? 'dist-demo' : 'dist' },
  server: {
    proxy: Object.fromEntries(
      ['/auth', '/ben', '/firmalar', '/saglik'].map((p) => [p, 'http://localhost:3000']),
    ),
  },
}));
