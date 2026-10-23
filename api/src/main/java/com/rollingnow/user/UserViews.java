package com.rollingnow.user;

import com.rollingnow.catalog.Views;
import com.rollingnow.personalize.Preferences;
import java.util.List;
import java.util.Map;

public final class UserViews {

	private UserViews() {
	}

	public record Profile(String displayName, String region, List<String> languages, boolean onboarded, Map<String, Object> settings, List<Integer> services, Preferences preferences) {
	}

	/** One saved, watched, rated or reminded film. verdict is 0 to 3; rating is "love" or "pass". moods are the six UI moods, directors are names (for the taste summary). */
	public record LibraryItem(Views.Film film, boolean saved, boolean watched, Integer verdict, String rating, boolean remind, List<String> moods, List<String> directors,
			long at) {
	}

	public record LibraryList(String id, String name, List<Views.Film> films, long at) {
	}

	public record Library(List<LibraryItem> items, List<LibraryList> lists) {
	}

	public record ImportResult(int titles, int lists, boolean profileApplied) {
	}
}
