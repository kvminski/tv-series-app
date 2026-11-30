import {
    mkdir,
    rmdir,
    writeFile,
    readFile,
    unlink,
} from 'node:fs/promises';
import { join } from 'node:path';

const DATA_DIR = 'data';
const LOCK_DIR = join(DATA_DIR, '.imdb-lock');
const OWNER_FILE = join(LOCK_DIR, 'owner.json');

function isProcessRunning(pid) {
    if (!Number.isSafeInteger(pid) || pid <= 0) {
        throw new Error('Invalid process ID.');
    }

    try {
        process.kill(pid, 0);

        return true;
    } catch (error) {
        if (error.code === 'ESRCH') {
            return false;
        }

        if (error.code === 'EPERM') {
            return true;
        }

        throw error;
    }
}

async function readLockOwner() {
    try {
        const content = await readFile(
            OWNER_FILE,
            'utf8'
        );

        return JSON.parse(content);
    } catch (error) {
        if (
            error.code === 'ENOENT' ||
            error instanceof SyntaxError
        ) {
            return null;
        }

        throw error;
    }
}

export async function acquireLock(operation) {
    await mkdir(DATA_DIR, { recursive: true });

    try {
        await mkdir(LOCK_DIR);
    } catch (error) {
        if (error.code === 'EEXIST') {
    const owner = await readLockOwner();

if (owner) {
    const running = isProcessRunning(owner.pid);

    if (running) {
        throw new Error(
            `IMDb lock is held by PID ${owner.pid}. ` +
            `Operation: ${owner.operation}. ` +
            `Created at: ${owner.createdAt}.`
        );
    }

    throw new Error(
        `Stale IMDb lock detected. ` +
        `PID ${owner.pid} is no longer running. ` +
        `Operation: ${owner.operation}. ` +
        `Created at: ${owner.createdAt}. ` +
        `Manual cleanup is required.`
    );
}

    throw new Error(
        'IMDb lock exists, but owner information ' +
        'is unavailable.'
    );
}

        throw error;
    }

    try {
        const owner = {
            pid: process.pid,
            operation,
            createdAt: new Date().toISOString(),
        };

        await writeFile(
            OWNER_FILE,
            JSON.stringify(owner, null, 4),
            { flag: 'wx' }
        );
    } catch (error) {
        try {
            await unlink(OWNER_FILE);
        } catch (cleanupError) {
            if (cleanupError.code !== 'ENOENT') {
                throw cleanupError;
            }
        }

        await rmdir(LOCK_DIR);

        throw error;
    }
}

export async function releaseLock() {
    await unlink(OWNER_FILE);
    await rmdir(LOCK_DIR);
}

export async function withLock(operation, callback) {
    await acquireLock(operation);

    try {
        return await callback();
    } finally {
        await releaseLock();
    }
}