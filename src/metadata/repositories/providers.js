
export async function listProviders(client) {
    const { rows } = await client.query(`
        SELECT
            id,
            code,
            name,
            is_enabled,
            created_at,
            updated_at
        FROM metadata_providers
        ORDER BY code
    `);

    return rows;
}

export async function getProviderByCode(client, code) {
    if (
        typeof code !== "string" ||
        !/^[a-z][a-z0-9_]{0,31}$/.test(code)
    ) {
        throw new TypeError("Invalid metadata provider code");
    }

    const { rows } = await client.query(`
        SELECT
            id,
            code,
            name,
            is_enabled,
            created_at,
            updated_at
        FROM metadata_providers
        WHERE code = $1
    `, [code]);

    return rows[0] ?? null;
}

export async function requireProvider(
    client,
    code,
    { requireEnabled = false } = {}
) {
    const provider = await getProviderByCode(client, code);

    if (!provider) {
        throw new Error(`Metadata provider not found: ${code}`);
    }

    if (requireEnabled && !provider.is_enabled) {
        throw new Error(`Metadata provider is disabled: ${code}`);
    }

    return provider;
}
