package com.rollingnow.ingest;

import java.util.List;
import org.springframework.boot.context.properties.ConfigurationProperties;

/** Regions we store availability and release dates for. */
@ConfigurationProperties("rollingnow.ingest")
public record IngestProperties(List<String> regions) {
}
