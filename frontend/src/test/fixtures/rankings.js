export function createRankingItem(overrides = {}) {
    return {
        id: '1',
        rank: 1,
        imdb_id: 'tt0903747',
        primary_title: 'Breaking Bad',
        original_title: 'Breaking Bad',
        title_type: 'tvSeries',
        start_year: 2008,
        end_year: 2013,
        average_rating: 9.5,
        num_votes: 2500000,
        season_count: 5,
        episode_count: 62,
        bayesian_rating: 9.49,
        popularity_bonus: 1.20,
        length_bonus: 0.26,
        ranking_score: 10.95,

        ...overrides,
    };
}

export function createRankingItems() {
    return [
        createRankingItem(),

        createRankingItem({
            id: '2',
            rank: 2,
            imdb_id: 'tt0944947',
            primary_title: 'Game of Thrones',
            original_title: 'Game of Thrones',
            start_year: 2011,
            end_year: 2019,
            average_rating: 9.2,
            num_votes: 2400000,
            season_count: 8,
            episode_count: 73,
            bayesian_rating: 9.19,
            popularity_bonus: 1.19,
            length_bonus: 0.28,
            ranking_score: 10.66,
        }),

        createRankingItem({
            id: '3',
            rank: 3,
            imdb_id: 'tt7366338',
            primary_title: 'Chernobyl',
            original_title: 'Chernobyl',
            title_type: 'tvMiniSeries',
            start_year: 2019,
            end_year: 2019,
            average_rating: 9.3,
            num_votes: 900000,
            season_count: 1,
            episode_count: 5,
            bayesian_rating: 9.27,
            popularity_bonus: 0.98,
            length_bonus: 0.05,
            ranking_score: 10.30,
        }),
    ];
}

export function createRankingResponse(overrides = {}) {
    const items = createRankingItems();

    return {
        ranking: 'overall',
        algorithmVersion: '0.1.0',
        referenceRating: 6.85,
        populationCount: 100,
        totalCount: items.length,
        limit: 50,
        offset: 0,
        items,

        ...overrides,
    };
}