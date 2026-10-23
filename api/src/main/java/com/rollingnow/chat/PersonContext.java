package com.rollingnow.chat;

import com.rollingnow.personalize.Preferences;
import com.rollingnow.personalize.Taste;
import java.util.List;
import java.util.Set;

/** What the chat knows about the person, already digested: the learned taste, what to never show again, and a few names for the conversation. */
public record PersonContext(String region, List<String> languages, List<Integer> services, Taste taste, Set<Integer> seen, Set<Integer> saved, List<String> loved,
		List<String> passed, int reactions, Preferences prefs) {

	public static final PersonContext NONE = new PersonContext("CA", List.of(), List.of(), null, Set.of(), Set.of(), List.of(), List.of(), 0, Preferences.NONE);

	/** Enough positive reactions that taste is worth ranking by. */
	public boolean personalised() {
		return taste != null && taste.positive() >= 2;
	}
}
