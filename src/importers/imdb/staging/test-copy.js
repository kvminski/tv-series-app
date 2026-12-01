
import assert from 'node:assert/strict';
import pool from '../../../db.js';

import { copyRows } from './copy.js';

import {
    verifyTestDatabase,
} from './test-helpers/database.js';

const TEST_ROWS = [
    [1, 'Breaking Bad', 2008],
    [2, 'Dexter', 2006],
    [3, 'The Mentalist', 2008],
    [4, null, null],
    [5, '', null],
    [6, 'Title with\ttab', 2020],
    [7, 'Title with\nnewline', 2021],
    [8, 'Title with\rcarriage return', 2022],
    [9, 'Title with \\ backslash', 2023],
    [10, '\\N', 2024],
    [11, 'Zażółć gęślą jaźń', 2025],
    [12, 'Title with "quotes"', 2026],
];

async function testCopy(client) {
    await verifyTestDatabase(client);

    console.log('Creating temporary COPY test table...');

    await client.query(`
        CREATE TEMP TABLE copy_test (
            id INTEGER PRIMARY KEY,
            title TEXT,
            start_year SMALLINT
        )
    `);

    console.log('Copying test rows...');

    await copyRows(
        client,
        `
            COPY copy_test (
                id,
                title,
                start_year
            )
            FROM STDIN
            WITH (FORMAT TEXT)
        `,
        TEST_ROWS
    );

    const result = await client.query(`
        SELECT
            id,
            title,
            start_year
        FROM copy_test
        ORDER BY id
    `);

    const actualRows = result.rows.map((row) => [
        row.id,
        row.title,
        row.start_year,
    ]);

    assert.deepEqual(actualRows, TEST_ROWS);

    console.table(result.rows);

    console.log(
        `PASS: All ${TEST_ROWS.length} rows copied correctly.`
    );

    console.log(
        'PASS: NULL and empty strings preserved.'
    );

    console.log(
        'PASS: Special characters preserved.'
    );

    console.log(
        'PASS: Unicode characters preserved.'
    );
}

try {
    console.time('COPY test');

    const client = await pool.connect();

    try {
        await testCopy(client);
    } finally {
        client.release(true);
    }
} catch (error) {
    console.error('COPY test failed:', error);
    process.exitCode = 1;
} finally {
    console.timeEnd('COPY test');
    await pool.end();
}
