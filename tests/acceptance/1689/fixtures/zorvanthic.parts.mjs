export default {
  caps: { holdStop: true, wakeIdle: true, steer: false, followUp: false, answerPermission: true, nativeTools: true, mcp: true, rewrite: true, editInput: true, errorTurnHook: true, startTurn: false },
  unsupported: { terminal: ['startTurn', 'steer', 'followUp', 'interrupt', 'respond', 'history'] },
  doctor: () => [],
  permissionReply: (answer) => ({
    hookSpecificOutput: { hookEventName: 'PermissionRequest', decision: answer.decision === 'allow' ? { behavior: 'allow' } : { behavior: 'deny', message: answer.words ?? 'zorvanthic denied this' } },
    answeredBy: 'zorvanthic',
    decision: answer.decision,
  }),
};
