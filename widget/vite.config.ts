import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

// One self-contained IIFE (React + CSS inlined), written where the agent serves /widget/v1/widget.js.
export default defineConfig(({ mode }) => ({
  plugins: [react()],
  server: { port: 5174 },
  define: { 'process.env.NODE_ENV': JSON.stringify(mode) },
  build: {
    outDir: '../agent/static/widget/v1',
    emptyOutDir: true,
    minify: true,
    lib: { entry: 'src/main.tsx', formats: ['iife'], name: 'OnlyAgentWidget', fileName: () => 'widget.js' },
  },
}));
