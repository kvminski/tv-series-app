export async function loadTitleIds(client) {
    const result = await client.query(`
        SELECT imdb_id
        FROM staging_titles
    `);

    return new Set(
        result.rows.map(row => row.imdb_id)
    );
}