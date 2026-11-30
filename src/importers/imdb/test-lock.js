import { withLock } from './lock.js';

await withLock('test', async () => {
    console.log('Lock acquired.');

    console.log('Working for 30 seconds...');

    await new Promise(resolve => {
        setTimeout(resolve, 30000);
    });
});

console.log('Lock released.');