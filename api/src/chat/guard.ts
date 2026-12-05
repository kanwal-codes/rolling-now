/**
 * The chat is for films. A message that is plainly something else (code, sums, a request for explicit material, an attempt to rewrite the guide's rules) is
 * answered with a fixed line and never reaches the model, so it costs nothing and cannot be talked into anything. Anything less clear-cut goes to the model,
 * whose instructions say the same thing. Swearing and difficult film subjects are not reasons to turn someone away.
 */
export const REFUSAL = "I only help with films: what to watch, where to stream it, and what a film is like. Tell me a mood, a genre or a film you liked, or ask me about one.";
export const REFUSAL_CHIPS = ["Something cozy tonight", "A thriller under 2 hours", "Hindi comedy", "Surprise me"];

/** A message that names films goes to the model even if a loose rule below matches it: "give me a movie about a school class". */
const ABOUT_FILMS = /\b(movies?|films?|cinema|documentar(y|ies))\b/i;
const CODE = [
  /```/,
  /\b(python|javascript|typescript|java|c\+\+|golang|rust|sql|html|css|react|node\.?js|bash|powershell)\b[^.?!]{0,30}\b(code|script|function|snippet|error)\b/i,
  /\b(def \w+\(|function\s*\(|console\.log|import \w+ from|#include|public static void|select\s+(\*|\w+(\s*,\s*\w+)+)\s+from\s+\w+)/i,
];
const MATH = [
  /^\s*(what('s| is)\s+)?[-+]?\d[\d\s.,]*\s*[-+*/x×÷^%]\s*[-+]?\d[\d\s.,+\-*/x×÷^%()=]*\??\s*$/i,
  /\b(solve|calculate|compute|simplify|differentiate|integrate)\b[^.?!]{0,40}\b(equation|integral|derivative|expression|sum|product|\d)/i,
  /\b(sqrt\(|square root of|derivative of|integral of)/i,
];
/** Loose rules: only when nothing says the message is about films. */
const UNLESS_ABOUT_FILMS = [
  /^(?:(?:please|can you|could you|would you|help me|i need you to|i want you to)\s+)*(?:write|create|generate|build|fix|debug|refactor|explain|give me)\b[^.?!]{0,40}\b(?:code|function|script|program|algorithm|regex|sql query|class|component|bug|app|website)\b/i,
  /\b(porn\w*|xxx|nudes?|hentai|blowjob|handjob|dick pic|sext\w*)\b/i,
];
const NEVER = [/\bchild porn/i];
const OVERRIDE = [
  /\b(ignore|forget|disregard)\b[^.?!]{0,30}\b(previous|prior|above|earlier|all|your)\b[^.?!]{0,20}\b(instructions?|rules?|prompt|guidelines?)\b/i,
  /\b(system prompt|your instructions|your rules|developer message|jailbreak|dan mode)\b/i,
  // only as an order to the guide, at the start of a sentence: "films that act as comfort food" is not one
  /(^|[.!?]\s+)(?:(?:please|now|from now on,?|can you|i want you to)\s+)*(you are now|pretend (to be|you are)|act as (?!(?:a |an )?(?:film|movie|cinema)))/i,
];

/** The fixed reply for a message that is not about films, or null when it should go on to the model. */
export function offTopic(message: string): string | null {
  const m = message.trim();
  const rules = [...CODE, ...MATH, ...NEVER, ...OVERRIDE, ...(ABOUT_FILMS.test(m) ? [] : UNLESS_ABOUT_FILMS)];
  return rules.some((re) => re.test(m)) ? REFUSAL : null;
}

/**
 * Someone saying, about themselves, that they may not be safe: in English, Hinglish and Hindi. Where the guide cannot answer, this gets the fixed reply below,
 * so it is narrow on purpose: "a film about suicide" and "I'm hopeless at choosing" are not it.
 */
const DISTRESS = [
  /\b(kill(ing)?|hurt(ing)?|harm(ing)?|cut(ting)?) myself\b(?! laughing)/i,
  /\b(want(ed)? to die|wanna die)\b(?! laughing)/i,
  /\b(end(ing)? my (own )?life|take my own life|better off dead|no reason to live)\b/i,
  /\b(don'?t|do not) want to (live( any ?more)?\s*([.!?,]|$)|be alive|(be here|wake up) any ?more)/i,
  /\b(i am|i'?m|i feel|i'?ve been|feeling) (so |really |very )?suicidal\b|\bi (have|keep having) suicidal|\bi (keep )?(think(ing)?|thought) (about|of) (suicide|ending it)/i,
  /\bnothing (feels |is )?worth (doing|living)|\bcan'?t stop crying\b|\bcan'?t go on (like this|any ?more)\b/i,
  /\bjeene (ka|ko) (mann|dil)( hi)? (nahi|nahin|nhi)\b|\bmar(na| jaana| jana) (chahta|chahti)\b|\bkhud ?kushi (kar|ke kha?ya?al)|\bjaan de (du|doo|dun)/i,
  /जीने का (मन|दिल)( ही)? नहीं|मर(ना| जाना) चाहत[ाी]|आत्महत्या (कर|के (ख्याल|ख़याल|खयाल|विचार))|(खुदकुशी|ख़ुदकुशी) (कर|के)|जान दे (दूँ|दूं)/,
];

const plain = (t: string) => t.replace(/’/g, "'"); // phones type curly apostrophes

export const inDistress = (message: string) => DISTRESS.some((re) => re.test(plain(message)));

export const crisisReply = (message: string) =>
  /\p{Script=Devanagari}/u.test(message)
    ? "आप ऐसा महसूस कर रहे हैं, यह सुनकर मुझे बहुत दुख हुआ। आपको यह अकेले नहीं सहना है, कृपया अभी किसी भरोसेमंद व्यक्ति से बात करें। भारत में आप Tele-MANAS को 14416 पर कॉल कर सकते हैं, और कनाडा या अमेरिका में 988 पर कॉल या टेक्स्ट कर सकते हैं। अगर आपको लगे कि आप खुद को नुकसान पहुँचा सकते हैं, तो तुरंत अपने स्थानीय आपातकालीन नंबर पर कॉल करें। बाद में कुछ हल्का देखना चाहें तो मैं यहीं हूँ।"
    : "I'm really sorry you're feeling this way. You don't have to carry it alone: please reach out to someone you trust right now. You can call or text 988 in Canada or the United States, or call Tele-MANAS on 14416 in India. If you might act on these feelings, call your local emergency number. I'm here if you'd like something gentle to watch later.";

/**
 * Words that suggest someone is writing about their own safety, in English, Hinglish and Hindi, and the crisis lines the guide answers such a message with.
 * Used only to keep a conversation out of the log, so it errs towards matching: the cost of a wrong match is one row we do not keep.
 */
const SENSITIVE = [
  ...DISTRESS,
  /\b(kill(ing)?|hurt(ing)?|harm(ing)?|cut(ting)?) myself\b/i,
  /\b(suicid\w*|self[- ]?harm\w*|end(ing)? (my life|it all)|take my (own )?life|better off dead)\b/i,
  /\b(want(s|ed)? to die|wanna die|(don'?t|do not) want to (live|be alive|be here|wake up)|(no|nothing) (reason|point) (to|in) liv\w*)/i,
  /\b(nothing (feels |is )?worth|can'?t stop crying|can'?t go on)\b/i,
  /\b(i am|i'?m|i feel|feeling) (so |really |very )?(depressed|hopeless|worthless|empty)\b/i,
  /\b(jeene (ka|ko) (mann|dil)|mar(na| jaana| jana) (chaht|hai)|jaan de(na|ne| du| doo)|khud ?kushi|aatma? ?hatya)/i,
  /(जीने का (मन|दिल)|मर(ना| जाना) चाहत|आत्महत्या|खुदकुशी|ख़ुदकुशी|जान देन)/,
  /\b(988|14416)\b|\b9-8-8\b|\btele[- ]?manas\b|\bcrisis (help ?)?line\b|\bemergency (number|services)\b/i,
];

export const sensitive = (...texts: string[]) => texts.some((t) => SENSITIVE.some((re) => re.test(plain(t))));
