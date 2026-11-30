import { readTsv } from './read-tsv.js';

const files = [
    'data/title.basics.tsv.gz',
    'data/title.ratings.tsv.gz',
    'data/title.akas.tsv.gz',
];

for (const file of files) {
    console.log(`\nReading: ${file}`);

    let count = 0;

    for await (const record of readTsv(file)) {
        console.log(record);

        count++;

        if (count === 5) {
            break;
        }
    }
}