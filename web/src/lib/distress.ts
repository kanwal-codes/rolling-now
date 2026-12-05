/**
 * A copy of the distress words and fixed reply in api/src/chat/guard.ts, for when the api itself cannot be reached. api/test/guard.test.ts fails if they drift.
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
