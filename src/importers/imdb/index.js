import pool from '../../db.js';
import { withLock } from './lock.js';
import { importDatasets } from './import.js';

try {
    console.time('IMDb import');

    await withLock('import', importDatasets);
} catch (error) {
    console.error('IMDb import failed:', error);

    process.exitCode = 1;
} finally {
    console.timeEnd('IMDb import');

    await pool.end();
}