import { createReadStream } from 'node:fs';
import { createGunzip } from 'node:zlib';
import { pipeline } from 'node:stream/promises';
import { parse } from 'csv-parse';

export async function* readTsv(filePath) {
    const parser = parse({
        delimiter: '\t',
        columns: true,
        quote: false,
    });

    const controller = new AbortController();

    const processing = pipeline(
        createReadStream(filePath),
        createGunzip(),
        parser,
        { signal: controller.signal }
    );

    processing.catch(() => {});

    try {
        for await (const record of parser.iterator({
            destroyOnReturn: false,
        })) {
            yield record;
        }

        await processing;
    } finally {
        controller.abort();

        try {
            await processing;
        } catch (error) {
            if (error.code !== 'ABORT_ERR') {
                throw error;
            }
        }
    }
}