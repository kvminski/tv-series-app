import { withLock } from './lock.js';
import { downloadDatasets } from './download.js';

try {
    console.time('IMDb download');

    await withLock('download', downloadDatasets);
} catch (error) {
    console.error('IMDb download failed:', error.message);

    process.exitCode = 1;
} finally {
    console.timeEnd('IMDb download');
}