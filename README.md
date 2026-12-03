# Watchlist

A personal learning and QA portfolio project focused on TV series discovery, custom rankings and data analysis.

This is not a streaming platform. Its purpose is to help users discover interesting series, browse custom rankings, compare shows and find something new to watch. IMDb is currently the primary data source.

## About the project

My professional background is in technical support rather than software development. I started this project to get more hands-on experience with QA and software testing, learn a bit of programming and become more comfortable with development tools by building something I would actually like to use.

The idea came from browsing IMDb rankings and looking for new shows to watch. The Mentalist is a good example: I had practically overlooked it while browsing rankings, yet it turned out to be a great show with seven seasons and plenty of episodes to enjoy.

I wanted to create rankings that consider ratings, popularity, vote counts and series length. A great five-episode miniseries like Chernobyl deserves recognition too, so the application offers separate ranking categories rather than forcing every kind of show into a single list.

Eventually, I want to search for shows, combine filters and find similar series. For example, if I enjoyed Dexter and wanted another crime series with psychological elements and several seasons, the application should help me discover suitable shows.

The rankings reflect my preferences and experiments, not an objective definition of the best TV shows. The focus is on discovery rather than accounts, watchlists or social features.

## What I'm learning and how I use AI

The main goal is to build on my technical support experience, explore QA and gain practical experience with development workflows, databases, APIs, frontend applications and automated testing.

I've been using ChatGPT extensively as a learning tool and development assistant. A significant part of the code, automated tests and documentation has been generated with AI assistance. I work through the project step by step, define requirements, make decisions, run commands and tests locally, investigate problems and try to understand the results and the reasoning behind the implementation.

This project is not intended to demonstrate independent software development expertise. It is a practical way to learn how applications work, how to verify their behavior and how to use AI effectively in a technical workflow.

## Project status

The project is under active development and currently runs locally. The watchlist.pl domain has been registered for a future public deployment. The application is not publicly hosted yet.

- IMDb catalogue ingestion, episode metadata and ratings.
- Validated dataset updates, database backups and transactional synchronization.
- Aggregated series statistics and five custom ranking categories.
- Read-only REST API with pagination and health checks.
- Responsive React interface for browsing rankings, with loading, error and empty states.
- Automated backend and frontend regression suites, frontend coverage reporting and quality thresholds.

Search, title details, recommendations and additional metadata providers are planned but not implemented yet.

## Technology stack

| Technology | Purpose |
|---|---|
| JavaScript (ES modules), Node.js 24 | Backend logic, data processing, scripts and tests |
| PostgreSQL 17 | Catalogue storage, SQL queries, transactions and materialized views |
| Docker, Docker Compose | Running PostgreSQL locally with persistent storage |
| Express.js 5 | REST API, routing and HTTP error handling |
| node-postgres (`pg`) | Database connections and SQL execution |
| `csv-parse` | Streaming parsing of IMDb TSV datasets |
| `pg-copy-streams` | Bulk loading episode staging data through PostgreSQL COPY |
| React 19 | Component-based frontend and application state |
| Vite 8 | Frontend development server, API proxy and production build |
| CSS | Responsive layout, styling and visual feedback |
| Node.js test runner and assertions | Backend unit and integration testing |
| Vitest 5 | Frontend test execution and mocking |
| React Testing Library, user-event, jest-dom | Component rendering, user interactions and DOM assertions |
| jsdom | Simulated browser DOM for frontend tests |
| V8 coverage | Measuring frontend code coverage through `@vitest/coverage-v8` |
| ESLint | Static analysis of frontend JavaScript and React code |
| Git, GitHub | Version control and repository management |
| Linux, VS Code | Local development environment |

## Architecture

```text
Browser / React frontend
              |
         Vite API proxy
              |
Express REST API
              |
       Ranking query layer
              |
PostgreSQL
              ^
     IMDb import and update scripts
              ^
     Downloaded IMDb datasets
```

The frontend requests JSON through a shared API client. Express validates requests and delegates database queries to the ranking layer. PostgreSQL stores the catalogue and precomputed statistics and ranking scores. Data ingestion runs separately from the web application.

The Vite proxy is a development configuration, not a production deployment setup.

## IMDb data and database

The project uses the [IMDb non-commercial datasets](https://developer.imdb.com/non-commercial-datasets/) available at https://datasets.imdbws.com/.

| Dataset | Purpose |
|---|---|
| `title.basics.tsv.gz` | Title metadata and genres |
| `title.ratings.tsv.gz` | Ratings and vote counts |
| `title.akas.tsv.gz` | Alternative and localized titles |
| `title.episode.tsv.gz` | Episode relationships and numbering |

The catalogue includes rated and unrated `tvSeries` and `tvMiniSeries` titles, with linked episodes. Missing metadata is preserved as NULL. Alternative titles are selected by Polish, US and UK regions or Polish and English language codes.

| Table | Contents |
|---|---|
| `titles` | Series and miniseries metadata |
| `ratings` | Title ratings by source |
| `genres` | Unique genre names |
| `title_genres` | Title-to-genre relationships |
| `title_aliases` | Alternative titles by source |
| `episodes` | Episode metadata and parent series |
| `episode_ratings` | Episode ratings by source |

Titles and episodes have stable internal IDs and unique IMDb IDs. Missing records are deactivated rather than deleted; `is_active` represents catalogue presence, not ranking eligibility.

Development snapshot from December 1, 2026:

| Metric | Count |
|---|---:|
| Titles | 384,243 |
| Active titles | 384,231 |
| Episodes | 10,085,364 |
| Episode ratings | 900,341 |
| Total rows across seven tables | 13,267,813 |

These are historical development measurements, not fixed catalogue sizes.

## Data import and updates

The update pipeline acquires a shared filesystem lock, creates a database backup, downloads and verifies datasets, publishes a versioned snapshot, loads temporary staging tables and validates their contents. It then synchronizes the catalogue and refreshes statistics and rankings within one database transaction.

Compressed TSV files are processed as streams rather than loaded entirely into memory. Episode staging uses PostgreSQL COPY for bulk loading. Downloads are checked for gzip integrity, expected headers and file sizes when available.

Snapshots are stored in `data/`. The `data/current` symbolic link points to the latest successfully verified snapshot. The active snapshot and newest other snapshot are retained when available. Publishing a snapshot and committing database changes are separate operations.

Synchronization inserts new records, updates changed records, deactivates missing titles and episodes, and reactivates returning records. Internal IDs and ratings and aliases from other sources are preserved. Repeated imports of identical data avoid unnecessary catalogue changes.

If synchronization or either materialized view refresh fails, the transaction rolls back, preserving the previous catalogue, statistics and rankings.

### Dataset validation

Validation checks minimum record counts, unexpected decreases, missing active titles and episodes, reference titles and ratings, episode links and metadata coverage.

| Safeguard | Current requirement |
|---|---|
| Titles | At least 300,000 |
| Episode links | At least 9,000,000 |
| Matched rated episodes | At least 800,000 |
| Monitored count decreases and missing active record ratios | No more than 5% |
| Episode links matching metadata | At least 99% |

Additional thresholds are defined in the validation modules. These are project-specific safeguards against incomplete datasets, not guarantees of data accuracy.

## Series statistics

The `title_statistics` materialized view stores one row per active title, including titles without episodes. It precomputes season and episode counts, rating coverage, average and vote-weighted episode ratings, minimum and maximum ratings, standard deviation, total votes and counts of episodes rated at least 9.0.

Only distinct positive season numbers contribute to season counts. Specials and unnumbered episodes still contribute to episode totals. Missing ratings and zero-vote cases are handled separately; unavailable rating aggregates are NULL rather than zero.

Episode counts and season counts contribute to ranking scores or eligibility. Episode rating aggregates are descriptive and are not part of the current ranking formula.

In the December 1 development snapshot, 245,284 titles had episodes and 48,698 had rated episodes. Only about 8.93% of episodes had ratings.

## Custom rankings

Algorithm version: `0.1.0`.

The shared reference population contains active, non-adult titles with an IMDb rating and positive vote count. Titles with Animation, Documentary, Reality-TV, Game-Show, Talk-Show or News genres are excluded from rankings, but retained in the catalogue. Missing genre information does not automatically exclude a title.

### Ranking formula

Let R be the IMDb title rating, v the vote count, C the mean title rating in the reference population and e the active episode count.

```text
Bayesian rating = (R * v + C * 10000) / (v + 10000)
Popularity bonus = 0.50 * log10(1 + v / 10000)
Length bonus = 0.30 * log10(1 + min(e, 100) / 10)
Ranking score = Bayesian rating + Popularity bonus + Length bonus
```

The Bayesian component reduces the influence of ratings with few votes. Logarithmic bonuses have diminishing returns, and the length bonus is capped at 100 episodes. The final score can exceed 10 and is not an IMDb rating.

### Ranking categories

| Preset | Title type | Min. votes | Min. seasons | Sort | Snapshot count |
|---|---|---:|---:|---|---:|
| `overall` | Both | 1,000 | 0 | Score | 8,905 |
| `series` | tvSeries | 1,000 | 2 | Score | 4,164 |
| `longRunning` | tvSeries | 1,000 | 5 | Score | 1,139 |
| `miniseries` | tvMiniSeries | 500 | 0 | Score | 2,421 |
| `popular` | Both | 1,000 | 0 | Votes | 8,905 |

Score rankings break ties by votes, then IMDb ID ascending. Popularity rankings break ties by score, then IMDb ID ascending.

The `title_rankings` materialized view stores precomputed scores and metadata. It is refreshed after statistics and before synchronization commits. SQL and JavaScript formula parameters must be updated together; integration tests verify their parity.

### Local performance observations

Materialized views avoid recalculating millions of records on each request. In December 2026 local measurements, the materialized statistics query took about 41 ms compared with about 4.28 s for direct aggregation in the test database. Median ranking query times for 50 titles were approximately 2.91–3.32 ms with materialized rankings, compared with 263–558 ms in previous local runs. The main ranking view refresh took about 1.91 s.

These are development observations from separate local runs, not controlled end-to-end benchmarks or performance guarantees.

## REST API

Express exposes read-only JSON endpoints.

| Method | Endpoint | Purpose |
|---|---|---|
| GET | `/api/health` | HTTP service health |
| GET | `/api/health/db` | PostgreSQL connectivity |
| GET | `/api/rankings` | Available presets and algorithm version |
| GET | `/api/rankings/:ranking` | Paginated ranking |

Ranking identifiers are case-sensitive. `limit` defaults to 50 and accepts integers from 1 to 200. `offset` defaults to zero and accepts non-negative safe integers. Invalid, repeated or non-decimal parameters are rejected. An offset at or beyond the end returns an empty page with HTTP 200.

Ranking responses contain the preset, algorithm version, reference rating, reference population count, total matching title count, limit, offset and items. Each item includes its global rank, identifiers, title metadata, IMDb rating, votes, season and episode counts and score components. Internal BIGINT identifiers are returned as strings to preserve precision.

### Error handling

Centralized middleware returns structured JSON errors, for example:

```json
{
  "error": {
    "code": "INVALID_PARAMETERS",
    "message": "limit must be an integer between 1 and 200."
  }
}
```

| HTTP status | Error code |
|---|---|
| 400 | `INVALID_PARAMETERS` |
| 404 | `RANKING_NOT_FOUND` or `NOT_FOUND` |
| 503 | `DATABASE_UNAVAILABLE` |
| 500 | `INTERNAL_SERVER_ERROR` |

Internal error details are logged on the server. Database health uses a separate status response and checks connectivity, not catalogue completeness or ranking freshness. Recognized database connection errors return 503; unexpected errors return a generic 500 response.

## Frontend

The React frontend provides an English-language, dark-themed interface with a muted sage accent and responsive layouts for desktop and smaller screens.

- Five ranking categories with 50 titles per page.
- Global ranking positions, titles, years, season and episode counts, votes, IMDb ratings and custom scores.
- First, Previous, Next and Last pagination controls with appropriate disabled states.
- Loading skeletons, error messages with retry and empty or unavailable-page feedback.
- Keyboard-operable controls, visible focus indicators, semantic elements and reduced-motion styling.

The application uses React state and effects without an additional state management library. API communication is separated from presentation components. Changing the ranking or page cancels the previous request using `AbortController`; stale responses are ignored to prevent outdated data from replacing the current selection.

## Testing and quality assurance

Testing is a central part of this learning project. The approach combines automated checks at different layers with manual verification of the running application and real data.

### Test strategy

| Level | Scope and approach |
|---|---|
| Backend unit | Dataset validation, ranking formulas and error handling using the Node.js test runner |
| Database integration | Real PostgreSQL queries, synchronization, statistics, ranking parity, transactions and rollback |
| HTTP API | Express requests on temporary local ports with mocked database queries; actual SQL behavior is tested separately |
| Frontend unit | API client and ranking request construction using mocked fetch or API dependencies |
| Component | React components rendered in jsdom, with DOM assertions and simulated user interactions |
| Frontend integration | Application state, ranking changes, pagination, loading, retries and request cancellation with a mocked ranking API |
| Manual and full-dataset | Real catalogue imports, recovery, API requests, database outage checks and browser UI verification |

Database tests use a separate `watchlist_sync_test` database, temporary tables or isolated schemas. Frontend tests use synthetic fixtures, reset mocks and clean up rendered components between tests. Mocked tests do not require the live API or database.

### Test design techniques

| Technique | Application in this project |
|---|---|
| Equivalence partitioning | Valid and invalid API parameters, dataset counts and response types |
| Boundary value analysis | Validation thresholds, API limits of 1–200 and pagination around 50-item boundaries |
| Decision-based testing | Empty-state action availability, ranking eligibility and pagination button states |
| State transition testing | Loading, success, error, retry, category changes and page navigation |
| Negative testing | Malformed responses, unavailable database, invalid parameters and failed refreshes |
| Recovery testing | Transaction rollback, interrupted operations and successful retries |
| Concurrency-related testing | Operation locking, aborted requests and stale responses arriving out of order |
| Regression testing | Re-running existing suites after changes to detect unintended effects |

Tests use descriptive names, reusable fixtures and parameterized cases where useful. Frontend interactions are generally tested through accessible roles, labels and visible behavior rather than internal React state.

### Regression results

Development regression milestone: December 2, 2026.

| Backend suite | Passed checks |
|---|---:|
| Dataset validation unit tests | 96 |
| Title and episode synchronization and rollback | 45 |
| Series statistics | 20 |
| Ranking unit tests | 25 |
| Ranking integration | 20 |
| Shared transactional refresh | 39 |
| REST API | 43 |
| **Backend total** | **288** |

| Frontend suite | Passed tests |
|---|---:|
| Smoke tests | 3 |
| API client and rankings API | 32 |
| Ranking components | 73 |
| Feedback components | 33 |
| Application integration | 38 |
| **Frontend total** | **179** |

**Combined regression: 467 passed tests and assertion groups**, across separate backend and frontend commands. The frontend suite contains 12 test files. The backend count includes grouped assertions in custom integration scripts, not exclusively individual test-runner cases. Older manual and full-dataset scripts are not included in this count.

### Frontend code coverage and quality gate

Coverage is measured with Vitest and the V8 provider. The report covers application JavaScript and JSX, excluding test files, test helpers and the `main.jsx` bootstrap entry point.

| Metric | Measured | Required minimum |
|---|---:|---:|
| Statements | 97.91% (94/96) | 95% |
| Branches | 96.96% (64/66) | 95% |
| Functions | 100% (33/33) | 100% |
| Lines | 97.89% (93/95) | 95% |

The two uncovered lines are defensive early returns in `App.jsx` that reject pagination without loaded data or with invalid page numbers. They are retained rather than removed or excluded solely to achieve 100% coverage.

Global coverage thresholds make the coverage command fail when the required minimum is not met, even if all tests pass. The quality gate was verified with the normal thresholds and a temporary CLI override requiring 100% statement coverage.

HTML and JSON summary reports support inspection of individual modules. Generated reports are excluded from Git and ESLint.

Coverage measures executed code, not the completeness or quality of all possible tests. CSS, real-browser behavior and the backend are not included in these percentages. No automated browser E2E suite or full accessibility audit is implemented yet.

### Manual verification

Development checks have included real catalogue imports and unchanged-snapshot synchronization, backup and restoration, interrupted import recovery, ranking integrity, API pagination and validation, database outage and recovery, and frontend ranking navigation and feedback states.

The API outage test confirmed that database-independent endpoints remained available while database-dependent requests returned 503 and recovered after PostgreSQL restarted. Frontend tests separately verify loading, errors, retries and stale-response handling.

## Project structure

```text
watchlist/
├── sql/                       # Database migrations
├── src/
│   ├── api/                   # Express routes, middleware and tests
│   ├── analysis/              # Dataset analysis scripts
│   ├── importers/imdb/        # Downloads, staging, validation and synchronization
│   ├── ranking/               # Ranking formulas, queries and tests
│   ├── statistics/            # Statistics refresh and tests
│   ├── scripts/               # Database backup tools
│   ├── db.js                  # PostgreSQL connection pool
│   └── index.js               # Connection check
├── frontend/
│   ├── src/
│   │   ├── api/               # API client and ranking requests
│   │   ├── components/        # Layout, rankings and feedback components
│   │   ├── config/            # Ranking categories and page size
│   │   ├── test/              # Test setup and fixtures
│   │   ├── App.jsx            # Application state and rendering
│   │   └── main.jsx           # React entry point
│   ├── vite.config.js
│   ├── vitest.config.js
│   ├── eslint.config.js
│   └── package.json
├── compose.yaml
├── .env.example
├── package.json
└── README.md
```

Frontend test files are located alongside the modules they test. Dependency lockfiles are maintained separately for the backend and frontend.

## Security and known limitations

The application is intended for local development. PostgreSQL, the API and the frontend development server use loopback addresses. Authentication, production deployment and production security safeguards are not implemented.

Never commit passwords, downloaded datasets or database backups. `.env`, `data/`, `backups/`, dependency directories, frontend build output and coverage reports are excluded from Git.

Current limitations:

- Migrations, dataset updates, backup retention and stale lock recovery are managed manually. Individual backups are not automatically restore-tested.
- Dataset validation uses fixed thresholds. A failed import can leave the local snapshot newer than the database. Full update download-failure recovery has not yet been integration-tested.
- Source metadata and episode ratings are incomplete. IMDb is the only integrated provider.
- Full imports require substantial disk space and processing time. Non-concurrent materialized view refreshes can temporarily block readers.
- Statistics and rankings refresh during imports, not after arbitrary manual database changes. Ranking parameters are duplicated in SQL and JavaScript.
- A full real-dataset import with ranking refresh enabled has not yet been rerun; transactional refresh is covered by isolated integration tests and both views have been initialized on real data.
- The API exposes only rankings and health checks. Database outage classification covers selected error codes.
- The frontend does not yet validate the complete API response schema or implement request timeouts. An inconsistent response with a positive total count but no items on the first page can display a return-to-first-page action that does nothing.
- Frontend automated tests use a simulated DOM and mocked API dependencies. Real-browser E2E tests, visual regression tests, CI and a full accessibility audit are not implemented.

## Roadmap

- [x] Development environment and PostgreSQL schema
- [x] IMDb catalogue and episode ingestion
- [x] Validated updates, backups and transactional synchronization
- [x] Aggregated series statistics and custom rankings
- [x] REST API for rankings and health checks
- [x] Initial responsive React frontend
- [x] Backend and frontend automated regression suites
- [x] Frontend coverage reporting and quality gate
- [ ] Search, title details and advanced filtering
- [ ] Additional metadata, posters and descriptions
- [ ] Language and country-based discovery options
- [ ] Polish and English interface localization
- [ ] Content-based recommendations
- [ ] Browser E2E testing and continuous integration

## License and data usage

This is a private project intended for personal, non-commercial use. IMDb dataset usage is subject to the applicable IMDb terms. Application source code licensing does not grant additional rights to third-party datasets.
