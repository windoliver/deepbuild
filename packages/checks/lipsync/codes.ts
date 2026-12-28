export const CODES = {
  'lipsync.late': {
    meaning: 'The mouth opens more than open_within frames from the onset of the word named, by the frames named, or never opens.',
    fix: 'Move the narration line or the clip\'s start so the word named starts on the frame its mouth opens, or track the clip again if its table is of another cut.',
  },
  'lipsync.open_in_silence': {
    meaning: 'In the silence named, at least rest_after long, the mouth is still open over the frames named.',
    fix: 'Trim the clip or move the lines so the face rests through the silence named, or give the words spoken there a line.',
  },
  'lipsync.no_face': {
    meaning: 'Over the frames named the track found no face, so the words named are not judged.',
    fix: 'Use a take that keeps the face in view over the frames named, or cut the lines spoken there away from the clip.',
  },
} as const;
export type Code = keyof typeof CODES;
