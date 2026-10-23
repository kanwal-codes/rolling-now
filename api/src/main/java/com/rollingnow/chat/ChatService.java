package com.rollingnow.chat;

import com.rollingnow.catalog.Catalog;
import com.rollingnow.catalog.Views;
import com.rollingnow.enrich.EmbeddingClient;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Random;
import java.util.Set;
import java.util.stream.Collectors;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Service;
import tools.jackson.databind.json.JsonMapper;

/**
 * Conversational discovery (SPEC 5.1). The model translates the message into Criteria and phrases explanations; the catalogue is the source of
 * every film fact and ranking is plain code. The server is stateless: the client sends the previous Criteria back with each message.
 */
@Service
public class ChatService {

	private static final Logger log = LoggerFactory.getLogger(ChatService.class);
	private static final JsonMapper JSON = JsonMapper.builder().build();
	static final int RESULTS = 8;

	public record Request(String message, Criteria criteria, List<Integer> excludeIds) {
	}

	public record Result(Views.Film film, List<String> reasons, String explanation, List<String> moods) {
	}

	public record Response(Criteria criteria, String reply, List<Result> results, String clarification, List<String> notes) {
	}

	private final IntentParser intent;
	private final Retrieval retrieval;
	private final Explainer explainer;
	private final EmbeddingClient embeddings;
	private final Catalog catalog;
	private final JdbcClient db;
	private final Ranker ranker;
	private final Random random = new Random();

	public ChatService(IntentParser intent, Retrieval retrieval, Explainer explainer, EmbeddingClient embeddings, Catalog catalog, JdbcClient db,
			RankingProperties weights) {
		this.intent = intent;
		this.retrieval = retrieval;
		this.explainer = explainer;
		this.embeddings = embeddings;
		this.catalog = catalog;
		this.db = db;
		this.ranker = new Ranker(weights);
	}

	public boolean enabled() {
		return intent.enabled();
	}

	public Response handle(Request req) {
		var notes = new ArrayList<String>();
		Criteria previous = req.criteria() == null ? null : CriteriaValidator.sanitize(req.criteria());
		Criteria c;
		try {
			c = intent.parse(req.message(), previous);
		}
		catch (RuntimeException e) {
			log.warn("Intent parsing failed, searching by feel instead: {}", e.getMessage());
			c = new Criteria(Criteria.SEARCH, List.of(), List.of(), List.of(), null, null, null, null, null, List.of(), List.of(), null, null, null, List.of(), null, null, null,
					req.message(), null, null, "low", null);
			notes.add("I could not fully understand that, so I searched by the feeling in your message.");
		}

		return run(c, req.message(), exclude(req.excludeIds()), notes);
	}

	/** Re-runs a search from edited criteria (the client removed a filter chip). No intent parsing; the criteria are sanitised first. */
	public Response search(Request req) {
		if (req.criteria() == null) {
			throw new IllegalArgumentException("criteria are required");
		}
		var c = CriteriaValidator.sanitize(req.criteria());
		return run(c, summary(c, 0), exclude(req.excludeIds()), new ArrayList<>());
	}

	private static Set<Integer> exclude(List<Integer> ids) {
		return new HashSet<>(ids == null ? List.of() : ids.stream().limit(200).toList());
	}

	private Response run(Criteria c, String message, Set<Integer> exclude, List<String> notes) {
		if ((Criteria.CLARIFY.equals(c.intentType()) || c.isEmptyRequest()) && !isVibe(message)) {
			return clarify(c, message, exclude, notes);
		}
		if (c.isEmptyRequest() || Criteria.CLARIFY.equals(c.intentType())) {
			// The model said "clarify" for a message that says something real. Models do this for feelings ("a warm hug after a terrible day"), so search by it.
			c = withVibe(c, message);
		}

		var found = find(c, PersonContext.NONE, exclude, notes, null);
		if (found.chosen().isEmpty()) {
			return new Response(found.criteria(), "I could not find films matching that. " + loosenHint(found.criteria()), List.of(), null, notes);
		}
		return respond(found.criteria(), message, found.chosen(), notes);
	}

	public record Found(Criteria criteria, List<Ranker.Scored> chosen) {
	}

	/**
	 * Retrieval and ranking for one request, shared by the one-shot chat and the conversational agent: hard filters in SQL, nearest films to the feeling (or
	 * to the person's taste when there is no feeling), ranking with their taste, then a diverse top list. Their seen films are never returned.
	 */
	public Found find(Criteria c, PersonContext me, Set<Integer> exclude, List<String> notes, Retrieval.Availability avail) {
		exclude.addAll(me.seen());
		c = c.withPreferences(me.prefs()); // what they told us they avoid, as defaults the request itself can override
		float[] query = null;
		if (c.similarToTitle() != null) {
			var found = retrieval.resolveTitle(c.similarToTitle());
			if (found.isPresent()) {
				exclude.add(found.get());
				query = retrieval.embeddingOf(found.get()).orElse(null);
			}
			else {
				notes.add("I could not find a film called \"" + c.similarToTitle() + "\".");
			}
		}
		if (query == null && c.vibeText() != null && !c.vibeText().isBlank() && embeddings.enabled()) {
			try {
				query = embeddings.embed(List.of(c.vibeText())).get(0);
			}
			catch (RuntimeException e) {
				log.warn("Could not embed the feeling: {}", e.getMessage());
			}
		}

		var people = retrieval.resolvePeople(c.people());
		for (String missing : retrieval.unresolvedPeople(c.people(), people)) {
			notes.add("I could not find anyone called \"" + missing + "\".");
		}
		if (!c.people().isEmpty() && people.isEmpty()) {
			c = withoutPeople(c);
		}

		boolean surprise = Criteria.SURPRISE.equals(c.intentType());
		// With no feeling or film to match, start from the films nearest this person's taste rather than simply the most popular.
		boolean byTaste = query == null && !surprise && me.personalised() && me.taste().vector() != null;
		var order = byTaste ? me.taste().vector() : query;
		var candidates = retrieval.candidates(c, people, order, exclude, false, surprise, avail);
		if (candidates.size() < RESULTS && c.genresInclude().size() > 1) {
			candidates = retrieval.candidates(c, people, order, exclude, true, surprise, avail);
			notes.add("Few films match all of " + String.join(" and ", c.genresInclude()) + ", so I included films matching either.");
		}
		if (byTaste) {
			candidates = candidates.stream().map(x -> x.withSimilarity(null)).toList(); // ordered by taste, but scored by the taste term, not as a feeling match
		}
		if (candidates.isEmpty()) {
			return new Found(c, List.of());
		}

		var likedFilms = retrieval.filmsWithPeople(me.prefs().likedPeopleIds(), candidates.stream().map(Candidate::id).toList());
		var ranked = ranker.score(candidates, c, retrieval.catalogueMean(), me.taste(), me.prefs(), likedFilms);
		return new Found(c, surprise ? sample(ranked, RESULTS) : pick(ranked));
	}

	private Response clarify(Criteria c, String message, Set<Integer> exclude, List<String> notes) {
		var popular = retrieval.candidates(Criteria.empty(), List.of(), null, exclude, false, false);
		var chosen = pick(ranker.score(popular, Criteria.empty(), retrieval.catalogueMean()));
		String question = c.clarification() != null ? c.clarification() : "What are you in the mood for? A feeling, a genre, a language or a length all work.";
		var done = respond(c, message, chosen, notes);
		return new Response(done.criteria(), question + " Meanwhile, here is what is popular.", done.results(), question, notes);
	}

	/** Diversified top results with embeddings loaded for the redundancy check. */
	private List<Ranker.Scored> pick(List<Ranker.Scored> ranked) {
		var head = ranked.subList(0, Math.min(ranked.size(), 60));
		var vectors = retrieval.embeddings(head.stream().map(s -> s.candidate().id()).toList());
		var withVectors = head.stream().map(s -> new Ranker.Scored(withEmbedding(s.candidate(), vectors.get(s.candidate().id())), s.score(), s.reasons())).toList();
		return ranker.diversify(withVectors, RESULTS);
	}

	private static Candidate withEmbedding(Candidate x, float[] v) {
		return new Candidate(x.id(), x.title(), x.year(), x.runtime(), x.language(), x.genres(), x.moods(), x.energy(), x.intensity(), x.romance(), x.humor(), x.suspense(),
				x.ending(), x.contexts(), x.confidence(), x.voteAverage(), x.voteCount(), x.popularity(), x.similarity(), v, x.summary(), x.countries());
	}

	/** Surprise me: weighted random draw from the top 30 instead of a fixed top 8. */
	private List<Ranker.Scored> sample(List<Ranker.Scored> ranked, int n) {
		var pool = new ArrayList<>(ranked.subList(0, Math.min(ranked.size(), 30)));
		var out = new ArrayList<Ranker.Scored>();
		while (out.size() < n && !pool.isEmpty()) {
			double total = pool.stream().mapToDouble(s -> s.score() + 0.1).sum();
			double r = random.nextDouble() * total;
			for (var s : pool) {
				r -= s.score() + 0.1;
				if (r <= 0) {
					out.add(s);
					pool.remove(s);
					break;
				}
			}
		}
		return out;
	}

	private Response respond(Criteria c, String message, List<Ranker.Scored> chosen, List<String> notes) {
		var explanations = explainer.explain(message, chosen);
		var ids = chosen.stream().map(s -> s.candidate().id()).toList();
		var films = catalog.films(ids).stream().collect(Collectors.toMap(Views.Film::id, f -> f));
		var results = new ArrayList<Result>();
		for (var s : chosen) {
			var film = films.get(Integer.toString(s.candidate().id()));
			if (film != null) {
				results.add(new Result(film, s.reasons(), explanations.get(s.candidate().id()), s.candidate().moods() == null ? List.of() : s.candidate().moods()));
			}
		}
		log(message, c, ids);
		return new Response(c, summary(c, results.size()), results, null, notes);
	}

	private void log(String message, Criteria c, List<Integer> ids) {
		try {
			db.sql("insert into chat_log (message, criteria, result_ids) values (:m, cast(:c as jsonb), cast(:r as int[]))").param("m", message)
					.param("c", JSON.writeValueAsString(c)).param("r", ids.stream().map(String::valueOf).collect(Collectors.joining(",", "{", "}"))).update();
		}
		catch (RuntimeException e) {
			log.warn("Could not write chat_log: {}", e.getMessage());
		}
	}

	/** Three or more words is a sentence about what they want, not "hi". */
	static boolean isVibe(String message) {
		return message != null && message.trim().split("\\s+").length >= 3;
	}

	private static Criteria withVibe(Criteria c, String message) {
		return new Criteria(Criteria.SEARCH, c.languages(), c.genresInclude(), c.genresExclude(), c.runtimeMin(), c.runtimeMax(), c.yearMin(), c.yearMax(), c.certificationMax(),
				c.people(), c.moods(), c.energyMax(), c.emotionalIntensityMax(), c.romanceLevelMin(), c.humor(), c.suspenseMax(), c.ending(), c.context(), message, c.avoidText(),
				c.similarToTitle(), c.novelty(), null);
	}

	private static Criteria withoutPeople(Criteria c) {
		return new Criteria(c.intentType(), c.languages(), c.genresInclude(), c.genresExclude(), c.runtimeMin(), c.runtimeMax(), c.yearMin(), c.yearMax(), c.certificationMax(),
				List.of(), c.moods(), c.energyMax(), c.emotionalIntensityMax(), c.romanceLevelMin(), c.humor(), c.suspenseMax(), c.ending(), c.context(), c.vibeText(),
				c.avoidText(), c.similarToTitle(), c.novelty(), c.clarification());
	}

	/** A plain description of what was searched, built from the criteria (not by the model), so it is always accurate. */
	static String summary(Criteria c, int count) {
		var parts = new ArrayList<String>();
		if (!c.languages().isEmpty()) parts.add(c.languages().stream().map(l -> "hi".equals(l) ? "Hindi" : "English").collect(Collectors.joining(" or ")));
		if (!c.genresInclude().isEmpty()) parts.add(String.join(" ", c.genresInclude()).toLowerCase());
		if (!c.moods().isEmpty()) parts.add(String.join(" and ", c.moods()) + " mood");
		if (c.runtimeMax() != null) parts.add("under " + hours(c.runtimeMax()));
		if (c.runtimeMin() != null) parts.add("over " + hours(c.runtimeMin()));
		if (c.yearMin() != null && c.yearMax() != null) parts.add(c.yearMin() + " to " + c.yearMax());
		else if (c.yearMin() != null) parts.add("since " + c.yearMin());
		else if (c.yearMax() != null) parts.add("up to " + c.yearMax());
		if (c.certificationMax() != null) parts.add("rated " + c.certificationMax() + " or lower");
		if (!c.people().isEmpty()) parts.add("with " + String.join(" and ", c.people()));
		if (c.similarToTitle() != null) parts.add("like " + c.similarToTitle());
		if (c.vibeText() != null && parts.isEmpty()) parts.add(c.vibeText());
		if (Criteria.SURPRISE.equals(c.intentType())) parts.add("a surprise");
		String what = parts.isEmpty() ? "" : ": " + String.join(", ", parts);
		return count == 0 ? "Nothing matched" + what + "." : "Here " + (count == 1 ? "is 1 film" : "are " + count + " films") + what + ".";
	}

	private static String hours(int minutes) {
		return minutes >= 120 && minutes % 60 == 0 ? minutes / 60 + " hours" : minutes + " min";
	}

	private static String loosenHint(Criteria c) {
		var filters = new ArrayList<String>();
		if (c.certificationMax() != null) filters.add("the rating limit");
		if (c.runtimeMax() != null) filters.add("the length");
		if (c.yearMin() != null || c.yearMax() != null) filters.add("the years");
		if (c.genresInclude().size() > 1) filters.add("one of the genres");
		return filters.isEmpty() ? "Try describing it differently." : "Try loosening " + String.join(" or ", filters) + ".";
	}
}
