import { realpath } from 'node:fs/promises';
import { join } from 'node:path';
import { readTsv } from './read-tsv.js';
import { withLock } from './lock.js';

await withLock('test-read-tsv', async () => {
    const snapshotPath = await realpath('data/current');

    console.log(`Using IMDb snapshot: ${snapshotPath}`);

    const files = [
        'title.basics.tsv.gz',
        'title.ratings.tsv.gz',
        'title.akas.tsv.gz',
    ];

    for (const filename of files) {
        const filePath = join(snapshotPath, filename);

        console.log(`\nReading: ${filePath}`);

        let count = 0;

        for await (const record of readTsv(filePath)) {
            console.log(record);

            count++;

            if (count === 5) {
                break;
            }
        }
    }
});