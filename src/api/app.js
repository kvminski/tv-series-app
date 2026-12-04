import express from 'express';

import pool from '../db.js';
import rankingsRouter from './routes/rankings.js';
import artworkRouter from "./routes/artwork.js";

import {
    notFoundHandler,
    errorHandler,
} from './middleware/error-handler.js';

import seriesRouter from "./routes/series.js";

const app = express();

app.disable('x-powered-by');

app.use((req, res, next) => {
    res.setHeader("X-Content-Type-Options", "nosniff");
    next();
});

app.use("/api", (req, res, next) => {
    const isHealth =
        req.path === "/health" ||
        req.path.startsWith("/health/");

    res.setHeader(
        "Cache-Control",
        isHealth ? "no-store" : "no-cache"
    );

    next();
});


app.get('/api/health', (req, res) => {
    res.status(200).json({
        status: 'ok',
        service: 'watchlist-api',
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

app.use("/artwork", artworkRouter);

app.use("/api/series", seriesRouter);

app.use(notFoundHandler);
app.use(errorHandler);

export default app;