/** The controlled vocabulary from SPEC section 4.1, and the JSON schema built from it. One source of truth. */
export const PROMPT_VERSION = "v1";

export const MOODS = ["relaxing", "uplifting", "heartwarming", "funny", "whimsical", "nostalgic", "romantic", "inspiring", "thought-provoking", "melancholic", "tense", "adrenaline", "eerie", "dark"];
export const PACING = ["slow", "moderate", "fast"];
export const HUMOR = ["dry", "slapstick", "situational", "dark"];
export const ENDING = ["happy", "bittersweet", "tragic", "open", "unknown"];
export const CONTEXTS = ["solo", "date_night", "friends", "family", "late_night"];
export const MAX_MOODS = 4;

const intRange = (min: number, max: number, description: string) => ({ type: ["integer", "null"], minimum: min, maximum: max, description });
const enumArray = (values: string[], max: number, description: string) => ({ type: "array", items: { type: "string", enum: values }, maxItems: max, description });

/** JSON Schema for the model's answer. Nullable fields mean "the input does not support this". */
export function schema(): Record<string, unknown> {
  const properties = {
    moods: enumArray(MOODS, MAX_MOODS, "1 to 4 moods that best describe the feel of watching this film"),
    energy: intRange(1, 3, "1 calm, 3 high energy"),
    emotional_intensity: intRange(1, 5, "1 light, 5 devastating"),
    pacing: { type: "string", enum: [...PACING, "unknown"], description: "unknown when the facts do not say" },
    romance_level: intRange(0, 3, "0 none, 1 subtle, 2 subplot, 3 central"),
    humor: enumArray(HUMOR, 4, "kinds of humour present; empty when none"),
    suspense: intRange(0, 3, "0 none to 3 high"),
    ending: { type: "string", enum: ENDING, description: "unknown unless the input says how it ends" },
    contexts: enumArray(CONTEXTS, 5, "situations this film suits"),
    summary: { type: "string", description: "one plain sentence on the feel of the film, not the plot" },
    confidence: { type: "number", minimum: 0, maximum: 1, description: "overall confidence given how much the input says" },
  };
  return { type: "object", properties, required: Object.keys(properties), additionalProperties: false };
}
