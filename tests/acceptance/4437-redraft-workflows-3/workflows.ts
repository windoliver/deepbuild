import { flat } from '../1462/helpers.ts';
import {
  answered, answerWith, askAt, ASKS, chooseInCommandK, draftOf, said, selectRow, sendFromBox, sessionAt, SESSIONS, shows,
  type Workflow,
} from './helpers.ts';

const FIXTURE_ASKS = Object.values(ASKS).map((a) => askAt(a.handle));
const STEER = 'make the banner taller';

export const ANSWER_FIRST: Workflow = {
  name: 'answer the ask the window opens on',
  steps: [{ op: 'Answer', does: `press "${ASKS.taste.options[0]!.label}" on its card`, act: (r) => answerWith(r, ASKS.taste.options[0]!.id) }],
  goal: answered(ASKS.taste.handle, ASKS.taste.options[0]!.id),
};

export const ANSWER_FROM_LIST: Workflow = {
  name: 'answer another ask from the list',
  steps: [
    { op: 'Select', does: `click the row of "${ASKS.choice.question}"`, act: (r) => selectRow(r, ASKS.choice.handle), expect: shows(askAt(ASKS.choice.handle)) },
    { op: 'Answer', does: `press "${ASKS.choice.options[1]!.label}" on its card`, act: (r) => answerWith(r, ASKS.choice.options[1]!.id) },
  ],
  goal: answered(ASKS.choice.handle, ASKS.choice.options[1]!.id),
};

export const STEER_SESSION: Workflow = {
  name: 'steer a session',
  steps: [
    { op: 'Select', does: `click the row of "${SESSIONS.D.title}"`, act: (r) => selectRow(r, `session:${SESSIONS.D.id}`), expect: shows(sessionAt(SESSIONS.D.id)) },
    { op: 'Type', does: `type "${STEER}" and press Return`, act: (r) => sendFromBox(r, STEER) },
  ],
  goal: (_, typed) => typed.some((c) => c.method === 'session.note' && c.params?.session === SESSIONS.D.id && c.params?.text === STEER)
    ? [] : [`no session.note to ${SESSIONS.D.id} with "${STEER}": the Type interaction wrote ${said(typed)}`],
};

export const OPEN_PAGE: Workflow = {
  name: 'open Decided from ⌘K',
  steps: [{ op: 'Select', does: '⌘K, "Decided", Return', act: (r) => chooseInCommandK(r, 'Decided') }],
  goal: shows('page/decided'),
};

export const CHANGE_PREFERENCE: Workflow = {
  name: 'turn sounds off from ⌘,',
  from: 'project/shop',
  steps: [
    {
      op: 'Select', does: '⌘, and Return on Sounds',
      act: async (r) => { await r.press('cmd-,'); await r.press('enter'); await r.pass(500); },
      expect: (seen) => draftOf(seen.snapshot) === 'turn sounds off' ? [] : [`the box holds ${said(draftOf(seen.snapshot))}, not the drafted change "turn sounds off"`],
    },
    { op: 'Type', does: 'Return in the box', act: (r) => sendFromBox(r) },
  ],
  goal: (seen, typed) => {
    const out: string[] = [];
    if (!typed.some((c) => c.method === 'box.say' && c.params?.words === 'turn sounds off')) out.push(`no box.say of "turn sounds off": the Type interaction wrote ${said(typed)}`);
    if (!seen.address?.startsWith('ask/') || FIXTURE_ASKS.includes(seen.address)) out.push(`the window shows ${said(seen.address)}, not the drafted change's own ask`);
    else if (!flat(seen.snapshot.tree).some((n) => n.id === 'question-card')) out.push(`the drafted change's page ${seen.address} draws no question-card`);
    return out;
  },
};

export const RUN_COMMAND: Workflow = {
  name: 'run the plug-in command Refresh board',
  from: 'project/shop',
  steps: [
    {
      op: 'Select', does: '⌘K, "Refresh board", Return', act: (r) => chooseInCommandK(r, 'Refresh board'),
      expect: (seen) => {
        const draft = draftOf(seen.snapshot);
        return typeof draft === 'string' && /refresh board/i.test(draft) ? [] : [`the box holds ${said(draft)}, not a draft naming "Refresh board"`];
      },
    },
    { op: 'Type', does: 'Return in the box', act: (r) => sendFromBox(r) },
  ],
  goal: (_, typed) => typed.some((c) => c.method === 'command.run' && c.params?.action === 'ext.board.refresh')
    ? [] : [`the Type interaction ran no command.run of ext.board.refresh: it wrote ${said(typed)}`],
};

export const OPEN_PLUGIN_PAGE: Workflow = {
  name: 'open the plug-in page Board: alpha from ⌘K',
  from: 'project/shop',
  steps: [{ op: 'Select', does: '⌘K, "Board: alpha", Return', act: (r) => chooseInCommandK(r, 'Board: alpha') }],
  goal: shows('page/Board/alpha'),
};
