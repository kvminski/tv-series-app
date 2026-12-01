
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { from as copyFrom } from 'pg-copy-streams';

export function encodeCopyValue(value) {
    if (value === null) {
        return '\\N';
    }

    if (value === undefined) {
        throw new TypeError(
            'COPY value cannot be undefined'
        );
    }

    return String(value)
        .replaceAll('\\', '\\\\')
        .replaceAll('\t', '\\t')
        .replaceAll('\n', '\\n')
        .replaceAll('\r', '\\r');
}

export function encodeCopyRow(values) {
    return values
        .map(encodeCopyValue)
        .join('\t') + '\n';
}

export async function copyRows(
    client,
    copySql,
    rows
) {
    async function* encodeRows() {
        for await (const row of rows) {
            yield encodeCopyRow(row);
        }
    }

    const source = Readable.from(encodeRows());

    const destination = client.query(
        copyFrom(copySql)
    );

    await pipeline(source, destination);
}
