package com.rollingnow.ingest;

import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;

/** Off by default. Enable with rollingnow.ingest.schedule.enabled=true on the one instance that should run it. */
@Component
@ConditionalOnProperty(prefix = "rollingnow.ingest.schedule", name = "enabled", havingValue = "true")
class NightlyRefresh {

	private final CatalogueSync sync;
	private final TmdbClient tmdb;

	NightlyRefresh(CatalogueSync sync, TmdbClient tmdb) {
		this.sync = sync;
		this.tmdb = tmdb;
	}

	@Scheduled(cron = "0 0 3 * * *")
	void refresh() {
		if (tmdb.enabled()) {
			sync.syncProviders();
			sync.syncNew();
		}
	}
}
