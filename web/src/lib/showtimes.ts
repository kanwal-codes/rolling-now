/**
 * Showtimes depend on the cinema, which this app does not know, so the links hand over to a search that uses the device's own location ("near me").
 * Nothing about the person is put in the link: only the film's title.
 */
export const showtimesUrl = (title?: string) => `https://www.google.com/search?q=${encodeURIComponent(title ? `${title} showtimes near me` : "movie showtimes near me")}`;
