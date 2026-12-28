export default {
  caps: { holdStop: true, wakeIdle: true, steer: false, followUp: false, answerPermission: false, nativeTools: true, mcp: true, rewrite: true, editInput: true, errorTurnHook: true, startTurn: false },
  unsupported: { terminal: ['startTurn', 'steer', 'followUp', 'interrupt', 'respond', 'history'] },
  doctor: () => [],
  permissionReply: (answer) => ({
    hookSpecificOutput: { hookEventName: 'PermissionRequest', decision: answer.decision === 'allow' ? { behavior: 'allow' } : { behavior: 'deny', message: answer.words ?? 'quorvelline denied this' } },
    answeredBy: 'quorvelline',
    decision: answer.decision,
  }),
};
