import react from '@vitejs/plugin-react';
import { defineConfig } from 'vitest/config';

export default defineConfig({
    plugins: [
        react(),
    ],

    test: {
        environment: 'jsdom',

        setupFiles: [
            './src/test/setup.js',
        ],

        include: [
            'src/**/*.test.{js,jsx}',
        ],

        globals: false,

        clearMocks: true,
        restoreMocks: true,
        unstubGlobals: true,

        coverage: {
            provider: 'v8',

            reporter: [
                'text',
                'html',
                'json-summary',
            ],

            reportsDirectory: './coverage',

            include: [
                'src/**/*.{js,jsx}',
            ],

            exclude: [
                'src/**/*.test.{js,jsx}',
                'src/**/*.spec.{js,jsx}',
                'src/test/**',
                'src/main.jsx',
            ],

            thresholds: {
                statements: 95,
                branches: 95,
                functions: 100,
                lines: 95,
            },
        },
    },
});