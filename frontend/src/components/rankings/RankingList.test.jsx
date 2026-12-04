import { MemoryRouter } from 'react-router-dom';

import {
    render,
    screen,
    within,
} from '@testing-library/react';

import { describe, expect, it } from 'vitest';

import RankingList from './RankingList.jsx';

import {
    createRankingItem,
    createRankingItems,
} from '../../test/fixtures/rankings.js';

describe('RankingList', () => {
    it('LIST-01: renders an accessible ordered ranking list', () => {
        render(
            <RankingList items={createRankingItems()} />,
            { wrapper: MemoryRouter },
        );

        const list = screen.getByRole('list', {
            name: 'TV series ranking',
        });

        expect(list).toBeInTheDocument();
        expect(list.tagName).toBe('OL');
    });

    it('LIST-02: renders the correct number of ranking items', () => {
        render(
            <RankingList items={createRankingItems()} />,
            { wrapper: MemoryRouter },
        );

        expect(
            screen.getAllByRole('listitem'),
        ).toHaveLength(3);
    });

    it('LIST-03: displays all series titles', () => {
        render(
            <RankingList items={createRankingItems()} />,
            { wrapper: MemoryRouter },
        );

        expect(
            screen.getByRole('heading', {
                name: 'Breaking Bad',
            }),
        ).toBeInTheDocument();

        expect(
            screen.getByRole('heading', {
                name: 'Game of Thrones',
            }),
        ).toBeInTheDocument();

        expect(
            screen.getByRole('heading', {
                name: 'Chernobyl',
            }),
        ).toBeInTheDocument();
    });

    it('LIST-04: preserves the order of the supplied items', () => {
        const items = createRankingItems().reverse();

        render(
            <RankingList items={items} />,
            { wrapper: MemoryRouter },
        );

        const listItems = screen.getAllByRole('listitem');

        const titles = listItems.map((listItem) => (
            within(listItem).getByRole('heading').textContent
        ));

        expect(titles).toEqual([
            'Chernobyl',
            'Game of Thrones',
            'Breaking Bad',
        ]);
    });

    it('LIST-05: renders an empty list when no items are supplied', () => {
        render(
            <RankingList items={[]} />,
            { wrapper: MemoryRouter },
        );

        expect(
            screen.getByRole('list', {
                name: 'TV series ranking',
            }),
        ).toBeInTheDocument();

        expect(
            screen.queryAllByRole('listitem'),
        ).toHaveLength(0);
    });

    it('LIST-06: renders a list containing a single series', () => {
        render(
            <RankingList items={[createRankingItem()]} />,
            { wrapper: MemoryRouter },
        );

        expect(
            screen.getAllByRole('listitem'),
        ).toHaveLength(1);
    });

    it('LIST-07: preserves global ranking positions', () => {
        const items = createRankingItems().map(
            (item, index) => ({
                ...item,
                rank: 51 + index,
            }),
        );

        render(
            <RankingList items={items} />,
            { wrapper: MemoryRouter },
        );

        expect(
            screen.getByText('#51'),
        ).toBeInTheDocument();

        expect(
            screen.getByText('#52'),
        ).toBeInTheDocument();

        expect(
            screen.getByText('#53'),
        ).toBeInTheDocument();

        expect(
            screen.queryByText('#1'),
        ).not.toBeInTheDocument();
    });
});