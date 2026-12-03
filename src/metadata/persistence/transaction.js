
import pool from "../../db.js";

export async function withTransaction(
    operation,
    database = pool
) {
    if (typeof operation !== "function") {
        throw new TypeError("Transaction operation must be a function");
    }

    const client = await database.connect();

    let discardClient = false;

    try {
        await client.query("BEGIN");

        const result = await operation(client);

        await client.query("COMMIT");

        return result;
    } catch (error) {
        try {
            await client.query("ROLLBACK");
        } catch (rollbackError) {
            discardClient = true;

            throw new AggregateError(
                [error, rollbackError],
                "Transaction and rollback failed"
            );
        }

        throw error;
    } finally {
        client.release(discardClient);
    }
}
