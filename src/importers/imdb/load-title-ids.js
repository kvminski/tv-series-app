import pool from '../../db.js';

export async function loadTitleIds() {
    const result = await pool.query(`
        SELECT id, imdb_id
        FROM titles
    `);

    return new Map(
        result.rows.map(row => [row.imdb_id, row.id])
    );
}