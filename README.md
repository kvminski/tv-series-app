# TV Series App

A personal learning project focused on TV series discovery, custom rankings and data analysis.

This is not a streaming platform or an application for watching TV shows. Its purpose is to help users discover interesting series, browse custom rankings, compare shows and find something new to watch.

IMDb is currently the primary data source. Over time, the project aims to incorporate additional data providers, richer metadata and more advanced recommendation features.

## About the project

My professional background is in technical support rather than software development. I started this small project to get more hands-on experience with QA and software testing, learn a bit of programming, and become more comfortable with development tools by building something I would actually like to use.

The idea came from browsing IMDb rankings and looking for new shows to watch. IMDb is a great source of data, but its rankings don't always match what I personally look for in a series. The Mentalist is a good example: I had practically overlooked it while browsing rankings, yet it turned out to be a great show with seven seasons and plenty of episodes to enjoy.

I'd like to build my own rankings that consider not only ratings, but also popularity, vote counts and how long a series manages to keep its audience interested. A great five-episode miniseries like Chernobyl deserves recognition too, so the plan is to offer different rankings rather than force every kind of show into a single list.

Eventually, I want to be able to search for shows, combine filters, explore genres and find similar series. For example, if I enjoyed Dexter and want another crime series with psychological elements and several seasons, the application should help me discover suitable shows.

The rankings will reflect my preferences and experiments, not an objective definition of the best TV shows. For now, the focus is on discovery rather than accounts, watchlists or social features.

## What I'm learning

For me, this project is not just about learning to write code. The main goal is to build on my technical support experience, explore QA and testing, and get practical experience with tools and technologies used in software development.

I'm particularly interested in:

- Docker and Docker Compose — running and managing services locally.
- Node.js and JavaScript — understanding how applications and scripts work.
- SQL and PostgreSQL — querying data, designing databases and working with transactions.
- QA and software testing — designing test cases, checking edge cases, validating data, investigating failures and verifying recovery.
- Working with AI — using it to learn, troubleshoot, review code and work through more complex technical problems.
- Git, GitHub and the Linux command line — becoming more comfortable with everyday development workflows.

Along the way, I've also been learning about large datasets, streaming, bulk imports, backups and database recovery. I have also explored ranking algorithms and REST API development. Next, I'd like to explore frontend development and recommendation systems.

## Using AI

I've been using ChatGPT extensively throughout this project, both as a learning tool and as a development assistant. It has helped me plan the architecture, understand unfamiliar concepts, write code, work through larger refactors and data transformations, and design tests that I would struggle to implement on my own at this stage.

A significant part of the code has been developed with AI assistance. I work through the project step by step, run the code locally, inspect the results and try to understand the decisions behind it. I'm learning a lot along the way, and the project is as much about that process as it is about the finished application.

## Project status

The project is under active development.

The IMDb data ingestion and database synchronization system, including episode metadata and ratings, is implemented and tested. Aggregated series statistics are implemented, tested and deployed in both the main and test databases. Custom rankings, materialized ranking scores and the ranking query layer are implemented, tested and deployed in both databases. The initial read-only REST API for rankings and health checks is implemented and tested. The next stage is to build the frontend. Search, title details and recommendations are not implemented yet.

## Technology stack

- Node.js 24
- JavaScript (ES modules)
- PostgreSQL 17
- Docker and Docker Compose
- Express.js 5
- node-postgres (`pg`)
- `csv-parse`
- `pg-copy-streams`
- Git and GitHub

## Features

### Implemented

- IMDb TV series and miniseries catalogue
- IMDb ratings and vote counts
- Episode metadata, season and episode numbers
- Episode ratings and vote counts
- Materialized series statistics with automatic transactional refresh
- Custom Bayesian rankings with popularity and length bonuses
- Five ranking categories with pagination up to 200 titles
- Read-only REST API for rankings and health checks
- Centralized JSON error handling and database availability checks
- Native Node.js watch mode for API development
- Materialized ranking scores with automatic transactional refresh
- Streaming bulk imports using PostgreSQL COPY for episode staging
- Normalized genres
- Polish and English alternative titles
- Streaming processing of compressed TSV datasets
- Dataset downloading and integrity verification
- Versioned dataset snapshots
- Automatic snapshot retention
- PostgreSQL database backups
- Temporary staging tables
- Dataset validation before synchronization
- Transactional database synchronization
- Stable internal title identifiers
- Soft deactivation of missing titles and episodes
- Protection against concurrent IMDb operations
- Unit and integration tests
- Manual recovery after interrupted imports

### Planned

- Search and title-detail API endpoints
- Advanced filtering and search
- Frontend application
- Polish and English user interface
- Content-based recommendations for similar shows
- Additional metadata providers

## Requirements

- Node.js 24
- npm
- Docker Engine
- Docker Compose
- Git
- Internet connection for IMDb dataset downloads
- Sufficient disk space for datasets, database files and backups

## Installation

Clone the repository:

```bash
git clone git@github.com:kvminski/tv-series-app.git
cd tv-series-app
```

Install dependencies:

```bash
npm ci
```

Create the environment configuration:

```bash
cp .env.example .env
```

Set a secure PostgreSQL password in `.env`.

Example configuration:

```dotenv
POSTGRES_HOST=127.0.0.1
POSTGRES_PORT=5432
POSTGRES_DB=tv_series
POSTGRES_USER=tv_series_user
POSTGRES_PASSWORD=
```

Start Docker if it is not already running.

On Linux systems using systemd:

```bash
sudo systemctl start docker
```

Start PostgreSQL:

```bash
docker compose up -d
```

Once PostgreSQL is ready, verify the database connection:

```bash
npm start
```

## Database initialization

For a new, empty database, apply the SQL migrations in numerical order:

```bash
docker compose exec -T db psql -U tv_series_user -d tv_series -v ON_ERROR_STOP=1 --single-transaction < sql/001_initial_schema.sql
```

```bash
docker compose exec -T db psql -U tv_series_user -d tv_series -v ON_ERROR_STOP=1 --single-transaction < sql/002_add_title_is_active.sql
```

```bash
docker compose exec -T db psql -U tv_series_user -d tv_series -v ON_ERROR_STOP=1 --single-transaction < sql/003_add_episodes.sql
```

```bash
docker compose exec -T db psql -U tv_series_user -d tv_series -v ON_ERROR_STOP=1 --single-transaction < sql/004_add_title_statistics.sql
```

```bash
docker compose exec -T db psql -U tv_series_user -d tv_series -v ON_ERROR_STOP=1 --single-transaction < sql/005_add_title_rankings.sql
```

Migrations 004 and 005 create initially unpopulated materialized views. The first successful IMDb import populates them automatically, in dependency order.

### Upgrading an existing database from migration 003

Stop any active IMDb operations and create a database backup before upgrading. If migration 004 has not yet been applied, create and populate the view in a single transaction using the existing catalogue:

```bash
docker compose exec -T db psql -U tv_series_user -d tv_series -v ON_ERROR_STOP=1 --single-transaction -f - -c 'REFRESH MATERIALIZED VIEW public.title_statistics;' < sql/004_add_title_statistics.sql
```

A full reimport is not necessary solely to initialize the view when the existing catalogue is already synchronized. Apply the corresponding migration to the test database as well.

### Upgrading an existing database from migration 004

Stop active IMDb operations and create a backup with `npm run db:backup`. With `title_statistics` already populated, apply migration 005 and initialize rankings in one transaction:

```bash
docker compose exec -T db psql -U tv_series_user -d tv_series -v ON_ERROR_STOP=1 --single-transaction -f - -c 'REFRESH MATERIALIZED VIEW public.title_rankings;' < sql/005_add_title_rankings.sql
```

Apply the same migration to the test database by replacing `-d tv_series` with `-d tv_series_sync_test`. No full reimport is required for an already synchronized catalogue.

Migrations are currently managed manually. Do not execute migrations that have already been applied.

## IMDb data source

The application uses IMDb non-commercial datasets:

- https://datasets.imdbws.com/
- https://developer.imdb.com/non-commercial-datasets/

The following datasets are used:

| Dataset | Purpose |
|---|---|
| `title.basics.tsv.gz` | Title metadata and genres |
| `title.ratings.tsv.gz` | IMDb ratings and vote counts |
| `title.akas.tsv.gz` | Alternative and localized titles |
| `title.episode.tsv.gz` | Episode-to-series relationships and season/episode numbers |

The catalogue includes the following IMDb title types:

- `tvSeries`
- `tvMiniSeries`

Both rated and unrated titles are imported. Episodes (`tvEpisode`) are linked to catalogue titles using `title.episode.tsv.gz`; their metadata and ratings come from the basics and ratings datasets. Missing episode metadata and numbering are preserved as NULL. Season counts can be derived from distinct positive season numbers; there is no separate seasons table yet.

Alternative titles are selected using Polish, US and UK regions or Polish and English language codes.

IMDb data is intended for personal, non-commercial use under the applicable IMDb dataset terms.

## Available commands

| Command | Description |
|---|---|
| `npm start` | Verify the PostgreSQL connection |
| `npm run start:api` | Start the REST API |
| `npm run dev:api` | Start the API with automatic restart on code changes |
| `npm run test:api` | Run API unit and HTTP integration tests |
| `npm test` | Run validation unit tests |
| `npm run test:sync:titles` | Test title synchronization |
| `npm run test:sync:titles:rollback` | Test title rollback |
| `npm run test:sync:episodes` | Test episode synchronization |
| `npm run test:sync:episodes:rollback` | Test episode rollback |
| `npm run test:sync` | Run all four synchronization suites |
| `npm run test:ranking:unit` | Test ranking formulas |
| `npm run test:ranking:integration` | Test ranking queries and refresh behavior |
| `npm run test:ranking:all` | Run ranking unit, integration and shared refresh tests |
| `npm run test:all` | Run selected regression suites |
| `npm run benchmark:ranking` | Benchmark rankings in the test database |
| `npm run test:statistics` | Test statistical calculations in the test database |
| `npm run test:statistics:sync` | Test transactional statistics and ranking synchronization |
| `npm run test:statistics:all` | Run both statistics test suites |
| `npm run db:backup` | Create a database backup |
| `npm run download:imdb` | Download and verify IMDb datasets |
| `npm run import:imdb` | Import and synchronize the current local snapshot |
| `npm run update:imdb` | Run the complete IMDb update pipeline |
| `npm run analyze:episodes` | Analyze episode and season coverage and distributions |
| `npm run analyze:episode-ratings` | Analyze episode rating coverage and statistics |

The analysis commands read the current local snapshot and query the database without modifying catalogue data.

## Initial data import

Download the IMDb datasets:

```bash
npm run download:imdb
```

Import the downloaded datasets:

```bash
npm run import:imdb
```

## Updating IMDb data

Run the complete update pipeline:

```bash
npm run update:imdb
```

The update process performs the following operations:

1. Acquire the IMDb operation lock.
2. Create a PostgreSQL backup.
3. Download all required IMDb datasets.
4. Verify file sizes when available, gzip integrity and TSV headers.
5. Publish the new dataset snapshot.
6. Remove outdated snapshots.
7. Import data into temporary staging tables.
8. Validate the staged data.
9. Synchronize permanent database tables within a transaction.
10. Refresh materialized series statistics within the same transaction, before commit.
11. Refresh materialized rankings after statistics, before commit.
12. Release the operation lock.

Updates are performed manually. No automatic update schedule is configured.

## Dataset snapshots

Downloaded datasets are stored in the `data/` directory.

Each successful download creates a versioned snapshot:

```text
data/
├── current -> snapshot-<timestamp>-<uuid>
├── snapshot-<timestamp>-<uuid>/
└── snapshot-<timestamp>-<uuid>/
```

The `current` symbolic link points to the active local snapshot.

A snapshot is published only after all required datasets have been downloaded and verified.

The downloader retains the active snapshot and the newest other snapshot when available.

Dataset files are excluded from Git.

## Database schema

| Table | Description |
|---|---|
| `titles` | TV series and miniseries metadata |
| `ratings` | Ratings and vote counts by source |
| `genres` | Unique genre names |
| `title_genres` | Title-to-genre relationships |
| `title_aliases` | Alternative and localized titles |
| `episodes` | Episode metadata and relationships to series |
| `episode_ratings` | Episode ratings and vote counts by source |

Each title and episode has an internal database identifier and a unique IMDb identifier.

The `is_active` column indicates whether a title or episode is present in the most recently imported catalogue. It does not indicate ranking eligibility.

As of the tested December 1, 2026 snapshot, the main database contains 384,243 titles (384,231 active), 10,085,364 episodes and 900,341 episode ratings. The seven tables contain 13,267,813 rows in total. These figures are a development milestone, not fixed catalogue sizes.

## Database synchronization

IMDb datasets are processed using streaming parsers and imported into temporary PostgreSQL staging tables.

Episode links, metadata and rating candidates are streamed into three additional staging tables using PostgreSQL COPY. Primary keys and the episode parent index are added after bulk loading, and staging statistics are prepared before synchronization.

The staging tables are validated before any permanent catalogue data is modified.

Synchronization:

- Inserts new titles.
- Updates existing titles only when their metadata changes.
- Preserves internal title identifiers.
- Deactivates titles missing from the incoming catalogue.
- Reactivates titles that return to the catalogue.
- Synchronizes genre relationships.
- Inserts, updates and removes IMDb ratings.
- Inserts, updates and removes IMDb alternative titles.
- Inserts, updates, deactivates and reactivates episodes while preserving their internal IDs.
- Synchronizes episode metadata, parent relationships and IMDb episode ratings.
- Preserves ratings and aliases belonging to other sources.

Title and episode metadata and genre relationships are currently managed by the IMDb importer.

All permanent catalogue changes and both materialized view refreshes are performed within a single PostgreSQL transaction. If either refresh fails, the transaction is rolled back, preserving the previous catalogue, statistics and rankings.

Repeated imports of identical datasets do not produce unnecessary catalogue modifications.

Rating timestamps are updated only when the rating value or vote count changes. Both materialized views are refreshed even when the source data is unchanged, so their refresh timestamps can change independently of catalogue modifications.

## Series statistics

Migration `004_add_title_statistics.sql` creates the `title_statistics` materialized view with a unique index on `title_id`. It stores one row per active title, including titles without episodes. Only active episodes and IMDb episode ratings contribute to the calculations.

| Column | Description |
|---|---|
| `title_id` | Internal title identifier |
| `season_count` | Number of distinct positive season numbers |
| `episode_count` | Number of active episodes |
| `unnumbered_episode_count` | Episodes with a NULL season number |
| `rated_episode_count` | Episodes with an IMDb rating |
| `episode_rating_coverage` | Percentage of episodes with an IMDb rating |
| `average_episode_rating` | Arithmetic mean of rated episode scores |
| `weighted_episode_rating` | Mean weighted by episode vote counts |
| `min_episode_rating` | Lowest episode rating |
| `max_episode_rating` | Highest episode rating |
| `episode_rating_stddev` | Population standard deviation of episode ratings |
| `total_episode_votes` | Sum of IMDb episode vote counts |
| `highly_rated_episode_count` | Episodes rated at least 9.0 |
| `updated_at` | Transaction start timestamp of the refresh |

Season zero and unknown season numbers do not contribute to the season count, but their episodes are included in episode totals. Titles without episodes have NULL rating coverage; titles with episodes but no ratings have zero coverage. Rating aggregates are NULL when no ratings exist, and the weighted mean is NULL when total votes are zero. Counts and total votes default to zero where applicable.

Episode rating standard deviation measures variation between episode-level scores, not disagreement among individual voters. Season and episode counts contribute to ranking eligibility and length bonuses. Episode-level rating aggregates are descriptive statistics and are not used in the current ranking formula.

The importer calls `refreshTitleStatistics(client)` from `src/statistics/refresh.js` before committing synchronization. The refresh is non-concurrent and can temporarily block readers of the view. A refresh failure rolls back the catalogue changes as well.

### Verified data and performance

Measurements from the December 1, 2026 development snapshot:

| Metric | Value |
|---|---:|
| Statistics rows | 384,231 |
| Titles with episodes | 245,284 |
| Titles with rated episodes | 48,698 |
| Active episodes | 10,085,364 |
| Rated episodes | 900,341 |
| Total episode votes | 221,989,373 |
| Materialized view including index | 48 MB |
| Main database including statistics | 2,932 MB |

| Operation | Observed time |
|---|---:|
| Direct episode aggregation (test database) | 4,279.392 ms |
| Materialized statistics query (test database) | 40.729 ms |
| Materialized statistics query (main database) | 46.600 ms |
| Refresh during full test import | 4.182 s |
| Initial refresh in main database | 4.287 s |
| Full unchanged-snapshot test import with refresh | 13 min 37.379 s |

These are individual local measurements of different operations, not a controlled benchmark or a performance guarantee. The main database query returned 245,284 rows using a sequential scan. All 18 catalogue synchronization counters were zero during the full test import. Three view integrity checks and eleven statistical invariant checks returned zero violations in the main database.


## Custom rankings

Algorithm version: `0.1.0`. The rankings reflect personal preferences rather than an objective measure of quality.

### Reference population

The shared population includes active, non-adult catalogue titles with an IMDb rating and positive vote count. Titles with any of the following genres are excluded: Animation, Documentary, Reality-TV, Game-Show, Talk-Show and News. Titles without genre information are not excluded solely for missing genres. The source catalogue is preserved unchanged.

The reference rating C is the arithmetic mean of title ratings in this population, calculated before category-specific filters.

### Ranking formula

Let R be the IMDb title rating, v the vote count, C the reference rating and e the active episode count.

```text
Bayesian rating = (R * v + C * 10000) / (v + 10000)
Popularity bonus = 0.50 * log10(1 + v / 10000)
Length bonus = 0.30 * log10(1 + min(e, 100) / 10)
Ranking score = Bayesian rating + Popularity bonus + Length bonus
```

The Bayesian component reduces the influence of ratings with few votes. Logarithmic bonuses have diminishing returns, and the length bonus is capped at 100 episodes. Titles without episodes receive no length bonus. The final score can exceed 10 and is not an IMDb rating.

### Ranking categories

| Preset | Title type | Minimum votes | Minimum seasons | Primary sort | Count in tested snapshot |
|---|---|---:|---:|---|---:|
| `overall` | Both | 1,000 | 0 | Score | 8,905 |
| `series` | tvSeries | 1,000 | 2 | Score | 4,164 |
| `longRunning` | tvSeries | 1,000 | 5 | Score | 1,139 |
| `miniseries` | tvMiniSeries | 500 | 0 | Score | 2,421 |
| `popular` | Both | 1,000 | 0 | Votes | 8,905 |

Score rankings break ties by vote count, then IMDb ID ascending. Popularity rankings break ties by score, then IMDb ID ascending.

### Materialized ranking view

Migration `005_add_title_rankings.sql` creates `title_rankings`, storing one row per reference-population title, including title metadata, ratings, counts, score components, final score, population metadata, algorithm version and refresh timestamp.

Indexes:

- `title_rankings_title_id_idx`: unique title ID.
- `title_rankings_score_idx`: score, votes and IMDb ID.
- `title_rankings_popularity_idx`: votes, score and IMDb ID.
- `title_rankings_type_score_idx`: title type followed by score ordering.

Scores are calculated during refresh, not on each ranking request. The importer calls `refreshTitleRankings(client)` after `refreshTitleStatistics(client)` and before commit. Both refreshes are non-concurrent and can block readers temporarily. Ranking refresh requires statistics refresh, which requires episode synchronization.

The SQL migration and JavaScript configuration contain corresponding formula parameters. Changes must be coordinated and versioned; integration tests compare SQL and JavaScript scores.

### Ranking query layer

```js
import { getRanking } from './src/ranking/queries.js';

const result = await getRanking('overall', { limit: 200, offset: 0 });
```

The default preset is `overall`, default limit is 50, maximum limit is 200, and default offset is zero. Limits and offsets must be safe integers within their allowed ranges. Unknown presets are rejected. The result contains `ranking`, `algorithmVersion`, `referenceRating`, `populationCount`, `totalCount`, `limit`, `offset` and `items`. Ranks are one-based across pages. Internal BIGINT identifiers are returned as strings to preserve precision. Empty pages retain metadata; an empty reference population has a null reference rating. A nonempty view with a mismatched algorithm version is rejected.

### Verified ranking performance

December 2, 2026 measurements using the existing December 1 snapshot: 87,164 unique reference titles, reference rating 6.8579815061263825, view and indexes 35 MB. Initial refresh took 1.723 s in the test database and 1.913 s in the main database.

Local test database benchmark (two warmups and ten measured runs per preset and limit; median milliseconds):

| Preset | Previous query, 50 | Materialized, 50 | Materialized, 200 |
|---|---:|---:|---:|
| overall | 557.54 | 3.00 | 5.15 |
| series | 374.99 | 3.00 | 5.09 |
| longRunning | 263.26 | 2.91 | 7.70 |
| miniseries | 302.33 | 3.32 | 6.48 |
| popular | 539.73 | 2.93 | 5.46 |

The previous and new implementations were measured in separate local runs. These are development measurements, not a latency guarantee or an HTTP benchmark. Main database read-only checks returned 200 items from each preset in 6.328–11.688 ms with all expected counts and ranks. Integrity checks found no invalid scores, counts or votes.

## REST API

The initial API uses Express.js 5 and exposes read-only JSON endpoints. It listens on `127.0.0.1:3000` and uses the existing PostgreSQL connection pool and ranking query layer. No additional database migration is required for the API, but the ranking view must already be populated.

### Running the API

Start PostgreSQL, then start the API from the project root:

```bash
docker compose up -d
npm run start:api
```

For development, use native Node.js watch mode instead:

```bash
npm run dev:api
```

The development process restarts when watched JavaScript files change. Keep the server running in one terminal and execute requests in another. Stop the server with Ctrl+C. The existing `npm start` command remains a database connection check.

### Endpoints

| Method | Path | Purpose |
|---|---|---|
| GET | `/api/health` | Check whether the HTTP service is running |
| GET | `/api/health/db` | Check PostgreSQL connectivity |
| GET | `/api/rankings` | List ranking presets and algorithm version |
| GET | `/api/rankings/:ranking` | Retrieve a paginated ranking |

```bash
curl -i http://127.0.0.1:3000/api/health
curl -i http://127.0.0.1:3000/api/health/db
curl -i http://127.0.0.1:3000/api/rankings
curl -i 'http://127.0.0.1:3000/api/rankings/overall?limit=5&offset=0'
```

The HTTP health endpoint returns `{"status":"ok","service":"tv-series-api"}` with status 200. The database health endpoint executes `SELECT 1` and returns `{"status":"ok","database":"connected"}` with status 200 or `{"status":"error","database":"unavailable"}` with status 503. It checks connectivity, not catalogue completeness or ranking freshness.

The ranking list returns `algorithmVersion` and `rankings`, an array containing each preset's `id`, `minVotes`, `minSeasons`, `titleType` and `sortBy`. The list and HTTP health endpoint do not require a database query.

### Ranking requests and pagination

Supported preset identifiers are `overall`, `series`, `longRunning`, `miniseries` and `popular`. Identifiers are case-sensitive.

| Parameter | Default | Accepted values |
|---|---:|---|
| `limit` | 50 | Integer from 1 to 200 |
| `offset` | 0 | Non-negative safe integer, up to 9,007,199,254,740,991 |

Parameters must be decimal digit strings. Empty, negative, fractional, exponential, repeated and non-numeric values are rejected. An offset at or beyond the end returns an empty page with status 200. Ranks are one-based across pages.

Example response for `GET /api/rankings/overall?limit=1` from the tested December 2 catalogue:

```json
{
  "ranking": "overall",
  "algorithmVersion": "0.1.0",
  "referenceRating": 6.857981506126382,
  "populationCount": 87164,
  "totalCount": 8905,
  "limit": 1,
  "offset": 0,
  "items": [
    {
      "id": "47235",
      "rank": 1,
      "imdb_id": "tt0903747",
      "end_year": 2013,
      "num_votes": 2710697,
      "start_year": 2008,
      "title_type": "tvSeries",
      "length_bonus": 0.2571997489293805,
      "season_count": 5,
      "episode_count": 62,
      "primary_title": "Breaking Bad",
      "ranking_score": 10.964829022908821,
      "average_rating": 9.5,
      "original_title": "Breaking Bad",
      "bayesian_rating": 9.490289185110015,
      "popularity_bonus": 1.217340088869426
    }
  ]
}
```

`populationCount` describes the shared reference population; `totalCount` describes the selected preset before pagination. `items` contains the current page. Internal IDs are strings to preserve BIGINT precision. The ranking score is distinct from the IMDb rating and can exceed 10. Catalogue values change after updates.

### Error handling

The API uses a shared `ApiError` class and centralized Express error middleware. Ranking and routing errors use a JSON envelope:

```json
{
  "error": {
    "code": "INVALID_PARAMETERS",
    "message": "limit must be an integer between 1 and 200."
  }
}
```

| HTTP status | Error code | Meaning |
|---|---|---|
| 400 | `INVALID_PARAMETERS` | Invalid pagination parameters |
| 404 | `RANKING_NOT_FOUND` | Unknown ranking preset |
| 404 | `NOT_FOUND` | Unknown endpoint |
| 503 | `DATABASE_UNAVAILABLE` | Recognized database connectivity failure |
| 500 | `INTERNAL_SERVER_ERROR` | Unexpected server error |

The database health endpoint intentionally retains its separate status response format. Internal error details are logged on the server rather than returned to clients. Recognized connection error codes are mapped to 503; the list is not exhaustive. Unexpected errors return a generic 500 response. Express 5 forwards rejected asynchronous route handlers to the error middleware.

### Verified API behavior

On December 2, 2026, all five presets returned HTTP 200 with 200 items and ranks 1–200. Observed local HTTP request times were 50.18, 10.20, 12.59, 11.25 and 9.50 ms for overall, series, longRunning, miniseries and popular respectively. These are individual observations, not a controlled benchmark.

All 20 manual pagination and validation cases passed. A controlled PostgreSQL stop/start test confirmed that HTTP health and the ranking preset list remained available, database health and valid ranking requests returned 503, invalid pagination still returned 400, and database-dependent endpoints recovered without restarting the API. Native watch-mode restart and port-conflict handling were also verified.

## Dataset validation

Before synchronization, the importer verifies:

- Minimum expected record counts.
- Unexpected decreases in dataset sizes.
- The number of missing active titles.
- The presence of selected reference titles.
- The presence of ratings for reference titles.
- Episode metadata coverage and missing active episodes.
- Episode links, known seasons, metadata and ratings for selected reference series.

The current minimum record counts are:

| Dataset | Minimum count |
|---|---:|
| Titles | 300,000 |
| Title-to-genre relationships | 400,000 |
| Ratings | 100,000 |
| Alternative titles | 1,000,000 |
| Episode links | 9,000,000 |
| Episode metadata candidates | 9,000,000 |
| Rating candidates (all title types) | 1,500,000 |
| Matched rated episodes | 800,000 |
| Titles with episodes | 220,000 |

Validation currently rejects decreases greater than 5% for the monitored record counts and missing active title or episode ratios greater than 5%. Episode comparisons cover links, matched rated episodes and titles with episodes. At least 99% of staged episode links must match episode metadata. These thresholds are project-specific safeguards, not guarantees provided by IMDb.

These checks are intended to detect potentially incomplete or inconsistent datasets before synchronization. They do not guarantee that all incoming data is correct.

## Database backups

Create a backup manually:

```bash
npm run db:backup
```

Backups are stored in the `backups/` directory using the PostgreSQL custom archive format.

Filename format:

```text
<database-name>_<UTC-timestamp>.dump
```

The complete IMDb update pipeline creates a backup before downloading and importing new data.

Backups are excluded from Git and created with restricted file permissions.

### Inspecting a backup

```bash
docker compose exec -T db pg_restore --list < backups/BACKUP_FILENAME.dump
```

Replace `BACKUP_FILENAME.dump` with an existing backup filename.

To check whether the archive data can be read without restoring into a database:

```bash
docker compose exec -T db pg_restore --file=/dev/null < backups/BACKUP_FILENAME.dump
```

A successful read is not a substitute for an actual restore test.

### Restoring a backup

Restore backups into a separate, empty database first.

Create a restore database:

```bash
docker compose exec db createdb -U tv_series_user tv_series_restore
```

Restore the selected backup:

```bash
docker compose exec -T db pg_restore -U tv_series_user -d tv_series_restore --exit-on-error --single-transaction < backups/BACKUP_FILENAME.dump
```

Verify the restored data before using it as a replacement for the main database.

Database backups do not include the local environment configuration or cluster-wide PostgreSQL roles.

Keep important backup copies outside the project directory and preferably on a separate storage device.

## Operation locking

IMDb download, import and update operations use a shared filesystem lock:

```text
data/.imdb-lock/
└── owner.json
```

The lock prevents cooperating IMDb operations from running concurrently.

The owner file contains the process ID, operation name and creation timestamp.

## Recovery after an interrupted import

An interrupted operation may leave a stale lock.

Inspect the lock owner:

```bash
cat data/.imdb-lock/owner.json
```

Check whether the recorded process is still running:

```bash
ps -p PID -o pid,ppid,stat,cmd
```

Replace `PID` with the recorded numerical process ID.

Only after confirming that the owner process is no longer running and that no other IMDb operation is active, remove the stale lock:

```bash
rm data/.imdb-lock/owner.json
rmdir data/.imdb-lock
```

If the download completed successfully, retry the import using the current snapshot:

```bash
npm run import:imdb
```

Otherwise, retry the complete update:

```bash
npm run update:imdb
```

Temporary staging tables are removed when their PostgreSQL session ends.

An uncommitted synchronization transaction is rolled back when its database session terminates.

An interruption after a successful commit does not undo committed changes.

## Testing

The project includes unit tests, database integration tests and HTTP API tests.

### Validation unit tests

Run unit tests:

```bash
npm test
```

Unit tests do not require a running PostgreSQL instance or downloaded IMDb datasets.

The current unit test suite covers:

- Minimum dataset record counts.
- Empty dataset rejection.
- Dataset growth.
- Unchanged dataset counts.
- Dataset decreases below the allowed threshold.
- Dataset decreases exactly at the allowed threshold.
- Dataset decreases above the allowed threshold.
- Initial imports into an empty database.
- Invalid episode count values.
- Episode metadata coverage and boundary conditions.

The current suite contains 96 unit tests.

### Database integration tests

Database integration tests require a separate database named `tv_series_sync_test`.

Create it from a recent backup containing the current database schema:

```bash
docker compose exec db createdb -U tv_series_user tv_series_sync_test
```

```bash
docker compose exec -T db pg_restore -U tv_series_user -d tv_series_sync_test --exit-on-error --single-transaction < backups/BACKUP_FILENAME.dump
```

Replace `BACKUP_FILENAME.dump` with an existing backup filename.

Skip database creation and restoration if a suitable test database already exists. The test database must have all five migrations applied. If restoring an older backup, apply only the missing migrations in numerical order, targeting `tv_series_sync_test`. If migration 004 is newly applied, populate the view with `REFRESH MATERIALIZED VIEW public.title_statistics;` or a successful full import before querying it. If migration 005 is newly applied, populate `public.title_rankings` after statistics. Do not apply migrations twice.

Run validation integration tests:

```bash
env POSTGRES_DB=tv_series_sync_test node --env-file=.env --test src/importers/imdb/staging/test-validation.js src/importers/imdb/staging/test-validation-episodes.js
```

Test synchronization changes:

```bash
env POSTGRES_DB=tv_series_sync_test node --env-file=.env src/importers/imdb/staging/test-synchronize-changes.js
```

Test transaction rollback:

```bash
env POSTGRES_DB=tv_series_sync_test node --env-file=.env src/importers/imdb/staging/test-synchronize-rollback.js
```

Test COPY encoding and episode synchronization:

```bash
env POSTGRES_DB=tv_series_sync_test node --env-file=.env src/importers/imdb/staging/test-copy.js
env POSTGRES_DB=tv_series_sync_test node --env-file=.env src/importers/imdb/staging/test-synchronize-episodes.js
env POSTGRES_DB=tv_series_sync_test node --env-file=.env src/importers/imdb/staging/test-synchronize-episodes-rollback.js
```

The validation integration suite contains 25 tests. The synthetic synchronization and rollback tests use temporary tables.

### Statistics integration tests

```bash
npm run test:statistics:all
```

The two suites can also be run separately using `npm run test:statistics` and `npm run test:statistics:sync`. These commands explicitly target `tv_series_sync_test` on Linux, and the tests verify the database name before making changes.

The calculation suite covers 20 groups of assertions, including missing ratings, season counting, rating coverage, weighted averages, standard deviation, refresh behavior and rollback. The shared synchronization suite covers eight scenarios with 39 groups of assertions, including successful and repeated synchronization, failures at either refresh stage, recovery and invalid configurations.

The statistics tests create isolated schemas and remove them through rollback or explicit cleanup. The synchronization failure tests temporarily rename isolated materialized views to trigger missing-relation errors. They verify rollback across all seven catalogue tables and preservation of previous statistics and rankings, including rollback of a successful statistics refresh when ranking refresh fails.

### Ranking and regression tests

```bash
npm run test:ranking:all
npm run test:all
npm run benchmark:ranking
```

Ranking unit tests cover 25 cases. Ranking integration tests cover 20 assertion groups, including preset filters, SQL/JavaScript parity, sorting, tie-breaking, pagination, 200-item limits, BIGINT identifiers, version mismatch, empty populations, refresh and rollback.

The December 2 regression run after API implementation passed 288 unit tests and assertion groups: 96 validation, 45 synchronization, 20 statistics, 25 ranking unit, 20 ranking integration, 39 shared refresh synchronization and 43 API checks. All configured suites completed successfully in the captured output. The shared suite runs once in `test:all`. Older manual and full-dataset scripts are not included in this selected regression suite.

Database tests target `tv_series_sync_test`. The benchmark reads its populated ranking view. A full real-dataset import with ranking refresh enabled has not yet been rerun; the refresh pipeline was verified using isolated integration tests and both views were initialized on the real catalogue.

### API tests

```bash
npm run test:api
```

The API suite contains 43 tests: seven error-handler unit tests, 22 HTTP application tests and 14 ranking response tests. HTTP tests use temporary local ports and mocked database queries, so they do not require a running PostgreSQL instance, downloaded datasets or a separately running API server.

Coverage includes health checks, ranking presets, invalid parameters, unknown routes, database connection failures, generic server errors, pagination defaults and boundaries, ranking metadata, query parameters, large identifiers and empty populations. The tests verify the HTTP contract; actual SQL behavior is covered by the separate ranking integration suite and manual requests against the real catalogue.

### Full-dataset tests

Test episode staging on the full snapshot:

```bash
env POSTGRES_DB=tv_series_sync_test node --env-file=.env src/importers/imdb/staging/test-episode-staging.js
```

Test full synchronization with unchanged datasets:

```bash
env POSTGRES_DB=tv_series_sync_test npm run import:imdb
```

This command writes to the test database. For an idempotency check, repeat the import without downloading a new snapshot and verify that all catalogue synchronization counters are zero, statistical and ranking values remain unchanged and refresh timestamps advance. The older `test-synchronize.js` script covers the original title-only pipeline.

The unchanged-dataset test requires the test database to contain the same catalogue data as the current local snapshot.

Run the complete update pipeline against the test database:

```bash
env POSTGRES_DB=tv_series_sync_test npm run update:imdb
```

The test database and the main database share the local dataset snapshot directory.

The environment variable override applies only to the executed command and does not modify the `.env` file.

### Verified scenarios

- Database backup and restoration
- Backup failure
- Invalid database name
- Concurrent operation rejection
- Stale lock detection
- Staging validation
- Synchronization of inserted, updated and removed records
- Title deactivation and reactivation
- Preservation of other rating and alias sources
- Transaction rollback
- Full update against a test database
- Recovery after interruption with Ctrl+C
- Full update against the main database
- Idempotent synchronization
- COPY encoding of NULL values, Unicode and escaped characters
- Episode insertion, updates, deactivation, reactivation and reparenting
- Preservation of other episode rating sources and unchanged rating timestamps
- Rollback across all seven catalogue tables and recovery after a failed transaction
- Full episode import and repeated synchronization of the same snapshot with zero changes
- Full episode import into the main database
- Statistical calculations, missing data and zero-vote edge cases
- Transactional refresh and rollback across catalogue tables and statistics
- Recovery after a statistics refresh failure
- Rejection of statistics refresh without episode synchronization
- Full unchanged-snapshot import with automatic statistics refresh in the test database
- Migration 004 deployment and integrity checks in the main database
- Ranking formula parity, category filtering, pagination and deterministic ordering
- Rollback and recovery after ranking refresh failure
- Migration 005 deployment and ranking integrity checks in both databases
- HTTP health checks, ranking endpoints and pagination validation
- JSON error handling and protection against exposing internal error details
- Database outage and recovery without restarting the API
- Automatic development server restart and HTTP port-conflict handling

## Project structure

```text
tv-series-app/
├── sql/
│   ├── 001_initial_schema.sql
│   ├── 002_add_title_is_active.sql
│   ├── 003_add_episodes.sql
│   ├── 004_add_title_statistics.sql
│   └── 005_add_title_rankings.sql
├── src/
│   ├── db.js
│   ├── index.js
│   ├── api/
│   │   ├── app.js
│   │   ├── errors.js
│   │   ├── server.js
│   │   ├── middleware/
│   │   │   └── error-handler.js
│   │   ├── routes/
│   │   │   └── rankings.js
│   │   └── tests/
│   │       ├── app.test.js
│   │       ├── error-handler.test.js
│   │       └── rankings.test.js
│   ├── analysis/
│   │   ├── imdb-episodes.js
│   │   └── imdb-episode-ratings.js
│   ├── importers/
│   │   └── imdb/
│   │       ├── download-cli.js
│   │       ├── download.js
│   │       ├── import.js
│   │       ├── index.js
│   │       ├── lock.js
│   │       ├── read-tsv.js
│   │       ├── test-lock.js
│   │       ├── test-read-tsv.js
│   │       ├── update.js
│   │       ├── utils.js
│   │       └── staging/
│   │           ├── copy.js
│   │           ├── create-tables.js
│   │           ├── import-episode-basics.js
│   │           ├── import-episode-links.js
│   │           ├── import-episode-ratings.js
│   │           ├── import-aliases.js
│   │           ├── import-basics.js
│   │           ├── import-ratings.js
│   │           ├── load-title-ids.js
│   │           ├── synchronize.js
│   │           ├── synchronize-episodes.js
│   │           ├── validate-episodes.js
│   │           ├── test-copy.js
│   │           ├── test-episode-staging.js
│   │           ├── test-synchronize-episodes.js
│   │           ├── test-synchronize-episodes-rollback.js
│   │           ├── test-synchronize-statistics.js
│   │           ├── test-validation-episodes.js
│   │           ├── test-validation-episodes-unit.js
│   │           ├── validate.js
│   │           ├── test-staging.js
│   │           ├── test-synchronize.js
│   │           ├── test-synchronize-changes.js
│   │           ├── test-synchronize-rollback.js
│   │           ├── test-validation.js
│   │           ├── test-validation-unit.js
│   │           └── test-helpers/
│   │               └── database.js
│   ├── ranking/
│   │   ├── benchmark.js
│   │   ├── config.js
│   │   ├── queries.js
│   │   ├── refresh.js
│   │   ├── score.js
│   │   ├── test-ranking.js
│   │   └── test-score.js
│   ├── statistics/
│   │   ├── refresh.js
│   │   └── test-title-statistics.js
│   └── scripts/
│       ├── backup-db-cli.js
│       └── backup-db.js
├── .env.example
├── .gitignore
├── .node-version
├── compose.yaml
├── package.json
├── package-lock.json
└── README.md
```

## Docker management

Start PostgreSQL:

```bash
docker compose up -d
```

Stop PostgreSQL:

```bash
docker compose stop
```

Start a stopped container:

```bash
docker compose start
```

Remove the container and network while preserving the database volume:

```bash
docker compose down
```

**Warning:** Running `docker compose down -v` removes the database volume and its stored data.

## Security and local data

The following files and directories are excluded from Git:

- `.env`
- `data/`
- `backups/`
- `node_modules/`

PostgreSQL and the REST API are exposed only through the local loopback interface. The API is intended for local development and does not implement authentication or production deployment safeguards.

Never commit database passwords, dataset files or database backups.

## Known limitations

- Database migrations are applied manually.
- Database backups are not rotated automatically.
- Individual backups are not automatically restore-tested.
- Interrupted processes may require manual lock cleanup.
- The filesystem lock only protects cooperating operations.
- Dataset validation thresholds are currently fixed.
- Dataset publication and database synchronization are separate operations.
- A failed import may leave the active local snapshot newer than the database.
- Full update download-failure recovery has not yet been integration-tested.
- Episode numbering, runtime and ratings are incomplete in the source data. In the tested snapshot, only about 8.93% of imported episodes have ratings.
- Full imports require several GB of temporary disk space; recent local runs took approximately 14–18 minutes.
- Non-concurrent statistics and ranking refreshes can temporarily block reads.
- Statistics and rankings are updated during imports, not continuously after arbitrary manual database changes.
- Ranking parameters are duplicated in SQL and JavaScript and require coordinated changes.
- IMDb is currently the only integrated data provider.
- Full-dataset import with ranking refresh has not yet been rerun.
- The API currently exposes only health checks and ranking endpoints.
- Database outage classification covers selected error codes, not every possible connectivity failure.
- The API is local-only and is not configured for production deployment.
- Search, title details, recommendations and the frontend are not implemented yet.

## Roadmap

- [x] Development environment and PostgreSQL setup
- [x] Database schema
- [x] IMDb data ingestion
- [x] Safe dataset updates and synchronization
- [x] Episode metadata and ratings ingestion
- [x] Episode validation, synchronization and full-dataset idempotency testing
- [x] Aggregated series statistics and transactional refresh
- [x] Custom ranking algorithms (Bayesian ratings, popularity and length)
- [x] Separate ranking categories
- [x] Ranking database query layer
- [ ] Search and title-detail query layer
- [x] Initial REST API for rankings and health checks
- [x] API error handling and automated tests
- [ ] Search and title-detail API endpoints
- [ ] Filtering and search
- [ ] Frontend application
- [ ] Internationalization
- [ ] Content-based recommendations for similar series
- [ ] Additional metadata sources

## License and data usage

This is a private project intended for personal, non-commercial use.

IMDb dataset usage is subject to the applicable IMDb terms. Application source code licensing does not grant additional rights to third-party datasets.
