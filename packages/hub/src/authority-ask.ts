export const authorityAsk = (question: string, [yes, yesLabel]: [string, string], [no, noLabel]: [string, string], deadline: number, key: string, ref = key) => ({
  kind: 'authority', may_answer: 'trusted_path', question, options: [{ id: yes, label: yesLabel, decision: 'allow' }, { id: no, label: noLabel, decision: 'deny' }],
  recommended: null, deadline, fallback: 'you', default: no, provisional: false, owner: 'you', key, pinned_to: { kind: 'evidence', ref },
});
