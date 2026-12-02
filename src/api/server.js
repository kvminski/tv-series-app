import app from './app.js';
import pool from '../db.js';

const HOST = '127.0.0.1';
const PORT = 3000;

pool.on('error', (error) => {
    console.error('Unexpected database pool error:', error);
});

const server = app.listen(PORT, HOST);

server.on('listening', () => {
    console.log('TV Series API started.');
    console.log(`Listening on http://${HOST}:${PORT}`);
});

server.on('error', (error) => {
    console.error('HTTP server error:', error);
    process.exitCode = 1;
});