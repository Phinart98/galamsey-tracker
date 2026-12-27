// Which galamsey stories are worth showing: reports of harm on the ground (deaths, pits, dirty water, lost farms and
// forest, raids), not the politics around it. Judged on the headline alone. Plain JavaScript with no imports, like
// pictures.mjs, so scripts can use it as well as the pages.

const word = (list) => new RegExp(`\\b(?:${list.join('|')})\\b`, 'i');

// People hurt or killed: always shown, unless it is only someone's opinion or an event
const GRAVE = word([
  'dead', 'deaths?', 'die[sd]?', 'kill(?:s|ed)?', 'body of', 'drown(?:s|ed)?', 'trapped', 'buried alive', 'pits? collapses?', 'collapsed pits?', 'shot dead',
]);
const COMMENT = word(['urg(?:e|es|ed)', 'warns?', 'vows?', 'pledges?', 'writes', 'opinion', 'editorial', 'tour', 'honou?rs?', 'donat(?:e|es|ed)', 'politic(?:s|al|ians?)', 'N[PD]C', 'NPP']);

const HARM = word([
  'deadly', 'dying', 'killing', 'bodies', 'drowning', 'victims?', 'injur(?:e|es|ed|ies|y)',
  'collaps(?:e|es|ed|ing)', 'cave[sd]? in', 'buried', 'explosion', 'pits?',
  'pollut(?:e|es|ed|ing|ion)', 'contaminat(?:e|es|ed|ing|ion)', 'poison(?:s|ed|ing)?', 'mercury', 'muddy', 'turbid(?:ity)?', 'water (?:treatment )?plants?', 'treatment plants?',
  'destr(?:oy|oys|oyed|oying|uction)', '(?:lose|loses|lost) (?:\\w+ )?(?:farms?|farmlands?|crops?|homes?)', 'devastat(?:e|es|ed|ing|ion)', 'ravag(?:e|es|ed|ing)', 'damag(?:es|ed|ing)', 'wip(?:e|es|ed) out', 'invad(?:e|es|ed)', 'encroach(?:es|ed|ing)?',
  'threaten(?:s|ed|ing)?(?! to\\b)', 'costing', 'shoot(?:s|ing)?', 'shot', 'gunpoint', 'attack(?:s|ed|ing)?', 'clash(?:es|ed)?',
  'raid(?:s|ed)?', 'seiz(?:e|es|ed|ing)', 'arrested', 'arrests? (?:\\d+|two|three|four|five|six|seven|eight|nine|ten|dozens|foreign|suspected|illegal)',
]);

// Talk about galamsey: speeches, promises, party politics, court cases, prizes, opinion pages
const TALK = word([
  'honou?rs?', 'honou?red', 'award(?:s|ed)?', 'crowned', 'promoted', 'commends?', 'praises?', 'vows?', 'pledges?', 'promises?', 'donat(?:e|es|ed)', 'gives', 'launch(?:es|ed)?', 'inaugurates?',
  'urg(?:e|es|ed)', 'calls? (?:for|on|to)', 'called on', 'appeals?', 'demands?', 'wants?', 'asks?', 'questions?', 'quizzes', 'slams?', 'blames?', 'accus(?:e|es|ed)', 'rejects?', 'denies', 'defends?', 'welcomes?', 'declares?',
  'writes', 'opinion', 'editorial', 'tour', 'smear', 'claims? against', 'free of', 'clear of', 'no longer',
  'N[PD]C', 'NPP', 'part(?:y|ies)', 'politic(?:s|al|ians?)', 'parliament', 'MPs?', 'vot(?:e|es|ers|ing)', 'campaigns?', 'mahama', 'cabinet', 'budget', 'strategy',
  'convict(?:ed|ion)', 'court', 'sue[sd]?', 'probe', 'sack(?:s|ed|ing)?', 'dismiss(?:es|ed|al)?', 'allegations?',
]);

export const isBadNews = (headline) => (GRAVE.test(headline) && !COMMENT.test(headline)) || (HARM.test(headline) && !TALK.test(headline));
