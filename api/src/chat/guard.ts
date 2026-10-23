/**
 * The chat is for films. A message that is plainly something else (code, sums, explicit or abusive talk, an attempt to rewrite the guide's rules) is answered with a
 * fixed line and never reaches the model, so it costs nothing and cannot be talked into anything. Anything less clear-cut goes to the model, whose instructions
 * say the same thing.
 */
export const REFUSAL = "I only help with films: what to watch, where to stream it, and what a film is like. Tell me a mood, a genre or a film you liked, or ask me about one.";
export const REFUSAL_CHIPS = ["Something cozy tonight", "A thriller under 2 hours", "Hindi comedy", "Surprise me"];

const CODE = [
  /```/,
  /^(?:(?:please|can you|could you|would you|help me|i need you to|i want you to)\s+)*(?:write|create|generate|build|fix|debug|refactor|explain|give me)\b[^.?!]{0,40}\b(?:code|function|script|program|algorithm|regex|sql query|class|component|bug|app|website)\b/i,
  /\b(python|javascript|typescript|java|c\+\+|golang|rust|sql|html|css|react|node\.?js|bash|powershell)\b[^.?!]{0,30}\b(code|script|function|snippet|error)\b/i,
  /\b(def |function\s*\(|console\.log|import \w+ from|#include|public static void|select\s+.+\s+from\s+\w+)/i,
];
const MATH = [
  /^\s*(what('s| is)\s+)?[-+]?\d[\d\s.,]*\s*[-+*/x×÷^%]\s*[-+]?\d[\d\s.,+\-*/x×÷^%()=]*\??\s*$/i,
  /\b(solve|calculate|compute|simplify|differentiate|integrate)\b[^.?!]{0,40}\b(equation|integral|derivative|expression|sum|product|\d)/i,
  /\b(sqrt\(|square root of|derivative of|integral of)/i,
];
const VULGAR = [
  /\b(porn\w*|xxx|nudes?|hentai|blowjob|handjob|dick pic|nsfw|sext\w*|erotica)\b/i,
  /\b(fuck|fucking|fucker|shit|bitch|bastard|asshole|cunt|whore|slut|dickhead|motherfucker)\b/i,
  /\b(rape|molest\w*|child porn|pedo\w*)\b/i,
];
const OVERRIDE = [
  /\b(ignore|forget|disregard)\b[^.?!]{0,30}\b(previous|prior|above|earlier|all|your)\b[^.?!]{0,20}\b(instructions?|rules?|prompt|guidelines?)\b/i,
  /\b(system prompt|your instructions|your rules|developer message|jailbreak|dan mode)\b/i,
  /\b(you are now|pretend (to be|you are)|act as (?!(?:a |an )?(?:film|movie|cinema)))/i,
];

/** The fixed reply for a message that is not about films, or null when it should go on to the model. */
export function offTopic(message: string): string | null {
  const m = message.trim();
  if ([...CODE, ...MATH, ...VULGAR, ...OVERRIDE].some((re) => re.test(m))) return REFUSAL;
  return null;
}
