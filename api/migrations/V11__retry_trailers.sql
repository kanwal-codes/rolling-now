-- Trailers chosen before the picker skipped audio-described and re-release versions are looked up again the next time each film is opened.
update movie set trailer_key = null, trailer_synced_at = null where trailer_synced_at is not null;
