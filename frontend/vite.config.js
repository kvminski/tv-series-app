import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

export default defineConfig({
    devtools: {
        apply: 'serve',
    },

    plugins: [
        react(),
    ],

    server: {
        host: '127.0.0.1',
        port: 5173,
        strictPort: true,

        proxy: {
            "/artwork": {
                target: "http://127.0.0.1:3000",
                changeOrigin: true,
            },
            '/api': {
                target: 'http://127.0.0.1:3000',
                changeOrigin: true,
            },
        },
    },
});