export const ANSWERS = "'ask.answered', 'ask.defaulted'";
export const CLOSES = `${ANSWERS}, 'ask.cancelled', 'ask.moot', 'ask.superseded', 'ask.unanswerable', 'decision.applied'`;
export const lastClose = (what: string, kinds: string): string => `(SELECT CASE y.kind WHEN 'default.undone' THEN NULL ELSE ${what} END FROM events y WHERE y.subject = 'ask:' || c.id AND y.kind IN (${kinds}, 'default.undone') ORDER BY y.log_pos DESC LIMIT 1)`;
