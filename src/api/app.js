import express from 'express';

import pool from '../db.js';
import rankingsRouter from './routes/rankings.js';

import {
    notFoundHandler,
    errorHandler,
} from './middleware/error-handler.js';

const app = express();

app.disable('x-powered-by');

app.get('/api/health', (req, res) => {
    res.status(200).json({
        status: 'ok',
        service: 'tv-series-api',
    });
});

app.get('/api/health/db', async (req, res) => {
    try {
        await pool.query('SELECT 1;');

        res.status(200).json({
            status: 'ok',
            database: 'connected',
        });

    } catch (error) {
        console.error('Database health check failed:', error);

        res.status(503).json({
            status: 'error',
            database: 'unavailable',
        });
    }
});

app.use('/api/rankings', rankingsRouter);

app.use(notFoundHandler);
app.use(errorHandler);

export default app;