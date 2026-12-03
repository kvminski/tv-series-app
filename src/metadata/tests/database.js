
import assert from "node:assert/strict";
import pool from "../../db.js";

export async function withTestDatabase(callback) {
    const client = await pool.connect();

    try {
        const { rows } = await client.query(
            "SELECT current_database() AS database_name"
        );

        assert.equal(
            rows[0].database_name,
            "watchlist_sync_test",
            "Metadata tests require the dedicated test database"
        );

        await client.query("BEGIN");

        try {
            await callback(client);
        } finally {
            await client.query("ROLLBACK");
        }
    } finally {
        client.release(true);
    }
}

export function createTestRunner(client) {
    const results = {
        passed: 0,
        failed: 0,
    };

    async function check(name, callback) {
        await client.query("SAVEPOINT metadata_test");

        try {
            await callback();

            await client.query(
                "RELEASE SAVEPOINT metadata_test"
            );

            results.passed += 1;

            console.log(`PASS: ${name}`);
        } catch (error) {
            await client.query(
                "ROLLBACK TO SAVEPOINT metadata_test"
            );

            await client.query(
                "RELEASE SAVEPOINT metadata_test"
            );

            results.failed += 1;

            console.error(`FAIL: ${name}`);
            console.error(error.message);
        }
    }

    async function expectError(
        sql,
        params,
        expectedCode,
        expectedConstraint = null
    ) {
        await client.query(
            "SAVEPOINT expected_database_error"
        );

        let receivedError = null;

        try {
            await client.query(sql, params);
        } catch (error) {
            receivedError = error;
        } finally {
            await client.query(
                "ROLLBACK TO SAVEPOINT expected_database_error"
            );

            await client.query(
                "RELEASE SAVEPOINT expected_database_error"
            );
        }

        assert.ok(
            receivedError,
            "Expected PostgreSQL to reject the operation"
        );

        assert.equal(
            receivedError.code,
            expectedCode
        );

        if (expectedConstraint !== null) {
            assert.equal(
                receivedError.constraint,
                expectedConstraint
            );
        }
    }

    function finish() {
        const total = results.passed + results.failed;

        console.log("\nMetadata schema test summary");
        console.log(`Total:  ${total}`);
        console.log(`Passed: ${results.passed}`);
        console.log(`Failed: ${results.failed}`);

        assert.equal(
            results.failed,
            0,
            "Metadata schema tests failed"
        );
    }

    return {
        check,
        expectError,
        finish,
    };
}
