export async function refreshTitleRankings(client) {
    console.log('\nRefreshing title rankings...');

    console.time('Title rankings refresh');

    try {
        await client.query(`
            REFRESH MATERIALIZED VIEW title_rankings;
        `);

        console.log('Title rankings refreshed successfully.');
    } finally {
        console.timeEnd('Title rankings refresh');
    }
}