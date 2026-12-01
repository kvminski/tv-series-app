export async function refreshTitleStatistics(client) {
    console.log('Refreshing title statistics...');

    console.time('Title statistics refresh');

    try {
        await client.query(`
            REFRESH MATERIALIZED VIEW title_statistics;
        `);

        console.log('Title statistics refreshed successfully.');

    } finally {
        console.timeEnd('Title statistics refresh');
    }
}
