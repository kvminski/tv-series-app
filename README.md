# TV Series App

A personal application for TV series discovery, rankings and recommendations.

## Project status

The project is under active development.

The IMDb data ingestion and database synchronization system is implemented and tested. Ranking algorithms, REST API and frontend are planned for subsequent development stages.

## Technology stack

- Node.js 24
- JavaScript (ES modules)
- PostgreSQL 17
- Docker and Docker Compose
- node-postgres (`pg`)
- `csv-parse`
- Git and GitHub

## Features

### Implemented

- IMDb TV series and miniseries catalogue
- IMDb ratings and vote counts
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
- Soft deactivation of missing titles
- Protection against concurrent IMDb operations
- Unit and integration tests
- Manual recovery after interrupted imports

### Planned

- Bayesian ranking algorithm
- Popularity-based ranking adjustments
- REST API
- Advanced filtering and search
- Frontend application
- Polish and English user interface
- Personal watchlists and ratings
- Personalized recommendations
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

The catalogue includes the following IMDb title types:

- `tvSeries`
- `tvMiniSeries`

Both rated and unrated titles are imported.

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

Each title has an internal database identifier and a unique IMDb identifier.

The `is_active` column indicates whether a title is present in the most recently imported catalogue.

## Database synchronization

IMDb datasets are processed using streaming parsers and imported into temporary PostgreSQL staging tables.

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
- Preserves ratings and aliases belonging to other sources.

Title metadata and genre relationships are currently managed by the IMDb importer.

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

The current minimum record counts are:

| Dataset | Minimum count |
|---|---:|
| Titles | 300,000 |
| Title-to-genre relationships | 400,000 |
| Ratings | 100,000 |
| Alternative titles | 1,000,000 |

Validation currently rejects decreases greater than 5% for the monitored record counts and a missing active title ratio greater than 5%.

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

Skip database creation and restoration if a suitable test database already exists.

Run validation integration tests:

```bash
env POSTGRES_DB=tv_series_sync_test node --env-file=.env --test src/importers/imdb/staging/test-validation.js
```

Test synchronization changes:

```bash
env POSTGRES_DB=tv_series_sync_test node --env-file=.env src/importers/imdb/staging/test-synchronize-changes.js
```

Test transaction rollback:

```bash
env POSTGRES_DB=tv_series_sync_test node --env-file=.env src/importers/imdb/staging/test-synchronize-rollback.js
```

Test synchronization with unchanged datasets:

```bash
env POSTGRES_DB=tv_series_sync_test node --env-file=.env src/importers/imdb/staging/test-synchronize.js
```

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

## Project structure

```text
tv-series-app/
├── sql/
│   ├── 001_initial_schema.sql
│   └── 002_add_title_is_active.sql
├── src/
│   ├── db.js
│   ├── index.js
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
│   │           ├── create-tables.js
│   │           ├── import-aliases.js
│   │           ├── import-basics.js
│   │           ├── import-ratings.js
│   │           ├── load-title-ids.js
│   │           ├── synchronize.js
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
- REST API and frontend are not implemented yet.

## Roadmap

- [x] Development environment and PostgreSQL setup
- [x] Database schema
- [x] IMDb data ingestion
- [x] Safe dataset updates and synchronization
- [ ] Bayesian ranking algorithm
- [ ] Database query layer
- [ ] REST API
- [ ] Filtering and search
- [ ] Frontend application
- [ ] Internationalization
- [ ] User watchlists and recommendations
- [ ] Additional metadata sources

## License and data usage

This is a private project intended for personal, non-commercial use.

IMDb dataset usage is subject to the applicable IMDb terms. Application source code licensing does not grant additional rights to third-party datasets.