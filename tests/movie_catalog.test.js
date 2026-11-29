import test from 'node:test';
import assert from 'node:assert/strict';
import {
  INITIAL_FILTER_STATE,
  MOVIES_BATCH_SIZE,
  normalizeCatalogMovies,
  applyCollectionFilterUpdate,
  filterAndSortCatalogMovies,
  paginateCatalogMovies,
} from '../src/utils/catalogHelpers.ts';

function makeMovie(overrides = {}) {
  return {
    id: overrides.id || 'movie-1',
    title: overrides.title || 'Sample Nigerian Film',
    tagline: overrides.tagline || 'Lagos cinema story',
    releaseYear: overrides.releaseYear ?? 2023,
    director: overrides.director || 'Kunle Afolayan',
    leadCast: overrides.leadCast || [{ actor: 'Funke Akindele', role: 'Lead' }],
    genres: overrides.genres || ['Drama'],
    languages: overrides.languages || ['English'],
    era: overrides.era || 'Modern Global Era (2019-Present)',
    runtimeMinutes: overrides.runtimeMinutes ?? 110,
    rating: overrides.rating ?? 8.2,
    ratingCount: overrides.ratingCount ?? 15,
    posterUrl: 'https://image.tmdb.org/t/p/w500/sample.jpg',
    backdropUrl: 'https://image.tmdb.org/t/p/original/sample.jpg',
    synopsis: overrides.synopsis || 'Authentic Nigerian drama.',
    culturalSignificance: 'Nigerian cultural landmark',
    streamingPlatforms: overrides.streamingPlatforms || [{ name: 'Netflix', badgeColor: '#E50914' }],
    originCountry: overrides.originCountry || ['NG'],
    trailerYoutubeId: '',
    ...overrides,
  };
}

const SAMPLE_CATALOG = [
  makeMovie({
    id: 'judah',
    title: 'A Tribe Called Judah',
    releaseYear: 2023,
    era: 'Modern Global Era (2019-Present)',
    genres: ['Drama', 'Comedy'],
    languages: ['English', 'Nigerian Pidgin'],
    runtimeMinutes: 132,
    rating: 8.6,
    boxOffice: '₦1.4B',
    boxOfficeChampion: true,
    streamingPlatforms: [{ name: 'Cinema', badgeColor: '#f59e0b' }],
  }),
  makeMovie({
    id: 'saworoide',
    title: 'Saworoide',
    releaseYear: 1999,
    era: 'Golden Era (1992-2005)',
    genres: ['Epic & Folklore', 'Drama'],
    languages: ['Yoruba', 'English'],
    runtimeMinutes: 103,
    rating: 9.1,
    streamingPlatforms: [{ name: 'YouTube', badgeColor: '#ff0000' }],
  }),
  makeMovie({
    id: 'black-book',
    title: 'The Black Book',
    releaseYear: 2023,
    era: 'Modern Global Era (2019-Present)',
    genres: ['Crime & Thriller', 'Action'],
    languages: ['English'],
    runtimeMinutes: 124,
    rating: 8.1,
    boxOffice: 'Top Streaming',
    isUserAdded: true,
    streamingPlatforms: [{ name: 'Netflix', badgeColor: '#E50914' }],
  }),
  makeMovie({
    id: 'figurine',
    title: 'The Figurine (Araromire)',
    releaseYear: 2009,
    era: 'New Nollywood (2006-2018)',
    genres: ['Crime & Thriller', 'Drama'],
    languages: ['Yoruba', 'English'],
    runtimeMinutes: 122,
    rating: 8.4,
    streamingPlatforms: [{ name: 'Prime Video', badgeColor: '#00A8E1' }],
  }),
];

test('1. normalizeCatalogMovies filters out non-Nigerian records and Call Me / Arek Zasowski', () => {
  const normalized = normalizeCatalogMovies([
    makeMovie({ id: 'valid-ng', title: 'Anikulapo', originCountry: ['NG'] }),
    makeMovie({ id: 'call-me', title: 'Call Me', director: 'Arek Zasowski', originCountry: ['PL'] }),
    makeMovie({ id: 'foreign', title: 'Foreign Drama', director: 'Foreign Dir', originCountry: ['US'] }),
  ]);

  assert.strictEqual(normalized.length, 1);
  assert.strictEqual(normalized[0].id, 'valid-ng');
});

test('2. applyCollectionFilterUpdate configures all curated collections identically', () => {
  const boxOffice = applyCollectionFilterUpdate(INITIAL_FILTER_STATE, 'box-office');
  assert.strictEqual(boxOffice.sortBy, 'box_office');
  assert.strictEqual(boxOffice.selectedGenre, 'All');

  const yoruba = applyCollectionFilterUpdate(INITIAL_FILTER_STATE, 'yoruba-heritage');
  assert.strictEqual(yoruba.selectedGenre, 'All');
  assert.strictEqual(yoruba.selectedLanguage, 'All');
  assert.strictEqual(yoruba.sortBy, 'rating');

  const igbo = applyCollectionFilterUpdate(INITIAL_FILTER_STATE, 'igbo-screen');
  assert.strictEqual(igbo.selectedGenre, 'All');
  assert.strictEqual(igbo.sortBy, 'rating');

  const kannywood = applyCollectionFilterUpdate(INITIAL_FILTER_STATE, 'kannywood-gems');
  assert.strictEqual(kannywood.selectedGenre, 'All');
  assert.strictEqual(kannywood.sortBy, 'rating');

  const golden2000s = applyCollectionFilterUpdate(INITIAL_FILTER_STATE, 'golden-era-2000s');
  assert.strictEqual(golden2000s.selectedEra, 'All');
  assert.strictEqual(golden2000s.sortBy, 'year_asc');

  const folklore = applyCollectionFilterUpdate(INITIAL_FILTER_STATE, 'folklore-mythology');
  assert.strictEqual(folklore.selectedGenre, 'All');
  assert.strictEqual(folklore.sortBy, 'rating');

  const goldenEra = applyCollectionFilterUpdate(INITIAL_FILTER_STATE, 'golden-era');
  assert.strictEqual(goldenEra.selectedEra, 'Golden Era (1992-2005)');
  assert.strictEqual(goldenEra.sortBy, 'year_asc');

  const crime = applyCollectionFilterUpdate(INITIAL_FILTER_STATE, 'crime-heist');
  assert.strictEqual(crime.selectedGenre, 'Crime & Thriller');

  const all = applyCollectionFilterUpdate(goldenEra, 'all');
  assert.deepStrictEqual(all, INITIAL_FILTER_STATE);
});

test('3. filterAndSortCatalogMovies supports era, language, collection, watchlist, and search filters', () => {
  const eraMatches = filterAndSortCatalogMovies(SAMPLE_CATALOG, {
    filterState: { ...INITIAL_FILTER_STATE, selectedEra: 'Golden Era (1992-2005)' },
    activeCollection: 'all',
  });
  assert.deepStrictEqual(eraMatches.map((m) => m.id), ['saworoide']);

  const languageMatches = filterAndSortCatalogMovies(SAMPLE_CATALOG, {
    filterState: { ...INITIAL_FILTER_STATE, selectedLanguage: 'Yoruba' },
    activeCollection: 'all',
  });
  assert.deepStrictEqual(languageMatches.map((m) => m.id), ['saworoide', 'figurine']);

  const allUnifiedMatches = filterAndSortCatalogMovies(SAMPLE_CATALOG, {
    filterState: applyCollectionFilterUpdate(INITIAL_FILTER_STATE, 'all'),
    activeCollection: 'all',
  });
  assert.deepStrictEqual(
    allUnifiedMatches.map((m) => m.id),
    ['saworoide', 'judah', 'figurine', 'black-book']
  );

  const watchlistMatches = filterAndSortCatalogMovies(SAMPLE_CATALOG, {
    filterState: { ...INITIAL_FILTER_STATE, watchlistOnly: true },
    activeCollection: 'all',
    watchlistIds: ['judah'],
  });
  assert.deepStrictEqual(watchlistMatches.map((m) => m.id), ['judah']);
});

test('4. filterAndSortCatalogMovies supports all sorting modes accurately', () => {
  const byTitle = filterAndSortCatalogMovies(SAMPLE_CATALOG, {
    filterState: { ...INITIAL_FILTER_STATE, sortBy: 'title' },
    activeCollection: 'all',
  });
  assert.deepStrictEqual(byTitle.map((m) => m.id), ['judah', 'saworoide', 'black-book', 'figurine']);

  const byYearAsc = filterAndSortCatalogMovies(SAMPLE_CATALOG, {
    filterState: { ...INITIAL_FILTER_STATE, sortBy: 'year_asc' },
    activeCollection: 'all',
  });
  assert.strictEqual(byYearAsc[0].id, 'saworoide');

  const byRuntimeDesc = filterAndSortCatalogMovies(SAMPLE_CATALOG, {
    filterState: { ...INITIAL_FILTER_STATE, sortBy: 'runtime_desc' },
    activeCollection: 'all',
  });
  assert.strictEqual(byRuntimeDesc[0].id, 'judah');

  const byBoxOffice = filterAndSortCatalogMovies(SAMPLE_CATALOG, {
    filterState: { ...INITIAL_FILTER_STATE, sortBy: 'box_office' },
    activeCollection: 'all',
  });
  assert.strictEqual(byBoxOffice[0].id, 'judah');
  assert.strictEqual(byBoxOffice[1].id, 'black-book');

  const trackingMap = new Map([['figurine', { movieId: 'figurine', status: 'completed', rewatchCount: 5, updatedAt: '2024-01-01' }]]);
  const byRewatch = filterAndSortCatalogMovies(SAMPLE_CATALOG, {
    filterState: { ...INITIAL_FILTER_STATE, sortBy: 'rewatch_desc' },
    activeCollection: 'all',
    trackingMap,
  });
  assert.strictEqual(byRewatch[0].id, 'figurine');
});

test('5. paginateCatalogMovies slices fixed 12-item batches and reports hasMore correctly', () => {
  const manyMovies = Array.from({ length: 15 }, (_, idx) =>
    makeMovie({ id: `movie-${idx + 1}`, title: `Movie ${idx + 1}` })
  );

  const page1 = paginateCatalogMovies(manyMovies, MOVIES_BATCH_SIZE);
  assert.strictEqual(page1.displayedMovies.length, 12);
  assert.strictEqual(page1.hasMore, true);
  assert.strictEqual(page1.remainingCount, 3);

  const page2 = paginateCatalogMovies(manyMovies, MOVIES_BATCH_SIZE * 2);
  assert.strictEqual(page2.displayedMovies.length, 15);
  assert.strictEqual(page2.hasMore, false);
  assert.strictEqual(page2.remainingCount, 0);
});

test('6. Dynamic regional, era, and folklore collections match live movie metadata without hardcoded IDs', () => {
  const dynamicCatalog = [
    ...SAMPLE_CATALOG,
    makeMovie({
      id: 'lionheart-imported',
      title: 'Lionheart',
      releaseYear: 2018,
      genres: ['Comedy', 'Drama'],
      languages: ['English', 'Igbo'],
      synopsis: 'An Igbo business family fights to save their Enugu transport company.',
      isUserAdded: true,
    }),
    makeMovie({
      id: 'igbo-tagged-film',
      title: 'Living in Bondage: Breaking Free',
      releaseYear: 2019,
      genres: ['Drama'],
      languages: ['English'],
      culturalSignificance: 'Modern Igbo cinema milestone rooted in Eastern Nigeria storytelling.',
    }),
    makeMovie({
      id: 'kannywood-film',
      title: 'Maitatsine Chronicles',
      releaseYear: 2011,
      genres: ['Drama'],
      languages: ['Hausa', 'English'],
      synopsis: 'A gripping drama from Kano.',
    }),
    makeMovie({
      id: 'kannywood-tagged',
      title: 'Northern Star',
      releaseYear: 2022,
      genres: ['Romance'],
      languages: ['English'],
      tags: ['Kannywood', 'Arewa'],
      synopsis: 'A rising singer navigates fame.',
    }),
    makeMovie({
      id: 'myth-film',
      title: 'Sango: The Legend',
      releaseYear: 2001,
      genres: ['Drama'],
      languages: ['English'],
      synopsis: 'In a pre-colonial kingdom, a warrior confronts an ancient deity oracle.',
    }),
  ];

  const yorubaMatches = filterAndSortCatalogMovies(dynamicCatalog, {
    filterState: applyCollectionFilterUpdate(INITIAL_FILTER_STATE, 'yoruba-heritage'),
    activeCollection: 'yoruba-heritage',
  });
  assert.deepStrictEqual(
    yorubaMatches.map((m) => m.id),
    ['saworoide', 'figurine']
  );

  const igboMatches = filterAndSortCatalogMovies(dynamicCatalog, {
    filterState: applyCollectionFilterUpdate(INITIAL_FILTER_STATE, 'igbo-screen'),
    activeCollection: 'igbo-screen',
  });
  assert.deepStrictEqual(
    igboMatches.map((m) => m.id),
    ['lionheart-imported', 'igbo-tagged-film']
  );

  const kannywoodMatches = filterAndSortCatalogMovies(dynamicCatalog, {
    filterState: applyCollectionFilterUpdate(INITIAL_FILTER_STATE, 'kannywood-gems'),
    activeCollection: 'kannywood-gems',
  });
  assert.deepStrictEqual(
    kannywoodMatches.map((m) => m.id),
    ['kannywood-film', 'kannywood-tagged']
  );

  const golden2000sMatches = filterAndSortCatalogMovies(dynamicCatalog, {
    filterState: applyCollectionFilterUpdate(INITIAL_FILTER_STATE, 'golden-era-2000s'),
    activeCollection: 'golden-era-2000s',
  });
  assert.deepStrictEqual(
    golden2000sMatches.map((m) => m.id),
    ['myth-film', 'figurine', 'kannywood-film']
  );

  const folkloreMatches = filterAndSortCatalogMovies(dynamicCatalog, {
    filterState: applyCollectionFilterUpdate(INITIAL_FILTER_STATE, 'folklore-mythology'),
    activeCollection: 'folklore-mythology',
  });
  assert.deepStrictEqual(
    folkloreMatches.map((m) => m.id),
    ['saworoide', 'myth-film']
  );
});

test('7. Metadata normalization, string releaseYear coercion, false-positive prevention, and immutability', () => {
  const edgeCatalog = [
    makeMovie({
      id: 'string-fields-yoruba',
      title: 'Oluronbi',
      releaseYear: '2006',
      language: 'Yoruba, English',
      languages: undefined,
      genres: 'Drama, Epic',
      tags: 'Yoruba Heritage, Orisha',
      region: 'South-West',
      synopsis: 'A tale rooted in Yoruba folklore and ancestral vows.',
    }),
    makeMovie({
      id: 'kannywood-region',
      title: 'Gida',
      releaseYear: '2012',
      languages: ['ENGLISH'],
      region: 'Kannywood / Northern Nigeria',
      tags: ['HAUSA'],
      synopsis: 'A family drama.',
    }),
    makeMovie({
      id: 'modern-false-positive-test',
      title: 'Ikoyi High Spirits',
      releaseYear: 2024,
      languages: ['English'],
      genres: ['Comedy'],
      tags: ['Modern Lagos'],
      synopsis:
        'A socialite in high spirits builds a business kingdom and dreams of a palace wedding with a weekend warrior.',
    }),
    makeMovie({
      id: 'igbo-upper',
      title: 'Osuofia Returns',
      releaseYear: '2000',
      languages: ['IGBO', 'English'],
      genres: ['Comedy'],
      synopsis: 'A comedy classic.',
    }),
  ];

  const snapshotBefore = edgeCatalog.map((m) => m.id);

  const yoruba = filterAndSortCatalogMovies(edgeCatalog, {
    filterState: applyCollectionFilterUpdate(INITIAL_FILTER_STATE, 'yoruba-heritage'),
    activeCollection: 'yoruba-heritage',
  });
  assert.deepStrictEqual(yoruba.map((m) => m.id), ['string-fields-yoruba']);

  const kannywood = filterAndSortCatalogMovies(edgeCatalog, {
    filterState: applyCollectionFilterUpdate(INITIAL_FILTER_STATE, 'kannywood-gems'),
    activeCollection: 'kannywood-gems',
  });
  assert.deepStrictEqual(kannywood.map((m) => m.id), ['kannywood-region']);

  const golden2000s = filterAndSortCatalogMovies(edgeCatalog, {
    filterState: applyCollectionFilterUpdate(INITIAL_FILTER_STATE, 'golden-era-2000s'),
    activeCollection: 'golden-era-2000s',
  });
  assert.deepStrictEqual(
    golden2000s.map((m) => m.id),
    ['igbo-upper', 'string-fields-yoruba', 'kannywood-region']
  );

  // Combined filters: Golden Era (2000-2012) + Igbo language dropdown
  const combined = filterAndSortCatalogMovies(edgeCatalog, {
    filterState: {
      ...applyCollectionFilterUpdate(INITIAL_FILTER_STATE, 'golden-era-2000s'),
      selectedLanguage: 'Igbo',
    },
    activeCollection: 'golden-era-2000s',
  });
  assert.deepStrictEqual(combined.map((m) => m.id), ['igbo-upper']);

  // Folklore strict matching rejects modern story with loose words ("kingdom", "palace", "spirits", "warrior")
  const folklore = filterAndSortCatalogMovies(edgeCatalog, {
    filterState: applyCollectionFilterUpdate(INITIAL_FILTER_STATE, 'folklore-mythology'),
    activeCollection: 'folklore-mythology',
  });
  assert.deepStrictEqual(folklore.map((m) => m.id), ['string-fields-yoruba']);

  // Underlying catalog array was not mutated
  assert.deepStrictEqual(edgeCatalog.map((m) => m.id), snapshotBefore);
});
