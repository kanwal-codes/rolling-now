package com.rollingnow.personalize;

import com.rollingnow.personalize.Taste.Feature;
import java.util.HashMap;
import java.util.List;
import java.util.UUID;
import org.springframework.stereotype.Service;

/** Learns a person's taste from what they have done, honouring the preferences they muted. */
@Service
public class TasteService {

	private final TasteStore store;

	public TasteService(TasteStore store) {
		this.store = store;
	}

	/** Computed live from the person's titles (a few hundred rows at most), then kept in user_taste for inspection and export. */
	public Taste compute(UUID user) {
		var learned = TasteModel.learn(store.signals(user));
		var muted = store.muted(user);
		if (muted.isEmpty()) {
			return learned;
		}
		var features = new HashMap<String, Feature>(learned.features());
		muted.forEach(features::remove);
		return new Taste(features, learned.vector(), learned.positive(), learned.observed(), learned.runtimeMedian());
	}

	/** Called whenever a person's reactions change. */
	public Taste recompute(UUID user) {
		var t = compute(user);
		store.save(user, t);
		return t;
	}

	public void mute(UUID user, String key) {
		var muted = new java.util.ArrayList<>(store.muted(user));
		if (!muted.contains(key) && muted.size() < 200) {
			muted.add(key);
			store.setMuted(user, muted);
		}
	}

	public void unmute(UUID user, String key) {
		var muted = new java.util.ArrayList<>(store.muted(user));
		if (muted.remove(key)) {
			store.setMuted(user, muted);
		}
	}

	public List<String> muted(UUID user) {
		return store.muted(user);
	}
}
