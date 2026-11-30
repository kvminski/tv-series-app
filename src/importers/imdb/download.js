import { createReadStream, createWriteStream } from 'node:fs';
import {
    mkdir,
    stat,
    mkdtemp,
    rm,
    rename,
    symlink,
    readdir,
    realpath,
} from 'node:fs/promises';
import { join, basename, dirname } from 'node:path';
import { Readable, Transform, Writable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { createGunzip } from 'node:zlib';
import { readTsv } from './read-tsv.js';
import { withLock } from './lock.js';
import { randomUUID } from 'node:crypto';

const BASE_URL = 'https://datasets.imdbws.com/';

const DATA_DIR = 'data';

const MAX_SNAPSHOTS = 2;
const SNAPSHOT_NAME_PATTERN =
    /^snapshot-\d{4}-\d{2}-\d{2}T\d{2}-\d{2}-\d{2}-\d{3}Z-[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

const FILES = [
    'title.basics.tsv.gz',
    'title.ratings.tsv.gz',
    'title.akas.tsv.gz',
];

const EXPECTED_HEADERS = {
    'title.basics.tsv.gz': [
        'tconst',
        'titleType',
        'primaryTitle',
        'originalTitle',
        'isAdult',
        'startYear',
        'endYear',
        'runtimeMinutes',
        'genres',
    ],
    'title.ratings.tsv.gz': [
        'tconst',
        'averageRating',
        'numVotes',
    ],
    'title.akas.tsv.gz': [
        'titleId',
        'ordering',
        'title',
        'region',
        'language',
        'types',
        'attributes',
        'isOriginalTitle',
    ],
};

function createSnapshotName() {
    const timestamp = new Date()
        .toISOString()
        .replace(/[:.]/g, '-');

    const uniqueId = randomUUID();

    return `snapshot-${timestamp}-${uniqueId}`;
}

function createProgressStream(totalBytes) {
    let downloadedBytes = 0;
    let lastPercentage = -1;

    return new Transform({
        transform(chunk, encoding, callback) {
            downloadedBytes += chunk.length;

            if (totalBytes > 0) {
                const percentage = Math.floor(
                    downloadedBytes / totalBytes * 100
                );

                if (percentage !== lastPercentage) {
                    process.stdout.write(
                        `\rProgress: ${percentage}%`
                    );

                    lastPercentage = percentage;
                }
            }

            callback(null, chunk);
        },
    });
}

async function verifyFileSize(filePath, expectedBytes) {
    const info = await stat(filePath);

    if (expectedBytes > 0 && info.size !== expectedBytes) {
        throw new Error(
            `File size mismatch: expected ${expectedBytes} bytes, ` +
            `received ${info.size} bytes`
        );
    }

    console.log(`File size verified: ${info.size} bytes`);
}

async function verifyGzip(filePath) {
    const discard = new Writable({
        write(chunk, encoding, callback) {
            callback();
        },
    });

    await pipeline(
        createReadStream(filePath),
        createGunzip(),
        discard
    );

    console.log('Gzip integrity verified');
}

async function verifyTsv(filePath, filename) {
    const expectedHeaders = EXPECTED_HEADERS[filename];

    for await (const record of readTsv(filePath)) {
        const actualHeaders = Object.keys(record);

        const matches =
            actualHeaders.length === expectedHeaders.length &&
            actualHeaders.every(
                (header, index) => header === expectedHeaders[index]
            );

        if (!matches) {
            throw new Error(
                `Unexpected TSV headers in ${filename}`
            );
        }

        console.log('TSV headers verified');

        return;
    }

    throw new Error(`No data records in ${filename}`);
}

async function downloadFile(filename, filePath) {
    const url = new URL(filename, BASE_URL);

    console.log(`Downloading ${filename}...`);

    const response = await fetch(url);

    if (!response.ok) {
        await response.body?.cancel();

        throw new Error(
            `HTTP ${response.status}: ${response.statusText}`
        );
    }

    if (!response.body) {
        throw new Error('Response body is missing');
    }

const totalBytes = Number(
    response.headers.get('content-length')
);

await pipeline(
    Readable.fromWeb(response.body),
    createProgressStream(totalBytes),
    createWriteStream(filePath, {
        flags: 'wx',
    })
);

console.log(`\nDownloaded: ${filePath}`);
await verifyFileSize(filePath, totalBytes);
await verifyGzip(filePath);
await verifyTsv(filePath, filename);
}

async function publishSnapshot(tempDir) {
    const snapshotName = createSnapshotName();
    const snapshotPath = join(DATA_DIR, snapshotName);

    const currentPath = join(DATA_DIR, 'current');

    const nextLinkPath = join(
        DATA_DIR,
        `.current-${randomUUID()}`
    );

    await rename(tempDir, snapshotPath);

    try {
        await symlink(snapshotName, nextLinkPath);

        await rename(nextLinkPath, currentPath);
    } finally {
        await rm(nextLinkPath, { force: true });
    }

    console.log(`Snapshot published: ${snapshotPath}`);

    return snapshotPath;
}

async function listSnapshots() {
    const entries = await readdir(DATA_DIR, {
        withFileTypes: true,
    });

    return entries
        .filter(entry =>
            entry.isDirectory() &&
            SNAPSHOT_NAME_PATTERN.test(entry.name)
        )
        .map(entry => entry.name)
        .sort()
        .reverse();
}

async function getCurrentSnapshot() {
    const dataPath = await realpath(DATA_DIR);

    const currentPath = await realpath(
        join(DATA_DIR, 'current')
    );

    const snapshotName = basename(currentPath);

    if (
        dirname(currentPath) !== dataPath ||
        !SNAPSHOT_NAME_PATTERN.test(snapshotName)
    ) {
        throw new Error('Invalid current snapshot path.');
    }

    const info = await stat(currentPath);

    if (!info.isDirectory()) {
        throw new Error('Current snapshot is not a directory.');
    }

    return snapshotName;
}

async function cleanupSnapshots() {
    const currentSnapshot = await getCurrentSnapshot();
    const snapshots = await listSnapshots();

    if (!snapshots.includes(currentSnapshot)) {
        throw new Error('Current snapshot is missing from the list.');
    }

    const otherSnapshots = snapshots.filter(
        snapshot => snapshot !== currentSnapshot
    );

    const snapshotsToKeep = [
        currentSnapshot,
        ...otherSnapshots.slice(0, MAX_SNAPSHOTS - 1),
    ];

    const snapshotsToRemove = snapshots.filter(
        snapshot => !snapshotsToKeep.includes(snapshot)
    );

    console.log('Snapshots to keep:', snapshotsToKeep);
    console.log('Snapshots to remove:', snapshotsToRemove);
    for (const snapshot of snapshotsToRemove) {
    const snapshotPath = join(DATA_DIR, snapshot);

    await rm(snapshotPath, {
        recursive: true,
        force: false,
    });

    console.log(`Removed snapshot: ${snapshot}`);
}
}

async function downloadDatasets() {
    await mkdir(DATA_DIR, { recursive: true });

    const tempDir = await mkdtemp(
        join(DATA_DIR, '.download-')
    );

    console.log(`Temporary directory: ${tempDir}`);

    try {
        for (const filename of FILES) {
            const filePath = join(tempDir, filename);

            await downloadFile(filename, filePath);

            console.log('');
        }

        console.log('All IMDb datasets downloaded and verified.');
        await publishSnapshot(tempDir);
        await cleanupSnapshots();
    } finally {
        await rm(tempDir, {
            recursive: true,
            force: true,
        });

        console.log('Temporary directory removed.');
    }
}

try {
    console.time('IMDb download');

    await withLock('download', downloadDatasets);
} catch (error) {
    console.error('IMDb download failed:', error.message);
    process.exitCode = 1;
} finally {
    console.timeEnd('IMDb download');
}