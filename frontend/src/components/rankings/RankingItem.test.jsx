import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import RankingItem from './RankingItem.jsx';

import {
    createRankingItem,
} from '../../test/fixtures/rankings.js';

function renderRankingItem(overrides = {}) {
    const item = createRankingItem(overrides);

    return render(
        <ol>
            <RankingItem item={item} />
        </ol>,
    );
}

describe('RankingItem', () => {
    it('ITEM-01: displays the series title', () => {
        renderRankingItem();

        expect(
            screen.getByRole('heading', {
                name: 'Breaking Bad',
                level: 3,
            }),
        ).toBeInTheDocument();
    });

    it('ITEM-02: displays the ranking position', () => {
        renderRankingItem({
            rank: 51,
        });

        expect(
            screen.getByText('#51'),
        ).toBeInTheDocument();
    });

    it('ITEM-03: displays the production year range', () => {
        renderRankingItem();

        expect(
            screen.getByText('2008 – 2013'),
        ).toBeInTheDocument();
    });

    it('ITEM-04: displays a single year when start and end years match', () => {
        renderRankingItem({
            start_year: 2019,
            end_year: 2019,
        });

        expect(
            screen.getByText('2019'),
        ).toBeInTheDocument();
    });

    it('ITEM-05: displays an open year range when the end year is unknown', () => {
        renderRankingItem({
            start_year: 2022,
            end_year: null,
        });

        expect(
            screen.getByText('2022 –'),
        ).toBeInTheDocument();
    });

    it('ITEM-06: displays a fallback when the start year is unknown', () => {
        renderRankingItem({
            start_year: null,
            end_year: null,
        });

        expect(
            screen.getByText('Unknown year'),
        ).toBeInTheDocument();
    });

    it('ITEM-07: displays the number of seasons', () => {
        renderRankingItem();

        expect(
            screen.getByText('5 seasons'),
        ).toBeInTheDocument();
    });

    it('ITEM-08: uses the singular label for one season', () => {
        renderRankingItem({
            season_count: 1,
        });

        expect(
            screen.getByText('1 season'),
        ).toBeInTheDocument();
    });

    it('ITEM-09: displays the number of episodes', () => {
        renderRankingItem();

        expect(
            screen.getByText('62 episodes'),
        ).toBeInTheDocument();
    });

    it('ITEM-10: uses the singular label for one episode', () => {
        renderRankingItem({
            episode_count: 1,
        });

        expect(
            screen.getByText('1 episode'),
        ).toBeInTheDocument();
    });

    it('ITEM-11: formats the number of votes', () => {
        renderRankingItem();

        expect(
            screen.getByText('2,500,000 votes'),
        ).toBeInTheDocument();
    });

    it('ITEM-12: uses the singular label for one vote', () => {
        renderRankingItem({
            num_votes: 1,
        });

        expect(
            screen.getByText('1 vote'),
        ).toBeInTheDocument();
    });

    it('ITEM-13: displays zero counts correctly', () => {
        renderRankingItem({
            season_count: 0,
            episode_count: 0,
            num_votes: 0,
        });

        expect(
            screen.getByText('0 seasons'),
        ).toBeInTheDocument();

        expect(
            screen.getByText('0 episodes'),
        ).toBeInTheDocument();

        expect(
            screen.getByText('0 votes'),
        ).toBeInTheDocument();
    });

    it('ITEM-14: formats the IMDb rating to one decimal place', () => {
        renderRankingItem({
            average_rating: 9,
        });

        expect(
            screen.getByText('9.0'),
        ).toBeInTheDocument();

        expect(
            screen.getByText('IMDb'),
        ).toBeInTheDocument();
    });

    it('ITEM-15: formats the ranking score to two decimal places', () => {
        renderRankingItem({
            ranking_score: 10.956,
        });

        expect(
            screen.getByText('10.96'),
        ).toBeInTheDocument();

        expect(
            screen.getByText('Score'),
        ).toBeInTheDocument();
    });

    it.each([
        ['ITEM-16', 1],
        ['ITEM-17', 2],
        ['ITEM-18', 3],
    ])(
        '%s: highlights ranking position %i',
        (_id, rank) => {
            renderRankingItem({ rank });

            expect(
                screen.getByText(`#${rank}`),
            ).toHaveClass('ranking-item-position-top');
        },
    );

    it.each([
        ['ITEM-19', 4],
        ['ITEM-20', 51],
    ])(
        '%s: does not highlight ranking position %i',
        (_id, rank) => {
            renderRankingItem({ rank });

            expect(
                screen.getByText(`#${rank}`),
            ).not.toHaveClass('ranking-item-position-top');
        },
    );
});