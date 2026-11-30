import { spawn } from 'node:child_process';
import { createWriteStream } from 'node:fs';
import { pipeline } from 'node:stream/promises';
import { mkdir, rename, rm, stat, mkdtemp } from 'node:fs/promises';
import { join } from 'node:path';

const BACKUP_DIR = 'backups';

function createBackupPath() {
    const timestamp = new Date()
        .toISOString()
        .replace(/[:.]/g, '-');

    const filename = `tv_series_${timestamp}.dump`;

    return join(BACKUP_DIR, filename);
}

async function dumpDatabase(filePath) {
    const child = spawn('docker', [
        'compose',
        'exec',
        '-T',
        'db',
        'pg_dump',
        '-U',
        process.env.POSTGRES_USER,
        '-d',
        process.env.POSTGRES_DB,
        '-Fc',
    ], {
        stdio: ['ignore', 'pipe', 'inherit'],
    });

    const completion = new Promise((resolve, reject) => {
        child.once('error', reject);

        child.once('close', (code, signal) => {
            if (code === 0) {
                resolve();
            } else {
                reject(new Error(
                    `pg_dump failed: code=${code}, signal=${signal}`
                ));
            }
        });
    });

    const writing = pipeline(
        child.stdout,
        createWriteStream(filePath, {
            flags: 'wx',
            mode: 0o600,
        })
    );

    try {
        await Promise.all([completion, writing]);
    } catch (error) {
        child.kill();

        await Promise.allSettled([completion, writing]);

        throw error;
    }
}

async function backupDatabase() {
    await mkdir(BACKUP_DIR, { recursive: true });

    const backupPath = createBackupPath();
    const tempDir = await mkdtemp(join(BACKUP_DIR, '.tmp-'));
    const tempPath = join(tempDir, 'backup.dump.part');

    try {
        console.log('Creating database backup...');
        console.time('Database backup');

        await dumpDatabase(tempPath);

        const info = await stat(tempPath);

        await rename(tempPath, backupPath);

        const sizeMB = info.size / 1024 / 1024;

        console.log(`Backup saved: ${backupPath}`);
        console.log(`Backup size: ${sizeMB.toFixed(2)} MiB`);
    } finally {
        await rm(tempDir, { recursive: true, force: true });
        console.timeEnd('Database backup');
    }
}

try {
    await backupDatabase();
} catch (error) {
    console.error('Database backup failed:', error.message);
    process.exitCode = 1;
}