/** Mood tags derived from genres, same mapping as the web prototype. The enrichment layer (movie_tag) takes over for films that have tags. */
export const GENRE_MOODS: Record<string, string[]> = {
  cozy: ["Family", "Comedy"],
  lively: ["Comedy", "Adventure", "Animation"],
  romantic: ["Romance"],
  thoughtful: ["Drama", "Science Fiction"],
  tense: ["Thriller", "Crime"],
  eerie: ["Horror", "Mystery"],
};

/** Which of the 14 tag moods (movie_tag.moods) belong to each of the six UI moods. A tag can count towards more than one. */
export const TAG_MOODS: Record<string, string[]> = {
  cozy: ["relaxing", "heartwarming", "whimsical", "nostalgic"],
  lively: ["uplifting", "funny", "adrenaline"],
  romantic: ["romantic"],
  thoughtful: ["thought-provoking", "inspiring", "melancholic"],
  tense: ["tense", "adrenaline", "dark"],
  eerie: ["eerie", "dark"],
};

const pick = (map: Record<string, string[]>, have: string[]) =>
  Object.entries(map).filter(([, wanted]) => wanted.some((w) => have.includes(w))).map(([mood]) => mood);

/** UI moods for a film that has tags. */
export const moodsFromTags = (tagMoods: string[]) => pick(TAG_MOODS, tagMoods);

/** UI moods for a film that has none, from its genres. */
export const moodsFromGenres = (genres: string[]) => pick(GENRE_MOODS, genres);
