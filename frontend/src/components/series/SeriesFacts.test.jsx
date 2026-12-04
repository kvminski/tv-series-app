import { render, screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import SeriesRatings from './SeriesRatings.jsx';
import SeriesMetadata from './SeriesMetadata.jsx';

describe('Series ratings', () => {
    it('labels both provider scores and formats singular and grouped vote counts', () => {
        render(
            <SeriesRatings
                ratings={{
                    imdb: { averageRating: 10, numVotes: 1234567 },
                    tmdb: { averageRating: 0, numVotes: 1 },
                }}
            />,
        );

        const ratings = within(screen.getByRole('region', { name: 'Ratings' }));
        const imdb = within(ratings.getByText('IMDb').nextElementSibling);
        const tmdb = within(ratings.getByText('TMDB').nextElementSibling);
        expect(imdb.getByText('10.0 / 10')).toBeInTheDocument();
        expect(imdb.getByText('1,234,567 votes')).toBeInTheDocument();
        expect(tmdb.getByText('0.0 / 10')).toBeInTheDocument();
        expect(tmdb.getByText('1 vote')).toBeInTheDocument();
    });

    it.each([
        null,
        { averageRating: null, numVotes: 1 },
        { averageRating: '8.5', numVotes: 1 },
        { averageRating: -1, numVotes: 1 },
        { averageRating: 11, numVotes: 1 },
        { averageRating: 8, numVotes: 0 },
        { averageRating: 8, numVotes: 1.5 },
    ])('shows unavailable for missing or invalid ratings %j', (rating) => {
        render(<SeriesRatings ratings={{ tmdb: rating }} />);

        const ratings = within(screen.getByRole('region', { name: 'Ratings' }));
        expect(ratings.getByText('IMDb').nextElementSibling).toHaveTextContent('Unavailable');
        expect(ratings.getByText('TMDB').nextElementSibling).toHaveTextContent('Unavailable');
    });
});

describe('Series metadata', () => {
    it('presents catalogue values alongside available supplementary metadata', () => {
        render(
            <SeriesMetadata series={{
                primaryTitle: 'English title',
                originalTitle: 'Original name',
                titleType: 'tvMiniSeries',
                startYear: 2020,
                endYear: 2020,
                runtimeMinutes: 45,
                seasonCount: 1,
                episodeCount: 6,
                metadata: {
                    seasonCount: 2,
                    episodeCount: 7,
                    genres: ['Drama', 'Mystery'],
                    status: 'Ended',
                    networks: ['Network A'],
                    creators: ['Creator A', 'Creator B'],
                },
            }} />,
        );

        const metadata = within(screen.getByRole('region', { name: 'Metadata' }));
        const values = {
            Type: 'Miniseries',
            Years: '2020',
            'Original title': 'Original name',
            Runtime: '45 minutes',
            'Seasons and episodes': '1 season · 6 episodes',
            Genres: 'Drama, Mystery',
            Status: 'Ended',
            Networks: 'Network A',
            Creators: 'Creator A, Creator B',
        };

        for (const [label, value] of Object.entries(values)) {
            expect(metadata.getByText(label).nextElementSibling).toHaveTextContent(value);
        }
    });

    it('preserves zero catalogue counts and omits unavailable optional fields', () => {
        render(
            <SeriesMetadata series={{
                primaryTitle: 'Example show',
                originalTitle: 'Example show',
                titleType: 'tvSeries',
                startYear: 2020,
                endYear: null,
                runtimeMinutes: null,
                seasonCount: 0,
                episodeCount: 0,
                metadata: { genres: [], networks: null },
            }} />,
        );

        const metadata = within(screen.getByRole('region', { name: 'Metadata' }));
        expect(metadata.getByText('2020 –')).toBeInTheDocument();
        expect(metadata.getByText('TV series')).toBeInTheDocument();
        expect(metadata.getByText('0 seasons · 0 episodes')).toBeInTheDocument();
        expect(metadata.getAllByRole('term')).toHaveLength(3);
    });

    it('shows an unknown year and omits invalid counts and runtime', () => {
        render(
            <SeriesMetadata series={{
                seasonCount: -1,
                episodeCount: 1.5,
                runtimeMinutes: 0.5,
                metadata: null,
            }} />,
        );

        const metadata = within(screen.getByRole('region', { name: 'Metadata' }));
        expect(metadata.getByText('Unknown year')).toBeInTheDocument();
        expect(metadata.getAllByRole('term')).toHaveLength(1);
    });
});
