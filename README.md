# TV Series App

A personal learning project about TV shows, rankings and finding something good to watch.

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

Along the way, I've also been learning about large datasets, streaming, bulk imports, backups and database recovery. Next, I'd like to explore ranking algorithms, REST APIs, frontend development and recommendation systems.

## Using AI

I've been using ChatGPT extensively throughout this project, both as a learning tool and as a development assistant. It has helped me plan the architecture, understand unfamiliar concepts, write code, work through larger refactors and data transformations, and design tests that I would struggle to implement on my own at this stage.

A significant part of the code has been developed with AI assistance. I work through the project step by step, run the code locally, inspect the results and try to understand the decisions behind it. I'm learning a lot along the way, and the project is as much about that process as it is about the finished application.

## Project status

The project is under active development.

The IMDb data ingestion and database synchronization system, including episode metadata and ratings, is implemented and tested. The next stage is to aggregate series statistics and experiment with ranking algorithms. The REST API and frontend are not implemented yet.

## Technology stack

- Node.js 24
- JavaScript (ES modules)
- PostgreSQL 17
- Docker and Docker Compose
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

- Aggregated series and episode statistics
- Experimental Bayesian rankings with popularity and length adjustments
- Separate rankings for different types of shows
- REST API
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
| `npm test` | Run unit tests |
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
10. Release the operation lock.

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

All permanent catalogue changes are performed within a single PostgreSQL transaction.

Repeated imports of identical datasets do not produce unnecessary catalogue modifications.

Rating timestamps are updated only when the rating value or vote count changes.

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

The project includes unit tests and database integration tests.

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

Skip database creation and restoration if a suitable test database already exists. The test database must have all three migrations applied. If restoring a backup from before migration 003, apply that migration before running the tests. Do not apply migrations twice.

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

Test episode staging on the full snapshot:

```bash
env POSTGRES_DB=tv_series_sync_test node --env-file=.env src/importers/imdb/staging/test-episode-staging.js
```

Test full synchronization with unchanged datasets:

```bash
env POSTGRES_DB=tv_series_sync_test npm run import:imdb
```

This command writes to the test database. For an idempotency check, repeat the import without downloading a new snapshot and verify that all synchronization counters are zero. The older `test-synchronize.js` script covers the original title-only pipeline.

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

## Project structure

```text
tv-series-app/
├── sql/
│   ├── 001_initial_schema.sql
│   ├── 002_add_title_is_active.sql
│   └── 003_add_episodes.sql
├── src/
│   ├── db.js
│   ├── index.js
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

PostgreSQL is exposed only through the local loopback interface.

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
- Full imports require several GB of temporary disk space and can take around 16–18 minutes on the current development machine.
- REST API and frontend are not implemented yet.

## Roadmap

- [x] Development environment and PostgreSQL setup
- [x] Database schema
- [x] IMDb data ingestion
- [x] Safe dataset updates and synchronization
- [x] Episode metadata and ratings ingestion
- [x] Episode validation, synchronization and full-dataset idempotency testing
- [ ] Aggregated series statistics
- [ ] Custom ranking algorithms (Bayesian ratings, popularity and length)
- [ ] Separate ranking categories
- [ ] Database query layer
- [ ] REST API
- [ ] Filtering and search
- [ ] Frontend application
- [ ] Internationalization
- [ ] Content-based recommendations for similar series
- [ ] Additional metadata sources

## License and data usage

This is a private project intended for personal, non-commercial use.

IMDb dataset usage is subject to the applicable IMDb terms. Application source code licensing does not grant additional rights to third-party datasets.
