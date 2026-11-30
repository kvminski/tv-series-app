import pool from '../../db.js';
import { importBasics } from './import-basics.js';

try {
    console.time('IMDb import');

    console.log('Importing IMDb basics...');

    await importBasics('data/title.basics.tsv.gz');

    console.log('IMDb import completed successfully.');
} catch (error) {
    console.error('IMDb import failed:', error);
    process.exitCode = 1;
} finally {
    console.timeEnd('IMDb import');
    await pool.end();
}