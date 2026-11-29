import type { FilterState, Movie, UserReview, UserTrackedItem } from '../types.ts';
import { isNigerianMovie } from './nigerianMovieValidator.ts';
import { sanitizeAndTagMovie } from './sanitizeAndTagMovie.ts';
import { sanitizeAndAlignMovieMetadata } from './validation.ts';
import { sanitizeMovie } from './api.ts';

export const MOVIES_BATCH_SIZE = 12;

export const INITIAL_FILTER_STATE: FilterState = {
  searchQuery: '',
  selectedGenre: 'All',
  selectedLanguage: 'All',
  selectedEra: 'All',
  selectedPlatform: 'All',
  sortBy: 'rating',
  watchlistOnly: false,
};

/**
 * Filters and normalizes raw Firestore custom_movies documents into verified Nigerian Movie records.
 */
export function normalizeCatalogMovies(cloudMovies: Movie[] = []): Movie[] {
  return (cloudMovies || [])
    .filter((movie) => {
      const normTitle = String(movie?.title || '').toLowerCase().trim();
      const normDirector = String(movie?.director || '').toLowerCase().trim();
      if (normTitle.includes('call me') || normDirector.includes('arek zasowski')) {
        return false;
      }
      return isNigerianMovie(movie);
    })
    .map((movie) =>
      sanitizeAndAlignMovieMetadata(sanitizeAndTagMovie(sanitizeMovie(movie)) as Movie)
    );
}

interface ExtendedMovieFields {
  language?: unknown;
  tags?: unknown;
  region?: unknown;
}

function normalizeLowerText(value: unknown): string {
  return typeof value === 'string' ? value.trim().toLowerCase() : '';
}

function normalizeStringList(value: unknown): string[] {
  if (Array.isArray(value)) {
    return value
      .flatMap((entry) => (typeof entry === 'string' ? entry.split(',') : []))
      .map((item) => item.trim().toLowerCase())
      .filter(Boolean);
  }
  if (typeof value === 'string') {
    return value
      .split(',')
      .map((item) => item.trim().toLowerCase())
      .filter(Boolean);
  }
  return [];
}

function getNormalizedMovieMetadata(movie: Movie) {
  const ext = movie as Movie & ExtendedMovieFields;
  const languages = Array.from(
    new Set([
      ...normalizeStringList(movie.languages),
      ...normalizeStringList(ext.language),
      ...normalizeStringList(movie.originalLanguage),
    ])
  );
  const genres = normalizeStringList(movie.genres);
  const tags = Array.from(
    new Set([
      ...normalizeStringList(ext.tags),
      ...normalizeStringList(movie.collections),
    ])
  );
  const regions = normalizeStringList(ext.region);
  const synopsis = normalizeLowerText(movie.synopsis);
  const culturalSignificance = normalizeLowerText(movie.culturalSignificance);
  const releaseYear = Number(movie.releaseYear);

  return {
    languages,
    genres,
    tags,
    regions,
    synopsis,
    culturalSignificance,
    releaseYear,
  };
}

export function matchesCuratedCollection(movie: Movie, activeCollection: string): boolean {
  const coll = normalizeLowerText(activeCollection) || 'all';
  if (coll === 'all') return true;

  const {
    languages,
    genres,
    tags,
    regions,
    synopsis,
    culturalSignificance,
    releaseYear,
  } = getNormalizedMovieMetadata(movie);

  const regionalMetadataText = [...regions, ...tags, ...genres, culturalSignificance]
    .filter(Boolean)
    .join(' ');

  if (coll === 'yoruba-heritage') {
    const hasYorubaLanguage = languages.some(
      (lang) => lang === 'yo' || lang.includes('yoruba')
    );
    const hasYorubaRegionalTags = /\byoruba\b/i.test(regionalMetadataText);
    return hasYorubaLanguage || hasYorubaRegionalTags;
  }

  if (coll === 'igbo-screen') {
    const hasIgboLanguage = languages.some(
      (lang) => lang === 'ig' || lang.includes('igbo')
    );
    const hasIgboRegionalTags = /\bigbo\b/i.test(regionalMetadataText);
    return hasIgboLanguage || hasIgboRegionalTags;
  }

  if (coll === 'kannywood-gems') {
    const hasHausaLanguage = languages.some(
      (lang) => lang === 'ha' || lang.includes('hausa')
    );
    const hasKannywoodTags = /\b(hausa|kannywood)\b/i.test(regionalMetadataText);
    return hasHausaLanguage || hasKannywoodTags;
  }

  if (coll === 'golden-era-2000s') {
    return Number.isFinite(releaseYear) && releaseYear >= 2000 && releaseYear <= 2012;
  }

  if (coll === 'folklore-mythology') {
    const folkloreSearchText = [...genres, ...tags, synopsis]
      .filter(Boolean)
      .join(' ');
    const strictFolklorePattern =
      /\b(folklore|mythology|orishas?|oris[aà]s?|deit(?:y|ies)|ancestral|pre-?colonial|ancient\s+kingdoms?|traditional\s+rulers?|epics?)\b/i;
    return strictFolklorePattern.test(folkloreSearchText);
  }

  return true;
}

/**
 * Computes updated FilterState when switching between quick curated collection tabs.
 */
export function applyCollectionFilterUpdate(prev: FilterState, collId: string): FilterState {
  if (collId === 'all') {
    return {
      ...prev,
      selectedGenre: 'All',
      selectedEra: 'All',
      selectedLanguage: 'All',
      selectedPlatform: 'All',
      watchlistOnly: false,
      sortBy: 'rating',
    };
  }
  if (collId === 'box-office') {
    return {
      ...prev,
      selectedGenre: 'All',
      selectedEra: 'All',
      selectedLanguage: 'All',
      selectedPlatform: 'All',
      watchlistOnly: false,
      sortBy: 'box_office',
    };
  }
  if (
    collId === 'yoruba-heritage' ||
    collId === 'igbo-screen' ||
    collId === 'kannywood-gems' ||
    collId === 'folklore-mythology'
  ) {
    return {
      ...prev,
      selectedGenre: 'All',
      selectedEra: 'All',
      selectedLanguage: 'All',
      selectedPlatform: 'All',
      watchlistOnly: false,
      sortBy: 'rating',
    };
  }
  if (collId === 'golden-era-2000s') {
    return {
      ...prev,
      selectedGenre: 'All',
      selectedEra: 'All',
      selectedLanguage: 'All',
      selectedPlatform: 'All',
      watchlistOnly: false,
      sortBy: 'year_asc',
    };
  }
  if (collId === 'golden-era') {
    return {
      ...prev,
      selectedGenre: 'All',
      selectedEra: 'Golden Era (1992-2005)',
      selectedLanguage: 'All',
      selectedPlatform: 'All',
      watchlistOnly: false,
      sortBy: 'year_asc',
    };
  }
  if (collId === 'crime-heist') {
    return {
      ...prev,
      selectedGenre: 'Crime & Thriller',
      selectedEra: 'All',
      selectedLanguage: 'All',
      selectedPlatform: 'All',
      watchlistOnly: false,
      sortBy: 'rating',
    };
  }
  return prev;
}

export interface FilterAndSortOptions {
  filterState: FilterState;
  activeCollection: string;
  watchlistIds?: string[];
  trackingMap?: Map<string, UserTrackedItem>;
  reviews?: UserReview[];
}

/**
 * Applies collection, watchlist, search query, genre, language, era, platform filters and sort order.
 * Never mutates the input movies array.
 */
export function filterAndSortCatalogMovies(
  movies: Movie[],
  {
    filterState,
    activeCollection,
    watchlistIds = [],
    trackingMap = new Map<string, UserTrackedItem>(),
    reviews = [],
  }: FilterAndSortOptions
): Movie[] {
  const normalizedSelectedGenre = normalizeLowerText(filterState.selectedGenre);
  const normalizedSelectedLanguage = normalizeLowerText(filterState.selectedLanguage);
  const normalizedSelectedEra = normalizeLowerText(filterState.selectedEra);
  const normalizedSelectedPlatform = normalizeLowerText(filterState.selectedPlatform);
  const normalizedQuery = normalizeLowerText(filterState.searchQuery);

  return movies
    .filter((movie) => {
      // Dynamic curated collection matching
      if (!matchesCuratedCollection(movie, activeCollection)) {
        return false;
      }

      // Watchlist filter
      if (filterState.watchlistOnly && !watchlistIds.includes(movie.id)) {
        return false;
      }

      const { languages, genres, synopsis } = getNormalizedMovieMetadata(movie);

      // Search Query
      if (normalizedQuery) {
        const matchesTitle = normalizeLowerText(movie.title).includes(normalizedQuery);
        const matchesNative = normalizeLowerText(movie.nativeTitle).includes(normalizedQuery);
        const matchesDirector = normalizeLowerText(movie.director).includes(normalizedQuery);
        const matchesCast = (movie.leadCast || []).some((c) =>
          normalizeLowerText(c.actor).includes(normalizedQuery)
        );
        const matchesSynopsis = synopsis.includes(normalizedQuery);
        const matchesTagline = normalizeLowerText(movie.tagline).includes(normalizedQuery);

        if (
          !matchesTitle &&
          !matchesNative &&
          !matchesDirector &&
          !matchesCast &&
          !matchesSynopsis &&
          !matchesTagline
        ) {
          return false;
        }
      }

      // Genre
      if (
        normalizedSelectedGenre &&
        normalizedSelectedGenre !== 'all' &&
        !genres.includes(normalizedSelectedGenre)
      ) {
        return false;
      }

      // Language
      if (
        normalizedSelectedLanguage &&
        normalizedSelectedLanguage !== 'all' &&
        !languages.includes(normalizedSelectedLanguage)
      ) {
        return false;
      }

      // Era
      if (
        normalizedSelectedEra &&
        normalizedSelectedEra !== 'all' &&
        normalizeLowerText(movie.era) !== normalizedSelectedEra
      ) {
        return false;
      }

      // Platform
      if (normalizedSelectedPlatform && normalizedSelectedPlatform !== 'all') {
        const hasPlatform = (movie.streamingPlatforms || []).some(
          (p) => normalizeLowerText(p.name) === normalizedSelectedPlatform
        );
        if (!hasPlatform) return false;
      }

      return true;
    })
    .sort((a, b) => {
      if (filterState.sortBy === 'rating') {
        const aReviews = reviews.filter((r) => r.movieId === a.id);
        const bReviews = reviews.filter((r) => r.movieId === b.id);
        const aRating = Number(a.rating) || 0;
        const bRating = Number(b.rating) || 0;
        const aScore =
          aReviews.length > 0
            ? (aRating + aReviews.reduce((sum, r) => sum + r.rating, 0) / aReviews.length) / 2
            : aRating;
        const bScore =
          bReviews.length > 0
            ? (bRating + bReviews.reduce((sum, r) => sum + r.rating, 0) / bReviews.length) / 2
            : bRating;
        return bScore - aScore;
      }
      if (filterState.sortBy === 'year_desc') {
        return (Number(b.releaseYear) || 0) - (Number(a.releaseYear) || 0);
      }
      if (filterState.sortBy === 'year_asc') {
        return (Number(a.releaseYear) || 0) - (Number(b.releaseYear) || 0);
      }
      if (filterState.sortBy === 'runtime_desc') {
        return (Number(b.runtimeMinutes) || 105) - (Number(a.runtimeMinutes) || 105);
      }
      if (filterState.sortBy === 'runtime_asc') {
        return (Number(a.runtimeMinutes) || 105) - (Number(b.runtimeMinutes) || 105);
      }
      if (filterState.sortBy === 'rewatch_desc') {
        const aCount = trackingMap.get(a.id)?.rewatchCount || 0;
        const bCount = trackingMap.get(b.id)?.rewatchCount || 0;
        if (bCount !== aCount) return bCount - aCount;
        return (Number(b.rating) || 0) - (Number(a.rating) || 0);
      }
      if (filterState.sortBy === 'box_office') {
        const aScore = a.boxOfficeChampion ? 2 : a.boxOffice ? 1 : 0;
        const bScore = b.boxOfficeChampion ? 2 : b.boxOffice ? 1 : 0;
        if (aScore !== bScore) return bScore - aScore;
        return (Number(b.rating) || 0) - (Number(a.rating) || 0);
      }
      if (filterState.sortBy === 'title') {
        return (a.title || '').localeCompare(b.title || '');
      }
      return 0;
    });
}

export function paginateCatalogMovies(filteredMovies: Movie[], displayedCount: number) {
  return {
    displayedMovies: filteredMovies.slice(0, displayedCount),
    hasMore: displayedCount < filteredMovies.length,
    remainingCount: Math.max(0, filteredMovies.length - displayedCount),
  };
}
