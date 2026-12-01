
import pool from '../../db.js';

import { backupDatabase } from '../../scripts/backup-db.js';

import { withLock } from './lock.js';
import { downloadDatasets } from './download.js';
import { importDatasets } from './import.js';

async function updateDatasets() {
    console.log('Starting IMDb update...');
    console.log(`Target database: ${process.env.POSTGRES_DB}`);

    console.log('\n[1/3] Creating database backup...');

    const backupPath = await backupDatabase();

    console.log('\n[2/3] Downloading IMDb datasets...');

    await downloadDatasets();

    console.log('\n[3/3] Importing IMDb datasets...');

    await importDatasets();

    console.log('\nIMDb update completed successfully.');
    console.log(`Pre-update backup: ${backupPath}`);
}

try {
    console.time('IMDb update');

    await withLock('update', updateDatasets);
} catch (error) {
    console.error('\nIMDb update failed:', error);

    process.exitCode = 1;
} finally {
    console.timeEnd('IMDb update');

    await pool.end();
}
