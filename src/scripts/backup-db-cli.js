import { backupDatabase } from './backup-db.js';

try {
    console.time('Database backup');

    await backupDatabase();
} catch (error) {
    console.error('Database backup failed:', error.message);

    process.exitCode = 1;
} finally {
    console.timeEnd('Database backup');
}