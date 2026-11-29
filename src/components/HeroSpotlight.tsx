import React, { useState, useEffect, useMemo } from 'react';
import { User as FirebaseUser } from 'firebase/auth';
import { Play, Bookmark, Info, Star, ChevronLeft, ChevronRight, Flame, Pencil, Film } from 'lucide-react';
import { Movie, UserReview } from '../types';
import { calculateMovieRatingBreakdown, subscribeToMovieReviews } from '../lib/firestoreService';

const MAX_SPOTLIGHT_MOVIES = 7;
const PRIORITY_FRESH_SLOTS = 3;

interface HeroSpotlightProps {
  featuredMovies?: Movie[];
  movies?: Movie[];
  reviews?: UserReview[];
  onSelectMovie: (movie: Movie) => void;
  onOpenTrailer: (movie: Movie) => void;
  isWatchlisted: (movieId: string) => boolean;
  onToggleWatchlist: (movieId: string) => void;
  currentUser?: FirebaseUser | null;
  onOpenEdit?: (movie: Movie) => void;
  onOpenAuth?: () => void;
}

function isPlaceholderUrl(url: string): boolean {
  const lower = url.toLowerCase();
  return (
    lower.includes('unsplash.com') ||
    lower.includes('placeholder.com') ||
    lower.includes('dummyimage.com') ||
    lower.includes('via.placeholder')
  );
}

function getCleanUrl(url?: string): string | null {
  if (!url || typeof url !== 'string') return null;
  const trimmed = url.trim();
  if (!trimmed || isPlaceholderUrl(trimmed)) return null;
  return trimmed;
}

function hasValidPoster(movie: Movie): boolean {
  return Boolean(getCleanUrl(movie.posterUrl));
}

function hasValidArtwork(movie: Movie): boolean {
  return Boolean(getCleanUrl(movie.backdropUrl) || getCleanUrl(movie.posterUrl));
}

function hashDailySeed(input: string): number {
  let hash = 2166136261;
  for (let i = 0; i < input.length; i++) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

function getLocalDateKey(): string {
  const now = new Date();
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export const HeroSpotlight: React.FC<HeroSpotlightProps> = ({
  featuredMovies = [],
  movies = [],
  reviews,
  onSelectMovie,
  onOpenTrailer,
  isWatchlisted,
  onToggleWatchlist,
  currentUser,
  onOpenEdit,
  onOpenAuth
}) => {
  const [sessionDateKey] = useState<string>(getLocalDateKey);
  const [currentIndex, setCurrentIndex] = useState(0);
  const [backdropError, setBackdropError] = useState(false);
  const [posterError, setPosterError] = useState(false);
  const [internalReviews, setInternalReviews] = useState<UserReview[]>([]);

  // Dynamically rotate up to 7 spotlight slides from live catalog movies with valid posterUrl,
  // prioritizing newly added/reviewed films mixed with a daily deterministic shuffle.
  const spotlightMovies = useMemo(() => {
    const mergedMap = new Map<string, Movie>();
    movies.forEach((m) => {
      if (m?.id) mergedMap.set(m.id, m);
    });
    featuredMovies.forEach((m) => {
      if (m?.id && !mergedMap.has(m.id)) {
        mergedMap.set(m.id, m);
      }
    });

    const allCandidates = Array.from(mergedMap.values());
    if (allCandidates.length === 0) return [];

    const withPoster = allCandidates.filter(hasValidPoster);
    const withAnyArtwork = allCandidates.filter(hasValidArtwork);
    const pool = withPoster.length > 0 ? withPoster : withAnyArtwork.length > 0 ? withAnyArtwork : allCandidates;

    const reviewCounts = new Map<string, number>();
    if (Array.isArray(reviews)) {
      reviews.forEach((r) => {
        if (r?.movieId) {
          reviewCounts.set(r.movieId, (reviewCounts.get(r.movieId) || 0) + 1);
        }
      });
    }

    const recentYearCutoff = Number(sessionDateKey.slice(0, 4)) - 1;
    const isFreshOrReviewed = (movie: Movie): boolean => {
      const hasReviews =
        (reviewCounts.get(movie.id) || 0) > 0 || (Number(movie.ratingCount) || 0) > 0;
      const isRecentlyAdded =
        Boolean(movie.isUserAdded) ||
        Boolean(movie.syncedAt) ||
        (Number(movie.releaseYear) || 0) >= recentYearCutoff;
      return hasReviews || isRecentlyAdded;
    };

    const priorityPool = pool
      .filter(isFreshOrReviewed)
      .sort(
        (a, b) =>
          hashDailySeed(`${sessionDateKey}:fresh:${a.id}`) -
          hashDailySeed(`${sessionDateKey}:fresh:${b.id}`)
      );

    const selected: Movie[] = priorityPool.slice(0, PRIORITY_FRESH_SLOTS);
    const selectedIds = new Set(selected.map((m) => m.id));

    const remainingPool = pool
      .filter((m) => !selectedIds.has(m.id))
      .sort(
        (a, b) =>
          hashDailySeed(`${sessionDateKey}:daily:${a.id}`) -
          hashDailySeed(`${sessionDateKey}:daily:${b.id}`)
      );

    const combined = [...selected, ...remainingPool].slice(0, MAX_SPOTLIGHT_MOVIES);

    return combined.sort(
      (a, b) =>
        hashDailySeed(`${sessionDateKey}:order:${a.id}`) -
        hashDailySeed(`${sessionDateKey}:order:${b.id}`)
    );
  }, [featuredMovies, movies, reviews, sessionDateKey]);

  // Keep currentIndex within bounds if live catalog updates
  const safeIndex = spotlightMovies.length > 0 ? currentIndex % spotlightMovies.length : 0;
  const currentMovie = spotlightMovies[safeIndex] || null;

  useEffect(() => {
    if (currentIndex >= spotlightMovies.length && spotlightMovies.length > 0) {
      setCurrentIndex(0);
    }
  }, [currentIndex, spotlightMovies.length]);

  // Reset image error state when active slide or image URLs change
  useEffect(() => {
    setBackdropError(false);
    setPosterError(false);
  }, [currentMovie?.id, currentMovie?.backdropUrl, currentMovie?.posterUrl]);

  // Auto-advance spotlight every 9 seconds
  useEffect(() => {
    if (spotlightMovies.length <= 1) return;
    const timer = setInterval(() => {
      setCurrentIndex((prev) => (prev + 1) % spotlightMovies.length);
    }, 9000);
    return () => clearInterval(timer);
  }, [spotlightMovies.length]);

  // Sync live community reviews for the active spotlight movie so rating matches MovieDetailModal 100%
  useEffect(() => {
    if (!currentMovie?.id) {
      setInternalReviews([]);
      return;
    }

    if (reviews !== undefined) {
      setInternalReviews(reviews.filter((r) => r.movieId === currentMovie.id));
      return;
    }

    setInternalReviews([]);
    const unsub = subscribeToMovieReviews(currentMovie.id, (loadedReviews) => {
      setInternalReviews(loadedReviews || []);
    });

    return () => unsub();
  }, [currentMovie?.id, reviews]);

  const activeReviews = useMemo(() => {
    if (!currentMovie?.id) return [];
    if (reviews !== undefined) {
      return reviews.filter((r) => r.movieId === currentMovie.id);
    }
    return internalReviews;
  }, [currentMovie?.id, reviews, internalReviews]);

  const ratingMetrics = useMemo(() => {
    return calculateMovieRatingBreakdown(activeReviews);
  }, [activeReviews]);

  if (!currentMovie) return null;

  const cleanPosterUrl = !posterError ? getCleanUrl(currentMovie.posterUrl) : null;
  const cleanBackdropUrl = !backdropError ? getCleanUrl(currentMovie.backdropUrl) : null;
  const desktopBackdropUrl = cleanBackdropUrl || cleanPosterUrl;

  const inWatchlist = isWatchlisted(currentMovie.id);
  const quoteText = currentMovie.quote?.text?.trim() || '';
  const taglineText = currentMovie.tagline?.trim() || '';
  const hasRealReviewRating = ratingMetrics.total > 0 && parseFloat(ratingMetrics.average10) > 0;

  return (
    <div className="relative w-full max-w-full min-h-[600px] md:h-[600px] lg:h-[640px] overflow-hidden bg-slate-950 border-b border-slate-800">
      {/* Desktop Full-Bleed Backdrop Layer */}
      <div className="absolute inset-0">
        {desktopBackdropUrl && (
          <>
            {/* Subtle blurred ambient backdrop on mobile to frame vertical poster cleanly without slicing */}
            <img
              src={desktopBackdropUrl}
              alt=""
              aria-hidden="true"
              className="md:hidden w-full h-full object-cover object-center opacity-25 blur-xl scale-110 pointer-events-none"
            />
            {/* Crisp full-bleed widescreen backdrop on desktop */}
            <img
              src={desktopBackdropUrl}
              alt={currentMovie.title}
              onError={() => {
                if (cleanBackdropUrl && desktopBackdropUrl === cleanBackdropUrl) {
                  setBackdropError(true);
                } else {
                  setPosterError(true);
                }
              }}
              className="hidden md:block w-full h-full object-cover object-center transition-all duration-1000 ease-out"
            />
          </>
        )}

        {/* Layered cinematic vignette gradient overlays (strong bottom-to-top contrast on mobile) */}
        <div className="absolute inset-0 bg-gradient-to-t from-slate-950 via-slate-950/85 to-slate-950/40 md:from-[#0b0f17] md:via-[#0b0f17]/75 md:to-transparent" />
        <div className="hidden md:block absolute inset-0 bg-gradient-to-r from-[#0b0f17] via-[#0b0f17]/85 to-transparent md:w-3/4" />
        <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_top_right,_var(--tw-gradient-stops))] from-amber-500/10 via-transparent to-transparent pointer-events-none" />
      </div>

      {/* Main Content Area with balanced horizontal padding */}
      <div className="relative z-10 min-h-[600px] md:h-full w-full max-w-full px-4 sm:px-8 flex flex-col justify-between md:justify-end pb-10 sm:pb-12 md:pb-16 pt-5 md:pt-20 gap-6 md:gap-0">
        {/* Carousel Controls: top-right on mobile above poster, bottom-right on desktop */}
        <div className="flex justify-end md:absolute md:bottom-6 md:right-8 md:top-auto items-center gap-2 sm:gap-3">
          {/* Arrow navigation */}
          <div className="flex items-center gap-1 bg-slate-900/80 backdrop-blur-md border border-slate-800 rounded-full p-1">
            <button
              onClick={() =>
                setCurrentIndex((prev) => (prev === 0 ? spotlightMovies.length - 1 : prev - 1))
              }
              className="p-1.5 rounded-full text-slate-400 hover:text-white hover:bg-slate-800 transition-colors cursor-pointer"
              title="Previous movie"
              id="hero-prev-btn"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <span className="text-xs text-slate-400 font-mono px-1">
              {safeIndex + 1}/{spotlightMovies.length}
            </span>
            <button
              onClick={() => setCurrentIndex((prev) => (prev + 1) % spotlightMovies.length)}
              className="p-1.5 rounded-full text-slate-400 hover:text-white hover:bg-slate-800 transition-colors cursor-pointer"
              title="Next movie"
              id="hero-next-btn"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>

          {/* Dots */}
          <div className="hidden sm:flex items-center gap-1.5">
            {spotlightMovies.map((movie, idx) => (
              <button
                key={movie.id}
                onClick={() => setCurrentIndex(idx)}
                className={`h-2 rounded-full transition-all duration-300 cursor-pointer ${
                  idx === safeIndex ? 'w-6 bg-emerald-400' : 'w-2 bg-slate-600 hover:bg-slate-400'
                }`}
                title={`Jump to ${movie.title}`}
              />
            ))}
          </div>
        </div>

        {/* Mobile Clean Vertical Poster Card (< 768px) — prevents horizontal backdrop slicing */}
        <div className="md:hidden flex justify-center sm:justify-start">
          {cleanPosterUrl ? (
            <div className="w-44 aspect-[2/3] rounded-2xl overflow-hidden bg-slate-900 border border-slate-700/80 shadow-2xl">
              <img
                src={cleanPosterUrl}
                alt={currentMovie.title}
                onError={() => setPosterError(true)}
                className="w-full h-full object-cover object-top"
              />
            </div>
          ) : cleanBackdropUrl ? (
            <div className="w-full max-w-sm aspect-video rounded-2xl overflow-hidden bg-slate-900 border border-slate-700/80 shadow-2xl">
              <img
                src={cleanBackdropUrl}
                alt={currentMovie.title}
                onError={() => setBackdropError(true)}
                className="w-full h-full object-cover object-top"
              />
            </div>
          ) : (
            <div className="w-44 aspect-[2/3] rounded-2xl bg-gradient-to-br from-slate-900 via-slate-950 to-emerald-950/80 border border-slate-700/80 shadow-2xl flex flex-col items-center justify-center p-4 text-center">
              <Film className="w-8 h-8 text-emerald-400 mb-2" />
              <span className="text-xs font-bold text-white line-clamp-3">{currentMovie.title}</span>
              <span className="text-[11px] text-emerald-400 font-semibold mt-1">
                {currentMovie.releaseYear}
              </span>
            </div>
          )}
        </div>

        <div className="w-full max-w-full min-w-0 lg:max-w-4xl space-y-4">
          {/* Badges Bar */}
          <div className="flex max-w-full flex-wrap items-center gap-1.5 sm:gap-2">
            <span className="max-w-full rounded-md bg-emerald-500 px-2 py-1 text-[10px] font-bold leading-tight tracking-wider text-slate-950 shadow-sm sm:px-2.5 sm:text-xs">
              Spotlight
            </span>
            <span className="max-w-full rounded-md border border-slate-700 bg-slate-900/80 px-2 py-1 text-[10px] font-medium leading-tight text-slate-200 backdrop-blur-md sm:px-2.5 sm:text-xs">
              {currentMovie.era}
            </span>
            {currentMovie.boxOfficeChampion && (
              <span className="inline-flex max-w-full items-center gap-1 rounded-md border border-amber-500/50 bg-amber-500/20 px-2 py-1 text-[10px] font-semibold leading-tight text-amber-300 sm:px-2.5 sm:text-xs">
                <Flame className="w-3.5 h-3.5 text-amber-400" />
                <span>Box Office Record</span>
              </span>
            )}
            {hasRealReviewRating ? (
              <div
                className="flex items-center gap-1 rounded-md border border-slate-700 bg-slate-900/90 px-2 py-1 text-[10px] font-bold text-amber-400 sm:text-xs"
                title={`Based on ${ratingMetrics.total} user review${ratingMetrics.total === 1 ? '' : 's'}`}
              >
                <Star className="w-3.5 h-3.5 fill-amber-400" />
                <span>{ratingMetrics.average10}</span>
                <span className="text-slate-400 font-normal">/10</span>
              </div>
            ) : (
              <div
                className="flex items-center gap-1 rounded-md border border-slate-800 bg-slate-900/60 px-2 py-1 text-[10px] font-medium text-slate-400 sm:text-xs"
                title="No community reviews yet"
              >
                <Star className="w-3.5 h-3.5 text-slate-500" />
                <span>Unrated</span>
              </div>
            )}
          </div>

          {/* Title & Native Title */}
          <div className="min-w-0">
            <h1 className="break-words font-cinema text-3xl sm:text-5xl lg:text-6xl font-extrabold text-white tracking-tight drop-shadow-md leading-tight [overflow-wrap:anywhere]">
              {currentMovie.title}
            </h1>
            {currentMovie.nativeTitle && (
              <p className="text-sm sm:text-base text-emerald-400 font-medium tracking-wide mt-1 italic">
                {currentMovie.nativeTitle}
              </p>
            )}
          </div>

          {/* Real Quote or Tagline only (no fake placeholder text) */}
          {quoteText ? (
            <div className="border-l-2 border-emerald-500 pl-3 py-0.5 text-xs sm:text-sm text-slate-300 italic font-serif">
              "{quoteText}"
              {(currentMovie.quote?.character || currentMovie.quote?.actor) && (
                <>
                  {' — '}
                  {currentMovie.quote?.character && (
                    <span className="text-emerald-400 not-italic font-sans font-medium">
                      {currentMovie.quote.character}
                    </span>
                  )}
                  {currentMovie.quote?.actor && ` (${currentMovie.quote.actor})`}
                </>
              )}
            </div>
          ) : taglineText ? (
            <p className="text-sm sm:text-base text-slate-300 font-medium">
              {taglineText}
            </p>
          ) : null}

          {/* Synopsis */}
          {currentMovie.synopsis && (
            <p className="text-xs sm:text-sm text-slate-300 line-clamp-2 sm:line-clamp-3 leading-relaxed max-w-xl">
              {currentMovie.synopsis}
            </p>
          )}

          {/* Metadata pill row */}
          <div className="flex max-w-full flex-wrap items-center gap-1.5 pt-1 text-[11px] sm:gap-2 sm:text-xs">
            {currentMovie.director && (
              <span className="max-w-full break-words rounded-full border border-slate-700/70 bg-slate-900/60 px-2.5 py-1 text-slate-300">
                Dir: <strong className="text-slate-100">{currentMovie.director}</strong>
              </span>
            )}
            <span className="rounded-full border border-slate-700/70 bg-slate-900/60 px-2.5 py-1 text-slate-300">
              {currentMovie.releaseYear}
            </span>
            {currentMovie.runtimeMinutes > 0 && (
              <span className="rounded-full border border-slate-700/70 bg-slate-900/60 px-2.5 py-1 text-slate-300">
                {currentMovie.runtimeMinutes} mins
              </span>
            )}
            {currentMovie.languages && currentMovie.languages.length > 0 && (
              <span className="max-w-full break-words rounded-full border border-slate-700/70 bg-slate-900/60 px-2.5 py-1 text-slate-300">
                Lang: <strong className="text-slate-100">{currentMovie.languages.join(', ')}</strong>
              </span>
            )}
          </div>

          {/* CTAs */}
          <div className="flex flex-wrap items-center gap-2 pt-2 sm:gap-3 sm:pt-3">
            <button
              id="hero-watch-trailer-btn"
              onClick={() => onOpenTrailer(currentMovie)}
              className="flex items-center gap-2 px-5 py-2.5 rounded-full bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-bold text-sm shadow-lg shadow-emerald-950/50 hover:scale-105 active:scale-95 transition-all cursor-pointer"
            >
              <Play className="w-4 h-4 fill-slate-950" />
              <span>Watch Trailer</span>
            </button>

            <button
              id="hero-view-details-btn"
              onClick={() => onSelectMovie(currentMovie)}
              className="flex items-center gap-2 px-5 py-2.5 rounded-full bg-slate-900/90 hover:bg-slate-800 border border-slate-700 text-white font-semibold text-sm backdrop-blur-sm hover:border-slate-500 transition-all cursor-pointer"
            >
              <Info className="w-4 h-4 text-emerald-400" />
              <span>Film Details</span>
            </button>

            {currentUser && onOpenEdit && (
              <button
                id="hero-edit-movie-btn"
                onClick={() => onOpenEdit(currentMovie)}
                className="flex items-center gap-2 px-5 py-2.5 rounded-full bg-emerald-500/20 hover:bg-emerald-500 text-emerald-300 hover:text-slate-950 border border-emerald-500/50 hover:border-emerald-400 font-semibold text-sm backdrop-blur-sm transition-all shadow-md group cursor-pointer"
                title="Edit film details in Firebase Firestore (Authenticated User)"
              >
                <Pencil className="w-4 h-4 text-emerald-400 group-hover:text-slate-950 transition-colors" />
                <span>Edit Movie</span>
              </button>
            )}

            <button
              id="hero-toggle-watchlist-btn"
              onClick={() => {
                if (!currentUser) {
                  if (onOpenAuth) onOpenAuth();
                } else {
                  onToggleWatchlist(currentMovie.id);
                }
              }}
              className={`flex items-center gap-2 p-2.5 sm:px-4 sm:py-2.5 rounded-full border text-sm font-medium transition-all cursor-pointer ${
                currentUser && inWatchlist
                  ? 'bg-amber-500/20 border-amber-500 text-amber-300'
                  : 'bg-slate-900/80 hover:bg-slate-800 border-slate-700 text-slate-300 hover:text-white'
              }`}
              title={!currentUser ? 'Sign in to add to Watchlist' : inWatchlist ? 'Remove from Watchlist' : 'Add to Watchlist'}
            >
              <Bookmark className={`w-4 h-4 ${currentUser && inWatchlist ? 'fill-amber-400 text-amber-400' : ''}`} />
              <span className="hidden sm:inline">
                {currentUser && inWatchlist ? 'Saved' : 'Watchlist'}
              </span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
