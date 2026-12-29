// Generated from packages/contracts/schemas by generateTypeScript. Do not edit.

/** acceptance.state@1 */
export interface AcceptanceState {
  v: 1;
  id: string;
  kind: "acceptance.state";
  subject?: string;
  writer: "core";
  actor: string;
  scope: string;
  ts: number;
  seq?: bigint;
  log_pos?: number;
  data: {
    issue: string;
    entry: unknown;
  };
  evidence?: Array<string>;
}

/** access@1 */
export interface Access {
  words: Array<string>;
}

/** action.entered@1 */
export interface ActionEntered {
  v: 1;
  id: string;
  kind: "action.entered";
  subject?: string;
  writer: "core";
  actor: string;
  scope: string;
  ts: number;
  seq?: bigint;
  log_pos?: number;
  data: {
    call: string;
    plugin: string;
    action: string;
    request: string;
    input: unknown;
  };
  evidence?: Array<string>;
}

/** action.reported@1 */
export interface ActionReported {
  v: 1;
  id: string;
  kind: "action.reported";
  subject?: string;
  writer: "core";
  actor: string;
  scope: string;
  ts: number;
  seq?: bigint;
  log_pos?: number;
  data: {
    call: string;
    changed: Array<string>;
    verified: "true" | "false" | "unverified";
    checked: string | null;
    error: string | null;
  };
  evidence?: Array<string>;
}

/** adapter.caps@1 */
export interface AdapterCaps {
  holdStop: boolean;
  wakeIdle: boolean;
  steer: boolean;
  followUp: boolean;
  answerPermission: boolean;
  nativeTools: boolean;
  mcp: boolean;
  rewrite: boolean;
  editInput: boolean;
  errorTurnHook: boolean;
  startTurn: boolean;
}

/** adapter.caps@2 */
export interface AdapterCapsV2 {
  holdStop: boolean;
  wakeIdle: boolean;
  steer: boolean;
  followUp: boolean;
  answerPermission: boolean;
  nativeTools: boolean;
  mcp: boolean;
  rewrite: boolean;
  editInput: boolean;
  errorTurnHook: boolean;
  startTurn: boolean;
  versionFromProcess: boolean;
  replyUnseen: boolean;
}

/** adapter.caps@3 */
export interface AdapterCapsV3 {
  holdStop: boolean;
  wakeIdle: boolean;
  steer: boolean;
  followUp: boolean;
  answerPermission: boolean;
  nativeTools: boolean;
  mcp: boolean;
  rewrite: boolean;
  editInput: boolean;
  errorTurnHook: boolean;
  startTurn: boolean;
  versionFromProcess: boolean;
  replyUnseen: boolean;
  promptUnheld: boolean;
  stopNotifies: boolean;
}

/** adapter.event@1 */
export interface AdapterEvent {
  agent: string;
  kind: string;
  data: unknown;
  rule: string;
}

export type AdapterFactsText = string;

export type AdapterFactsMatch = { [key: string]: unknown };

export type AdapterFactsTexts = Array<AdapterFactsText>;

export type AdapterFactsVersion = string;

export type AdapterFactsReach = "model" | "user" | "debug" | "none";

export type AdapterFactsTextMap = { [key: string]: AdapterFactsText };

export type AdapterFactsDataTemplate = { [key: string]: AdapterFactsText };

export type AdapterFactsFieldTypes = { [key: string]: string };

export type AdapterFactsPayload = {
  required: AdapterFactsFieldTypes;
  optional: AdapterFactsFieldTypes;
  tools?: { [key: string]: AdapterFactsFieldTypes };
};

export type AdapterFactsToolKind = "shell" | "read" | "edit" | "write" | "search" | "fetch" | "mcp" | "unknown";

export type AdapterFactsStopCause = "sign_in_required" | "token_refresh_failed" | "plan_window_spent" | "rate_limited" | "refusal" | "max_turns" | "context_overflow" | "tool_schema_rejected" | "agent_crashed" | "timed_out" | "unknown";

export type AdapterFactsCauseMap = { [key: string]: AdapterFactsStopCause };

export type AdapterFactsOriginRule = {
  prompt?: AdapterFactsText;
  match?: { [key: string]: unknown };
  from: AdapterFactsText;
};

export type AdapterFactsHookRule = {
  kind: string;
  data?: AdapterFactsDataTemplate;
  origin?: {
    join?: {
      payload: AdapterFactsText;
      transcript: AdapterFactsText;
    };
    rules: Array<AdapterFactsOriginRule>;
    otherwise: AdapterFactsText;
  };
  call?: "kind" | "detail";
  stop?: boolean;
  cause?: {
    field: AdapterFactsText;
    values: AdapterFactsCauseMap;
    otherwise: AdapterFactsStopCause;
  };
  state?: {
    field: AdapterFactsText;
    values: { [key: string]: "working" | "waiting" | "finished" };
  };
};

export type AdapterFactsOperation = {
  readBy: AdapterFactsText;
  conformance: AdapterFactsText;
};

export type AdapterFactsMarkerMap = { [key: string]: AdapterFactsText };

/** adapter.facts@1 */
export interface AdapterFacts {
  schema: "adapter.facts@1";
  versions: Array<AdapterFactsVersion>;
  agent: string;
  hookTimeouts: {
    readBy: AdapterFactsText;
    conformance: AdapterFactsText;
    defaultMs?: number | null;
    perHook?: { [key: string]: number };
  };
  continuation: {
    readBy: AdapterFactsText;
    conformance: AdapterFactsText;
    cap?: number;
    field?: AdapterFactsText;
  };
  launch: {
    readBy: AdapterFactsText;
    conformance: AdapterFactsText;
    session?: {
      readBy?: AdapterFactsText;
      args: AdapterFactsTexts;
    };
    readOnlyJob?: {
      readBy?: AdapterFactsText;
      args: AdapterFactsTexts;
      prompt: AdapterFactsText;
    };
  };
  modelFamily: {
    readBy: AdapterFactsText;
    conformance: AdapterFactsText;
    families: AdapterFactsTextMap;
  };
  billing: {
    readBy: AdapterFactsText;
    conformance: AdapterFactsText;
    apiKeyVariables: AdapterFactsTexts;
  };
  usage: {
    readBy: AdapterFactsText;
    conformance: AdapterFactsText;
    cost: "reported" | "estimated" | "unpriced";
    costFrom: AdapterFactsText;
    tokens: AdapterFactsText;
  };
  questionTools: {
    readBy: AdapterFactsText;
    conformance: AdapterFactsText;
    tools: AdapterFactsTexts;
  };
  transcripts: {
    readBy: AdapterFactsText;
    conformance: AdapterFactsText;
    home: Array<AdapterFactsText>;
    path: AdapterFactsText;
    archived?: AdapterFactsText;
  };
  appLinks: {
    readBy: AdapterFactsText;
    conformance: AdapterFactsText;
    open: AdapterFactsText;
  };
  errorTexts: {
    readBy: AdapterFactsText;
    conformance: AdapterFactsText;
    causes: AdapterFactsCauseMap;
  };
  events: {
    readBy: AdapterFactsText;
    conformance: AdapterFactsText;
    versions: { [key: string]: { [key: string]: AdapterFactsPayload } };
  };
  mapping: {
    readBy: AdapterFactsText;
    conformance: AdapterFactsText;
    common: AdapterFactsDataTemplate;
    SessionStart?: AdapterFactsHookRule;
    UserPromptSubmit?: AdapterFactsHookRule;
    PreToolUse?: AdapterFactsHookRule;
    PermissionRequest?: AdapterFactsHookRule;
    PostToolUse?: AdapterFactsHookRule;
    PostToolUseFailure?: AdapterFactsHookRule;
    Stop?: AdapterFactsHookRule;
    StopFailure?: AdapterFactsHookRule;
    SessionEnd?: AdapterFactsHookRule;
    SubagentStart?: AdapterFactsHookRule;
    SubagentStop?: AdapterFactsHookRule;
    TaskCreated?: AdapterFactsHookRule;
    TaskCompleted?: AdapterFactsHookRule;
    Notification?: AdapterFactsHookRule;
    Elicitation?: AdapterFactsHookRule;
    ElicitationResult?: AdapterFactsHookRule;
    TeammateIdle?: AdapterFactsHookRule;
    WorktreeCreate?: AdapterFactsHookRule;
    WorktreeRemove?: AdapterFactsHookRule;
    PreCompact?: AdapterFactsHookRule;
    PostCompact?: AdapterFactsHookRule;
    Interrupt?: AdapterFactsHookRule;
    sessionStart?: AdapterFactsHookRule;
    sessionEnd?: AdapterFactsHookRule;
    preToolUse?: AdapterFactsHookRule;
    postToolUse?: AdapterFactsHookRule;
    stop?: AdapterFactsHookRule;
  };
  toolKinds: {
    readBy: AdapterFactsText;
    conformance: AdapterFactsText;
    tools: { [key: string]: AdapterFactsToolKind };
    prefixes?: { [key: string]: AdapterFactsToolKind };
    otherwise: AdapterFactsToolKind;
  };
  toolDetail?: {
    readBy: AdapterFactsText;
    conformance: AdapterFactsText;
    command?: AdapterFactsTextMap;
    paths?: AdapterFactsTextMap;
    mcp?: {
      tool: AdapterFactsText;
    };
  };
  patch?: {
    readBy: AdapterFactsText;
    conformance: AdapterFactsText;
    tools: AdapterFactsTexts;
    command: AdapterFactsText;
    shell: AdapterFactsText;
  };
  turnWithoutPrompt?: {
    readBy: AdapterFactsText;
    conformance: AdapterFactsText;
    payloadField: AdapterFactsText;
    startedBy: AdapterFactsTexts;
    turnEntry: AdapterFactsText;
    turnField: AdapterFactsText;
    messageRole: {
      path: AdapterFactsText;
      value: AdapterFactsText;
    };
    messageText: AdapterFactsText;
    values: AdapterFactsMarkerMap;
    otherwise: AdapterFactsText;
  };
  signIn?: {
    readBy: AdapterFactsText;
    conformance: AdapterFactsText;
    args: AdapterFactsTexts;
    signedIn: AdapterFactsText;
  };
  stop?: {
    readBy: AdapterFactsText;
    conformance: AdapterFactsText;
    turn: {
      payload: AdapterFactsText;
      transcript: AdapterFactsText;
      elsewhere?: AdapterFactsText;
    };
    cause: {
      readBy?: AdapterFactsText;
      payload?: {
        field: AdapterFactsText;
        values: AdapterFactsCauseMap;
      };
      errors?: {
        match: AdapterFactsMatch;
        field: AdapterFactsText;
        values: AdapterFactsCauseMap;
      };
      rateLimits?: {
        match: AdapterFactsMatch;
        reached: AdapterFactsText;
        windows: AdapterFactsTexts;
        used: AdapterFactsText;
        resetsAt: AdapterFactsText;
        toMs: number;
        spent: AdapterFactsStopCause;
        withoutReset: AdapterFactsStopCause;
      };
      otherwise: AdapterFactsStopCause;
    };
    usage: {
      readBy?: AdapterFactsText;
      covers: "turn" | "session";
      records: {
        match: AdapterFactsMatch;
        has: AdapterFactsText;
        skip?: AdapterFactsMatch;
        once?: AdapterFactsText;
      };
      take: "sum" | "last";
      counts: {
        input: AdapterFactsTexts;
        cached: AdapterFactsTexts;
        output: AdapterFactsTexts;
      };
      exact: boolean;
      model: {
        record?: AdapterFactsText;
        payload?: AdapterFactsText;
      };
      contextFill?: {
        used: AdapterFactsTexts;
        window: AdapterFactsText;
      };
    };
  };
  readUsage?: AdapterFactsOperation;
  taskList?: {
    readBy: AdapterFactsText;
    conformance: AdapterFactsText;
    tool: AdapterFactsText;
    items: AdapterFactsText;
    text: AdapterFactsText;
    status: AdapterFactsText;
    open: AdapterFactsTexts;
  };
  tokenizer?: {
    readBy: AdapterFactsText;
    conformance: AdapterFactsText;
    name: AdapterFactsText;
    package: AdapterFactsText;
    version: AdapterFactsVersion;
  };
  mods?: {
    readBy: AdapterFactsText;
    conformance: AdapterFactsText;
    since: {
      terminal: AdapterFactsVersion;
      desktop: AdapterFactsVersion;
    };
    validate: {
      args: AdapterFactsTexts;
      hooks: AdapterFactsText;
      calls: AdapterFactsText;
    };
    overrides: {
      event: AdapterFactsText;
      past: AdapterFactsText;
    };
    promptCalls: AdapterFactsTexts;
    holdsWhen: Array<{
      case: "managed" | "login" | "plan" | "interactive";
      text: AdapterFactsText;
      subscriptionTypes?: AdapterFactsTexts;
      mode?: AdapterFactsText;
      since?: AdapterFactsVersion;
      tools?: AdapterFactsTexts;
    }>;
  };
  contextOutput?: {
    readBy: AdapterFactsText;
    conformance: AdapterFactsText;
    capChars: number;
    previewChars: number;
    versions: Array<AdapterFactsVersion>;
    source: AdapterFactsText;
    events: { [key: string]: {
      additionalContext: AdapterFactsReach;
      systemMessage: AdapterFactsReach;
      stdout: AdapterFactsReach;
      stderr: AdapterFactsReach;
      stderrOnBlock: AdapterFactsReach;
    } };
  };
  classifyStop?: AdapterFactsOperation;
  skills?: AdapterFactsOperation;
  entries?: {
    readBy?: string;
    name: string;
    home?: string;
    mcp?: {
      file: string;
      format: "json" | "toml";
      key: string;
      perProject?: string;
      transports: {
        stdio?: {
          type?: string;
          fields: Array<string>;
          names?: { [key: string]: string };
          commandArray?: boolean;
        };
        http?: {
          type?: string;
          fields: Array<string>;
          names?: { [key: string]: string };
          commandArray?: boolean;
        };
      };
      refused: Array<{
        transport: "stdio" | "http";
        field: string;
        reason?: string;
      }>;
      list?: Array<string>;
    };
    skills?: {
      write: string;
      readFrom: Array<string>;
    };
  };
  daemon?: {
    readBy?: string;
    restart: Array<string>;
    picksUp: { [key: string]: {
      "hooks.json": boolean;
      mcp_servers: boolean;
      readBy?: string;
    } };
  };
}

export type AdapterFactsV10Text = string;

export type AdapterFactsV10Match = { [key: string]: unknown };

export type AdapterFactsV10Texts = Array<AdapterFactsV10Text>;

export type AdapterFactsV10Version = string;

export type AdapterFactsV10TextMap = { [key: string]: AdapterFactsV10Text };

export type AdapterFactsV10DataTemplate = { [key: string]: AdapterFactsV10Text };

export type AdapterFactsV10FieldTypes = { [key: string]: string };

export type AdapterFactsV10Payload = {
  required: AdapterFactsV10FieldTypes;
  optional: AdapterFactsV10FieldTypes;
  tools?: { [key: string]: AdapterFactsV10FieldTypes };
};

export type AdapterFactsV10ToolKind = "shell" | "read" | "edit" | "write" | "search" | "fetch" | "mcp" | "unknown";

export type AdapterFactsV10StopCause = "sign_in_required" | "token_refresh_failed" | "plan_window_spent" | "rate_limited" | "refusal" | "max_turns" | "context_overflow" | "tool_schema_rejected" | "agent_crashed" | "timed_out" | "unknown";

export type AdapterFactsV10CauseMap = { [key: string]: AdapterFactsV10StopCause };

export type AdapterFactsV10OriginRule = {
  prompt?: AdapterFactsV10Text;
  match?: { [key: string]: unknown };
  from: AdapterFactsV10Text;
};

export type AdapterFactsV10HookRule = {
  kind: string;
  data?: AdapterFactsV10DataTemplate;
  origin?: {
    join?: {
      payload: AdapterFactsV10Text;
      transcript: AdapterFactsV10Text;
    };
    rules: Array<AdapterFactsV10OriginRule>;
    otherwise: AdapterFactsV10Text;
  };
  call?: "kind" | "detail";
  stop?: boolean;
  cause?: {
    field: AdapterFactsV10Text;
    values: AdapterFactsV10CauseMap;
    otherwise: AdapterFactsV10StopCause;
  };
  by?: {
    field: AdapterFactsV10Text;
    values: { [key: string]: AdapterFactsV10ValueRule };
  };
};

export type AdapterFactsV10ValueRule = {
  kind: string;
  data?: AdapterFactsV10DataTemplate;
  origin?: {
    join?: {
      payload: AdapterFactsV10Text;
      transcript: AdapterFactsV10Text;
    };
    rules: Array<AdapterFactsV10OriginRule>;
    otherwise: AdapterFactsV10Text;
  };
  call?: "kind" | "detail";
  stop?: boolean;
  cause?: {
    field: AdapterFactsV10Text;
    values: AdapterFactsV10CauseMap;
    otherwise: AdapterFactsV10StopCause;
  };
};

export type AdapterFactsV10Operation = {
  readBy: AdapterFactsV10Text;
  conformance: AdapterFactsV10Text;
};

export type AdapterFactsV10MarkerMap = { [key: string]: AdapterFactsV10Text };

/** adapter.facts@10 */
export interface AdapterFactsV10 {
  schema: "adapter.facts@10";
  versions: Array<AdapterFactsV10Version>;
  agent: string;
  hookTimeouts: {
    readBy: AdapterFactsV10Text;
    conformance: AdapterFactsV10Text;
    defaultMs?: number | null;
    perHook?: { [key: string]: number };
  };
  continuation: {
    readBy: AdapterFactsV10Text;
    conformance: AdapterFactsV10Text;
    cap?: number;
    field?: AdapterFactsV10Text;
    hook?: AdapterFactsV10Text;
  };
  launch: {
    readBy: AdapterFactsV10Text;
    conformance: AdapterFactsV10Text;
    session?: {
      readBy?: AdapterFactsV10Text;
      args: AdapterFactsV10Texts;
    };
    readOnlyJob?: {
      readBy?: AdapterFactsV10Text;
      args: AdapterFactsV10Texts;
      prompt: AdapterFactsV10Text;
    };
  };
  modelFamily: {
    readBy: AdapterFactsV10Text;
    conformance: AdapterFactsV10Text;
    families: AdapterFactsV10TextMap;
  };
  billing: {
    readBy: AdapterFactsV10Text;
    conformance: AdapterFactsV10Text;
    apiKeyVariables: AdapterFactsV10Texts;
  };
  usage: {
    readBy: AdapterFactsV10Text;
    conformance: AdapterFactsV10Text;
    cost: "reported" | "estimated" | "unpriced";
    costFrom: AdapterFactsV10Text;
    tokens: AdapterFactsV10Text;
  };
  questionTools: {
    readBy: AdapterFactsV10Text;
    conformance: AdapterFactsV10Text;
    tools: AdapterFactsV10Texts;
  };
  transcripts: {
    readBy: AdapterFactsV10Text;
    conformance: AdapterFactsV10Text;
    home: Array<AdapterFactsV10Text>;
    path: AdapterFactsV10Text;
  };
  appLinks: {
    readBy: AdapterFactsV10Text;
    conformance: AdapterFactsV10Text;
    open: AdapterFactsV10Text;
  };
  errorTexts: {
    readBy: AdapterFactsV10Text;
    conformance: AdapterFactsV10Text;
    causes: AdapterFactsV10CauseMap;
  };
  events: {
    readBy: AdapterFactsV10Text;
    conformance: AdapterFactsV10Text;
    versions: { [key: string]: { [key: string]: AdapterFactsV10Payload } };
  };
  mapping: {
    readBy: AdapterFactsV10Text;
    conformance: AdapterFactsV10Text;
    common: AdapterFactsV10DataTemplate;
    SessionStart?: AdapterFactsV10HookRule;
    UserPromptSubmit?: AdapterFactsV10HookRule;
    PreToolUse?: AdapterFactsV10HookRule;
    PermissionRequest?: AdapterFactsV10HookRule;
    PostToolUse?: AdapterFactsV10HookRule;
    PostToolUseFailure?: AdapterFactsV10HookRule;
    Stop?: AdapterFactsV10HookRule;
    StopFailure?: AdapterFactsV10HookRule;
    SessionEnd?: AdapterFactsV10HookRule;
    SubagentStart?: AdapterFactsV10HookRule;
    SubagentStop?: AdapterFactsV10HookRule;
    TaskCreated?: AdapterFactsV10HookRule;
    TaskCompleted?: AdapterFactsV10HookRule;
    TeammateIdle?: AdapterFactsV10HookRule;
    WorktreeCreate?: AdapterFactsV10HookRule;
    WorktreeRemove?: AdapterFactsV10HookRule;
    PreCompact?: AdapterFactsV10HookRule;
    PostCompact?: AdapterFactsV10HookRule;
    Interrupt?: AdapterFactsV10HookRule;
    sessionStart?: AdapterFactsV10HookRule;
    sessionEnd?: AdapterFactsV10HookRule;
    preToolUse?: AdapterFactsV10HookRule;
    postToolUse?: AdapterFactsV10HookRule;
    stop?: AdapterFactsV10HookRule;
    session_start?: AdapterFactsV10HookRule;
    session_shutdown?: AdapterFactsV10HookRule;
    input?: AdapterFactsV10HookRule;
    tool_call?: AdapterFactsV10HookRule;
    tool_result?: AdapterFactsV10HookRule;
    agent_start?: AdapterFactsV10HookRule;
    agent_end?: AdapterFactsV10HookRule;
    agent_before_settle?: AdapterFactsV10HookRule;
    agent_settled?: AdapterFactsV10HookRule;
    "agent.turn.before"?: AdapterFactsV10HookRule;
    "agent.turn.after"?: AdapterFactsV10HookRule;
    "agent.permission.before"?: AdapterFactsV10HookRule;
    "agent.permission.after"?: AdapterFactsV10HookRule;
  };
  toolKinds: {
    readBy: AdapterFactsV10Text;
    conformance: AdapterFactsV10Text;
    tools: { [key: string]: AdapterFactsV10ToolKind };
    prefixes?: { [key: string]: AdapterFactsV10ToolKind };
    otherwise: AdapterFactsV10ToolKind;
  };
  toolDetail?: {
    readBy: AdapterFactsV10Text;
    conformance: AdapterFactsV10Text;
    command?: AdapterFactsV10TextMap;
    paths?: AdapterFactsV10TextMap;
    mcp?: {
      tool: AdapterFactsV10Text;
    };
  };
  patch?: {
    readBy: AdapterFactsV10Text;
    conformance: AdapterFactsV10Text;
    tools: AdapterFactsV10Texts;
    command: AdapterFactsV10Text;
    shell: AdapterFactsV10Text;
  };
  turnWithoutPrompt?: {
    readBy: AdapterFactsV10Text;
    conformance: AdapterFactsV10Text;
    payloadField: AdapterFactsV10Text;
    startedBy: AdapterFactsV10Texts;
    turnEntry: AdapterFactsV10Text;
    turnField: AdapterFactsV10Text;
    messageRole: {
      path: AdapterFactsV10Text;
      value: AdapterFactsV10Text;
    };
    messageText: AdapterFactsV10Text;
    values: AdapterFactsV10MarkerMap;
    otherwise: AdapterFactsV10Text;
  };
  signIn?: {
    readBy: AdapterFactsV10Text;
    conformance: AdapterFactsV10Text;
    args: AdapterFactsV10Texts;
    signedIn: AdapterFactsV10Text;
  };
  stop?: {
    readBy: AdapterFactsV10Text;
    conformance: AdapterFactsV10Text;
    turn: {
      payload: AdapterFactsV10Text;
      transcript: AdapterFactsV10Text;
      elsewhere?: AdapterFactsV10Text;
    };
    cause: {
      readBy?: AdapterFactsV10Text;
      payload?: {
        field: AdapterFactsV10Text;
        values: AdapterFactsV10CauseMap;
      };
      errors?: {
        match: AdapterFactsV10Match;
        field: AdapterFactsV10Text;
        values: AdapterFactsV10CauseMap;
      };
      rateLimits?: {
        match: AdapterFactsV10Match;
        reached: AdapterFactsV10Text;
        windows: AdapterFactsV10Texts;
        used: AdapterFactsV10Text;
        resetsAt: AdapterFactsV10Text;
        toMs: number;
        spent: AdapterFactsV10StopCause;
        withoutReset: AdapterFactsV10StopCause;
      };
      otherwise: AdapterFactsV10StopCause;
    };
    usage: {
      readBy?: AdapterFactsV10Text;
      covers: "turn" | "session";
      records: {
        match: AdapterFactsV10Match;
        has: AdapterFactsV10Text;
        skip?: AdapterFactsV10Match;
        once?: AdapterFactsV10Text;
      };
      take: "sum" | "last";
      counts: {
        input: AdapterFactsV10Texts;
        cached: AdapterFactsV10Texts;
        output: AdapterFactsV10Texts;
      };
      exact: boolean;
      model: {
        record?: AdapterFactsV10Text;
        payload?: AdapterFactsV10Text;
      };
      contextFill?: {
        used: AdapterFactsV10Texts;
        window: AdapterFactsV10Text;
      };
    };
  };
  readUsage?: AdapterFactsV10Operation;
  classifyStop?: AdapterFactsV10Operation;
  skills?: AdapterFactsV10Operation;
  install?: {
    readBy: AdapterFactsV10Text;
    conformance: AdapterFactsV10Text;
    source: AdapterFactsV10Text;
  };
  providers?: { [key: string]: {
    readBy: AdapterFactsV10Text;
    conformance: AdapterFactsV10Text;
    hooks: "own" | "plugin";
    bridge?: string;
    permissions?: AdapterFactsV10Text;
    modelCheck?: AdapterFactsV10Text;
    timeouts?: { [key: string]: number };
  } };
}

export type AdapterFactsV11Text = string;

export type AdapterFactsV11Match = { [key: string]: unknown };

export type AdapterFactsV11Texts = Array<AdapterFactsV11Text>;

export type AdapterFactsV11Version = string;

export type AdapterFactsV11TextMap = { [key: string]: AdapterFactsV11Text };

export type AdapterFactsV11DataTemplate = { [key: string]: AdapterFactsV11Text };

export type AdapterFactsV11FieldTypes = { [key: string]: string };

export type AdapterFactsV11Payload = {
  required: AdapterFactsV11FieldTypes;
  optional: AdapterFactsV11FieldTypes;
  tools?: { [key: string]: AdapterFactsV11FieldTypes };
};

export type AdapterFactsV11ToolKind = "shell" | "read" | "edit" | "write" | "search" | "fetch" | "mcp" | "unknown";

export type AdapterFactsV11StopCause = "sign_in_required" | "token_refresh_failed" | "plan_window_spent" | "rate_limited" | "refusal" | "max_turns" | "context_overflow" | "tool_schema_rejected" | "agent_crashed" | "timed_out" | "unknown";

export type AdapterFactsV11CauseMap = { [key: string]: AdapterFactsV11StopCause };

export type AdapterFactsV11OriginRule = {
  prompt?: AdapterFactsV11Text;
  match?: { [key: string]: unknown };
  from: AdapterFactsV11Text;
};

export type AdapterFactsV11HookRule = {
  kind: string;
  data?: AdapterFactsV11DataTemplate;
  origin?: {
    join?: {
      payload: AdapterFactsV11Text;
      transcript: AdapterFactsV11Text;
    };
    rules: Array<AdapterFactsV11OriginRule>;
    otherwise: AdapterFactsV11Text;
  };
  call?: "kind" | "detail";
  stop?: boolean;
  cause?: {
    field: AdapterFactsV11Text;
    values: AdapterFactsV11CauseMap;
    otherwise: AdapterFactsV11StopCause;
  };
  by?: {
    field: AdapterFactsV11Text;
    values: { [key: string]: AdapterFactsV11ValueRule };
  };
};

export type AdapterFactsV11ValueRule = {
  kind: string;
  data?: AdapterFactsV11DataTemplate;
  origin?: {
    join?: {
      payload: AdapterFactsV11Text;
      transcript: AdapterFactsV11Text;
    };
    rules: Array<AdapterFactsV11OriginRule>;
    otherwise: AdapterFactsV11Text;
  };
  call?: "kind" | "detail";
  stop?: boolean;
  cause?: {
    field: AdapterFactsV11Text;
    values: AdapterFactsV11CauseMap;
    otherwise: AdapterFactsV11StopCause;
  };
};

export type AdapterFactsV11Operation = {
  readBy: AdapterFactsV11Text;
  conformance: AdapterFactsV11Text;
};

export type AdapterFactsV11MarkerMap = { [key: string]: AdapterFactsV11Text };

/** adapter.facts@11 */
export interface AdapterFactsV11 {
  schema: "adapter.facts@11";
  versions: Array<AdapterFactsV11Version>;
  agent: string;
  hookTimeouts: {
    readBy: AdapterFactsV11Text;
    conformance: AdapterFactsV11Text;
    defaultMs?: number | null;
    perHook?: { [key: string]: number };
  };
  continuation: {
    readBy: AdapterFactsV11Text;
    conformance: AdapterFactsV11Text;
    cap?: number;
    field?: AdapterFactsV11Text;
    hook?: AdapterFactsV11Text;
  };
  launch: {
    readBy: AdapterFactsV11Text;
    conformance: AdapterFactsV11Text;
    session?: {
      readBy?: AdapterFactsV11Text;
      args: AdapterFactsV11Texts;
    };
    readOnlyJob?: {
      readBy?: AdapterFactsV11Text;
      args: AdapterFactsV11Texts;
      prompt: AdapterFactsV11Text;
    };
  };
  modelFamily: {
    readBy: AdapterFactsV11Text;
    conformance: AdapterFactsV11Text;
    families: AdapterFactsV11TextMap;
  };
  billing: {
    readBy: AdapterFactsV11Text;
    conformance: AdapterFactsV11Text;
    apiKeyVariables: AdapterFactsV11Texts;
  };
  usage: {
    readBy: AdapterFactsV11Text;
    conformance: AdapterFactsV11Text;
    cost: "reported" | "estimated" | "unpriced";
    costFrom: AdapterFactsV11Text;
    tokens: AdapterFactsV11Text;
  };
  questionTools: {
    readBy: AdapterFactsV11Text;
    conformance: AdapterFactsV11Text;
    tools: AdapterFactsV11Texts;
  };
  transcripts: {
    readBy: AdapterFactsV11Text;
    conformance: AdapterFactsV11Text;
    home: Array<AdapterFactsV11Text>;
    path: AdapterFactsV11Text;
  };
  appLinks: {
    readBy: AdapterFactsV11Text;
    conformance: AdapterFactsV11Text;
    open: AdapterFactsV11Text;
  };
  errorTexts: {
    readBy: AdapterFactsV11Text;
    conformance: AdapterFactsV11Text;
    causes: AdapterFactsV11CauseMap;
  };
  events: {
    readBy: AdapterFactsV11Text;
    conformance: AdapterFactsV11Text;
    versions: { [key: string]: { [key: string]: AdapterFactsV11Payload } };
  };
  mapping: {
    readBy: AdapterFactsV11Text;
    conformance: AdapterFactsV11Text;
    common: AdapterFactsV11DataTemplate;
    SessionStart?: AdapterFactsV11HookRule;
    UserPromptSubmit?: AdapterFactsV11HookRule;
    PreToolUse?: AdapterFactsV11HookRule;
    PermissionRequest?: AdapterFactsV11HookRule;
    PostToolUse?: AdapterFactsV11HookRule;
    PostToolUseFailure?: AdapterFactsV11HookRule;
    Stop?: AdapterFactsV11HookRule;
    StopFailure?: AdapterFactsV11HookRule;
    SessionEnd?: AdapterFactsV11HookRule;
    SubagentStart?: AdapterFactsV11HookRule;
    SubagentStop?: AdapterFactsV11HookRule;
    TaskCreated?: AdapterFactsV11HookRule;
    TaskCompleted?: AdapterFactsV11HookRule;
    TeammateIdle?: AdapterFactsV11HookRule;
    WorktreeCreate?: AdapterFactsV11HookRule;
    WorktreeRemove?: AdapterFactsV11HookRule;
    PreCompact?: AdapterFactsV11HookRule;
    PostCompact?: AdapterFactsV11HookRule;
    Interrupt?: AdapterFactsV11HookRule;
    sessionStart?: AdapterFactsV11HookRule;
    sessionEnd?: AdapterFactsV11HookRule;
    preToolUse?: AdapterFactsV11HookRule;
    postToolUse?: AdapterFactsV11HookRule;
    stop?: AdapterFactsV11HookRule;
    session_start?: AdapterFactsV11HookRule;
    session_shutdown?: AdapterFactsV11HookRule;
    input?: AdapterFactsV11HookRule;
    tool_call?: AdapterFactsV11HookRule;
    tool_result?: AdapterFactsV11HookRule;
    agent_start?: AdapterFactsV11HookRule;
    agent_end?: AdapterFactsV11HookRule;
    agent_before_settle?: AdapterFactsV11HookRule;
    agent_settled?: AdapterFactsV11HookRule;
    "agent.turn.before"?: AdapterFactsV11HookRule;
    "agent.turn.after"?: AdapterFactsV11HookRule;
    "agent.permission.before"?: AdapterFactsV11HookRule;
    "agent.permission.after"?: AdapterFactsV11HookRule;
  };
  toolKinds: {
    readBy: AdapterFactsV11Text;
    conformance: AdapterFactsV11Text;
    tools: { [key: string]: AdapterFactsV11ToolKind };
    prefixes?: { [key: string]: AdapterFactsV11ToolKind };
    otherwise: AdapterFactsV11ToolKind;
  };
  toolDetail?: {
    readBy: AdapterFactsV11Text;
    conformance: AdapterFactsV11Text;
    command?: AdapterFactsV11TextMap;
    paths?: AdapterFactsV11TextMap;
    mcp?: {
      tool: AdapterFactsV11Text;
    };
  };
  patch?: {
    readBy: AdapterFactsV11Text;
    conformance: AdapterFactsV11Text;
    tools: AdapterFactsV11Texts;
    command: AdapterFactsV11Text;
    shell: AdapterFactsV11Text;
  };
  turnWithoutPrompt?: {
    readBy: AdapterFactsV11Text;
    conformance: AdapterFactsV11Text;
    payloadField: AdapterFactsV11Text;
    startedBy: AdapterFactsV11Texts;
    turnEntry: AdapterFactsV11Text;
    turnField: AdapterFactsV11Text;
    messageRole: {
      path: AdapterFactsV11Text;
      value: AdapterFactsV11Text;
    };
    messageText: AdapterFactsV11Text;
    values: AdapterFactsV11MarkerMap;
    otherwise: AdapterFactsV11Text;
  };
  process?: {
    readBy: AdapterFactsV11Text;
    binary: AdapterFactsV11Text;
    commandLines?: AdapterFactsV11Texts;
  };
  signIn?: {
    readBy: AdapterFactsV11Text;
    conformance: AdapterFactsV11Text;
    args: AdapterFactsV11Texts;
    signedIn: AdapterFactsV11Text;
  };
  stop?: {
    readBy: AdapterFactsV11Text;
    conformance: AdapterFactsV11Text;
    turn: {
      payload: AdapterFactsV11Text;
      transcript: AdapterFactsV11Text;
      elsewhere?: AdapterFactsV11Text;
    };
    cause: {
      readBy?: AdapterFactsV11Text;
      payload?: {
        field: AdapterFactsV11Text;
        values: AdapterFactsV11CauseMap;
      };
      errors?: {
        match: AdapterFactsV11Match;
        field: AdapterFactsV11Text;
        values: AdapterFactsV11CauseMap;
      };
      rateLimits?: {
        match: AdapterFactsV11Match;
        reached: AdapterFactsV11Text;
        windows: AdapterFactsV11Texts;
        used: AdapterFactsV11Text;
        resetsAt: AdapterFactsV11Text;
        toMs: number;
        spent: AdapterFactsV11StopCause;
        withoutReset: AdapterFactsV11StopCause;
      };
      otherwise: AdapterFactsV11StopCause;
    };
    usage: {
      readBy?: AdapterFactsV11Text;
      covers: "turn" | "session";
      records: {
        match: AdapterFactsV11Match;
        has: AdapterFactsV11Text;
        skip?: AdapterFactsV11Match;
        once?: AdapterFactsV11Text;
      };
      take: "sum" | "last";
      counts: {
        input: AdapterFactsV11Texts;
        cached: AdapterFactsV11Texts;
        output: AdapterFactsV11Texts;
      };
      exact: boolean;
      model: {
        record?: AdapterFactsV11Text;
        payload?: AdapterFactsV11Text;
      };
      contextFill?: {
        used: AdapterFactsV11Texts;
        window: AdapterFactsV11Text;
      };
    };
  };
  readUsage?: AdapterFactsV11Operation;
  classifyStop?: AdapterFactsV11Operation;
  skills?: AdapterFactsV11Operation;
  install?: {
    readBy: AdapterFactsV11Text;
    conformance: AdapterFactsV11Text;
    source: AdapterFactsV11Text;
  };
  providers?: { [key: string]: {
    readBy: AdapterFactsV11Text;
    conformance: AdapterFactsV11Text;
    hooks: "own" | "plugin";
    bridge?: string;
    permissions?: AdapterFactsV11Text;
    modes?: {
      asks: AdapterFactsV11Texts;
      approvesOwnCalls: AdapterFactsV11Texts;
    };
    modelCheck?: AdapterFactsV11Text;
    timeouts?: { [key: string]: number };
  } };
}

export type AdapterFactsV12Text = string;

export type AdapterFactsV12Match = { [key: string]: unknown };

export type AdapterFactsV12Texts = Array<AdapterFactsV12Text>;

export type AdapterFactsV12Version = string;

export type AdapterFactsV12Reach = "model" | "user" | "debug" | "none";

export type AdapterFactsV12TextMap = { [key: string]: AdapterFactsV12Text };

export type AdapterFactsV12DataTemplate = { [key: string]: AdapterFactsV12Text };

export type AdapterFactsV12FieldTypes = { [key: string]: string };

export type AdapterFactsV12Payload = {
  required: AdapterFactsV12FieldTypes;
  optional: AdapterFactsV12FieldTypes;
  tools?: { [key: string]: AdapterFactsV12FieldTypes };
  values?: { [key: string]: AdapterFactsV12Texts };
};

export type AdapterFactsV12ToolKind = "shell" | "read" | "edit" | "write" | "search" | "fetch" | "mcp" | "unknown";

export type AdapterFactsV12StopCause = "sign_in_required" | "token_refresh_failed" | "plan_window_spent" | "rate_limited" | "refusal" | "max_turns" | "context_overflow" | "tool_schema_rejected" | "agent_crashed" | "timed_out" | "unknown";

export type AdapterFactsV12CauseMap = { [key: string]: AdapterFactsV12StopCause };

export type AdapterFactsV12OriginRule = {
  prompt?: AdapterFactsV12Text;
  match?: { [key: string]: unknown };
  from: AdapterFactsV12Text;
  data?: { [key: string]: AdapterFactsV12Text };
};

export type AdapterFactsV12HookRule = {
  kind: string;
  data?: AdapterFactsV12DataTemplate;
  origin?: {
    join?: {
      payload: AdapterFactsV12Text;
      transcript: AdapterFactsV12Text;
    };
    rules: Array<AdapterFactsV12OriginRule>;
    otherwise: AdapterFactsV12Text;
  };
  call?: "kind" | "detail";
  stop?: boolean;
  cause?: {
    field: AdapterFactsV12Text;
    values: AdapterFactsV12CauseMap;
    otherwise: AdapterFactsV12StopCause;
  };
  state?: {
    field: AdapterFactsV12Text;
    values: { [key: string]: "working" | "waiting" | "finished" };
  };
};

export type AdapterFactsV12Operation = {
  readBy: AdapterFactsV12Text;
  conformance: AdapterFactsV12Text;
};

export type AdapterFactsV12MarkerMap = { [key: string]: AdapterFactsV12Text };

export type AdapterFactsV12RetryCause = "overloaded" | "rate_limited" | "server_error" | "connection" | "unknown";

export type AdapterFactsV12RuleLoadEntry = {
  versions: Array<AdapterFactsV12Version>;
  source: AdapterFactsV12Text;
  home: {
    dir: AdapterFactsV12Text;
    env?: AdapterFactsV12Text;
  };
  walk: {
    from: "root" | "project";
    markers?: Array<AdapterFactsV12Text>;
    markersKey?: AdapterFactsV12Text;
  };
  sets: Array<{
    name: AdapterFactsV12Text;
    files: Array<AdapterFactsV12Text>;
    pick: "all" | "first";
    moreKey?: AdapterFactsV12Text;
  }>;
  user: {
    name: AdapterFactsV12Text;
    files: Array<AdapterFactsV12Text>;
    pick: "all" | "first";
    moreKey?: AdapterFactsV12Text;
  };
  setting: {
    name: AdapterFactsV12Text;
    file: AdapterFactsV12Text;
    keys: Array<AdapterFactsV12Text>;
    default: AdapterFactsV12Text;
  } | null;
  modes: { [key: string]: {
    sets: Array<AdapterFactsV12Text>;
    shadows?: { [key: string]: AdapterFactsV12Text };
    user: boolean;
  } };
  cap: {
    maxBytes: number;
    per: "file" | "project";
    past: "cut" | "skipped";
    key?: AdapterFactsV12Text;
    file?: AdapterFactsV12Text;
  } | null;
  memoryIndex: {
    file: AdapterFactsV12Text;
    maxLines: number;
    maxBytes: number;
  } | null;
  stops: Array<{
    cause: "untrusted";
    file: AdapterFactsV12Text;
    key: AdapterFactsV12Text;
    value: AdapterFactsV12Text;
  }>;
  loadEvent: {
    hook: AdapterFactsV12Text;
    file: AdapterFactsV12Text;
    reason?: AdapterFactsV12Text;
    silent?: Array<AdapterFactsV12Text>;
  } | null;
};

export type AdapterFactsV12ToolResultEntry = {
  versions: Array<AdapterFactsV12Version>;
  result: {
    chars?: number;
    tokens?: number;
    bytes?: number;
    past: AdapterFactsV12Text;
  };
  error: {
    chars?: number;
    tokens?: number;
    bytes?: number;
    past: AdapterFactsV12Text;
  };
  source: AdapterFactsV12Text;
};

export type AdapterFactsV12McpHandshakeEntry = {
  versions: Array<AdapterFactsV12Version>;
  revision: string;
  request: string;
};

/** adapter.facts@12 */
export interface AdapterFactsV12 {
  schema: "adapter.facts@12";
  versions: Array<AdapterFactsV12Version>;
  agent: string;
  hookTimeouts: {
    readBy: AdapterFactsV12Text;
    conformance: AdapterFactsV12Text;
    defaultMs?: number | null;
    perHook?: { [key: string]: number };
  };
  routes?: {
    network: {
      readBy: AdapterFactsV12Text;
      measured: AdapterFactsV12Text;
      hookOverheadMs: number;
      failOpenMs: number;
    };
  };
  continuation: {
    readBy: AdapterFactsV12Text;
    conformance: AdapterFactsV12Text;
    cap?: number;
    field?: AdapterFactsV12Text;
  };
  launch: {
    readBy: AdapterFactsV12Text;
    conformance: AdapterFactsV12Text;
    session?: {
      readBy?: AdapterFactsV12Text;
      args: AdapterFactsV12Texts;
    };
    readOnlyJob?: {
      readBy?: AdapterFactsV12Text;
      args: AdapterFactsV12Texts;
      prompt: AdapterFactsV12Text;
    };
    started?: {
      readBy?: AdapterFactsV12Text;
      args: AdapterFactsV12Texts;
      asks: AdapterFactsV12Text;
      modes: AdapterFactsV12TextMap;
      skipping: AdapterFactsV12Texts;
      skippingBy?: {
        readBy?: AdapterFactsV12Text;
        versions: { [key: string]: AdapterFactsV12Texts };
      };
      nested: AdapterFactsV12Texts;
      home: AdapterFactsV12Text;
      defaultHome: AdapterFactsV12Text;
      trust?: {
        readBy?: AdapterFactsV12Text;
        file: AdapterFactsV12Text;
        homeFile: AdapterFactsV12Text;
        set: AdapterFactsV12Text;
      };
    };
  };
  sandbox?: {
    readBy: AdapterFactsV12Text;
    conformance: AdapterFactsV12Text;
    versions: { [key: string]: {
      settings?: AdapterFactsV12Text;
      args?: AdapterFactsV12Texts;
      modes?: AdapterFactsV12TextMap;
      walls: {
        writes?: AdapterFactsV12Text;
        credentials?: AdapterFactsV12Text;
        network?: AdapterFactsV12Text;
      };
      wayOut: {
        call: AdapterFactsV12Text;
        setting: AdapterFactsV12Text;
        off: boolean;
      };
    } };
  };
  modelFamily: {
    readBy: AdapterFactsV12Text;
    conformance: AdapterFactsV12Text;
    families: AdapterFactsV12TextMap;
  };
  billing: {
    readBy: AdapterFactsV12Text;
    conformance: AdapterFactsV12Text;
    apiKeyVariables: AdapterFactsV12Texts;
  };
  usage: {
    readBy: AdapterFactsV12Text;
    conformance: AdapterFactsV12Text;
    cost: "reported" | "estimated" | "unpriced";
    costFrom: AdapterFactsV12Text;
    tokens: AdapterFactsV12Text;
  };
  questionTools: {
    readBy: AdapterFactsV12Text;
    conformance: AdapterFactsV12Text;
    tools: AdapterFactsV12Texts;
  };
  transcripts: {
    readBy: AdapterFactsV12Text;
    conformance: AdapterFactsV12Text;
    home: Array<AdapterFactsV12Text>;
    path: AdapterFactsV12Text;
    archived?: AdapterFactsV12Text;
  };
  appLinks: {
    readBy: AdapterFactsV12Text;
    conformance: AdapterFactsV12Text;
    open: AdapterFactsV12Text;
  };
  errorTexts: {
    readBy: AdapterFactsV12Text;
    conformance: AdapterFactsV12Text;
    causes: AdapterFactsV12CauseMap;
  };
  events: {
    readBy: AdapterFactsV12Text;
    conformance: AdapterFactsV12Text;
    versions: { [key: string]: { [key: string]: AdapterFactsV12Payload } };
  };
  mapping: {
    readBy: AdapterFactsV12Text;
    conformance: AdapterFactsV12Text;
    common: AdapterFactsV12DataTemplate;
    SessionStart?: AdapterFactsV12HookRule;
    UserPromptSubmit?: AdapterFactsV12HookRule;
    PreToolUse?: AdapterFactsV12HookRule;
    PermissionRequest?: AdapterFactsV12HookRule;
    PostToolUse?: AdapterFactsV12HookRule;
    PostToolUseFailure?: AdapterFactsV12HookRule;
    Stop?: AdapterFactsV12HookRule;
    StopFailure?: AdapterFactsV12HookRule;
    SessionEnd?: AdapterFactsV12HookRule;
    SubagentStart?: AdapterFactsV12HookRule;
    SubagentStop?: AdapterFactsV12HookRule;
    TaskCreated?: AdapterFactsV12HookRule;
    TaskCompleted?: AdapterFactsV12HookRule;
    Notification?: AdapterFactsV12HookRule;
    Elicitation?: AdapterFactsV12HookRule;
    ElicitationResult?: AdapterFactsV12HookRule;
    TeammateIdle?: AdapterFactsV12HookRule;
    WorktreeCreate?: AdapterFactsV12HookRule;
    WorktreeRemove?: AdapterFactsV12HookRule;
    PreCompact?: AdapterFactsV12HookRule;
    PostCompact?: AdapterFactsV12HookRule;
    Interrupt?: AdapterFactsV12HookRule;
    sessionStart?: AdapterFactsV12HookRule;
    sessionEnd?: AdapterFactsV12HookRule;
    preToolUse?: AdapterFactsV12HookRule;
    postToolUse?: AdapterFactsV12HookRule;
    stop?: AdapterFactsV12HookRule;
  };
  toolKinds: {
    readBy: AdapterFactsV12Text;
    conformance: AdapterFactsV12Text;
    tools: { [key: string]: AdapterFactsV12ToolKind };
    prefixes?: { [key: string]: AdapterFactsV12ToolKind };
    otherwise: AdapterFactsV12ToolKind;
  };
  toolDetail?: {
    readBy: AdapterFactsV12Text;
    conformance: AdapterFactsV12Text;
    command?: AdapterFactsV12TextMap;
    paths?: AdapterFactsV12TextMap;
    mcp?: {
      tool: AdapterFactsV12Text;
    };
  };
  patch?: {
    readBy: AdapterFactsV12Text;
    conformance: AdapterFactsV12Text;
    tools: AdapterFactsV12Texts;
    command: AdapterFactsV12Text;
    shell: AdapterFactsV12Text;
  };
  turnWithoutPrompt?: {
    readBy: AdapterFactsV12Text;
    conformance: AdapterFactsV12Text;
    payloadField: AdapterFactsV12Text;
    startedBy: AdapterFactsV12Texts;
    turnEntry: AdapterFactsV12Text;
    turnField: AdapterFactsV12Text;
    messageRole: {
      path: AdapterFactsV12Text;
      value: AdapterFactsV12Text;
    };
    messageText: AdapterFactsV12Text;
    values: AdapterFactsV12MarkerMap;
    otherwise: AdapterFactsV12Text;
  };
  process?: {
    readBy: AdapterFactsV12Text;
    binary: AdapterFactsV12Text;
    commandLines?: AdapterFactsV12Texts;
  };
  signIn?: {
    readBy: AdapterFactsV12Text;
    conformance: AdapterFactsV12Text;
    args: AdapterFactsV12Texts;
    signedIn: AdapterFactsV12Text;
  };
  stop?: {
    readBy: AdapterFactsV12Text;
    conformance: AdapterFactsV12Text;
    turn: {
      payload: AdapterFactsV12Text;
      transcript: AdapterFactsV12Text;
      elsewhere?: AdapterFactsV12Text;
    };
    cause: {
      readBy?: AdapterFactsV12Text;
      payload?: {
        field: AdapterFactsV12Text;
        values: AdapterFactsV12CauseMap;
        reasons?: AdapterFactsV12TextMap;
      };
      errors?: {
        match: AdapterFactsV12Match;
        field: AdapterFactsV12Text;
        values: AdapterFactsV12CauseMap;
      };
      rateLimits?: {
        match: AdapterFactsV12Match;
        reached: AdapterFactsV12Text;
        windows: AdapterFactsV12Texts;
        used: AdapterFactsV12Text;
        resetsAt: AdapterFactsV12Text;
        toMs: number;
        spent: AdapterFactsV12StopCause;
        withoutReset: AdapterFactsV12StopCause;
      };
      otherwise: AdapterFactsV12StopCause;
    };
    usage: {
      readBy?: AdapterFactsV12Text;
      covers: "turn" | "session";
      records: {
        match: AdapterFactsV12Match;
        has: AdapterFactsV12Text;
        skip?: AdapterFactsV12Match;
        once?: AdapterFactsV12Text;
      };
      take: "sum" | "last";
      counts: {
        input: AdapterFactsV12Texts;
        cached: AdapterFactsV12Texts;
        output: AdapterFactsV12Texts;
      };
      exact: boolean;
      model: {
        record?: AdapterFactsV12Text;
        payload?: AdapterFactsV12Text;
      };
      contextFill?: {
        used: AdapterFactsV12Texts;
        window: AdapterFactsV12Text;
      };
    };
  };
  jobResult?: {
    readBy: AdapterFactsV12Text;
    conformance: AdapterFactsV12Text;
    field: AdapterFactsV12Text;
    versions: { [key: string]: {
      stops: AdapterFactsV12CauseMap;
    } };
    source: AdapterFactsV12Text;
  };
  readUsage?: AdapterFactsV12Operation;
  taskList?: {
    readBy: AdapterFactsV12Text;
    conformance: AdapterFactsV12Text;
    tool: AdapterFactsV12Text;
    items: AdapterFactsV12Text;
    text: AdapterFactsV12Text;
    status: AdapterFactsV12Text;
    open: AdapterFactsV12Texts;
  };
  tokenizer?: {
    readBy: AdapterFactsV12Text;
    conformance: AdapterFactsV12Text;
    name: AdapterFactsV12Text;
    package: AdapterFactsV12Text;
    version: AdapterFactsV12Version;
  };
  mods?: {
    readBy: AdapterFactsV12Text;
    conformance: AdapterFactsV12Text;
    since: {
      terminal: AdapterFactsV12Version;
      desktop: AdapterFactsV12Version;
    };
    validate: {
      args: AdapterFactsV12Texts;
      hooks: AdapterFactsV12Text;
      calls: AdapterFactsV12Text;
    };
    overrides: {
      event: AdapterFactsV12Text;
      past: AdapterFactsV12Text;
    };
    promptCalls: AdapterFactsV12Texts;
    holdsWhen: Array<{
      case: "managed" | "login" | "plan" | "interactive";
      text: AdapterFactsV12Text;
      subscriptionTypes?: AdapterFactsV12Texts;
      mode?: AdapterFactsV12Text;
      since?: AdapterFactsV12Version;
      tools?: AdapterFactsV12Texts;
    }>;
  };
  contextOutput?: {
    readBy: AdapterFactsV12Text;
    conformance: AdapterFactsV12Text;
    capChars: number;
    previewChars: number;
    versions: Array<AdapterFactsV12Version>;
    source: AdapterFactsV12Text;
    events: { [key: string]: {
      additionalContext: AdapterFactsV12Reach;
      systemMessage: AdapterFactsV12Reach;
      stdout: AdapterFactsV12Reach;
      stderr: AdapterFactsV12Reach;
      stderrOnBlock: AdapterFactsV12Reach;
    } };
  };
  classifyStop?: AdapterFactsV12Operation;
  skills?: AdapterFactsV12Operation;
  entries?: {
    readBy?: string;
    name: string;
    home?: string;
    mcp?: {
      file: string;
      format: "json" | "toml";
      key: string;
      perProject?: string;
      transports: {
        stdio?: {
          type?: string;
          fields: Array<string>;
          names?: { [key: string]: string };
          commandArray?: boolean;
        };
        http?: {
          type?: string;
          fields: Array<string>;
          names?: { [key: string]: string };
          commandArray?: boolean;
        };
      };
      refused: Array<{
        transport: "stdio" | "http";
        field: string;
        reason?: string;
      }>;
      list?: Array<string>;
    };
    skills?: {
      write: string;
      readFrom: Array<string>;
    };
  };
  daemon?: {
    readBy?: string;
    restart: Array<string>;
    picksUp: { [key: string]: {
      "hooks.json": boolean;
      mcp_servers: boolean;
      readBy?: string;
    } };
  };
  retries?: {
    readBy: AdapterFactsV12Text;
    conformance: AdapterFactsV12Text;
    match: AdapterFactsV12Match;
    attempt: AdapterFactsV12Text;
    max: AdapterFactsV12Text;
    at: AdapterFactsV12Text;
    id: AdapterFactsV12Text;
    cause: {
      fields: AdapterFactsV12Texts;
      values: { [key: string]: AdapterFactsV12RetryCause };
      otherwise: AdapterFactsV12RetryCause;
    };
    reply: AdapterFactsV12Match;
    source: AdapterFactsV12Text;
  };
  ruleLoad: {
    readBy: AdapterFactsV12Text;
    conformance: AdapterFactsV12Text;
    entries: Array<AdapterFactsV12RuleLoadEntry>;
  };
  toolResult: {
    readBy: AdapterFactsV12Text;
    conformance: AdapterFactsV12Text;
    tokenizer: {
      name: AdapterFactsV12Text;
      package: AdapterFactsV12Text;
      version: AdapterFactsV12Version;
      readBy: AdapterFactsV12Text;
    };
    entries: Array<AdapterFactsV12ToolResultEntry>;
  };
  toolLoading?: {
    readBy: AdapterFactsV12Text;
    conformance: AdapterFactsV12Text;
    entries: Array<{
      versions: Array<AdapterFactsV12Version>;
      way: "whole" | "search" | "unread";
      instructionsCutChars: number | null;
      mark: {
        field: AdapterFactsV12Text;
        key: AdapterFactsV12Text;
        value: boolean;
      } | null;
      source: AdapterFactsV12Text;
    }>;
  };
  mcpHandshake: {
    readBy: AdapterFactsV12Text;
    conformance: AdapterFactsV12Text;
    entries: Array<AdapterFactsV12McpHandshakeEntry>;
  };
}

export type AdapterFactsV13Text = string;

export type AdapterFactsV13Match = { [key: string]: unknown };

export type AdapterFactsV13Texts = Array<AdapterFactsV13Text>;

export type AdapterFactsV13Version = string;

export type AdapterFactsV13TextMap = { [key: string]: AdapterFactsV13Text };

export type AdapterFactsV13DataTemplate = { [key: string]: AdapterFactsV13Text };

export type AdapterFactsV13FieldTypes = { [key: string]: string };

export type AdapterFactsV13Payload = {
  required: AdapterFactsV13FieldTypes;
  optional: AdapterFactsV13FieldTypes;
  tools?: { [key: string]: AdapterFactsV13FieldTypes };
};

export type AdapterFactsV13ToolKind = "shell" | "read" | "edit" | "write" | "search" | "fetch" | "mcp" | "unknown";

export type AdapterFactsV13StopCause = "sign_in_required" | "token_refresh_failed" | "plan_window_spent" | "rate_limited" | "refusal" | "max_turns" | "context_overflow" | "tool_schema_rejected" | "agent_crashed" | "timed_out" | "unknown";

export type AdapterFactsV13CauseMap = { [key: string]: AdapterFactsV13StopCause };

export type AdapterFactsV13OriginRule = {
  prompt?: AdapterFactsV13Text;
  match?: { [key: string]: unknown };
  from: AdapterFactsV13Text;
};

export type AdapterFactsV13HookRule = {
  moment?: "SessionStart" | "UserPromptSubmit" | "PreToolUse" | "PostToolUse" | "Stop" | "SessionEnd" | "PermissionRequest";
  kind: string;
  data?: AdapterFactsV13DataTemplate;
  origin?: {
    join?: {
      payload: AdapterFactsV13Text;
      transcript: AdapterFactsV13Text;
    };
    rules: Array<AdapterFactsV13OriginRule>;
    otherwise: AdapterFactsV13Text;
  };
  call?: "kind" | "detail";
  stop?: boolean;
  cause?: {
    field: AdapterFactsV13Text;
    values: AdapterFactsV13CauseMap;
    otherwise: AdapterFactsV13StopCause;
  };
  by?: {
    field: AdapterFactsV13Text;
    values: { [key: string]: AdapterFactsV13ValueRule };
  };
};

export type AdapterFactsV13ValueRule = {
  kind: string;
  data?: AdapterFactsV13DataTemplate;
  origin?: {
    join?: {
      payload: AdapterFactsV13Text;
      transcript: AdapterFactsV13Text;
    };
    rules: Array<AdapterFactsV13OriginRule>;
    otherwise: AdapterFactsV13Text;
  };
  call?: "kind" | "detail";
  stop?: boolean;
  cause?: {
    field: AdapterFactsV13Text;
    values: AdapterFactsV13CauseMap;
    otherwise: AdapterFactsV13StopCause;
  };
};

export type AdapterFactsV13Operation = {
  readBy: AdapterFactsV13Text;
  conformance: AdapterFactsV13Text;
};

export type AdapterFactsV13MarkerMap = { [key: string]: AdapterFactsV13Text };

/** adapter.facts@13 */
export interface AdapterFactsV13 {
  schema: "adapter.facts@13";
  versions: Array<AdapterFactsV13Version>;
  agent: string;
  hookTimeouts: {
    readBy: AdapterFactsV13Text;
    conformance: AdapterFactsV13Text;
    defaultMs?: number | null;
    perHook?: { [key: string]: number };
  };
  continuation: {
    readBy: AdapterFactsV13Text;
    conformance: AdapterFactsV13Text;
    cap?: number;
    field?: AdapterFactsV13Text;
    hook?: AdapterFactsV13Text;
  };
  launch: {
    readBy: AdapterFactsV13Text;
    conformance: AdapterFactsV13Text;
    session?: {
      readBy?: AdapterFactsV13Text;
      args: AdapterFactsV13Texts;
    };
    readOnlyJob?: {
      readBy?: AdapterFactsV13Text;
      args: AdapterFactsV13Texts;
      prompt: AdapterFactsV13Text;
    };
  };
  modelFamily: {
    readBy: AdapterFactsV13Text;
    conformance: AdapterFactsV13Text;
    families: AdapterFactsV13TextMap;
  };
  billing: {
    readBy: AdapterFactsV13Text;
    conformance: AdapterFactsV13Text;
    apiKeyVariables: AdapterFactsV13Texts;
  };
  usage: {
    readBy: AdapterFactsV13Text;
    conformance: AdapterFactsV13Text;
    cost: "reported" | "estimated" | "unpriced";
    costFrom: AdapterFactsV13Text;
    tokens: AdapterFactsV13Text;
  };
  questionTools: {
    readBy: AdapterFactsV13Text;
    conformance: AdapterFactsV13Text;
    tools: AdapterFactsV13Texts;
  };
  transcripts: {
    readBy: AdapterFactsV13Text;
    conformance: AdapterFactsV13Text;
    home: Array<AdapterFactsV13Text>;
    path: AdapterFactsV13Text;
  };
  appLinks: {
    readBy: AdapterFactsV13Text;
    conformance: AdapterFactsV13Text;
    open: AdapterFactsV13Text;
  };
  errorTexts: {
    readBy: AdapterFactsV13Text;
    conformance: AdapterFactsV13Text;
    causes: AdapterFactsV13CauseMap;
  };
  events: {
    readBy: AdapterFactsV13Text;
    conformance: AdapterFactsV13Text;
    versions: { [key: string]: { [key: string]: AdapterFactsV13Payload } };
  };
  mapping: {
    readBy: AdapterFactsV13Text;
    conformance: AdapterFactsV13Text;
    common: AdapterFactsV13DataTemplate;
    SessionStart?: AdapterFactsV13HookRule;
    UserPromptSubmit?: AdapterFactsV13HookRule;
    PreToolUse?: AdapterFactsV13HookRule;
    PermissionRequest?: AdapterFactsV13HookRule;
    PostToolUse?: AdapterFactsV13HookRule;
    PostToolUseFailure?: AdapterFactsV13HookRule;
    Stop?: AdapterFactsV13HookRule;
    StopFailure?: AdapterFactsV13HookRule;
    SessionEnd?: AdapterFactsV13HookRule;
    SubagentStart?: AdapterFactsV13HookRule;
    SubagentStop?: AdapterFactsV13HookRule;
    TaskCreated?: AdapterFactsV13HookRule;
    TaskCompleted?: AdapterFactsV13HookRule;
    TeammateIdle?: AdapterFactsV13HookRule;
    WorktreeCreate?: AdapterFactsV13HookRule;
    WorktreeRemove?: AdapterFactsV13HookRule;
    PreCompact?: AdapterFactsV13HookRule;
    PostCompact?: AdapterFactsV13HookRule;
    Interrupt?: AdapterFactsV13HookRule;
    sessionStart?: AdapterFactsV13HookRule;
    sessionEnd?: AdapterFactsV13HookRule;
    preToolUse?: AdapterFactsV13HookRule;
    postToolUse?: AdapterFactsV13HookRule;
    stop?: AdapterFactsV13HookRule;
    session_start?: AdapterFactsV13HookRule;
    session_shutdown?: AdapterFactsV13HookRule;
    input?: AdapterFactsV13HookRule;
    tool_call?: AdapterFactsV13HookRule;
    tool_result?: AdapterFactsV13HookRule;
    agent_start?: AdapterFactsV13HookRule;
    agent_end?: AdapterFactsV13HookRule;
    agent_before_settle?: AdapterFactsV13HookRule;
    agent_settled?: AdapterFactsV13HookRule;
    "agent.turn.before"?: AdapterFactsV13HookRule;
    "agent.turn.after"?: AdapterFactsV13HookRule;
    "agent.permission.before"?: AdapterFactsV13HookRule;
    "agent.permission.after"?: AdapterFactsV13HookRule;
  };
  toolKinds: {
    readBy: AdapterFactsV13Text;
    conformance: AdapterFactsV13Text;
    tools: { [key: string]: AdapterFactsV13ToolKind };
    prefixes?: { [key: string]: AdapterFactsV13ToolKind };
    otherwise: AdapterFactsV13ToolKind;
  };
  toolDetail?: {
    readBy: AdapterFactsV13Text;
    conformance: AdapterFactsV13Text;
    command?: AdapterFactsV13TextMap;
    paths?: AdapterFactsV13TextMap;
    mcp?: {
      tool: AdapterFactsV13Text;
    };
  };
  patch?: {
    readBy: AdapterFactsV13Text;
    conformance: AdapterFactsV13Text;
    tools: AdapterFactsV13Texts;
    command: AdapterFactsV13Text;
    shell: AdapterFactsV13Text;
  };
  turnWithoutPrompt?: {
    readBy: AdapterFactsV13Text;
    conformance: AdapterFactsV13Text;
    payloadField: AdapterFactsV13Text;
    startedBy: AdapterFactsV13Texts;
    turnEntry: AdapterFactsV13Text;
    turnField: AdapterFactsV13Text;
    messageRole: {
      path: AdapterFactsV13Text;
      value: AdapterFactsV13Text;
    };
    messageText: AdapterFactsV13Text;
    values: AdapterFactsV13MarkerMap;
    otherwise: AdapterFactsV13Text;
  };
  process?: {
    readBy: AdapterFactsV13Text;
    binary: AdapterFactsV13Text;
    commandLines?: AdapterFactsV13Texts;
  };
  signIn?: {
    readBy: AdapterFactsV13Text;
    conformance: AdapterFactsV13Text;
    args: AdapterFactsV13Texts;
    signedIn: AdapterFactsV13Text;
  };
  stop?: {
    readBy: AdapterFactsV13Text;
    conformance: AdapterFactsV13Text;
    turn: {
      payload: AdapterFactsV13Text;
      transcript: AdapterFactsV13Text;
      elsewhere?: AdapterFactsV13Text;
    };
    cause: {
      readBy?: AdapterFactsV13Text;
      payload?: {
        field: AdapterFactsV13Text;
        values: AdapterFactsV13CauseMap;
      };
      errors?: {
        match: AdapterFactsV13Match;
        field: AdapterFactsV13Text;
        values: AdapterFactsV13CauseMap;
      };
      rateLimits?: {
        match: AdapterFactsV13Match;
        reached: AdapterFactsV13Text;
        windows: AdapterFactsV13Texts;
        used: AdapterFactsV13Text;
        resetsAt: AdapterFactsV13Text;
        toMs: number;
        spent: AdapterFactsV13StopCause;
        withoutReset: AdapterFactsV13StopCause;
      };
      otherwise: AdapterFactsV13StopCause;
    };
    usage: {
      readBy?: AdapterFactsV13Text;
      covers: "turn" | "session";
      records: {
        match: AdapterFactsV13Match;
        has: AdapterFactsV13Text;
        skip?: AdapterFactsV13Match;
        once?: AdapterFactsV13Text;
      };
      take: "sum" | "last";
      counts: {
        input: AdapterFactsV13Texts;
        cached: AdapterFactsV13Texts;
        output: AdapterFactsV13Texts;
      };
      exact: boolean;
      model: {
        record?: AdapterFactsV13Text;
        payload?: AdapterFactsV13Text;
      };
      contextFill?: {
        used: AdapterFactsV13Texts;
        window: AdapterFactsV13Text;
      };
    };
  };
  readUsage?: AdapterFactsV13Operation;
  classifyStop?: AdapterFactsV13Operation;
  skills?: AdapterFactsV13Operation;
  install?: {
    readBy: AdapterFactsV13Text;
    conformance: AdapterFactsV13Text;
    source: AdapterFactsV13Text;
  };
  providers?: { [key: string]: {
    readBy: AdapterFactsV13Text;
    conformance: AdapterFactsV13Text;
    hooks: "own" | "plugin";
    bridge?: string;
    permissions?: AdapterFactsV13Text;
    modes?: {
      asks: AdapterFactsV13Texts;
      approvesOwnCalls: AdapterFactsV13Texts;
    };
    steer?: boolean;
    modelCheck?: AdapterFactsV13Text;
    timeouts?: { [key: string]: number };
  } };
}

export type AdapterFactsV14Text = string;

export type AdapterFactsV14Match = { [key: string]: unknown };

export type AdapterFactsV14Texts = Array<AdapterFactsV14Text>;

export type AdapterFactsV14Version = string;

export type AdapterFactsV14Reach = "model" | "user" | "debug" | "none";

export type AdapterFactsV14TextMap = { [key: string]: AdapterFactsV14Text };

export type AdapterFactsV14DataTemplate = { [key: string]: AdapterFactsV14Text };

export type AdapterFactsV14FieldTypes = { [key: string]: string };

export type AdapterFactsV14Payload = {
  required: AdapterFactsV14FieldTypes;
  optional: AdapterFactsV14FieldTypes;
  tools?: { [key: string]: AdapterFactsV14FieldTypes };
  values?: { [key: string]: AdapterFactsV14Texts };
};

export type AdapterFactsV14ToolKind = "shell" | "read" | "edit" | "write" | "search" | "fetch" | "mcp" | "unknown";

export type AdapterFactsV14StopCause = "sign_in_required" | "token_refresh_failed" | "plan_window_spent" | "rate_limited" | "refusal" | "max_turns" | "context_overflow" | "tool_schema_rejected" | "agent_crashed" | "timed_out" | "unknown";

export type AdapterFactsV14CauseMap = { [key: string]: AdapterFactsV14StopCause };

export type AdapterFactsV14OriginRule = {
  prompt?: AdapterFactsV14Text;
  match?: { [key: string]: unknown };
  from: AdapterFactsV14Text;
  data?: { [key: string]: AdapterFactsV14Text };
};

export type AdapterFactsV14HookRule = {
  kind: string;
  data?: AdapterFactsV14DataTemplate;
  origin?: {
    join?: {
      payload: AdapterFactsV14Text;
      transcript: AdapterFactsV14Text;
    };
    rules: Array<AdapterFactsV14OriginRule>;
    otherwise: AdapterFactsV14Text;
  };
  call?: "kind" | "detail";
  stop?: boolean;
  cause?: {
    field: AdapterFactsV14Text;
    values: AdapterFactsV14CauseMap;
    otherwise: AdapterFactsV14StopCause;
  };
  state?: {
    field: AdapterFactsV14Text;
    values: { [key: string]: "working" | "waiting" | "finished" };
  };
};

export type AdapterFactsV14Operation = {
  readBy: AdapterFactsV14Text;
  conformance: AdapterFactsV14Text;
};

export type AdapterFactsV14MarkerMap = { [key: string]: AdapterFactsV14Text };

export type AdapterFactsV14RetryCause = "overloaded" | "rate_limited" | "server_error" | "connection" | "unknown";

export type AdapterFactsV14RuleLoadEntry = {
  versions: Array<AdapterFactsV14Version>;
  source: AdapterFactsV14Text;
  home: {
    dir: AdapterFactsV14Text;
    env?: AdapterFactsV14Text;
  };
  walk: {
    from: "root" | "project";
    markers?: Array<AdapterFactsV14Text>;
    markersKey?: AdapterFactsV14Text;
  };
  sets: Array<{
    name: AdapterFactsV14Text;
    files: Array<AdapterFactsV14Text>;
    pick: "all" | "first";
    moreKey?: AdapterFactsV14Text;
  }>;
  user: {
    name: AdapterFactsV14Text;
    files: Array<AdapterFactsV14Text>;
    pick: "all" | "first";
    moreKey?: AdapterFactsV14Text;
  };
  setting: {
    name: AdapterFactsV14Text;
    file: AdapterFactsV14Text;
    keys: Array<AdapterFactsV14Text>;
    default: AdapterFactsV14Text;
  } | null;
  modes: { [key: string]: {
    sets: Array<AdapterFactsV14Text>;
    shadows?: { [key: string]: AdapterFactsV14Text };
    user: boolean;
  } };
  cap: {
    maxBytes: number;
    per: "file" | "project";
    past: "cut" | "skipped";
    key?: AdapterFactsV14Text;
    file?: AdapterFactsV14Text;
  } | null;
  memoryIndex: {
    file: AdapterFactsV14Text;
    maxLines: number;
    maxBytes: number;
  } | null;
  stops: Array<{
    cause: "untrusted";
    file: AdapterFactsV14Text;
    key: AdapterFactsV14Text;
    value: AdapterFactsV14Text;
  }>;
  loadEvent: {
    hook: AdapterFactsV14Text;
    file: AdapterFactsV14Text;
    reason?: AdapterFactsV14Text;
    silent?: Array<AdapterFactsV14Text>;
  } | null;
};

export type AdapterFactsV14ToolResultEntry = {
  versions: Array<AdapterFactsV14Version>;
  result: {
    chars?: number;
    tokens?: number;
    bytes?: number;
    past: AdapterFactsV14Text;
  };
  error: {
    chars?: number;
    tokens?: number;
    bytes?: number;
    past: AdapterFactsV14Text;
  };
  source: AdapterFactsV14Text;
};

export type AdapterFactsV14McpHandshakeEntry = {
  versions: Array<AdapterFactsV14Version>;
  revision: string;
  request: string;
};

/** adapter.facts@14 */
export interface AdapterFactsV14 {
  schema: "adapter.facts@14";
  versions: Array<AdapterFactsV14Version>;
  agent: string;
  hookTimeouts: {
    readBy: AdapterFactsV14Text;
    conformance: AdapterFactsV14Text;
    defaultMs?: number | null;
    perHook?: { [key: string]: number };
  };
  routes?: {
    network: {
      readBy: AdapterFactsV14Text;
      measured: AdapterFactsV14Text;
      hookOverheadMs: number;
      failOpenMs: number;
    };
  };
  continuation: {
    readBy: AdapterFactsV14Text;
    conformance: AdapterFactsV14Text;
    cap?: number;
    field?: AdapterFactsV14Text;
  };
  launch: {
    readBy: AdapterFactsV14Text;
    conformance: AdapterFactsV14Text;
    session?: {
      readBy?: AdapterFactsV14Text;
      args: AdapterFactsV14Texts;
    };
    readOnlyJob?: {
      readBy?: AdapterFactsV14Text;
      args: AdapterFactsV14Texts;
      prompt: AdapterFactsV14Text;
    };
    started?: {
      readBy?: AdapterFactsV14Text;
      args: AdapterFactsV14Texts;
      asks: AdapterFactsV14Text;
      modes: AdapterFactsV14TextMap;
      skipping: AdapterFactsV14Texts;
      skippingBy?: {
        readBy?: AdapterFactsV14Text;
        versions: { [key: string]: AdapterFactsV14Texts };
      };
      nested: AdapterFactsV14Texts;
      home: AdapterFactsV14Text;
      defaultHome: AdapterFactsV14Text;
      trust?: {
        readBy?: AdapterFactsV14Text;
        file: AdapterFactsV14Text;
        homeFile: AdapterFactsV14Text;
        set: AdapterFactsV14Text;
      };
    };
  };
  sandbox?: {
    readBy: AdapterFactsV14Text;
    conformance: AdapterFactsV14Text;
    versions: { [key: string]: {
      settings?: AdapterFactsV14Text;
      args?: AdapterFactsV14Texts;
      modes?: AdapterFactsV14TextMap;
      walls: {
        writes?: AdapterFactsV14Text;
        credentials?: AdapterFactsV14Text;
        network?: AdapterFactsV14Text;
      };
      wayOut: {
        call: AdapterFactsV14Text;
        setting: AdapterFactsV14Text;
        off: boolean;
      };
    } };
  };
  modelFamily: {
    readBy: AdapterFactsV14Text;
    conformance: AdapterFactsV14Text;
    families: AdapterFactsV14TextMap;
  };
  billing: {
    readBy: AdapterFactsV14Text;
    conformance: AdapterFactsV14Text;
    apiKeyVariables: AdapterFactsV14Texts;
  };
  usage: {
    readBy: AdapterFactsV14Text;
    conformance: AdapterFactsV14Text;
    cost: "reported" | "estimated" | "unpriced";
    costFrom: AdapterFactsV14Text;
    tokens: AdapterFactsV14Text;
  };
  questionTools: {
    readBy: AdapterFactsV14Text;
    conformance: AdapterFactsV14Text;
    tools: AdapterFactsV14Texts;
  };
  transcripts: {
    readBy: AdapterFactsV14Text;
    conformance: AdapterFactsV14Text;
    home: Array<AdapterFactsV14Text>;
    path: AdapterFactsV14Text;
    archived?: AdapterFactsV14Text;
  };
  appLinks: {
    readBy: AdapterFactsV14Text;
    conformance: AdapterFactsV14Text;
    open: AdapterFactsV14Text;
  };
  errorTexts: {
    readBy: AdapterFactsV14Text;
    conformance: AdapterFactsV14Text;
    causes: AdapterFactsV14CauseMap;
  };
  events: {
    readBy: AdapterFactsV14Text;
    conformance: AdapterFactsV14Text;
    versions: { [key: string]: { [key: string]: AdapterFactsV14Payload } };
  };
  mapping: {
    readBy: AdapterFactsV14Text;
    conformance: AdapterFactsV14Text;
    common: AdapterFactsV14DataTemplate;
    SessionStart?: AdapterFactsV14HookRule;
    UserPromptSubmit?: AdapterFactsV14HookRule;
    PreToolUse?: AdapterFactsV14HookRule;
    PermissionRequest?: AdapterFactsV14HookRule;
    PostToolUse?: AdapterFactsV14HookRule;
    PostToolUseFailure?: AdapterFactsV14HookRule;
    Stop?: AdapterFactsV14HookRule;
    StopFailure?: AdapterFactsV14HookRule;
    SessionEnd?: AdapterFactsV14HookRule;
    SubagentStart?: AdapterFactsV14HookRule;
    SubagentStop?: AdapterFactsV14HookRule;
    TaskCreated?: AdapterFactsV14HookRule;
    TaskCompleted?: AdapterFactsV14HookRule;
    Notification?: AdapterFactsV14HookRule;
    Elicitation?: AdapterFactsV14HookRule;
    ElicitationResult?: AdapterFactsV14HookRule;
    TeammateIdle?: AdapterFactsV14HookRule;
    WorktreeCreate?: AdapterFactsV14HookRule;
    WorktreeRemove?: AdapterFactsV14HookRule;
    PreCompact?: AdapterFactsV14HookRule;
    PostCompact?: AdapterFactsV14HookRule;
    Interrupt?: AdapterFactsV14HookRule;
    sessionStart?: AdapterFactsV14HookRule;
    sessionEnd?: AdapterFactsV14HookRule;
    preToolUse?: AdapterFactsV14HookRule;
    postToolUse?: AdapterFactsV14HookRule;
    stop?: AdapterFactsV14HookRule;
  };
  toolKinds: {
    readBy: AdapterFactsV14Text;
    conformance: AdapterFactsV14Text;
    tools: { [key: string]: AdapterFactsV14ToolKind };
    prefixes?: { [key: string]: AdapterFactsV14ToolKind };
    otherwise: AdapterFactsV14ToolKind;
  };
  toolDetail?: {
    readBy: AdapterFactsV14Text;
    conformance: AdapterFactsV14Text;
    command?: AdapterFactsV14TextMap;
    paths?: AdapterFactsV14TextMap;
    mcp?: {
      tool: AdapterFactsV14Text;
    };
  };
  patch?: {
    readBy: AdapterFactsV14Text;
    conformance: AdapterFactsV14Text;
    tools: AdapterFactsV14Texts;
    command: AdapterFactsV14Text;
    shell: AdapterFactsV14Text;
  };
  turnWithoutPrompt?: {
    readBy: AdapterFactsV14Text;
    conformance: AdapterFactsV14Text;
    payloadField: AdapterFactsV14Text;
    startedBy: AdapterFactsV14Texts;
    turnEntry: AdapterFactsV14Text;
    turnField: AdapterFactsV14Text;
    messageRole: {
      path: AdapterFactsV14Text;
      value: AdapterFactsV14Text;
    };
    messageText: AdapterFactsV14Text;
    values: AdapterFactsV14MarkerMap;
    otherwise: AdapterFactsV14Text;
  };
  process?: {
    readBy: AdapterFactsV14Text;
    binary: AdapterFactsV14Text;
    commandLines?: AdapterFactsV14Texts;
  };
  signIn?: {
    readBy: AdapterFactsV14Text;
    conformance: AdapterFactsV14Text;
    args: AdapterFactsV14Texts;
    signedIn: AdapterFactsV14Text;
  };
  stop?: {
    readBy: AdapterFactsV14Text;
    conformance: AdapterFactsV14Text;
    turn: {
      payload: AdapterFactsV14Text;
      transcript: AdapterFactsV14Text;
      elsewhere?: AdapterFactsV14Text;
    };
    cause: {
      readBy?: AdapterFactsV14Text;
      payload?: {
        field: AdapterFactsV14Text;
        values: AdapterFactsV14CauseMap;
        reasons?: AdapterFactsV14TextMap;
      };
      errors?: {
        match: AdapterFactsV14Match;
        field: AdapterFactsV14Text;
        values: AdapterFactsV14CauseMap;
      };
      rateLimits?: {
        match: AdapterFactsV14Match;
        reached: AdapterFactsV14Text;
        windows: AdapterFactsV14Texts;
        used: AdapterFactsV14Text;
        resetsAt: AdapterFactsV14Text;
        toMs: number;
        spent: AdapterFactsV14StopCause;
        withoutReset: AdapterFactsV14StopCause;
      };
      spentWindow?: {
        readBy: AdapterFactsV14Text;
        conformance: AdapterFactsV14Text;
        errors: AdapterFactsV14Texts;
        share: number;
      };
      otherwise: AdapterFactsV14StopCause;
    };
    usage: {
      readBy?: AdapterFactsV14Text;
      covers: "turn" | "session";
      records: {
        match: AdapterFactsV14Match;
        has: AdapterFactsV14Text;
        skip?: AdapterFactsV14Match;
        once?: AdapterFactsV14Text;
      };
      take: "sum" | "last";
      counts: {
        input: AdapterFactsV14Texts;
        cached: AdapterFactsV14Texts;
        output: AdapterFactsV14Texts;
      };
      exact: boolean;
      model: {
        record?: AdapterFactsV14Text;
        payload?: AdapterFactsV14Text;
      };
      contextFill?: {
        used: AdapterFactsV14Texts;
        window: AdapterFactsV14Text;
      };
    };
  };
  jobResult?: {
    readBy: AdapterFactsV14Text;
    conformance: AdapterFactsV14Text;
    field: AdapterFactsV14Text;
    versions: { [key: string]: {
      stops: AdapterFactsV14CauseMap;
    } };
    source: AdapterFactsV14Text;
  };
  readUsage?: AdapterFactsV14Operation;
  taskList?: {
    readBy: AdapterFactsV14Text;
    conformance: AdapterFactsV14Text;
    tool: AdapterFactsV14Text;
    items: AdapterFactsV14Text;
    text: AdapterFactsV14Text;
    status: AdapterFactsV14Text;
    open: AdapterFactsV14Texts;
  };
  tokenizer?: {
    readBy: AdapterFactsV14Text;
    conformance: AdapterFactsV14Text;
    name: AdapterFactsV14Text;
    package: AdapterFactsV14Text;
    version: AdapterFactsV14Version;
  };
  mods?: {
    readBy: AdapterFactsV14Text;
    conformance: AdapterFactsV14Text;
    since: {
      terminal: AdapterFactsV14Version;
      desktop: AdapterFactsV14Version;
    };
    validate: {
      args: AdapterFactsV14Texts;
      hooks: AdapterFactsV14Text;
      calls: AdapterFactsV14Text;
    };
    overrides: {
      event: AdapterFactsV14Text;
      past: AdapterFactsV14Text;
    };
    promptCalls: AdapterFactsV14Texts;
    holdsWhen: Array<{
      case: "managed" | "login" | "plan" | "interactive";
      text: AdapterFactsV14Text;
      subscriptionTypes?: AdapterFactsV14Texts;
      mode?: AdapterFactsV14Text;
      since?: AdapterFactsV14Version;
      tools?: AdapterFactsV14Texts;
    }>;
  };
  contextOutput?: {
    readBy: AdapterFactsV14Text;
    conformance: AdapterFactsV14Text;
    capChars: number;
    previewChars: number;
    versions: Array<AdapterFactsV14Version>;
    source: AdapterFactsV14Text;
    events: { [key: string]: {
      additionalContext: AdapterFactsV14Reach;
      systemMessage: AdapterFactsV14Reach;
      stdout: AdapterFactsV14Reach;
      stderr: AdapterFactsV14Reach;
      stderrOnBlock: AdapterFactsV14Reach;
    } };
  };
  classifyStop?: AdapterFactsV14Operation;
  skills?: AdapterFactsV14Operation;
  entries?: {
    readBy?: string;
    name: string;
    home?: string;
    mcp?: {
      file: string;
      format: "json" | "toml";
      key: string;
      perProject?: string;
      transports: {
        stdio?: {
          type?: string;
          fields: Array<string>;
          names?: { [key: string]: string };
          commandArray?: boolean;
        };
        http?: {
          type?: string;
          fields: Array<string>;
          names?: { [key: string]: string };
          commandArray?: boolean;
        };
      };
      refused: Array<{
        transport: "stdio" | "http";
        field: string;
        reason?: string;
      }>;
      list?: Array<string>;
    };
    skills?: {
      write: string;
      readFrom: Array<string>;
    };
  };
  daemon?: {
    readBy?: string;
    restart: Array<string>;
    picksUp: { [key: string]: {
      "hooks.json": boolean;
      mcp_servers: boolean;
      readBy?: string;
    } };
  };
  retries?: {
    readBy: AdapterFactsV14Text;
    conformance: AdapterFactsV14Text;
    match: AdapterFactsV14Match;
    attempt: AdapterFactsV14Text;
    max: AdapterFactsV14Text;
    at: AdapterFactsV14Text;
    id: AdapterFactsV14Text;
    cause: {
      fields: AdapterFactsV14Texts;
      values: { [key: string]: AdapterFactsV14RetryCause };
      otherwise: AdapterFactsV14RetryCause;
    };
    reply: AdapterFactsV14Match;
    source: AdapterFactsV14Text;
  };
  ruleLoad: {
    readBy: AdapterFactsV14Text;
    conformance: AdapterFactsV14Text;
    entries: Array<AdapterFactsV14RuleLoadEntry>;
  };
  toolResult: {
    readBy: AdapterFactsV14Text;
    conformance: AdapterFactsV14Text;
    tokenizer: {
      name: AdapterFactsV14Text;
      package: AdapterFactsV14Text;
      version: AdapterFactsV14Version;
      readBy: AdapterFactsV14Text;
    };
    entries: Array<AdapterFactsV14ToolResultEntry>;
  };
  toolLoading?: {
    readBy: AdapterFactsV14Text;
    conformance: AdapterFactsV14Text;
    entries: Array<{
      versions: Array<AdapterFactsV14Version>;
      way: "whole" | "search" | "unread";
      instructionsCutChars: number | null;
      mark: {
        field: AdapterFactsV14Text;
        key: AdapterFactsV14Text;
        value: boolean;
      } | null;
      source: AdapterFactsV14Text;
    }>;
  };
  mcpHandshake: {
    readBy: AdapterFactsV14Text;
    conformance: AdapterFactsV14Text;
    entries: Array<AdapterFactsV14McpHandshakeEntry>;
  };
}

export type AdapterFactsV15Text = string;

export type AdapterFactsV15Match = { [key: string]: unknown };

export type AdapterFactsV15Texts = Array<AdapterFactsV15Text>;

export type AdapterFactsV15Version = string;

export type AdapterFactsV15Reach = "model" | "user" | "debug" | "none";

export type AdapterFactsV15TextMap = { [key: string]: AdapterFactsV15Text };

export type AdapterFactsV15DataTemplate = { [key: string]: AdapterFactsV15Text };

export type AdapterFactsV15FieldTypes = { [key: string]: string };

export type AdapterFactsV15Payload = {
  required: AdapterFactsV15FieldTypes;
  optional: AdapterFactsV15FieldTypes;
  tools?: { [key: string]: AdapterFactsV15FieldTypes };
  values?: { [key: string]: AdapterFactsV15Texts };
};

export type AdapterFactsV15ToolKind = "shell" | "read" | "edit" | "write" | "search" | "fetch" | "mcp" | "unknown";

export type AdapterFactsV15StopCause = "sign_in_required" | "token_refresh_failed" | "plan_window_spent" | "rate_limited" | "refusal" | "max_turns" | "context_overflow" | "tool_schema_rejected" | "agent_crashed" | "timed_out" | "unknown";

export type AdapterFactsV15CauseMap = { [key: string]: AdapterFactsV15StopCause };

export type AdapterFactsV15OriginRule = {
  prompt?: AdapterFactsV15Text;
  match?: { [key: string]: unknown };
  from: AdapterFactsV15Text;
  data?: { [key: string]: AdapterFactsV15Text };
};

export type AdapterFactsV15HookRule = {
  kind: string;
  data?: AdapterFactsV15DataTemplate;
  origin?: {
    join?: {
      payload: AdapterFactsV15Text;
      transcript: AdapterFactsV15Text;
    };
    rules: Array<AdapterFactsV15OriginRule>;
    otherwise: AdapterFactsV15Text;
  };
  call?: "kind" | "detail";
  stop?: boolean;
  cause?: {
    field: AdapterFactsV15Text;
    values: AdapterFactsV15CauseMap;
    otherwise: AdapterFactsV15StopCause;
  };
  state?: {
    field: AdapterFactsV15Text;
    values: { [key: string]: "working" | "waiting" | "finished" };
  };
};

export type AdapterFactsV15Operation = {
  readBy: AdapterFactsV15Text;
  conformance: AdapterFactsV15Text;
};

export type AdapterFactsV15MarkerMap = { [key: string]: AdapterFactsV15Text };

export type AdapterFactsV15RetryCause = "overloaded" | "rate_limited" | "server_error" | "connection" | "unknown";

export type AdapterFactsV15RuleLoadEntry = {
  versions: Array<AdapterFactsV15Version>;
  source: AdapterFactsV15Text;
  home: {
    dir: AdapterFactsV15Text;
    env?: AdapterFactsV15Text;
  };
  walk: {
    from: "root" | "project";
    markers?: Array<AdapterFactsV15Text>;
    markersKey?: AdapterFactsV15Text;
  };
  sets: Array<{
    name: AdapterFactsV15Text;
    files: Array<AdapterFactsV15Text>;
    pick: "all" | "first";
    moreKey?: AdapterFactsV15Text;
  }>;
  user: {
    name: AdapterFactsV15Text;
    files: Array<AdapterFactsV15Text>;
    pick: "all" | "first";
    moreKey?: AdapterFactsV15Text;
  };
  setting: {
    name: AdapterFactsV15Text;
    file: AdapterFactsV15Text;
    keys: Array<AdapterFactsV15Text>;
    default: AdapterFactsV15Text;
  } | null;
  modes: { [key: string]: {
    sets: Array<AdapterFactsV15Text>;
    shadows?: { [key: string]: AdapterFactsV15Text };
    user: boolean;
  } };
  cap: {
    maxBytes: number;
    per: "file" | "project";
    past: "cut" | "skipped";
    key?: AdapterFactsV15Text;
    file?: AdapterFactsV15Text;
  } | null;
  memoryIndex: {
    file: AdapterFactsV15Text;
    maxLines: number;
    maxBytes: number;
  } | null;
  stops: Array<{
    cause: "untrusted";
    file: AdapterFactsV15Text;
    key: AdapterFactsV15Text;
    value: AdapterFactsV15Text;
  }>;
  loadEvent: {
    hook: AdapterFactsV15Text;
    file: AdapterFactsV15Text;
    reason?: AdapterFactsV15Text;
    silent?: Array<AdapterFactsV15Text>;
  } | null;
};

export type AdapterFactsV15ToolResultEntry = {
  versions: Array<AdapterFactsV15Version>;
  result: {
    chars?: number;
    tokens?: number;
    bytes?: number;
    past: AdapterFactsV15Text;
  };
  error: {
    chars?: number;
    tokens?: number;
    bytes?: number;
    past: AdapterFactsV15Text;
  };
  source: AdapterFactsV15Text;
};

export type AdapterFactsV15McpHandshakeEntry = {
  versions: Array<AdapterFactsV15Version>;
  revision: string;
  request: string;
};

/** adapter.facts@15 */
export interface AdapterFactsV15 {
  schema: "adapter.facts@15";
  versions: Array<AdapterFactsV15Version>;
  agent: string;
  hookTimeouts: {
    readBy: AdapterFactsV15Text;
    conformance: AdapterFactsV15Text;
    defaultMs?: number | null;
    perHook?: { [key: string]: number };
  };
  routes?: {
    network: {
      readBy: AdapterFactsV15Text;
      measured: AdapterFactsV15Text;
      hookOverheadMs: number;
      failOpenMs: number;
    };
  };
  continuation: {
    readBy: AdapterFactsV15Text;
    conformance: AdapterFactsV15Text;
    cap?: number;
    field?: AdapterFactsV15Text;
  };
  launch: {
    readBy: AdapterFactsV15Text;
    conformance: AdapterFactsV15Text;
    session?: {
      readBy?: AdapterFactsV15Text;
      args: AdapterFactsV15Texts;
    };
    readOnlyJob?: {
      readBy?: AdapterFactsV15Text;
      args: AdapterFactsV15Texts;
      prompt: AdapterFactsV15Text;
    };
    started?: {
      readBy?: AdapterFactsV15Text;
      args: AdapterFactsV15Texts;
      asks: AdapterFactsV15Text;
      modes: AdapterFactsV15TextMap;
      skipping: AdapterFactsV15Texts;
      skippingBy?: {
        readBy?: AdapterFactsV15Text;
        versions: { [key: string]: AdapterFactsV15Texts };
      };
      nested: AdapterFactsV15Texts;
      home: AdapterFactsV15Text;
      defaultHome: AdapterFactsV15Text;
      trust?: {
        readBy?: AdapterFactsV15Text;
        file: AdapterFactsV15Text;
        homeFile: AdapterFactsV15Text;
        set: AdapterFactsV15Text;
      };
    };
  };
  sandbox?: {
    readBy: AdapterFactsV15Text;
    conformance: AdapterFactsV15Text;
    versions: { [key: string]: {
      settings?: AdapterFactsV15Text;
      args?: AdapterFactsV15Texts;
      modes?: AdapterFactsV15TextMap;
      walls: {
        writes?: AdapterFactsV15Text;
        credentials?: AdapterFactsV15Text;
        network?: AdapterFactsV15Text;
      };
      wayOut: {
        call: AdapterFactsV15Text;
        setting: AdapterFactsV15Text;
        off: boolean;
      };
    } };
  };
  modelFamily: {
    readBy: AdapterFactsV15Text;
    conformance: AdapterFactsV15Text;
    families: AdapterFactsV15TextMap;
  };
  billing: {
    readBy: AdapterFactsV15Text;
    conformance: AdapterFactsV15Text;
    apiKeyVariables: AdapterFactsV15Texts;
  };
  usage: {
    readBy: AdapterFactsV15Text;
    conformance: AdapterFactsV15Text;
    cost: "reported" | "estimated" | "unpriced";
    costFrom: AdapterFactsV15Text;
    tokens: AdapterFactsV15Text;
  };
  questionTools: {
    readBy: AdapterFactsV15Text;
    conformance: AdapterFactsV15Text;
    tools: AdapterFactsV15Texts;
  };
  transcripts: {
    readBy: AdapterFactsV15Text;
    conformance: AdapterFactsV15Text;
    home: Array<AdapterFactsV15Text>;
    path: AdapterFactsV15Text;
    archived?: AdapterFactsV15Text;
  };
  appLinks: {
    readBy: AdapterFactsV15Text;
    conformance: AdapterFactsV15Text;
    open: AdapterFactsV15Text;
  };
  errorTexts: {
    readBy: AdapterFactsV15Text;
    conformance: AdapterFactsV15Text;
    causes: AdapterFactsV15CauseMap;
  };
  events: {
    readBy: AdapterFactsV15Text;
    conformance: AdapterFactsV15Text;
    versions: { [key: string]: { [key: string]: AdapterFactsV15Payload } };
  };
  mapping: {
    readBy: AdapterFactsV15Text;
    conformance: AdapterFactsV15Text;
    common: AdapterFactsV15DataTemplate;
    SessionStart?: AdapterFactsV15HookRule;
    UserPromptSubmit?: AdapterFactsV15HookRule;
    PreToolUse?: AdapterFactsV15HookRule;
    PermissionRequest?: AdapterFactsV15HookRule;
    PostToolUse?: AdapterFactsV15HookRule;
    PostToolUseFailure?: AdapterFactsV15HookRule;
    Stop?: AdapterFactsV15HookRule;
    StopFailure?: AdapterFactsV15HookRule;
    SessionEnd?: AdapterFactsV15HookRule;
    SubagentStart?: AdapterFactsV15HookRule;
    SubagentStop?: AdapterFactsV15HookRule;
    TaskCreated?: AdapterFactsV15HookRule;
    TaskCompleted?: AdapterFactsV15HookRule;
    Notification?: AdapterFactsV15HookRule;
    Elicitation?: AdapterFactsV15HookRule;
    ElicitationResult?: AdapterFactsV15HookRule;
    TeammateIdle?: AdapterFactsV15HookRule;
    WorktreeCreate?: AdapterFactsV15HookRule;
    WorktreeRemove?: AdapterFactsV15HookRule;
    PreCompact?: AdapterFactsV15HookRule;
    PostCompact?: AdapterFactsV15HookRule;
    Interrupt?: AdapterFactsV15HookRule;
    sessionStart?: AdapterFactsV15HookRule;
    sessionEnd?: AdapterFactsV15HookRule;
    preToolUse?: AdapterFactsV15HookRule;
    postToolUse?: AdapterFactsV15HookRule;
    stop?: AdapterFactsV15HookRule;
  };
  toolKinds: {
    readBy: AdapterFactsV15Text;
    conformance: AdapterFactsV15Text;
    tools: { [key: string]: AdapterFactsV15ToolKind };
    prefixes?: { [key: string]: AdapterFactsV15ToolKind };
    otherwise: AdapterFactsV15ToolKind;
  };
  toolDetail?: {
    readBy: AdapterFactsV15Text;
    conformance: AdapterFactsV15Text;
    command?: AdapterFactsV15TextMap;
    paths?: AdapterFactsV15TextMap;
    mcp?: {
      tool: AdapterFactsV15Text;
    };
  };
  patch?: {
    readBy: AdapterFactsV15Text;
    conformance: AdapterFactsV15Text;
    tools: AdapterFactsV15Texts;
    command: AdapterFactsV15Text;
    shell: AdapterFactsV15Text;
  };
  turnWithoutPrompt?: {
    readBy: AdapterFactsV15Text;
    conformance: AdapterFactsV15Text;
    payloadField: AdapterFactsV15Text;
    startedBy: AdapterFactsV15Texts;
    turnEntry: AdapterFactsV15Text;
    turnField: AdapterFactsV15Text;
    messageRole: {
      path: AdapterFactsV15Text;
      value: AdapterFactsV15Text;
    };
    messageText: AdapterFactsV15Text;
    values: AdapterFactsV15MarkerMap;
    otherwise: AdapterFactsV15Text;
  };
  process?: {
    readBy: AdapterFactsV15Text;
    binary: AdapterFactsV15Text;
    commandLines?: AdapterFactsV15Texts;
  };
  signIn?: {
    readBy: AdapterFactsV15Text;
    conformance: AdapterFactsV15Text;
    args: AdapterFactsV15Texts;
    signedIn: AdapterFactsV15Text;
  };
  stop?: {
    readBy: AdapterFactsV15Text;
    conformance: AdapterFactsV15Text;
    turn: {
      payload: AdapterFactsV15Text;
      transcript: AdapterFactsV15Text;
      elsewhere?: AdapterFactsV15Text;
    };
    cause: {
      readBy?: AdapterFactsV15Text;
      payload?: {
        field: AdapterFactsV15Text;
        values: AdapterFactsV15CauseMap;
        reasons?: AdapterFactsV15TextMap;
      };
      errors?: {
        match: AdapterFactsV15Match;
        field: AdapterFactsV15Text;
        values: AdapterFactsV15CauseMap;
      };
      details?: {
        payload: AdapterFactsV15Text;
        errors: AdapterFactsV15Text;
        values: { [key: string]: Array<{
          contains: AdapterFactsV15Text;
          cause: AdapterFactsV15StopCause;
        }> };
      };
      rateLimits?: {
        match: AdapterFactsV15Match;
        reached: AdapterFactsV15Text;
        windows: AdapterFactsV15Texts;
        used: AdapterFactsV15Text;
        resetsAt: AdapterFactsV15Text;
        toMs: number;
        spent: AdapterFactsV15StopCause;
        withoutReset: AdapterFactsV15StopCause;
      };
      spentWindow?: {
        readBy: AdapterFactsV15Text;
        conformance: AdapterFactsV15Text;
        errors: AdapterFactsV15Texts;
        share: number;
      };
      otherwise: AdapterFactsV15StopCause;
    };
    usage: {
      readBy?: AdapterFactsV15Text;
      covers: "turn" | "session";
      records: {
        match: AdapterFactsV15Match;
        has: AdapterFactsV15Text;
        skip?: AdapterFactsV15Match;
        once?: AdapterFactsV15Text;
      };
      take: "sum" | "last";
      counts: {
        input: AdapterFactsV15Texts;
        cached: AdapterFactsV15Texts;
        output: AdapterFactsV15Texts;
      };
      exact: boolean;
      model: {
        record?: AdapterFactsV15Text;
        payload?: AdapterFactsV15Text;
      };
      contextFill?: {
        used: AdapterFactsV15Texts;
        window: AdapterFactsV15Text;
      };
    };
  };
  jobResult?: {
    readBy: AdapterFactsV15Text;
    conformance: AdapterFactsV15Text;
    field: AdapterFactsV15Text;
    versions: { [key: string]: {
      stops: AdapterFactsV15CauseMap;
    } };
    source: AdapterFactsV15Text;
  };
  readUsage?: AdapterFactsV15Operation;
  taskList?: {
    readBy: AdapterFactsV15Text;
    conformance: AdapterFactsV15Text;
    tool: AdapterFactsV15Text;
    items: AdapterFactsV15Text;
    text: AdapterFactsV15Text;
    status: AdapterFactsV15Text;
    open: AdapterFactsV15Texts;
  };
  tokenizer?: {
    readBy: AdapterFactsV15Text;
    conformance: AdapterFactsV15Text;
    name: AdapterFactsV15Text;
    package: AdapterFactsV15Text;
    version: AdapterFactsV15Version;
  };
  mods?: {
    readBy: AdapterFactsV15Text;
    conformance: AdapterFactsV15Text;
    since: {
      terminal: AdapterFactsV15Version;
      desktop: AdapterFactsV15Version;
    };
    validate: {
      args: AdapterFactsV15Texts;
      hooks: AdapterFactsV15Text;
      calls: AdapterFactsV15Text;
    };
    overrides: {
      event: AdapterFactsV15Text;
      past: AdapterFactsV15Text;
    };
    promptCalls: AdapterFactsV15Texts;
    holdsWhen: Array<{
      case: "managed" | "login" | "plan" | "interactive";
      text: AdapterFactsV15Text;
      subscriptionTypes?: AdapterFactsV15Texts;
      mode?: AdapterFactsV15Text;
      since?: AdapterFactsV15Version;
      tools?: AdapterFactsV15Texts;
    }>;
  };
  contextOutput?: {
    readBy: AdapterFactsV15Text;
    conformance: AdapterFactsV15Text;
    capChars: number;
    previewChars: number;
    versions: Array<AdapterFactsV15Version>;
    source: AdapterFactsV15Text;
    events: { [key: string]: {
      additionalContext: AdapterFactsV15Reach;
      systemMessage: AdapterFactsV15Reach;
      stdout: AdapterFactsV15Reach;
      stderr: AdapterFactsV15Reach;
      stderrOnBlock: AdapterFactsV15Reach;
    } };
  };
  classifyStop?: AdapterFactsV15Operation;
  skills?: AdapterFactsV15Operation;
  entries?: {
    readBy?: string;
    name: string;
    home?: string;
    mcp?: {
      file: string;
      format: "json" | "toml";
      key: string;
      perProject?: string;
      transports: {
        stdio?: {
          type?: string;
          fields: Array<string>;
          names?: { [key: string]: string };
          commandArray?: boolean;
        };
        http?: {
          type?: string;
          fields: Array<string>;
          names?: { [key: string]: string };
          commandArray?: boolean;
        };
      };
      refused: Array<{
        transport: "stdio" | "http";
        field: string;
        reason?: string;
      }>;
      list?: Array<string>;
    };
    skills?: {
      write: string;
      readFrom: Array<string>;
    };
  };
  daemon?: {
    readBy?: string;
    restart: Array<string>;
    picksUp: { [key: string]: {
      "hooks.json": boolean;
      mcp_servers: boolean;
      readBy?: string;
    } };
  };
  retries?: {
    readBy: AdapterFactsV15Text;
    conformance: AdapterFactsV15Text;
    match: AdapterFactsV15Match;
    attempt: AdapterFactsV15Text;
    max: AdapterFactsV15Text;
    at: AdapterFactsV15Text;
    id: AdapterFactsV15Text;
    cause: {
      fields: AdapterFactsV15Texts;
      values: { [key: string]: AdapterFactsV15RetryCause };
      otherwise: AdapterFactsV15RetryCause;
    };
    reply: AdapterFactsV15Match;
    source: AdapterFactsV15Text;
  };
  ruleLoad: {
    readBy: AdapterFactsV15Text;
    conformance: AdapterFactsV15Text;
    entries: Array<AdapterFactsV15RuleLoadEntry>;
  };
  toolResult: {
    readBy: AdapterFactsV15Text;
    conformance: AdapterFactsV15Text;
    tokenizer: {
      name: AdapterFactsV15Text;
      package: AdapterFactsV15Text;
      version: AdapterFactsV15Version;
      readBy: AdapterFactsV15Text;
    };
    entries: Array<AdapterFactsV15ToolResultEntry>;
  };
  toolLoading?: {
    readBy: AdapterFactsV15Text;
    conformance: AdapterFactsV15Text;
    entries: Array<{
      versions: Array<AdapterFactsV15Version>;
      way: "whole" | "search" | "unread";
      instructionsCutChars: number | null;
      mark: {
        field: AdapterFactsV15Text;
        key: AdapterFactsV15Text;
        value: boolean;
      } | null;
      source: AdapterFactsV15Text;
    }>;
  };
  mcpHandshake: {
    readBy: AdapterFactsV15Text;
    conformance: AdapterFactsV15Text;
    entries: Array<AdapterFactsV15McpHandshakeEntry>;
  };
}

export type AdapterFactsV16Text = string;

export type AdapterFactsV16Match = { [key: string]: unknown };

export type AdapterFactsV16Texts = Array<AdapterFactsV16Text>;

export type AdapterFactsV16Version = string;

export type AdapterFactsV16Reach = "model" | "user" | "debug" | "none";

export type AdapterFactsV16TextMap = { [key: string]: AdapterFactsV16Text };

export type AdapterFactsV16DataTemplate = { [key: string]: AdapterFactsV16Text };

export type AdapterFactsV16FieldTypes = { [key: string]: string };

export type AdapterFactsV16Payload = {
  required: AdapterFactsV16FieldTypes;
  optional: AdapterFactsV16FieldTypes;
  tools?: { [key: string]: AdapterFactsV16FieldTypes };
  values?: { [key: string]: AdapterFactsV16Texts };
};

export type AdapterFactsV16ToolKind = "shell" | "read" | "edit" | "write" | "search" | "fetch" | "mcp" | "unknown";

export type AdapterFactsV16StopCause = "sign_in_required" | "token_refresh_failed" | "plan_window_spent" | "rate_limited" | "refusal" | "max_turns" | "context_overflow" | "tool_schema_rejected" | "agent_crashed" | "timed_out" | "unknown";

export type AdapterFactsV16CauseMap = { [key: string]: AdapterFactsV16StopCause };

export type AdapterFactsV16OriginRule = {
  prompt?: AdapterFactsV16Text;
  match?: { [key: string]: unknown };
  from: AdapterFactsV16Text;
  data?: { [key: string]: AdapterFactsV16Text };
};

export type AdapterFactsV16HookRule = {
  kind: string;
  data?: AdapterFactsV16DataTemplate;
  origin?: {
    join?: {
      payload: AdapterFactsV16Text;
      transcript: AdapterFactsV16Text;
    };
    rules: Array<AdapterFactsV16OriginRule>;
    otherwise: AdapterFactsV16Text;
  };
  call?: "kind" | "detail";
  stop?: boolean;
  cause?: {
    field: AdapterFactsV16Text;
    values: AdapterFactsV16CauseMap;
    otherwise: AdapterFactsV16StopCause;
  };
  state?: {
    field: AdapterFactsV16Text;
    values: { [key: string]: "working" | "waiting" | "finished" };
  };
};

export type AdapterFactsV16Operation = {
  readBy: AdapterFactsV16Text;
  conformance: AdapterFactsV16Text;
};

export type AdapterFactsV16MarkerMap = { [key: string]: AdapterFactsV16Text };

export type AdapterFactsV16RetryCause = "overloaded" | "rate_limited" | "server_error" | "connection" | "unknown";

export type AdapterFactsV16RuleLoadEntry = {
  versions: Array<AdapterFactsV16Version>;
  source: AdapterFactsV16Text;
  home: {
    dir: AdapterFactsV16Text;
    env?: AdapterFactsV16Text;
  };
  walk: {
    from: "root" | "project";
    markers?: Array<AdapterFactsV16Text>;
    markersKey?: AdapterFactsV16Text;
  };
  sets: Array<{
    name: AdapterFactsV16Text;
    files: Array<AdapterFactsV16Text>;
    pick: "all" | "first";
    moreKey?: AdapterFactsV16Text;
  }>;
  user: {
    name: AdapterFactsV16Text;
    files: Array<AdapterFactsV16Text>;
    pick: "all" | "first";
    moreKey?: AdapterFactsV16Text;
  };
  setting: {
    name: AdapterFactsV16Text;
    file: AdapterFactsV16Text;
    keys: Array<AdapterFactsV16Text>;
    default: AdapterFactsV16Text;
  } | null;
  modes: { [key: string]: {
    sets: Array<AdapterFactsV16Text>;
    shadows?: { [key: string]: AdapterFactsV16Text };
    user: boolean;
  } };
  cap: {
    maxBytes: number;
    per: "file" | "project";
    past: "cut" | "skipped";
    key?: AdapterFactsV16Text;
    file?: AdapterFactsV16Text;
  } | null;
  memoryIndex: {
    file: AdapterFactsV16Text;
    maxLines: number;
    maxBytes: number;
  } | null;
  stops: Array<{
    cause: "untrusted";
    file: AdapterFactsV16Text;
    key: AdapterFactsV16Text;
    value: AdapterFactsV16Text;
  }>;
  globCase?: {
    match: "insensitive" | "sensitive";
    from: AdapterFactsV16Version;
  };
  loadEvent: {
    hook: AdapterFactsV16Text;
    file: AdapterFactsV16Text;
    reason?: AdapterFactsV16Text;
    silent?: Array<AdapterFactsV16Text>;
  } | null;
};

export type AdapterFactsV16ToolResultEntry = {
  versions: Array<AdapterFactsV16Version>;
  result: {
    chars?: number;
    tokens?: number;
    bytes?: number;
    past: AdapterFactsV16Text;
  };
  error: {
    chars?: number;
    tokens?: number;
    bytes?: number;
    past: AdapterFactsV16Text;
  };
  source: AdapterFactsV16Text;
};

export type AdapterFactsV16McpHandshakeEntry = {
  versions: Array<AdapterFactsV16Version>;
  revision: string;
  request: string;
};

/** adapter.facts@16 */
export interface AdapterFactsV16 {
  schema: "adapter.facts@16";
  versions: Array<AdapterFactsV16Version>;
  agent: string;
  hookTimeouts: {
    readBy: AdapterFactsV16Text;
    conformance: AdapterFactsV16Text;
    defaultMs?: number | null;
    perHook?: { [key: string]: number };
  };
  routes?: {
    network: {
      readBy: AdapterFactsV16Text;
      measured: AdapterFactsV16Text;
      hookOverheadMs: number;
      failOpenMs: number;
    };
  };
  continuation: {
    readBy: AdapterFactsV16Text;
    conformance: AdapterFactsV16Text;
    cap?: number;
    field?: AdapterFactsV16Text;
  };
  launch: {
    readBy: AdapterFactsV16Text;
    conformance: AdapterFactsV16Text;
    session?: {
      readBy?: AdapterFactsV16Text;
      args: AdapterFactsV16Texts;
    };
    resume?: {
      readBy: AdapterFactsV16Text;
      args: AdapterFactsV16Texts;
    };
    readOnlyJob?: {
      readBy?: AdapterFactsV16Text;
      args: AdapterFactsV16Texts;
      prompt: AdapterFactsV16Text;
    };
    started?: {
      readBy?: AdapterFactsV16Text;
      args: AdapterFactsV16Texts;
      asks: AdapterFactsV16Text;
      modes: AdapterFactsV16TextMap;
      skipping: AdapterFactsV16Texts;
      skippingBy?: {
        readBy?: AdapterFactsV16Text;
        versions: { [key: string]: AdapterFactsV16Texts };
      };
      nested: AdapterFactsV16Texts;
      home: AdapterFactsV16Text;
      defaultHome: AdapterFactsV16Text;
      trust?: {
        readBy?: AdapterFactsV16Text;
        file: AdapterFactsV16Text;
        homeFile: AdapterFactsV16Text;
        set: AdapterFactsV16Text;
      };
    };
  };
  sandbox?: {
    readBy: AdapterFactsV16Text;
    conformance: AdapterFactsV16Text;
    versions: { [key: string]: {
      settings?: AdapterFactsV16Text;
      args?: AdapterFactsV16Texts;
      modes?: AdapterFactsV16TextMap;
      walls: {
        writes?: AdapterFactsV16Text;
        credentials?: AdapterFactsV16Text;
        network?: AdapterFactsV16Text;
      };
      wayOut: {
        call: AdapterFactsV16Text;
        setting: AdapterFactsV16Text;
        off: boolean;
      };
    } };
  };
  modelFamily: {
    readBy: AdapterFactsV16Text;
    conformance: AdapterFactsV16Text;
    families: AdapterFactsV16TextMap;
  };
  billing: {
    readBy: AdapterFactsV16Text;
    conformance: AdapterFactsV16Text;
    apiKeyVariables: AdapterFactsV16Texts;
  };
  usage: {
    readBy: AdapterFactsV16Text;
    conformance: AdapterFactsV16Text;
    cost: "reported" | "estimated" | "unpriced";
    costFrom: AdapterFactsV16Text;
    tokens: AdapterFactsV16Text;
  };
  questionTools: {
    readBy: AdapterFactsV16Text;
    conformance: AdapterFactsV16Text;
    tools: AdapterFactsV16Texts;
    hook?: AdapterFactsV16Text;
  };
  transcripts: {
    readBy: AdapterFactsV16Text;
    conformance: AdapterFactsV16Text;
    home: Array<AdapterFactsV16Text>;
    path: AdapterFactsV16Text;
    archived?: AdapterFactsV16Text;
  };
  appLinks: {
    readBy: AdapterFactsV16Text;
    conformance: AdapterFactsV16Text;
    open: AdapterFactsV16Text;
  };
  errorTexts: {
    readBy: AdapterFactsV16Text;
    conformance: AdapterFactsV16Text;
    causes: AdapterFactsV16CauseMap;
  };
  events: {
    readBy: AdapterFactsV16Text;
    conformance: AdapterFactsV16Text;
    versions: { [key: string]: { [key: string]: AdapterFactsV16Payload } };
  };
  mapping: {
    readBy: AdapterFactsV16Text;
    conformance: AdapterFactsV16Text;
    common: AdapterFactsV16DataTemplate;
    SessionStart?: AdapterFactsV16HookRule;
    UserPromptSubmit?: AdapterFactsV16HookRule;
    PreToolUse?: AdapterFactsV16HookRule;
    PermissionRequest?: AdapterFactsV16HookRule;
    PostToolUse?: AdapterFactsV16HookRule;
    PostToolUseFailure?: AdapterFactsV16HookRule;
    Stop?: AdapterFactsV16HookRule;
    StopFailure?: AdapterFactsV16HookRule;
    SessionEnd?: AdapterFactsV16HookRule;
    SubagentStart?: AdapterFactsV16HookRule;
    SubagentStop?: AdapterFactsV16HookRule;
    TaskCreated?: AdapterFactsV16HookRule;
    TaskCompleted?: AdapterFactsV16HookRule;
    Notification?: AdapterFactsV16HookRule;
    Elicitation?: AdapterFactsV16HookRule;
    ElicitationResult?: AdapterFactsV16HookRule;
    TeammateIdle?: AdapterFactsV16HookRule;
    WorktreeCreate?: AdapterFactsV16HookRule;
    WorktreeRemove?: AdapterFactsV16HookRule;
    PreCompact?: AdapterFactsV16HookRule;
    PostCompact?: AdapterFactsV16HookRule;
    Interrupt?: AdapterFactsV16HookRule;
    sessionStart?: AdapterFactsV16HookRule;
    sessionEnd?: AdapterFactsV16HookRule;
    preToolUse?: AdapterFactsV16HookRule;
    postToolUse?: AdapterFactsV16HookRule;
    stop?: AdapterFactsV16HookRule;
  };
  toolKinds: {
    readBy: AdapterFactsV16Text;
    conformance: AdapterFactsV16Text;
    tools: { [key: string]: AdapterFactsV16ToolKind };
    prefixes?: { [key: string]: AdapterFactsV16ToolKind };
    otherwise: AdapterFactsV16ToolKind;
  };
  toolDetail?: {
    readBy: AdapterFactsV16Text;
    conformance: AdapterFactsV16Text;
    command?: AdapterFactsV16TextMap;
    paths?: AdapterFactsV16TextMap;
    mcp?: {
      tool: AdapterFactsV16Text;
    };
  };
  patch?: {
    readBy: AdapterFactsV16Text;
    conformance: AdapterFactsV16Text;
    tools: AdapterFactsV16Texts;
    command: AdapterFactsV16Text;
    shell: AdapterFactsV16Text;
  };
  turnWithoutPrompt?: {
    readBy: AdapterFactsV16Text;
    conformance: AdapterFactsV16Text;
    payloadField: AdapterFactsV16Text;
    startedBy: AdapterFactsV16Texts;
    turnEntry: AdapterFactsV16Text;
    turnField: AdapterFactsV16Text;
    messageRole: {
      path: AdapterFactsV16Text;
      value: AdapterFactsV16Text;
    };
    messageText: AdapterFactsV16Text;
    values: AdapterFactsV16MarkerMap;
    otherwise: AdapterFactsV16Text;
  };
  process?: {
    readBy: AdapterFactsV16Text;
    binary: AdapterFactsV16Text;
    commandLines?: AdapterFactsV16Texts;
  };
  signIn?: {
    readBy: AdapterFactsV16Text;
    conformance: AdapterFactsV16Text;
    args: AdapterFactsV16Texts;
    files?: Array<string>;
    signedIn: AdapterFactsV16Text;
  };
  stop?: {
    readBy: AdapterFactsV16Text;
    conformance: AdapterFactsV16Text;
    turn: {
      payload: AdapterFactsV16Text;
      transcript: AdapterFactsV16Text;
      elsewhere?: AdapterFactsV16Text;
    };
    cause: {
      readBy?: AdapterFactsV16Text;
      payload?: {
        field: AdapterFactsV16Text;
        values: AdapterFactsV16CauseMap;
        reasons?: AdapterFactsV16TextMap;
      };
      errors?: {
        match: AdapterFactsV16Match;
        field: AdapterFactsV16Text;
        values: AdapterFactsV16CauseMap;
      };
      details?: {
        payload: AdapterFactsV16Text;
        errors: AdapterFactsV16Text;
        values: { [key: string]: Array<{
          contains: AdapterFactsV16Text;
          cause: AdapterFactsV16StopCause;
        }> };
      };
      rateLimits?: {
        match: AdapterFactsV16Match;
        reached: AdapterFactsV16Text;
        windows: AdapterFactsV16Texts;
        used: AdapterFactsV16Text;
        resetsAt: AdapterFactsV16Text;
        toMs: number;
        spent: AdapterFactsV16StopCause;
        withoutReset: AdapterFactsV16StopCause;
      };
      spentWindow?: {
        readBy: AdapterFactsV16Text;
        conformance: AdapterFactsV16Text;
        errors: AdapterFactsV16Texts;
        share: number;
      };
      otherwise: AdapterFactsV16StopCause;
    };
    usage: {
      readBy?: AdapterFactsV16Text;
      covers: "turn" | "session";
      records: {
        match: AdapterFactsV16Match;
        has: AdapterFactsV16Text;
        skip?: AdapterFactsV16Match;
        once?: AdapterFactsV16Text;
      };
      take: "sum" | "last";
      counts: {
        input: AdapterFactsV16Texts;
        cached: AdapterFactsV16Texts;
        output: AdapterFactsV16Texts;
      };
      exact: boolean;
      model: {
        record?: AdapterFactsV16Text;
        payload?: AdapterFactsV16Text;
      };
      contextFill?: {
        used: AdapterFactsV16Texts;
        window: AdapterFactsV16Text;
      };
    };
  };
  jobResult?: {
    readBy: AdapterFactsV16Text;
    conformance: AdapterFactsV16Text;
    field: AdapterFactsV16Text;
    versions: { [key: string]: {
      stops: AdapterFactsV16CauseMap;
    } };
    source: AdapterFactsV16Text;
  };
  readUsage?: AdapterFactsV16Operation;
  taskList?: {
    readBy: AdapterFactsV16Text;
    conformance: AdapterFactsV16Text;
    tool: AdapterFactsV16Text;
    items: AdapterFactsV16Text;
    text: AdapterFactsV16Text;
    status: AdapterFactsV16Text;
    open: AdapterFactsV16Texts;
  };
  tokenizer?: {
    readBy: AdapterFactsV16Text;
    conformance: AdapterFactsV16Text;
    name: AdapterFactsV16Text;
    package: AdapterFactsV16Text;
    version: AdapterFactsV16Version;
  };
  mods?: {
    readBy: AdapterFactsV16Text;
    conformance: AdapterFactsV16Text;
    since: {
      terminal: AdapterFactsV16Version;
      desktop: AdapterFactsV16Version;
    };
    validate: {
      args: AdapterFactsV16Texts;
      hooks: AdapterFactsV16Text;
      calls: AdapterFactsV16Text;
    };
    overrides: {
      event: AdapterFactsV16Text;
      past: AdapterFactsV16Text;
    };
    promptCalls: AdapterFactsV16Texts;
    holdsWhen: Array<{
      case: "managed" | "login" | "plan" | "interactive";
      text: AdapterFactsV16Text;
      subscriptionTypes?: AdapterFactsV16Texts;
      mode?: AdapterFactsV16Text;
      since?: AdapterFactsV16Version;
      tools?: AdapterFactsV16Texts;
    }>;
  };
  contextOutput?: {
    readBy: AdapterFactsV16Text;
    conformance: AdapterFactsV16Text;
    capChars: number;
    previewChars: number;
    versions: Array<AdapterFactsV16Version>;
    source: AdapterFactsV16Text;
    events: { [key: string]: {
      additionalContext: AdapterFactsV16Reach;
      systemMessage: AdapterFactsV16Reach;
      stdout: AdapterFactsV16Reach;
      stderr: AdapterFactsV16Reach;
      stderrOnBlock: AdapterFactsV16Reach;
    } };
  };
  classifyStop?: AdapterFactsV16Operation;
  skills?: AdapterFactsV16Operation;
  entries?: {
    readBy?: string;
    name: string;
    home?: string;
    mcp?: {
      file: string;
      format: "json" | "toml";
      key: string;
      perProject?: string;
      transports: {
        stdio?: {
          type?: string;
          fields: Array<string>;
          names?: { [key: string]: string };
          commandArray?: boolean;
        };
        http?: {
          type?: string;
          fields: Array<string>;
          names?: { [key: string]: string };
          commandArray?: boolean;
        };
      };
      refused: Array<{
        transport: "stdio" | "http";
        field: string;
        reason?: string;
      }>;
      list?: Array<string>;
    };
    skills?: {
      write: string;
      readFrom: Array<string>;
    };
  };
  daemon?: {
    readBy?: string;
    restart: Array<string>;
    picksUp: { [key: string]: {
      "hooks.json": boolean;
      mcp_servers: boolean;
      readBy?: string;
    } };
  };
  retries?: {
    readBy: AdapterFactsV16Text;
    conformance: AdapterFactsV16Text;
    match: AdapterFactsV16Match;
    attempt: AdapterFactsV16Text;
    max: AdapterFactsV16Text;
    at: AdapterFactsV16Text;
    id: AdapterFactsV16Text;
    cause: {
      fields: AdapterFactsV16Texts;
      values: { [key: string]: AdapterFactsV16RetryCause };
      otherwise: AdapterFactsV16RetryCause;
    };
    reply: AdapterFactsV16Match;
    source: AdapterFactsV16Text;
  };
  ruleLoad: {
    readBy: AdapterFactsV16Text;
    conformance: AdapterFactsV16Text;
    entries: Array<AdapterFactsV16RuleLoadEntry>;
  };
  toolResult: {
    readBy: AdapterFactsV16Text;
    conformance: AdapterFactsV16Text;
    tokenizer: {
      name: AdapterFactsV16Text;
      package: AdapterFactsV16Text;
      version: AdapterFactsV16Version;
      readBy: AdapterFactsV16Text;
    };
    entries: Array<AdapterFactsV16ToolResultEntry>;
  };
  toolLoading?: {
    readBy: AdapterFactsV16Text;
    conformance: AdapterFactsV16Text;
    entries: Array<{
      versions: Array<AdapterFactsV16Version>;
      way: "whole" | "search" | "unread";
      instructionsCutChars: number | null;
      mark: {
        field: AdapterFactsV16Text;
        key: AdapterFactsV16Text;
        value: boolean;
      } | null;
      source: AdapterFactsV16Text;
    }>;
  };
  mcpHandshake: {
    readBy: AdapterFactsV16Text;
    conformance: AdapterFactsV16Text;
    entries: Array<AdapterFactsV16McpHandshakeEntry>;
  };
}

export type AdapterFactsV17Text = string;

export type AdapterFactsV17Match = { [key: string]: unknown };

export type AdapterFactsV17Texts = Array<AdapterFactsV17Text>;

export type AdapterFactsV17Version = string;

export type AdapterFactsV17Reach = "model" | "user" | "debug" | "none";

export type AdapterFactsV17TextMap = { [key: string]: AdapterFactsV17Text };

export type AdapterFactsV17DataTemplate = { [key: string]: AdapterFactsV17Text };

export type AdapterFactsV17FieldTypes = { [key: string]: string };

export type AdapterFactsV17Payload = {
  required: AdapterFactsV17FieldTypes;
  optional: AdapterFactsV17FieldTypes;
  tools?: { [key: string]: AdapterFactsV17FieldTypes };
  values?: { [key: string]: AdapterFactsV17Texts };
};

export type AdapterFactsV17ToolKind = "shell" | "read" | "edit" | "write" | "search" | "fetch" | "mcp" | "unknown";

export type AdapterFactsV17StopCause = "sign_in_required" | "token_refresh_failed" | "plan_window_spent" | "rate_limited" | "refusal" | "max_turns" | "context_overflow" | "tool_schema_rejected" | "agent_crashed" | "timed_out" | "unknown";

export type AdapterFactsV17CauseMap = { [key: string]: AdapterFactsV17StopCause };

export type AdapterFactsV17OriginRule = {
  prompt?: AdapterFactsV17Text;
  match?: { [key: string]: unknown };
  from: AdapterFactsV17Text;
  data?: { [key: string]: AdapterFactsV17Text };
};

export type AdapterFactsV17HookRule = {
  kind: string;
  data?: AdapterFactsV17DataTemplate;
  origin?: {
    join?: {
      payload: AdapterFactsV17Text;
      transcript: AdapterFactsV17Text;
    };
    rules: Array<AdapterFactsV17OriginRule>;
    otherwise: AdapterFactsV17Text;
  };
  call?: "kind" | "detail";
  stop?: boolean;
  cause?: {
    field: AdapterFactsV17Text;
    values: AdapterFactsV17CauseMap;
    otherwise: AdapterFactsV17StopCause;
  };
  state?: {
    field: AdapterFactsV17Text;
    values: { [key: string]: "working" | "waiting" | "finished" };
  };
};

export type AdapterFactsV17Operation = {
  readBy: AdapterFactsV17Text;
  conformance: AdapterFactsV17Text;
};

export type AdapterFactsV17MarkerMap = { [key: string]: AdapterFactsV17Text };

export type AdapterFactsV17RetryCause = "overloaded" | "rate_limited" | "server_error" | "connection" | "unknown";

export type AdapterFactsV17RuleLoadEntry = {
  versions: Array<AdapterFactsV17Version>;
  source: AdapterFactsV17Text;
  home: {
    dir: AdapterFactsV17Text;
    env?: AdapterFactsV17Text;
  };
  walk: {
    from: "root" | "project";
    markers?: Array<AdapterFactsV17Text>;
    markersKey?: AdapterFactsV17Text;
  };
  sets: Array<{
    name: AdapterFactsV17Text;
    files: Array<AdapterFactsV17Text>;
    pick: "all" | "first";
    moreKey?: AdapterFactsV17Text;
  }>;
  user: {
    name: AdapterFactsV17Text;
    files: Array<AdapterFactsV17Text>;
    pick: "all" | "first";
    moreKey?: AdapterFactsV17Text;
  };
  setting: {
    name: AdapterFactsV17Text;
    file: AdapterFactsV17Text;
    keys: Array<AdapterFactsV17Text>;
    default: AdapterFactsV17Text;
  } | null;
  modes: { [key: string]: {
    sets: Array<AdapterFactsV17Text>;
    shadows?: { [key: string]: AdapterFactsV17Text };
    user: boolean;
  } };
  cap: {
    maxBytes: number;
    per: "file" | "project";
    past: "cut" | "skipped";
    key?: AdapterFactsV17Text;
    file?: AdapterFactsV17Text;
  } | null;
  memoryIndex: {
    file: AdapterFactsV17Text;
    maxLines: number;
    maxBytes: number;
  } | null;
  stops: Array<{
    cause: "untrusted";
    file: AdapterFactsV17Text;
    key: AdapterFactsV17Text;
    value: AdapterFactsV17Text;
  }>;
  globCase?: {
    match: "insensitive" | "sensitive";
    from: AdapterFactsV17Version;
  };
  loadEvent: {
    hook: AdapterFactsV17Text;
    file: AdapterFactsV17Text;
    reason?: AdapterFactsV17Text;
    silent?: Array<AdapterFactsV17Text>;
  } | null;
};

export type AdapterFactsV17ToolResultEntry = {
  versions: Array<AdapterFactsV17Version>;
  result: {
    chars?: number;
    tokens?: number;
    bytes?: number;
    past: AdapterFactsV17Text;
  };
  error: {
    chars?: number;
    tokens?: number;
    bytes?: number;
    past: AdapterFactsV17Text;
  };
  source: AdapterFactsV17Text;
};

export type AdapterFactsV17McpHandshakeEntry = {
  versions: Array<AdapterFactsV17Version>;
  revision: string;
  request: string;
};

/** adapter.facts@17 */
export interface AdapterFactsV17 {
  schema: "adapter.facts@16";
  versions: Array<AdapterFactsV17Version>;
  agent: string;
  hookTimeouts: {
    readBy: AdapterFactsV17Text;
    conformance: AdapterFactsV17Text;
    defaultMs?: number | null;
    perHook?: { [key: string]: number };
  };
  routes?: {
    network: {
      readBy: AdapterFactsV17Text;
      measured: AdapterFactsV17Text;
      hookOverheadMs: number;
      failOpenMs: number;
    };
  };
  continuation: {
    readBy: AdapterFactsV17Text;
    conformance: AdapterFactsV17Text;
    cap?: number;
    field?: AdapterFactsV17Text;
  };
  launch: {
    readBy: AdapterFactsV17Text;
    conformance: AdapterFactsV17Text;
    session?: {
      readBy?: AdapterFactsV17Text;
      args: AdapterFactsV17Texts;
    };
    resume?: {
      readBy: AdapterFactsV17Text;
      args: AdapterFactsV17Texts;
    };
    readOnlyJob?: {
      readBy?: AdapterFactsV17Text;
      args: AdapterFactsV17Texts;
      prompt: AdapterFactsV17Text;
    };
    started?: {
      readBy?: AdapterFactsV17Text;
      args: AdapterFactsV17Texts;
      asks: AdapterFactsV17Text;
      modes: AdapterFactsV17TextMap;
      skipping: AdapterFactsV17Texts;
      skippingBy?: {
        readBy?: AdapterFactsV17Text;
        versions: { [key: string]: AdapterFactsV17Texts };
      };
      nested: AdapterFactsV17Texts;
      home: AdapterFactsV17Text;
      defaultHome: AdapterFactsV17Text;
      trust?: {
        readBy?: AdapterFactsV17Text;
        file: AdapterFactsV17Text;
        homeFile: AdapterFactsV17Text;
        set: AdapterFactsV17Text;
      };
    };
  };
  sandbox?: {
    readBy: AdapterFactsV17Text;
    conformance: AdapterFactsV17Text;
    versions: { [key: string]: {
      settings?: AdapterFactsV17Text;
      args?: AdapterFactsV17Texts;
      modes?: AdapterFactsV17TextMap;
      walls: {
        writes?: AdapterFactsV17Text;
        credentials?: AdapterFactsV17Text;
        network?: AdapterFactsV17Text;
      };
      wayOut: {
        call: AdapterFactsV17Text;
        setting: AdapterFactsV17Text;
        off: boolean;
      };
    } };
  };
  modelFamily: {
    readBy: AdapterFactsV17Text;
    conformance: AdapterFactsV17Text;
    families: AdapterFactsV17TextMap;
  };
  billing: {
    readBy: AdapterFactsV17Text;
    conformance: AdapterFactsV17Text;
    apiKeyVariables: AdapterFactsV17Texts;
  };
  usage: {
    readBy: AdapterFactsV17Text;
    conformance: AdapterFactsV17Text;
    cost: "reported" | "estimated" | "unpriced";
    costFrom: AdapterFactsV17Text;
    tokens: AdapterFactsV17Text;
  };
  questionTools: {
    readBy: AdapterFactsV17Text;
    conformance: AdapterFactsV17Text;
    tools: AdapterFactsV17Texts;
    hook?: AdapterFactsV17Text;
  };
  slashCommands?: {
    readBy: AdapterFactsV17Text;
    commands: AdapterFactsV17Texts;
  };
  transcripts: {
    readBy: AdapterFactsV17Text;
    conformance: AdapterFactsV17Text;
    home: Array<AdapterFactsV17Text>;
    path: AdapterFactsV17Text;
    archived?: AdapterFactsV17Text;
  };
  appLinks: {
    readBy: AdapterFactsV17Text;
    conformance: AdapterFactsV17Text;
    open: AdapterFactsV17Text;
  };
  errorTexts: {
    readBy: AdapterFactsV17Text;
    conformance: AdapterFactsV17Text;
    causes: AdapterFactsV17CauseMap;
  };
  events: {
    readBy: AdapterFactsV17Text;
    conformance: AdapterFactsV17Text;
    versions: { [key: string]: { [key: string]: AdapterFactsV17Payload } };
  };
  mapping: {
    readBy: AdapterFactsV17Text;
    conformance: AdapterFactsV17Text;
    common: AdapterFactsV17DataTemplate;
    SessionStart?: AdapterFactsV17HookRule;
    UserPromptSubmit?: AdapterFactsV17HookRule;
    PreToolUse?: AdapterFactsV17HookRule;
    PermissionRequest?: AdapterFactsV17HookRule;
    PostToolUse?: AdapterFactsV17HookRule;
    PostToolUseFailure?: AdapterFactsV17HookRule;
    Stop?: AdapterFactsV17HookRule;
    StopFailure?: AdapterFactsV17HookRule;
    SessionEnd?: AdapterFactsV17HookRule;
    SubagentStart?: AdapterFactsV17HookRule;
    SubagentStop?: AdapterFactsV17HookRule;
    TaskCreated?: AdapterFactsV17HookRule;
    TaskCompleted?: AdapterFactsV17HookRule;
    Notification?: AdapterFactsV17HookRule;
    Elicitation?: AdapterFactsV17HookRule;
    ElicitationResult?: AdapterFactsV17HookRule;
    TeammateIdle?: AdapterFactsV17HookRule;
    WorktreeCreate?: AdapterFactsV17HookRule;
    WorktreeRemove?: AdapterFactsV17HookRule;
    PreCompact?: AdapterFactsV17HookRule;
    PostCompact?: AdapterFactsV17HookRule;
    Interrupt?: AdapterFactsV17HookRule;
    sessionStart?: AdapterFactsV17HookRule;
    sessionEnd?: AdapterFactsV17HookRule;
    preToolUse?: AdapterFactsV17HookRule;
    postToolUse?: AdapterFactsV17HookRule;
    stop?: AdapterFactsV17HookRule;
  };
  toolKinds: {
    readBy: AdapterFactsV17Text;
    conformance: AdapterFactsV17Text;
    tools: { [key: string]: AdapterFactsV17ToolKind };
    prefixes?: { [key: string]: AdapterFactsV17ToolKind };
    otherwise: AdapterFactsV17ToolKind;
  };
  toolDetail?: {
    readBy: AdapterFactsV17Text;
    conformance: AdapterFactsV17Text;
    command?: AdapterFactsV17TextMap;
    paths?: AdapterFactsV17TextMap;
    mcp?: {
      tool: AdapterFactsV17Text;
    };
  };
  patch?: {
    readBy: AdapterFactsV17Text;
    conformance: AdapterFactsV17Text;
    tools: AdapterFactsV17Texts;
    command: AdapterFactsV17Text;
    shell: AdapterFactsV17Text;
  };
  turnWithoutPrompt?: {
    readBy: AdapterFactsV17Text;
    conformance: AdapterFactsV17Text;
    payloadField: AdapterFactsV17Text;
    startedBy: AdapterFactsV17Texts;
    turnEntry: AdapterFactsV17Text;
    turnField: AdapterFactsV17Text;
    messageRole: {
      path: AdapterFactsV17Text;
      value: AdapterFactsV17Text;
    };
    messageText: AdapterFactsV17Text;
    values: AdapterFactsV17MarkerMap;
    otherwise: AdapterFactsV17Text;
  };
  process?: {
    readBy: AdapterFactsV17Text;
    binary: AdapterFactsV17Text;
    commandLines?: AdapterFactsV17Texts;
  };
  signIn?: {
    readBy: AdapterFactsV17Text;
    conformance: AdapterFactsV17Text;
    args: AdapterFactsV17Texts;
    files?: Array<string>;
    signedIn: AdapterFactsV17Text;
  };
  stop?: {
    readBy: AdapterFactsV17Text;
    conformance: AdapterFactsV17Text;
    turn: {
      payload: AdapterFactsV17Text;
      transcript: AdapterFactsV17Text;
      elsewhere?: AdapterFactsV17Text;
    };
    cause: {
      readBy?: AdapterFactsV17Text;
      payload?: {
        field: AdapterFactsV17Text;
        values: AdapterFactsV17CauseMap;
        reasons?: AdapterFactsV17TextMap;
      };
      errors?: {
        match: AdapterFactsV17Match;
        field: AdapterFactsV17Text;
        values: AdapterFactsV17CauseMap;
      };
      details?: {
        payload: AdapterFactsV17Text;
        errors: AdapterFactsV17Text;
        values: { [key: string]: Array<{
          contains: AdapterFactsV17Text;
          cause: AdapterFactsV17StopCause;
        }> };
      };
      rateLimits?: {
        match: AdapterFactsV17Match;
        reached: AdapterFactsV17Text;
        windows: AdapterFactsV17Texts;
        used: AdapterFactsV17Text;
        resetsAt: AdapterFactsV17Text;
        toMs: number;
        spent: AdapterFactsV17StopCause;
        withoutReset: AdapterFactsV17StopCause;
      };
      spentWindow?: {
        readBy: AdapterFactsV17Text;
        conformance: AdapterFactsV17Text;
        errors: AdapterFactsV17Texts;
        share: number;
      };
      otherwise: AdapterFactsV17StopCause;
    };
    usage: {
      readBy?: AdapterFactsV17Text;
      covers: "turn" | "session";
      records: {
        match: AdapterFactsV17Match;
        has: AdapterFactsV17Text;
        skip?: AdapterFactsV17Match;
        once?: AdapterFactsV17Text;
      };
      take: "sum" | "last";
      counts: {
        input: AdapterFactsV17Texts;
        cached: AdapterFactsV17Texts;
        output: AdapterFactsV17Texts;
      };
      exact: boolean;
      model: {
        record?: AdapterFactsV17Text;
        payload?: AdapterFactsV17Text;
      };
      contextFill?: {
        used: AdapterFactsV17Texts;
        window: AdapterFactsV17Text;
      };
    };
  };
  jobResult?: {
    readBy: AdapterFactsV17Text;
    conformance: AdapterFactsV17Text;
    field: AdapterFactsV17Text;
    versions: { [key: string]: {
      stops: AdapterFactsV17CauseMap;
    } };
    source: AdapterFactsV17Text;
  };
  readUsage?: AdapterFactsV17Operation;
  taskList?: {
    readBy: AdapterFactsV17Text;
    conformance: AdapterFactsV17Text;
    tool: AdapterFactsV17Text;
    items: AdapterFactsV17Text;
    text: AdapterFactsV17Text;
    status: AdapterFactsV17Text;
    open: AdapterFactsV17Texts;
  };
  tokenizer?: {
    readBy: AdapterFactsV17Text;
    conformance: AdapterFactsV17Text;
    name: AdapterFactsV17Text;
    package: AdapterFactsV17Text;
    version: AdapterFactsV17Version;
  };
  mods?: {
    readBy: AdapterFactsV17Text;
    conformance: AdapterFactsV17Text;
    since: {
      terminal: AdapterFactsV17Version;
      desktop: AdapterFactsV17Version;
    };
    validate: {
      args: AdapterFactsV17Texts;
      hooks: AdapterFactsV17Text;
      calls: AdapterFactsV17Text;
    };
    overrides: {
      event: AdapterFactsV17Text;
      past: AdapterFactsV17Text;
    };
    promptCalls: AdapterFactsV17Texts;
    holdsWhen: Array<{
      case: "managed" | "login" | "plan" | "interactive";
      text: AdapterFactsV17Text;
      subscriptionTypes?: AdapterFactsV17Texts;
      mode?: AdapterFactsV17Text;
      since?: AdapterFactsV17Version;
      tools?: AdapterFactsV17Texts;
    }>;
  };
  contextOutput?: {
    readBy: AdapterFactsV17Text;
    conformance: AdapterFactsV17Text;
    capChars: number;
    previewChars: number;
    versions: Array<AdapterFactsV17Version>;
    source: AdapterFactsV17Text;
    events: { [key: string]: {
      additionalContext: AdapterFactsV17Reach;
      systemMessage: AdapterFactsV17Reach;
      stdout: AdapterFactsV17Reach;
      stderr: AdapterFactsV17Reach;
      stderrOnBlock: AdapterFactsV17Reach;
    } };
  };
  classifyStop?: AdapterFactsV17Operation;
  skills?: AdapterFactsV17Operation;
  entries?: {
    readBy?: string;
    name: string;
    home?: string;
    mcp?: {
      file: string;
      format: "json" | "toml";
      key: string;
      perProject?: string;
      transports: {
        stdio?: {
          type?: string;
          fields: Array<string>;
          names?: { [key: string]: string };
          commandArray?: boolean;
        };
        http?: {
          type?: string;
          fields: Array<string>;
          names?: { [key: string]: string };
          commandArray?: boolean;
        };
      };
      refused: Array<{
        transport: "stdio" | "http";
        field: string;
        reason?: string;
      }>;
      list?: Array<string>;
    };
    skills?: {
      write: string;
      readFrom: Array<string>;
    };
  };
  daemon?: {
    readBy?: string;
    restart: Array<string>;
    picksUp: { [key: string]: {
      "hooks.json": boolean;
      mcp_servers: boolean;
      readBy?: string;
    } };
  };
  retries?: {
    readBy: AdapterFactsV17Text;
    conformance: AdapterFactsV17Text;
    match: AdapterFactsV17Match;
    attempt: AdapterFactsV17Text;
    max: AdapterFactsV17Text;
    at: AdapterFactsV17Text;
    id: AdapterFactsV17Text;
    cause: {
      fields: AdapterFactsV17Texts;
      values: { [key: string]: AdapterFactsV17RetryCause };
      otherwise: AdapterFactsV17RetryCause;
    };
    reply: AdapterFactsV17Match;
    source: AdapterFactsV17Text;
  };
  ruleLoad: {
    readBy: AdapterFactsV17Text;
    conformance: AdapterFactsV17Text;
    entries: Array<AdapterFactsV17RuleLoadEntry>;
  };
  toolResult: {
    readBy: AdapterFactsV17Text;
    conformance: AdapterFactsV17Text;
    tokenizer: {
      name: AdapterFactsV17Text;
      package: AdapterFactsV17Text;
      version: AdapterFactsV17Version;
      readBy: AdapterFactsV17Text;
    };
    entries: Array<AdapterFactsV17ToolResultEntry>;
  };
  toolLoading?: {
    readBy: AdapterFactsV17Text;
    conformance: AdapterFactsV17Text;
    entries: Array<{
      versions: Array<AdapterFactsV17Version>;
      way: "whole" | "search" | "unread";
      instructionsCutChars: number | null;
      mark: {
        field: AdapterFactsV17Text;
        key: AdapterFactsV17Text;
        value: boolean;
      } | null;
      source: AdapterFactsV17Text;
    }>;
  };
  mcpHandshake: {
    readBy: AdapterFactsV17Text;
    conformance: AdapterFactsV17Text;
    entries: Array<AdapterFactsV17McpHandshakeEntry>;
  };
}

export type AdapterFactsV2Text = string;

export type AdapterFactsV2Match = { [key: string]: unknown };

export type AdapterFactsV2Texts = Array<AdapterFactsV2Text>;

export type AdapterFactsV2Version = string;

export type AdapterFactsV2TextMap = { [key: string]: AdapterFactsV2Text };

export type AdapterFactsV2DataTemplate = { [key: string]: AdapterFactsV2Text };

export type AdapterFactsV2FieldTypes = { [key: string]: string };

export type AdapterFactsV2Payload = {
  required: AdapterFactsV2FieldTypes;
  optional: AdapterFactsV2FieldTypes;
  tools?: { [key: string]: AdapterFactsV2FieldTypes };
};

export type AdapterFactsV2ToolKind = "shell" | "read" | "edit" | "write" | "search" | "fetch" | "mcp" | "unknown";

export type AdapterFactsV2StopCause = "sign_in_required" | "token_refresh_failed" | "plan_window_spent" | "rate_limited" | "refusal" | "max_turns" | "context_overflow" | "tool_schema_rejected" | "agent_crashed" | "timed_out" | "unknown";

export type AdapterFactsV2CauseMap = { [key: string]: AdapterFactsV2StopCause };

export type AdapterFactsV2OriginRule = {
  prompt?: AdapterFactsV2Text;
  match?: { [key: string]: unknown };
  from: AdapterFactsV2Text;
};

export type AdapterFactsV2HookRule = {
  moment?: "SessionStart" | "UserPromptSubmit" | "PreToolUse" | "PostToolUse" | "Stop" | "SessionEnd" | "PermissionRequest";
  kind: string;
  data?: AdapterFactsV2DataTemplate;
  origin?: {
    join?: {
      payload: AdapterFactsV2Text;
      transcript: AdapterFactsV2Text;
    };
    rules: Array<AdapterFactsV2OriginRule>;
    otherwise: AdapterFactsV2Text;
  };
  call?: "kind" | "detail";
  stop?: boolean;
  cause?: {
    field: AdapterFactsV2Text;
    values: AdapterFactsV2CauseMap;
    otherwise: AdapterFactsV2StopCause;
  };
};

export type AdapterFactsV2Operation = {
  readBy: AdapterFactsV2Text;
  conformance: AdapterFactsV2Text;
};

export type AdapterFactsV2MarkerMap = { [key: string]: AdapterFactsV2Text };

/** adapter.facts@2 */
export interface AdapterFactsV2 {
  schema: "adapter.facts@2";
  versions: Array<AdapterFactsV2Version>;
  agent: string;
  hookTimeouts: {
    readBy: AdapterFactsV2Text;
    conformance: AdapterFactsV2Text;
    defaultMs?: number | null;
    perHook?: { [key: string]: number };
  };
  continuation: {
    readBy: AdapterFactsV2Text;
    conformance: AdapterFactsV2Text;
    cap?: number;
    field?: AdapterFactsV2Text;
    hook?: AdapterFactsV2Text;
  };
  launch: {
    readBy: AdapterFactsV2Text;
    conformance: AdapterFactsV2Text;
    session?: {
      readBy?: AdapterFactsV2Text;
      args: AdapterFactsV2Texts;
    };
    readOnlyJob?: {
      readBy?: AdapterFactsV2Text;
      args: AdapterFactsV2Texts;
      prompt: AdapterFactsV2Text;
    };
  };
  modelFamily: {
    readBy: AdapterFactsV2Text;
    conformance: AdapterFactsV2Text;
    families: AdapterFactsV2TextMap;
  };
  billing: {
    readBy: AdapterFactsV2Text;
    conformance: AdapterFactsV2Text;
    apiKeyVariables: AdapterFactsV2Texts;
  };
  usage: {
    readBy: AdapterFactsV2Text;
    conformance: AdapterFactsV2Text;
    cost: "reported" | "estimated" | "unpriced";
    costFrom: AdapterFactsV2Text;
    tokens: AdapterFactsV2Text;
  };
  questionTools: {
    readBy: AdapterFactsV2Text;
    conformance: AdapterFactsV2Text;
    tools: AdapterFactsV2Texts;
  };
  transcripts: {
    readBy: AdapterFactsV2Text;
    anywhere?: boolean;
    conformance: AdapterFactsV2Text;
    home: Array<AdapterFactsV2Text>;
    path: AdapterFactsV2Text;
  };
  appLinks: {
    readBy: AdapterFactsV2Text;
    conformance: AdapterFactsV2Text;
    open: AdapterFactsV2Text;
  };
  errorTexts: {
    readBy: AdapterFactsV2Text;
    conformance: AdapterFactsV2Text;
    causes: AdapterFactsV2CauseMap;
  };
  events: {
    readBy: AdapterFactsV2Text;
    conformance: AdapterFactsV2Text;
    versions: { [key: string]: { [key: string]: AdapterFactsV2Payload } };
  };
  mapping: {
    readBy: AdapterFactsV2Text;
    conformance: AdapterFactsV2Text;
    common: AdapterFactsV2DataTemplate;
    SessionStart?: AdapterFactsV2HookRule;
    UserPromptSubmit?: AdapterFactsV2HookRule;
    PreToolUse?: AdapterFactsV2HookRule;
    PermissionRequest?: AdapterFactsV2HookRule;
    PostToolUse?: AdapterFactsV2HookRule;
    PostToolUseFailure?: AdapterFactsV2HookRule;
    Stop?: AdapterFactsV2HookRule;
    StopFailure?: AdapterFactsV2HookRule;
    SessionEnd?: AdapterFactsV2HookRule;
    SubagentStart?: AdapterFactsV2HookRule;
    SubagentStop?: AdapterFactsV2HookRule;
    TaskCreated?: AdapterFactsV2HookRule;
    TaskCompleted?: AdapterFactsV2HookRule;
    TeammateIdle?: AdapterFactsV2HookRule;
    WorktreeCreate?: AdapterFactsV2HookRule;
    WorktreeRemove?: AdapterFactsV2HookRule;
    PreCompact?: AdapterFactsV2HookRule;
    PostCompact?: AdapterFactsV2HookRule;
    Interrupt?: AdapterFactsV2HookRule;
    sessionStart?: AdapterFactsV2HookRule;
    sessionEnd?: AdapterFactsV2HookRule;
    preToolUse?: AdapterFactsV2HookRule;
    postToolUse?: AdapterFactsV2HookRule;
    stop?: AdapterFactsV2HookRule;
    session_start?: AdapterFactsV2HookRule;
    session_shutdown?: AdapterFactsV2HookRule;
    input?: AdapterFactsV2HookRule;
    tool_call?: AdapterFactsV2HookRule;
    tool_result?: AdapterFactsV2HookRule;
    agent_start?: AdapterFactsV2HookRule;
    agent_end?: AdapterFactsV2HookRule;
    agent_before_settle?: AdapterFactsV2HookRule;
    agent_settled?: AdapterFactsV2HookRule;
  };
  toolKinds: {
    readBy: AdapterFactsV2Text;
    conformance: AdapterFactsV2Text;
    tools: { [key: string]: AdapterFactsV2ToolKind };
    prefixes?: { [key: string]: AdapterFactsV2ToolKind };
    otherwise: AdapterFactsV2ToolKind;
  };
  toolDetail?: {
    readBy: AdapterFactsV2Text;
    conformance: AdapterFactsV2Text;
    command?: AdapterFactsV2TextMap;
    paths?: AdapterFactsV2TextMap;
    mcp?: {
      tool: AdapterFactsV2Text;
    };
  };
  patch?: {
    readBy: AdapterFactsV2Text;
    conformance: AdapterFactsV2Text;
    tools: AdapterFactsV2Texts;
    command: AdapterFactsV2Text;
    shell: AdapterFactsV2Text;
  };
  turnWithoutPrompt?: {
    readBy: AdapterFactsV2Text;
    conformance: AdapterFactsV2Text;
    payloadField: AdapterFactsV2Text;
    startedBy: AdapterFactsV2Texts;
    turnEntry: AdapterFactsV2Text;
    turnField: AdapterFactsV2Text;
    messageRole: {
      path: AdapterFactsV2Text;
      value: AdapterFactsV2Text;
    };
    messageText: AdapterFactsV2Text;
    values: AdapterFactsV2MarkerMap;
    otherwise: AdapterFactsV2Text;
  };
  signIn?: {
    readBy: AdapterFactsV2Text;
    conformance: AdapterFactsV2Text;
    args: AdapterFactsV2Texts;
    signedIn: AdapterFactsV2Text;
  };
  stop?: {
    readBy: AdapterFactsV2Text;
    conformance: AdapterFactsV2Text;
    turn: {
      payload: AdapterFactsV2Text;
      transcript: AdapterFactsV2Text;
      elsewhere?: AdapterFactsV2Text;
    };
    cause: {
      readBy?: AdapterFactsV2Text;
      payload?: {
        field: AdapterFactsV2Text;
        values: AdapterFactsV2CauseMap;
      };
      errors?: {
        match: AdapterFactsV2Match;
        field: AdapterFactsV2Text;
        values: AdapterFactsV2CauseMap;
      };
      rateLimits?: {
        match: AdapterFactsV2Match;
        reached: AdapterFactsV2Text;
        windows: AdapterFactsV2Texts;
        used: AdapterFactsV2Text;
        resetsAt: AdapterFactsV2Text;
        toMs: number;
        spent: AdapterFactsV2StopCause;
        withoutReset: AdapterFactsV2StopCause;
      };
      otherwise: AdapterFactsV2StopCause;
    };
    usage: {
      readBy?: AdapterFactsV2Text;
      covers: "turn" | "session";
      records: {
        match: AdapterFactsV2Match;
        has: AdapterFactsV2Text;
        skip?: AdapterFactsV2Match;
        once?: AdapterFactsV2Text;
      };
      take: "sum" | "last";
      counts: {
        input: AdapterFactsV2Texts;
        cached: AdapterFactsV2Texts;
        output: AdapterFactsV2Texts;
      };
      exact: boolean;
      model: {
        record?: AdapterFactsV2Text;
        payload?: AdapterFactsV2Text;
      };
      contextFill?: {
        used: AdapterFactsV2Texts;
        window: AdapterFactsV2Text;
      };
    };
  };
  readUsage?: AdapterFactsV2Operation;
  classifyStop?: AdapterFactsV2Operation;
  skills?: AdapterFactsV2Operation;
  install?: {
    readBy: AdapterFactsV2Text;
    conformance: AdapterFactsV2Text;
    source: AdapterFactsV2Text;
  };
  entries?: {
    readBy?: string;
    name: string;
    home?: string;
    mcp?: {
      file: string;
      format: "json" | "toml";
      key: string;
      perProject?: string;
      transports: {
        stdio?: {
          type?: string;
          fields: Array<string>;
          names?: { [key: string]: string };
          commandArray?: boolean;
        };
        http?: {
          type?: string;
          fields: Array<string>;
          names?: { [key: string]: string };
          commandArray?: boolean;
        };
      };
      refused: Array<{
        transport: "stdio" | "http";
        field: string;
        reason?: string;
      }>;
      list?: Array<string>;
    };
    skills?: {
      write: string;
      readFrom: Array<string>;
    };
  };
  daemon?: {
    readBy?: string;
    restart: Array<string>;
    picksUp: { [key: string]: {
      "hooks.json": boolean;
      mcp_servers: boolean;
      readBy?: string;
    } };
  };
}

export type AdapterFactsV3Text = string;

export type AdapterFactsV3Match = { [key: string]: unknown };

export type AdapterFactsV3Texts = Array<AdapterFactsV3Text>;

export type AdapterFactsV3Version = string;

export type AdapterFactsV3TextMap = { [key: string]: AdapterFactsV3Text };

export type AdapterFactsV3DataTemplate = { [key: string]: AdapterFactsV3Text };

export type AdapterFactsV3FieldTypes = { [key: string]: string };

export type AdapterFactsV3Payload = {
  required: AdapterFactsV3FieldTypes;
  optional: AdapterFactsV3FieldTypes;
  tools?: { [key: string]: AdapterFactsV3FieldTypes };
};

export type AdapterFactsV3ToolKind = "shell" | "read" | "edit" | "write" | "search" | "fetch" | "mcp" | "unknown";

export type AdapterFactsV3StopCause = "sign_in_required" | "token_refresh_failed" | "plan_window_spent" | "rate_limited" | "refusal" | "max_turns" | "context_overflow" | "tool_schema_rejected" | "agent_crashed" | "timed_out" | "unknown";

export type AdapterFactsV3CauseMap = { [key: string]: AdapterFactsV3StopCause };

export type AdapterFactsV3OriginRule = {
  prompt?: AdapterFactsV3Text;
  match?: { [key: string]: unknown };
  from: AdapterFactsV3Text;
};

export type AdapterFactsV3HookRule = {
  kind: string;
  data?: AdapterFactsV3DataTemplate;
  origin?: {
    join?: {
      payload: AdapterFactsV3Text;
      transcript: AdapterFactsV3Text;
    };
    rules: Array<AdapterFactsV3OriginRule>;
    otherwise: AdapterFactsV3Text;
  };
  call?: "kind" | "detail";
  stop?: boolean;
  cause?: {
    field: AdapterFactsV3Text;
    values: AdapterFactsV3CauseMap;
    otherwise: AdapterFactsV3StopCause;
  };
};

export type AdapterFactsV3Operation = {
  readBy: AdapterFactsV3Text;
  conformance: AdapterFactsV3Text;
};

export type AdapterFactsV3MarkerMap = { [key: string]: AdapterFactsV3Text };

/** adapter.facts@3 */
export interface AdapterFactsV3 {
  schema: "adapter.facts@3";
  versions: Array<AdapterFactsV3Version>;
  agent: string;
  hookTimeouts: {
    readBy: AdapterFactsV3Text;
    conformance: AdapterFactsV3Text;
    defaultMs?: number | null;
    perHook?: { [key: string]: number };
  };
  continuation: {
    readBy: AdapterFactsV3Text;
    conformance: AdapterFactsV3Text;
    cap?: number;
    field?: AdapterFactsV3Text;
    hook?: AdapterFactsV3Text;
  };
  launch: {
    readBy: AdapterFactsV3Text;
    conformance: AdapterFactsV3Text;
    session?: {
      readBy?: AdapterFactsV3Text;
      args: AdapterFactsV3Texts;
    };
    readOnlyJob?: {
      readBy?: AdapterFactsV3Text;
      args: AdapterFactsV3Texts;
      prompt: AdapterFactsV3Text;
    };
  };
  modelFamily: {
    readBy: AdapterFactsV3Text;
    conformance: AdapterFactsV3Text;
    families: AdapterFactsV3TextMap;
  };
  billing: {
    readBy: AdapterFactsV3Text;
    conformance: AdapterFactsV3Text;
    apiKeyVariables: AdapterFactsV3Texts;
  };
  usage: {
    readBy: AdapterFactsV3Text;
    conformance: AdapterFactsV3Text;
    cost: "reported" | "estimated" | "unpriced";
    costFrom: AdapterFactsV3Text;
    tokens: AdapterFactsV3Text;
  };
  questionTools: {
    readBy: AdapterFactsV3Text;
    conformance: AdapterFactsV3Text;
    tools: AdapterFactsV3Texts;
  };
  transcripts: {
    readBy: AdapterFactsV3Text;
    conformance: AdapterFactsV3Text;
    home: Array<AdapterFactsV3Text>;
    path: AdapterFactsV3Text;
  };
  appLinks: {
    readBy: AdapterFactsV3Text;
    conformance: AdapterFactsV3Text;
    open: AdapterFactsV3Text;
  };
  errorTexts: {
    readBy: AdapterFactsV3Text;
    conformance: AdapterFactsV3Text;
    causes: AdapterFactsV3CauseMap;
  };
  events: {
    readBy: AdapterFactsV3Text;
    conformance: AdapterFactsV3Text;
    versions: { [key: string]: { [key: string]: AdapterFactsV3Payload } };
  };
  mapping: {
    readBy: AdapterFactsV3Text;
    conformance: AdapterFactsV3Text;
    common: AdapterFactsV3DataTemplate;
    SessionStart?: AdapterFactsV3HookRule;
    UserPromptSubmit?: AdapterFactsV3HookRule;
    PreToolUse?: AdapterFactsV3HookRule;
    PermissionRequest?: AdapterFactsV3HookRule;
    PostToolUse?: AdapterFactsV3HookRule;
    PostToolUseFailure?: AdapterFactsV3HookRule;
    Stop?: AdapterFactsV3HookRule;
    StopFailure?: AdapterFactsV3HookRule;
    SessionEnd?: AdapterFactsV3HookRule;
    SubagentStart?: AdapterFactsV3HookRule;
    SubagentStop?: AdapterFactsV3HookRule;
    TaskCreated?: AdapterFactsV3HookRule;
    TaskCompleted?: AdapterFactsV3HookRule;
    TeammateIdle?: AdapterFactsV3HookRule;
    WorktreeCreate?: AdapterFactsV3HookRule;
    WorktreeRemove?: AdapterFactsV3HookRule;
    PreCompact?: AdapterFactsV3HookRule;
    PostCompact?: AdapterFactsV3HookRule;
    Interrupt?: AdapterFactsV3HookRule;
    sessionStart?: AdapterFactsV3HookRule;
    sessionEnd?: AdapterFactsV3HookRule;
    preToolUse?: AdapterFactsV3HookRule;
    postToolUse?: AdapterFactsV3HookRule;
    stop?: AdapterFactsV3HookRule;
    session_start?: AdapterFactsV3HookRule;
    session_shutdown?: AdapterFactsV3HookRule;
    input?: AdapterFactsV3HookRule;
    tool_call?: AdapterFactsV3HookRule;
    tool_result?: AdapterFactsV3HookRule;
    agent_start?: AdapterFactsV3HookRule;
    agent_end?: AdapterFactsV3HookRule;
    agent_before_settle?: AdapterFactsV3HookRule;
    agent_settled?: AdapterFactsV3HookRule;
    "agent.turn.before"?: AdapterFactsV3HookRule;
    "agent.turn.after"?: AdapterFactsV3HookRule;
    "agent.permission.before"?: AdapterFactsV3HookRule;
    "agent.permission.after"?: AdapterFactsV3HookRule;
  };
  toolKinds: {
    readBy: AdapterFactsV3Text;
    conformance: AdapterFactsV3Text;
    tools: { [key: string]: AdapterFactsV3ToolKind };
    prefixes?: { [key: string]: AdapterFactsV3ToolKind };
    otherwise: AdapterFactsV3ToolKind;
  };
  toolDetail?: {
    readBy: AdapterFactsV3Text;
    conformance: AdapterFactsV3Text;
    command?: AdapterFactsV3TextMap;
    paths?: AdapterFactsV3TextMap;
    mcp?: {
      tool: AdapterFactsV3Text;
    };
  };
  patch?: {
    readBy: AdapterFactsV3Text;
    conformance: AdapterFactsV3Text;
    tools: AdapterFactsV3Texts;
    command: AdapterFactsV3Text;
    shell: AdapterFactsV3Text;
  };
  turnWithoutPrompt?: {
    readBy: AdapterFactsV3Text;
    conformance: AdapterFactsV3Text;
    payloadField: AdapterFactsV3Text;
    startedBy: AdapterFactsV3Texts;
    turnEntry: AdapterFactsV3Text;
    turnField: AdapterFactsV3Text;
    messageRole: {
      path: AdapterFactsV3Text;
      value: AdapterFactsV3Text;
    };
    messageText: AdapterFactsV3Text;
    values: AdapterFactsV3MarkerMap;
    otherwise: AdapterFactsV3Text;
  };
  signIn?: {
    readBy: AdapterFactsV3Text;
    conformance: AdapterFactsV3Text;
    args: AdapterFactsV3Texts;
    signedIn: AdapterFactsV3Text;
  };
  stop?: {
    readBy: AdapterFactsV3Text;
    conformance: AdapterFactsV3Text;
    turn: {
      payload: AdapterFactsV3Text;
      transcript: AdapterFactsV3Text;
      elsewhere?: AdapterFactsV3Text;
    };
    cause: {
      readBy?: AdapterFactsV3Text;
      payload?: {
        field: AdapterFactsV3Text;
        values: AdapterFactsV3CauseMap;
      };
      errors?: {
        match: AdapterFactsV3Match;
        field: AdapterFactsV3Text;
        values: AdapterFactsV3CauseMap;
      };
      rateLimits?: {
        match: AdapterFactsV3Match;
        reached: AdapterFactsV3Text;
        windows: AdapterFactsV3Texts;
        used: AdapterFactsV3Text;
        resetsAt: AdapterFactsV3Text;
        toMs: number;
        spent: AdapterFactsV3StopCause;
        withoutReset: AdapterFactsV3StopCause;
      };
      otherwise: AdapterFactsV3StopCause;
    };
    usage: {
      readBy?: AdapterFactsV3Text;
      covers: "turn" | "session";
      records: {
        match: AdapterFactsV3Match;
        has: AdapterFactsV3Text;
        skip?: AdapterFactsV3Match;
        once?: AdapterFactsV3Text;
      };
      take: "sum" | "last";
      counts: {
        input: AdapterFactsV3Texts;
        cached: AdapterFactsV3Texts;
        output: AdapterFactsV3Texts;
      };
      exact: boolean;
      model: {
        record?: AdapterFactsV3Text;
        payload?: AdapterFactsV3Text;
      };
      contextFill?: {
        used: AdapterFactsV3Texts;
        window: AdapterFactsV3Text;
      };
    };
  };
  readUsage?: AdapterFactsV3Operation;
  classifyStop?: AdapterFactsV3Operation;
  skills?: AdapterFactsV3Operation;
  install?: {
    readBy: AdapterFactsV3Text;
    conformance: AdapterFactsV3Text;
    source: AdapterFactsV3Text;
  };
  providers?: { [key: string]: {
    readBy: AdapterFactsV3Text;
    conformance: AdapterFactsV3Text;
    hooks: "own" | "plugin";
    bridge?: string;
    permissions?: AdapterFactsV3Text;
    modelCheck?: AdapterFactsV3Text;
    timeouts?: { [key: string]: number };
  } };
}

export type AdapterFactsV4Text = string;

export type AdapterFactsV4Match = { [key: string]: unknown };

export type AdapterFactsV4Texts = Array<AdapterFactsV4Text>;

export type AdapterFactsV4Version = string;

export type AdapterFactsV4TextMap = { [key: string]: AdapterFactsV4Text };

export type AdapterFactsV4DataTemplate = { [key: string]: AdapterFactsV4Text };

export type AdapterFactsV4FieldTypes = { [key: string]: string };

export type AdapterFactsV4Payload = {
  required: AdapterFactsV4FieldTypes;
  optional: AdapterFactsV4FieldTypes;
  tools?: { [key: string]: AdapterFactsV4FieldTypes };
};

export type AdapterFactsV4ToolKind = "shell" | "read" | "edit" | "write" | "search" | "fetch" | "mcp" | "unknown";

export type AdapterFactsV4StopCause = "sign_in_required" | "token_refresh_failed" | "plan_window_spent" | "rate_limited" | "refusal" | "max_turns" | "context_overflow" | "tool_schema_rejected" | "agent_crashed" | "timed_out" | "unknown";

export type AdapterFactsV4CauseMap = { [key: string]: AdapterFactsV4StopCause };

export type AdapterFactsV4OriginRule = {
  prompt?: AdapterFactsV4Text;
  match?: { [key: string]: unknown };
  from: AdapterFactsV4Text;
};

export type AdapterFactsV4HookRule = {
  kind: string;
  data?: AdapterFactsV4DataTemplate;
  origin?: {
    join?: {
      payload: AdapterFactsV4Text;
      transcript: AdapterFactsV4Text;
    };
    rules: Array<AdapterFactsV4OriginRule>;
    otherwise: AdapterFactsV4Text;
  };
  call?: "kind" | "detail";
  stop?: boolean;
  cause?: {
    field: AdapterFactsV4Text;
    values: AdapterFactsV4CauseMap;
    otherwise: AdapterFactsV4StopCause;
  };
  state?: {
    field: AdapterFactsV4Text;
    values: { [key: string]: "working" | "waiting" | "finished" };
  };
};

export type AdapterFactsV4Operation = {
  readBy: AdapterFactsV4Text;
  conformance: AdapterFactsV4Text;
};

export type AdapterFactsV4MarkerMap = { [key: string]: AdapterFactsV4Text };

/** adapter.facts@4 */
export interface AdapterFactsV4 {
  schema: "adapter.facts@4";
  versions: Array<AdapterFactsV4Version>;
  agent: string;
  hookTimeouts: {
    readBy: AdapterFactsV4Text;
    conformance: AdapterFactsV4Text;
    defaultMs?: number | null;
    perHook?: { [key: string]: number };
  };
  continuation: {
    readBy: AdapterFactsV4Text;
    conformance: AdapterFactsV4Text;
    cap?: number;
    field?: AdapterFactsV4Text;
  };
  launch: {
    readBy: AdapterFactsV4Text;
    conformance: AdapterFactsV4Text;
    session?: {
      readBy?: AdapterFactsV4Text;
      args: AdapterFactsV4Texts;
    };
    readOnlyJob?: {
      readBy?: AdapterFactsV4Text;
      args: AdapterFactsV4Texts;
      prompt: AdapterFactsV4Text;
    };
    started?: {
      readBy?: AdapterFactsV4Text;
      args: AdapterFactsV4Texts;
      asks: AdapterFactsV4Text;
      modes: AdapterFactsV4TextMap;
      skipping: AdapterFactsV4Texts;
      nested: AdapterFactsV4Texts;
      home: AdapterFactsV4Text;
      defaultHome: AdapterFactsV4Text;
      trust?: {
        readBy?: AdapterFactsV4Text;
        file: AdapterFactsV4Text;
        homeFile: AdapterFactsV4Text;
        set: AdapterFactsV4Text;
      };
    };
  };
  sandbox?: {
    readBy: AdapterFactsV4Text;
    conformance: AdapterFactsV4Text;
    versions: { [key: string]: {
      settings?: AdapterFactsV4Text;
      args?: AdapterFactsV4Texts;
      modes?: AdapterFactsV4TextMap;
      walls: {
        writes?: AdapterFactsV4Text;
        credentials?: AdapterFactsV4Text;
        network?: AdapterFactsV4Text;
      };
      wayOut: {
        call: AdapterFactsV4Text;
        setting: AdapterFactsV4Text;
        off: boolean;
      };
    } };
  };
  modelFamily: {
    readBy: AdapterFactsV4Text;
    conformance: AdapterFactsV4Text;
    families: AdapterFactsV4TextMap;
  };
  billing: {
    readBy: AdapterFactsV4Text;
    conformance: AdapterFactsV4Text;
    apiKeyVariables: AdapterFactsV4Texts;
  };
  usage: {
    readBy: AdapterFactsV4Text;
    conformance: AdapterFactsV4Text;
    cost: "reported" | "estimated" | "unpriced";
    costFrom: AdapterFactsV4Text;
    tokens: AdapterFactsV4Text;
  };
  questionTools: {
    readBy: AdapterFactsV4Text;
    conformance: AdapterFactsV4Text;
    tools: AdapterFactsV4Texts;
  };
  transcripts: {
    readBy: AdapterFactsV4Text;
    conformance: AdapterFactsV4Text;
    home: Array<AdapterFactsV4Text>;
    path: AdapterFactsV4Text;
    archived?: AdapterFactsV4Text;
  };
  appLinks: {
    readBy: AdapterFactsV4Text;
    conformance: AdapterFactsV4Text;
    open: AdapterFactsV4Text;
  };
  errorTexts: {
    readBy: AdapterFactsV4Text;
    conformance: AdapterFactsV4Text;
    causes: AdapterFactsV4CauseMap;
  };
  events: {
    readBy: AdapterFactsV4Text;
    conformance: AdapterFactsV4Text;
    versions: { [key: string]: { [key: string]: AdapterFactsV4Payload } };
  };
  mapping: {
    readBy: AdapterFactsV4Text;
    conformance: AdapterFactsV4Text;
    common: AdapterFactsV4DataTemplate;
    SessionStart?: AdapterFactsV4HookRule;
    UserPromptSubmit?: AdapterFactsV4HookRule;
    PreToolUse?: AdapterFactsV4HookRule;
    PermissionRequest?: AdapterFactsV4HookRule;
    PostToolUse?: AdapterFactsV4HookRule;
    PostToolUseFailure?: AdapterFactsV4HookRule;
    Stop?: AdapterFactsV4HookRule;
    StopFailure?: AdapterFactsV4HookRule;
    SessionEnd?: AdapterFactsV4HookRule;
    SubagentStart?: AdapterFactsV4HookRule;
    SubagentStop?: AdapterFactsV4HookRule;
    TaskCreated?: AdapterFactsV4HookRule;
    TaskCompleted?: AdapterFactsV4HookRule;
    Notification?: AdapterFactsV4HookRule;
    Elicitation?: AdapterFactsV4HookRule;
    ElicitationResult?: AdapterFactsV4HookRule;
    TeammateIdle?: AdapterFactsV4HookRule;
    WorktreeCreate?: AdapterFactsV4HookRule;
    WorktreeRemove?: AdapterFactsV4HookRule;
    PreCompact?: AdapterFactsV4HookRule;
    PostCompact?: AdapterFactsV4HookRule;
    Interrupt?: AdapterFactsV4HookRule;
    sessionStart?: AdapterFactsV4HookRule;
    sessionEnd?: AdapterFactsV4HookRule;
    preToolUse?: AdapterFactsV4HookRule;
    postToolUse?: AdapterFactsV4HookRule;
    stop?: AdapterFactsV4HookRule;
  };
  toolKinds: {
    readBy: AdapterFactsV4Text;
    conformance: AdapterFactsV4Text;
    tools: { [key: string]: AdapterFactsV4ToolKind };
    prefixes?: { [key: string]: AdapterFactsV4ToolKind };
    otherwise: AdapterFactsV4ToolKind;
  };
  toolDetail?: {
    readBy: AdapterFactsV4Text;
    conformance: AdapterFactsV4Text;
    command?: AdapterFactsV4TextMap;
    paths?: AdapterFactsV4TextMap;
    mcp?: {
      tool: AdapterFactsV4Text;
    };
  };
  patch?: {
    readBy: AdapterFactsV4Text;
    conformance: AdapterFactsV4Text;
    tools: AdapterFactsV4Texts;
    command: AdapterFactsV4Text;
    shell: AdapterFactsV4Text;
  };
  turnWithoutPrompt?: {
    readBy: AdapterFactsV4Text;
    conformance: AdapterFactsV4Text;
    payloadField: AdapterFactsV4Text;
    startedBy: AdapterFactsV4Texts;
    turnEntry: AdapterFactsV4Text;
    turnField: AdapterFactsV4Text;
    messageRole: {
      path: AdapterFactsV4Text;
      value: AdapterFactsV4Text;
    };
    messageText: AdapterFactsV4Text;
    values: AdapterFactsV4MarkerMap;
    otherwise: AdapterFactsV4Text;
  };
  signIn?: {
    readBy: AdapterFactsV4Text;
    conformance: AdapterFactsV4Text;
    args: AdapterFactsV4Texts;
    signedIn: AdapterFactsV4Text;
  };
  stop?: {
    readBy: AdapterFactsV4Text;
    conformance: AdapterFactsV4Text;
    turn: {
      payload: AdapterFactsV4Text;
      transcript: AdapterFactsV4Text;
      elsewhere?: AdapterFactsV4Text;
    };
    cause: {
      readBy?: AdapterFactsV4Text;
      payload?: {
        field: AdapterFactsV4Text;
        values: AdapterFactsV4CauseMap;
      };
      errors?: {
        match: AdapterFactsV4Match;
        field: AdapterFactsV4Text;
        values: AdapterFactsV4CauseMap;
      };
      rateLimits?: {
        match: AdapterFactsV4Match;
        reached: AdapterFactsV4Text;
        windows: AdapterFactsV4Texts;
        used: AdapterFactsV4Text;
        resetsAt: AdapterFactsV4Text;
        toMs: number;
        spent: AdapterFactsV4StopCause;
        withoutReset: AdapterFactsV4StopCause;
      };
      otherwise: AdapterFactsV4StopCause;
    };
    usage: {
      readBy?: AdapterFactsV4Text;
      covers: "turn" | "session";
      records: {
        match: AdapterFactsV4Match;
        has: AdapterFactsV4Text;
        skip?: AdapterFactsV4Match;
        once?: AdapterFactsV4Text;
      };
      take: "sum" | "last";
      counts: {
        input: AdapterFactsV4Texts;
        cached: AdapterFactsV4Texts;
        output: AdapterFactsV4Texts;
      };
      exact: boolean;
      model: {
        record?: AdapterFactsV4Text;
        payload?: AdapterFactsV4Text;
      };
      contextFill?: {
        used: AdapterFactsV4Texts;
        window: AdapterFactsV4Text;
      };
    };
  };
  readUsage?: AdapterFactsV4Operation;
  taskList?: {
    readBy: AdapterFactsV4Text;
    conformance: AdapterFactsV4Text;
    tool: AdapterFactsV4Text;
    items: AdapterFactsV4Text;
    text: AdapterFactsV4Text;
    status: AdapterFactsV4Text;
    open: AdapterFactsV4Texts;
  };
  tokenizer?: {
    readBy: AdapterFactsV4Text;
    conformance: AdapterFactsV4Text;
    name: AdapterFactsV4Text;
    package: AdapterFactsV4Text;
    version: AdapterFactsV4Version;
  };
  mods?: {
    readBy: AdapterFactsV4Text;
    conformance: AdapterFactsV4Text;
    since: {
      terminal: AdapterFactsV4Version;
      desktop: AdapterFactsV4Version;
    };
    validate: {
      args: AdapterFactsV4Texts;
      hooks: AdapterFactsV4Text;
      calls: AdapterFactsV4Text;
    };
    overrides: {
      event: AdapterFactsV4Text;
      past: AdapterFactsV4Text;
    };
    promptCalls: AdapterFactsV4Texts;
    holdsWhen: Array<{
      case: "managed" | "login" | "plan" | "interactive";
      text: AdapterFactsV4Text;
      subscriptionTypes?: AdapterFactsV4Texts;
      mode?: AdapterFactsV4Text;
      since?: AdapterFactsV4Version;
      tools?: AdapterFactsV4Texts;
    }>;
  };
  classifyStop?: AdapterFactsV4Operation;
  skills?: AdapterFactsV4Operation;
  entries?: {
    readBy?: string;
    name: string;
    home?: string;
    mcp?: {
      file: string;
      format: "json" | "toml";
      key: string;
      perProject?: string;
      transports: {
        stdio?: {
          type?: string;
          fields: Array<string>;
          names?: { [key: string]: string };
          commandArray?: boolean;
        };
        http?: {
          type?: string;
          fields: Array<string>;
          names?: { [key: string]: string };
          commandArray?: boolean;
        };
      };
      refused: Array<{
        transport: "stdio" | "http";
        field: string;
        reason?: string;
      }>;
      list?: Array<string>;
    };
    skills?: {
      write: string;
      readFrom: Array<string>;
    };
  };
  daemon?: {
    readBy?: string;
    restart: Array<string>;
    picksUp: { [key: string]: {
      "hooks.json": boolean;
      mcp_servers: boolean;
      readBy?: string;
    } };
  };
}

export type AdapterFactsV5Text = string;

export type AdapterFactsV5Match = { [key: string]: unknown };

export type AdapterFactsV5Texts = Array<AdapterFactsV5Text>;

export type AdapterFactsV5Version = string;

export type AdapterFactsV5Reach = "model" | "user" | "debug" | "none";

export type AdapterFactsV5TextMap = { [key: string]: AdapterFactsV5Text };

export type AdapterFactsV5DataTemplate = { [key: string]: AdapterFactsV5Text };

export type AdapterFactsV5FieldTypes = { [key: string]: string };

export type AdapterFactsV5Payload = {
  required: AdapterFactsV5FieldTypes;
  optional: AdapterFactsV5FieldTypes;
  tools?: { [key: string]: AdapterFactsV5FieldTypes };
};

export type AdapterFactsV5ToolKind = "shell" | "read" | "edit" | "write" | "search" | "fetch" | "mcp" | "unknown";

export type AdapterFactsV5StopCause = "sign_in_required" | "token_refresh_failed" | "plan_window_spent" | "rate_limited" | "refusal" | "max_turns" | "context_overflow" | "tool_schema_rejected" | "agent_crashed" | "timed_out" | "unknown";

export type AdapterFactsV5CauseMap = { [key: string]: AdapterFactsV5StopCause };

export type AdapterFactsV5OriginRule = {
  prompt?: AdapterFactsV5Text;
  match?: { [key: string]: unknown };
  from: AdapterFactsV5Text;
};

export type AdapterFactsV5HookRule = {
  kind: string;
  data?: AdapterFactsV5DataTemplate;
  origin?: {
    join?: {
      payload: AdapterFactsV5Text;
      transcript: AdapterFactsV5Text;
    };
    rules: Array<AdapterFactsV5OriginRule>;
    otherwise: AdapterFactsV5Text;
  };
  call?: "kind" | "detail";
  stop?: boolean;
  cause?: {
    field: AdapterFactsV5Text;
    values: AdapterFactsV5CauseMap;
    otherwise: AdapterFactsV5StopCause;
  };
  state?: {
    field: AdapterFactsV5Text;
    values: { [key: string]: "working" | "waiting" | "finished" };
  };
};

export type AdapterFactsV5Operation = {
  readBy: AdapterFactsV5Text;
  conformance: AdapterFactsV5Text;
};

export type AdapterFactsV5MarkerMap = { [key: string]: AdapterFactsV5Text };

/** adapter.facts@5 */
export interface AdapterFactsV5 {
  schema: "adapter.facts@5";
  versions: Array<AdapterFactsV5Version>;
  agent: string;
  hookTimeouts: {
    readBy: AdapterFactsV5Text;
    conformance: AdapterFactsV5Text;
    defaultMs?: number | null;
    perHook?: { [key: string]: number };
  };
  routes?: {
    network: {
      readBy: AdapterFactsV5Text;
      measured: AdapterFactsV5Text;
      hookOverheadMs: number;
      failOpenMs: number;
    };
  };
  continuation: {
    readBy: AdapterFactsV5Text;
    conformance: AdapterFactsV5Text;
    cap?: number;
    field?: AdapterFactsV5Text;
  };
  launch: {
    readBy: AdapterFactsV5Text;
    conformance: AdapterFactsV5Text;
    session?: {
      readBy?: AdapterFactsV5Text;
      args: AdapterFactsV5Texts;
    };
    readOnlyJob?: {
      readBy?: AdapterFactsV5Text;
      args: AdapterFactsV5Texts;
      prompt: AdapterFactsV5Text;
    };
    started?: {
      readBy?: AdapterFactsV5Text;
      args: AdapterFactsV5Texts;
      asks: AdapterFactsV5Text;
      modes: AdapterFactsV5TextMap;
      skipping: AdapterFactsV5Texts;
      nested: AdapterFactsV5Texts;
      home: AdapterFactsV5Text;
      defaultHome: AdapterFactsV5Text;
      trust?: {
        readBy?: AdapterFactsV5Text;
        file: AdapterFactsV5Text;
        homeFile: AdapterFactsV5Text;
        set: AdapterFactsV5Text;
      };
    };
  };
  sandbox?: {
    readBy: AdapterFactsV5Text;
    conformance: AdapterFactsV5Text;
    versions: { [key: string]: {
      settings?: AdapterFactsV5Text;
      args?: AdapterFactsV5Texts;
      modes?: AdapterFactsV5TextMap;
      walls: {
        writes?: AdapterFactsV5Text;
        credentials?: AdapterFactsV5Text;
        network?: AdapterFactsV5Text;
      };
      wayOut: {
        call: AdapterFactsV5Text;
        setting: AdapterFactsV5Text;
        off: boolean;
      };
    } };
  };
  modelFamily: {
    readBy: AdapterFactsV5Text;
    conformance: AdapterFactsV5Text;
    families: AdapterFactsV5TextMap;
  };
  billing: {
    readBy: AdapterFactsV5Text;
    conformance: AdapterFactsV5Text;
    apiKeyVariables: AdapterFactsV5Texts;
  };
  usage: {
    readBy: AdapterFactsV5Text;
    conformance: AdapterFactsV5Text;
    cost: "reported" | "estimated" | "unpriced";
    costFrom: AdapterFactsV5Text;
    tokens: AdapterFactsV5Text;
  };
  questionTools: {
    readBy: AdapterFactsV5Text;
    conformance: AdapterFactsV5Text;
    tools: AdapterFactsV5Texts;
  };
  transcripts: {
    readBy: AdapterFactsV5Text;
    conformance: AdapterFactsV5Text;
    home: Array<AdapterFactsV5Text>;
    path: AdapterFactsV5Text;
    archived?: AdapterFactsV5Text;
  };
  appLinks: {
    readBy: AdapterFactsV5Text;
    conformance: AdapterFactsV5Text;
    open: AdapterFactsV5Text;
  };
  errorTexts: {
    readBy: AdapterFactsV5Text;
    conformance: AdapterFactsV5Text;
    causes: AdapterFactsV5CauseMap;
  };
  events: {
    readBy: AdapterFactsV5Text;
    conformance: AdapterFactsV5Text;
    versions: { [key: string]: { [key: string]: AdapterFactsV5Payload } };
  };
  mapping: {
    readBy: AdapterFactsV5Text;
    conformance: AdapterFactsV5Text;
    common: AdapterFactsV5DataTemplate;
    SessionStart?: AdapterFactsV5HookRule;
    UserPromptSubmit?: AdapterFactsV5HookRule;
    PreToolUse?: AdapterFactsV5HookRule;
    PermissionRequest?: AdapterFactsV5HookRule;
    PostToolUse?: AdapterFactsV5HookRule;
    PostToolUseFailure?: AdapterFactsV5HookRule;
    Stop?: AdapterFactsV5HookRule;
    StopFailure?: AdapterFactsV5HookRule;
    SessionEnd?: AdapterFactsV5HookRule;
    SubagentStart?: AdapterFactsV5HookRule;
    SubagentStop?: AdapterFactsV5HookRule;
    TaskCreated?: AdapterFactsV5HookRule;
    TaskCompleted?: AdapterFactsV5HookRule;
    Notification?: AdapterFactsV5HookRule;
    Elicitation?: AdapterFactsV5HookRule;
    ElicitationResult?: AdapterFactsV5HookRule;
    TeammateIdle?: AdapterFactsV5HookRule;
    WorktreeCreate?: AdapterFactsV5HookRule;
    WorktreeRemove?: AdapterFactsV5HookRule;
    PreCompact?: AdapterFactsV5HookRule;
    PostCompact?: AdapterFactsV5HookRule;
    Interrupt?: AdapterFactsV5HookRule;
    sessionStart?: AdapterFactsV5HookRule;
    sessionEnd?: AdapterFactsV5HookRule;
    preToolUse?: AdapterFactsV5HookRule;
    postToolUse?: AdapterFactsV5HookRule;
    stop?: AdapterFactsV5HookRule;
  };
  toolKinds: {
    readBy: AdapterFactsV5Text;
    conformance: AdapterFactsV5Text;
    tools: { [key: string]: AdapterFactsV5ToolKind };
    prefixes?: { [key: string]: AdapterFactsV5ToolKind };
    otherwise: AdapterFactsV5ToolKind;
  };
  toolDetail?: {
    readBy: AdapterFactsV5Text;
    conformance: AdapterFactsV5Text;
    command?: AdapterFactsV5TextMap;
    paths?: AdapterFactsV5TextMap;
    mcp?: {
      tool: AdapterFactsV5Text;
    };
  };
  patch?: {
    readBy: AdapterFactsV5Text;
    conformance: AdapterFactsV5Text;
    tools: AdapterFactsV5Texts;
    command: AdapterFactsV5Text;
    shell: AdapterFactsV5Text;
  };
  turnWithoutPrompt?: {
    readBy: AdapterFactsV5Text;
    conformance: AdapterFactsV5Text;
    payloadField: AdapterFactsV5Text;
    startedBy: AdapterFactsV5Texts;
    turnEntry: AdapterFactsV5Text;
    turnField: AdapterFactsV5Text;
    messageRole: {
      path: AdapterFactsV5Text;
      value: AdapterFactsV5Text;
    };
    messageText: AdapterFactsV5Text;
    values: AdapterFactsV5MarkerMap;
    otherwise: AdapterFactsV5Text;
  };
  signIn?: {
    readBy: AdapterFactsV5Text;
    conformance: AdapterFactsV5Text;
    args: AdapterFactsV5Texts;
    signedIn: AdapterFactsV5Text;
  };
  stop?: {
    readBy: AdapterFactsV5Text;
    conformance: AdapterFactsV5Text;
    turn: {
      payload: AdapterFactsV5Text;
      transcript: AdapterFactsV5Text;
      elsewhere?: AdapterFactsV5Text;
    };
    cause: {
      readBy?: AdapterFactsV5Text;
      payload?: {
        field: AdapterFactsV5Text;
        values: AdapterFactsV5CauseMap;
      };
      errors?: {
        match: AdapterFactsV5Match;
        field: AdapterFactsV5Text;
        values: AdapterFactsV5CauseMap;
      };
      rateLimits?: {
        match: AdapterFactsV5Match;
        reached: AdapterFactsV5Text;
        windows: AdapterFactsV5Texts;
        used: AdapterFactsV5Text;
        resetsAt: AdapterFactsV5Text;
        toMs: number;
        spent: AdapterFactsV5StopCause;
        withoutReset: AdapterFactsV5StopCause;
      };
      otherwise: AdapterFactsV5StopCause;
    };
    usage: {
      readBy?: AdapterFactsV5Text;
      covers: "turn" | "session";
      records: {
        match: AdapterFactsV5Match;
        has: AdapterFactsV5Text;
        skip?: AdapterFactsV5Match;
        once?: AdapterFactsV5Text;
      };
      take: "sum" | "last";
      counts: {
        input: AdapterFactsV5Texts;
        cached: AdapterFactsV5Texts;
        output: AdapterFactsV5Texts;
      };
      exact: boolean;
      model: {
        record?: AdapterFactsV5Text;
        payload?: AdapterFactsV5Text;
      };
      contextFill?: {
        used: AdapterFactsV5Texts;
        window: AdapterFactsV5Text;
      };
    };
  };
  readUsage?: AdapterFactsV5Operation;
  taskList?: {
    readBy: AdapterFactsV5Text;
    conformance: AdapterFactsV5Text;
    tool: AdapterFactsV5Text;
    items: AdapterFactsV5Text;
    text: AdapterFactsV5Text;
    status: AdapterFactsV5Text;
    open: AdapterFactsV5Texts;
  };
  tokenizer?: {
    readBy: AdapterFactsV5Text;
    conformance: AdapterFactsV5Text;
    name: AdapterFactsV5Text;
    package: AdapterFactsV5Text;
    version: AdapterFactsV5Version;
  };
  mods?: {
    readBy: AdapterFactsV5Text;
    conformance: AdapterFactsV5Text;
    since: {
      terminal: AdapterFactsV5Version;
      desktop: AdapterFactsV5Version;
    };
    validate: {
      args: AdapterFactsV5Texts;
      hooks: AdapterFactsV5Text;
      calls: AdapterFactsV5Text;
    };
    overrides: {
      event: AdapterFactsV5Text;
      past: AdapterFactsV5Text;
    };
    promptCalls: AdapterFactsV5Texts;
    holdsWhen: Array<{
      case: "managed" | "login" | "plan" | "interactive";
      text: AdapterFactsV5Text;
      subscriptionTypes?: AdapterFactsV5Texts;
      mode?: AdapterFactsV5Text;
      since?: AdapterFactsV5Version;
      tools?: AdapterFactsV5Texts;
    }>;
  };
  contextOutput?: {
    readBy: AdapterFactsV5Text;
    conformance: AdapterFactsV5Text;
    capChars: number;
    previewChars: number;
    versions: Array<AdapterFactsV5Version>;
    source: AdapterFactsV5Text;
    events: { [key: string]: {
      additionalContext: AdapterFactsV5Reach;
      systemMessage: AdapterFactsV5Reach;
      stdout: AdapterFactsV5Reach;
      stderr: AdapterFactsV5Reach;
      stderrOnBlock: AdapterFactsV5Reach;
    } };
  };
  classifyStop?: AdapterFactsV5Operation;
  skills?: AdapterFactsV5Operation;
  entries?: {
    readBy?: string;
    name: string;
    home?: string;
    mcp?: {
      file: string;
      format: "json" | "toml";
      key: string;
      perProject?: string;
      transports: {
        stdio?: {
          type?: string;
          fields: Array<string>;
          names?: { [key: string]: string };
          commandArray?: boolean;
        };
        http?: {
          type?: string;
          fields: Array<string>;
          names?: { [key: string]: string };
          commandArray?: boolean;
        };
      };
      refused: Array<{
        transport: "stdio" | "http";
        field: string;
        reason?: string;
      }>;
      list?: Array<string>;
    };
    skills?: {
      write: string;
      readFrom: Array<string>;
    };
  };
  daemon?: {
    readBy?: string;
    restart: Array<string>;
    picksUp: { [key: string]: {
      "hooks.json": boolean;
      mcp_servers: boolean;
      readBy?: string;
    } };
  };
}

export type AdapterFactsV6Text = string;

export type AdapterFactsV6Match = { [key: string]: unknown };

export type AdapterFactsV6Texts = Array<AdapterFactsV6Text>;

export type AdapterFactsV6Version = string;

export type AdapterFactsV6Reach = "model" | "user" | "debug" | "none";

export type AdapterFactsV6TextMap = { [key: string]: AdapterFactsV6Text };

export type AdapterFactsV6DataTemplate = { [key: string]: AdapterFactsV6Text };

export type AdapterFactsV6FieldTypes = { [key: string]: string };

export type AdapterFactsV6Payload = {
  required: AdapterFactsV6FieldTypes;
  optional: AdapterFactsV6FieldTypes;
  tools?: { [key: string]: AdapterFactsV6FieldTypes };
};

export type AdapterFactsV6ToolKind = "shell" | "read" | "edit" | "write" | "search" | "fetch" | "mcp" | "unknown";

export type AdapterFactsV6StopCause = "sign_in_required" | "token_refresh_failed" | "plan_window_spent" | "rate_limited" | "refusal" | "max_turns" | "context_overflow" | "tool_schema_rejected" | "agent_crashed" | "timed_out" | "unknown";

export type AdapterFactsV6CauseMap = { [key: string]: AdapterFactsV6StopCause };

export type AdapterFactsV6OriginRule = {
  prompt?: AdapterFactsV6Text;
  match?: { [key: string]: unknown };
  from: AdapterFactsV6Text;
};

export type AdapterFactsV6HookRule = {
  kind: string;
  data?: AdapterFactsV6DataTemplate;
  origin?: {
    join?: {
      payload: AdapterFactsV6Text;
      transcript: AdapterFactsV6Text;
    };
    rules: Array<AdapterFactsV6OriginRule>;
    otherwise: AdapterFactsV6Text;
  };
  call?: "kind" | "detail";
  stop?: boolean;
  cause?: {
    field: AdapterFactsV6Text;
    values: AdapterFactsV6CauseMap;
    otherwise: AdapterFactsV6StopCause;
  };
  state?: {
    field: AdapterFactsV6Text;
    values: { [key: string]: "working" | "waiting" | "finished" };
  };
};

export type AdapterFactsV6Operation = {
  readBy: AdapterFactsV6Text;
  conformance: AdapterFactsV6Text;
};

export type AdapterFactsV6MarkerMap = { [key: string]: AdapterFactsV6Text };

export type AdapterFactsV6RetryCause = "overloaded" | "rate_limited" | "server_error" | "connection" | "unknown";

/** adapter.facts@6 */
export interface AdapterFactsV6 {
  schema: "adapter.facts@6";
  versions: Array<AdapterFactsV6Version>;
  agent: string;
  hookTimeouts: {
    readBy: AdapterFactsV6Text;
    conformance: AdapterFactsV6Text;
    defaultMs?: number | null;
    perHook?: { [key: string]: number };
  };
  routes?: {
    network: {
      readBy: AdapterFactsV6Text;
      measured: AdapterFactsV6Text;
      hookOverheadMs: number;
      failOpenMs: number;
    };
  };
  continuation: {
    readBy: AdapterFactsV6Text;
    conformance: AdapterFactsV6Text;
    cap?: number;
    field?: AdapterFactsV6Text;
  };
  launch: {
    readBy: AdapterFactsV6Text;
    conformance: AdapterFactsV6Text;
    session?: {
      readBy?: AdapterFactsV6Text;
      args: AdapterFactsV6Texts;
    };
    readOnlyJob?: {
      readBy?: AdapterFactsV6Text;
      args: AdapterFactsV6Texts;
      prompt: AdapterFactsV6Text;
    };
    started?: {
      readBy?: AdapterFactsV6Text;
      args: AdapterFactsV6Texts;
      asks: AdapterFactsV6Text;
      modes: AdapterFactsV6TextMap;
      skipping: AdapterFactsV6Texts;
      nested: AdapterFactsV6Texts;
      home: AdapterFactsV6Text;
      defaultHome: AdapterFactsV6Text;
      trust?: {
        readBy?: AdapterFactsV6Text;
        file: AdapterFactsV6Text;
        homeFile: AdapterFactsV6Text;
        set: AdapterFactsV6Text;
      };
    };
  };
  sandbox?: {
    readBy: AdapterFactsV6Text;
    conformance: AdapterFactsV6Text;
    versions: { [key: string]: {
      settings?: AdapterFactsV6Text;
      args?: AdapterFactsV6Texts;
      modes?: AdapterFactsV6TextMap;
      walls: {
        writes?: AdapterFactsV6Text;
        credentials?: AdapterFactsV6Text;
        network?: AdapterFactsV6Text;
      };
      wayOut: {
        call: AdapterFactsV6Text;
        setting: AdapterFactsV6Text;
        off: boolean;
      };
    } };
  };
  modelFamily: {
    readBy: AdapterFactsV6Text;
    conformance: AdapterFactsV6Text;
    families: AdapterFactsV6TextMap;
  };
  billing: {
    readBy: AdapterFactsV6Text;
    conformance: AdapterFactsV6Text;
    apiKeyVariables: AdapterFactsV6Texts;
  };
  usage: {
    readBy: AdapterFactsV6Text;
    conformance: AdapterFactsV6Text;
    cost: "reported" | "estimated" | "unpriced";
    costFrom: AdapterFactsV6Text;
    tokens: AdapterFactsV6Text;
  };
  questionTools: {
    readBy: AdapterFactsV6Text;
    conformance: AdapterFactsV6Text;
    tools: AdapterFactsV6Texts;
  };
  transcripts: {
    readBy: AdapterFactsV6Text;
    conformance: AdapterFactsV6Text;
    home: Array<AdapterFactsV6Text>;
    path: AdapterFactsV6Text;
    archived?: AdapterFactsV6Text;
  };
  appLinks: {
    readBy: AdapterFactsV6Text;
    conformance: AdapterFactsV6Text;
    open: AdapterFactsV6Text;
  };
  errorTexts: {
    readBy: AdapterFactsV6Text;
    conformance: AdapterFactsV6Text;
    causes: AdapterFactsV6CauseMap;
  };
  events: {
    readBy: AdapterFactsV6Text;
    conformance: AdapterFactsV6Text;
    versions: { [key: string]: { [key: string]: AdapterFactsV6Payload } };
  };
  mapping: {
    readBy: AdapterFactsV6Text;
    conformance: AdapterFactsV6Text;
    common: AdapterFactsV6DataTemplate;
    SessionStart?: AdapterFactsV6HookRule;
    UserPromptSubmit?: AdapterFactsV6HookRule;
    PreToolUse?: AdapterFactsV6HookRule;
    PermissionRequest?: AdapterFactsV6HookRule;
    PostToolUse?: AdapterFactsV6HookRule;
    PostToolUseFailure?: AdapterFactsV6HookRule;
    Stop?: AdapterFactsV6HookRule;
    StopFailure?: AdapterFactsV6HookRule;
    SessionEnd?: AdapterFactsV6HookRule;
    SubagentStart?: AdapterFactsV6HookRule;
    SubagentStop?: AdapterFactsV6HookRule;
    TaskCreated?: AdapterFactsV6HookRule;
    TaskCompleted?: AdapterFactsV6HookRule;
    Notification?: AdapterFactsV6HookRule;
    Elicitation?: AdapterFactsV6HookRule;
    ElicitationResult?: AdapterFactsV6HookRule;
    TeammateIdle?: AdapterFactsV6HookRule;
    WorktreeCreate?: AdapterFactsV6HookRule;
    WorktreeRemove?: AdapterFactsV6HookRule;
    PreCompact?: AdapterFactsV6HookRule;
    PostCompact?: AdapterFactsV6HookRule;
    Interrupt?: AdapterFactsV6HookRule;
    sessionStart?: AdapterFactsV6HookRule;
    sessionEnd?: AdapterFactsV6HookRule;
    preToolUse?: AdapterFactsV6HookRule;
    postToolUse?: AdapterFactsV6HookRule;
    stop?: AdapterFactsV6HookRule;
  };
  toolKinds: {
    readBy: AdapterFactsV6Text;
    conformance: AdapterFactsV6Text;
    tools: { [key: string]: AdapterFactsV6ToolKind };
    prefixes?: { [key: string]: AdapterFactsV6ToolKind };
    otherwise: AdapterFactsV6ToolKind;
  };
  toolDetail?: {
    readBy: AdapterFactsV6Text;
    conformance: AdapterFactsV6Text;
    command?: AdapterFactsV6TextMap;
    paths?: AdapterFactsV6TextMap;
    mcp?: {
      tool: AdapterFactsV6Text;
    };
  };
  patch?: {
    readBy: AdapterFactsV6Text;
    conformance: AdapterFactsV6Text;
    tools: AdapterFactsV6Texts;
    command: AdapterFactsV6Text;
    shell: AdapterFactsV6Text;
  };
  turnWithoutPrompt?: {
    readBy: AdapterFactsV6Text;
    conformance: AdapterFactsV6Text;
    payloadField: AdapterFactsV6Text;
    startedBy: AdapterFactsV6Texts;
    turnEntry: AdapterFactsV6Text;
    turnField: AdapterFactsV6Text;
    messageRole: {
      path: AdapterFactsV6Text;
      value: AdapterFactsV6Text;
    };
    messageText: AdapterFactsV6Text;
    values: AdapterFactsV6MarkerMap;
    otherwise: AdapterFactsV6Text;
  };
  signIn?: {
    readBy: AdapterFactsV6Text;
    conformance: AdapterFactsV6Text;
    args: AdapterFactsV6Texts;
    signedIn: AdapterFactsV6Text;
  };
  stop?: {
    readBy: AdapterFactsV6Text;
    conformance: AdapterFactsV6Text;
    turn: {
      payload: AdapterFactsV6Text;
      transcript: AdapterFactsV6Text;
      elsewhere?: AdapterFactsV6Text;
    };
    cause: {
      readBy?: AdapterFactsV6Text;
      payload?: {
        field: AdapterFactsV6Text;
        values: AdapterFactsV6CauseMap;
      };
      errors?: {
        match: AdapterFactsV6Match;
        field: AdapterFactsV6Text;
        values: AdapterFactsV6CauseMap;
      };
      rateLimits?: {
        match: AdapterFactsV6Match;
        reached: AdapterFactsV6Text;
        windows: AdapterFactsV6Texts;
        used: AdapterFactsV6Text;
        resetsAt: AdapterFactsV6Text;
        toMs: number;
        spent: AdapterFactsV6StopCause;
        withoutReset: AdapterFactsV6StopCause;
      };
      otherwise: AdapterFactsV6StopCause;
    };
    usage: {
      readBy?: AdapterFactsV6Text;
      covers: "turn" | "session";
      records: {
        match: AdapterFactsV6Match;
        has: AdapterFactsV6Text;
        skip?: AdapterFactsV6Match;
        once?: AdapterFactsV6Text;
      };
      take: "sum" | "last";
      counts: {
        input: AdapterFactsV6Texts;
        cached: AdapterFactsV6Texts;
        output: AdapterFactsV6Texts;
      };
      exact: boolean;
      model: {
        record?: AdapterFactsV6Text;
        payload?: AdapterFactsV6Text;
      };
      contextFill?: {
        used: AdapterFactsV6Texts;
        window: AdapterFactsV6Text;
      };
    };
  };
  readUsage?: AdapterFactsV6Operation;
  taskList?: {
    readBy: AdapterFactsV6Text;
    conformance: AdapterFactsV6Text;
    tool: AdapterFactsV6Text;
    items: AdapterFactsV6Text;
    text: AdapterFactsV6Text;
    status: AdapterFactsV6Text;
    open: AdapterFactsV6Texts;
  };
  tokenizer?: {
    readBy: AdapterFactsV6Text;
    conformance: AdapterFactsV6Text;
    name: AdapterFactsV6Text;
    package: AdapterFactsV6Text;
    version: AdapterFactsV6Version;
  };
  mods?: {
    readBy: AdapterFactsV6Text;
    conformance: AdapterFactsV6Text;
    since: {
      terminal: AdapterFactsV6Version;
      desktop: AdapterFactsV6Version;
    };
    validate: {
      args: AdapterFactsV6Texts;
      hooks: AdapterFactsV6Text;
      calls: AdapterFactsV6Text;
    };
    overrides: {
      event: AdapterFactsV6Text;
      past: AdapterFactsV6Text;
    };
    promptCalls: AdapterFactsV6Texts;
    holdsWhen: Array<{
      case: "managed" | "login" | "plan" | "interactive";
      text: AdapterFactsV6Text;
      subscriptionTypes?: AdapterFactsV6Texts;
      mode?: AdapterFactsV6Text;
      since?: AdapterFactsV6Version;
      tools?: AdapterFactsV6Texts;
    }>;
  };
  contextOutput?: {
    readBy: AdapterFactsV6Text;
    conformance: AdapterFactsV6Text;
    capChars: number;
    previewChars: number;
    versions: Array<AdapterFactsV6Version>;
    source: AdapterFactsV6Text;
    events: { [key: string]: {
      additionalContext: AdapterFactsV6Reach;
      systemMessage: AdapterFactsV6Reach;
      stdout: AdapterFactsV6Reach;
      stderr: AdapterFactsV6Reach;
      stderrOnBlock: AdapterFactsV6Reach;
    } };
  };
  classifyStop?: AdapterFactsV6Operation;
  skills?: AdapterFactsV6Operation;
  entries?: {
    readBy?: string;
    name: string;
    home?: string;
    mcp?: {
      file: string;
      format: "json" | "toml";
      key: string;
      perProject?: string;
      transports: {
        stdio?: {
          type?: string;
          fields: Array<string>;
          names?: { [key: string]: string };
          commandArray?: boolean;
        };
        http?: {
          type?: string;
          fields: Array<string>;
          names?: { [key: string]: string };
          commandArray?: boolean;
        };
      };
      refused: Array<{
        transport: "stdio" | "http";
        field: string;
        reason?: string;
      }>;
      list?: Array<string>;
    };
    skills?: {
      write: string;
      readFrom: Array<string>;
    };
  };
  daemon?: {
    readBy?: string;
    restart: Array<string>;
    picksUp: { [key: string]: {
      "hooks.json": boolean;
      mcp_servers: boolean;
      readBy?: string;
    } };
  };
  retries?: {
    readBy: AdapterFactsV6Text;
    conformance: AdapterFactsV6Text;
    match: AdapterFactsV6Match;
    attempt: AdapterFactsV6Text;
    max: AdapterFactsV6Text;
    at: AdapterFactsV6Text;
    id: AdapterFactsV6Text;
    cause: {
      fields: AdapterFactsV6Texts;
      values: { [key: string]: AdapterFactsV6RetryCause };
      otherwise: AdapterFactsV6RetryCause;
    };
    reply: AdapterFactsV6Match;
    source: AdapterFactsV6Text;
  };
}

export type AdapterFactsV7Text = string;

export type AdapterFactsV7Match = { [key: string]: unknown };

export type AdapterFactsV7Texts = Array<AdapterFactsV7Text>;

export type AdapterFactsV7Version = string;

export type AdapterFactsV7Reach = "model" | "user" | "debug" | "none";

export type AdapterFactsV7TextMap = { [key: string]: AdapterFactsV7Text };

export type AdapterFactsV7DataTemplate = { [key: string]: AdapterFactsV7Text };

export type AdapterFactsV7FieldTypes = { [key: string]: string };

export type AdapterFactsV7Payload = {
  required: AdapterFactsV7FieldTypes;
  optional: AdapterFactsV7FieldTypes;
  tools?: { [key: string]: AdapterFactsV7FieldTypes };
};

export type AdapterFactsV7ToolKind = "shell" | "read" | "edit" | "write" | "search" | "fetch" | "mcp" | "unknown";

export type AdapterFactsV7StopCause = "sign_in_required" | "token_refresh_failed" | "plan_window_spent" | "rate_limited" | "refusal" | "max_turns" | "context_overflow" | "tool_schema_rejected" | "agent_crashed" | "timed_out" | "unknown";

export type AdapterFactsV7CauseMap = { [key: string]: AdapterFactsV7StopCause };

export type AdapterFactsV7OriginRule = {
  prompt?: AdapterFactsV7Text;
  match?: { [key: string]: unknown };
  from: AdapterFactsV7Text;
};

export type AdapterFactsV7HookRule = {
  kind: string;
  data?: AdapterFactsV7DataTemplate;
  origin?: {
    join?: {
      payload: AdapterFactsV7Text;
      transcript: AdapterFactsV7Text;
    };
    rules: Array<AdapterFactsV7OriginRule>;
    otherwise: AdapterFactsV7Text;
  };
  call?: "kind" | "detail";
  stop?: boolean;
  cause?: {
    field: AdapterFactsV7Text;
    values: AdapterFactsV7CauseMap;
    otherwise: AdapterFactsV7StopCause;
  };
  state?: {
    field: AdapterFactsV7Text;
    values: { [key: string]: "working" | "waiting" | "finished" };
  };
};

export type AdapterFactsV7Operation = {
  readBy: AdapterFactsV7Text;
  conformance: AdapterFactsV7Text;
};

export type AdapterFactsV7MarkerMap = { [key: string]: AdapterFactsV7Text };

export type AdapterFactsV7RetryCause = "overloaded" | "rate_limited" | "server_error" | "connection" | "unknown";

export type AdapterFactsV7RuleLoadEntry = {
  versions: Array<AdapterFactsV7Version>;
  source: AdapterFactsV7Text;
  home: {
    dir: AdapterFactsV7Text;
    env?: AdapterFactsV7Text;
  };
  walk: {
    from: "root" | "project";
    markers?: Array<AdapterFactsV7Text>;
    markersKey?: AdapterFactsV7Text;
  };
  sets: Array<{
    name: AdapterFactsV7Text;
    files: Array<AdapterFactsV7Text>;
    pick: "all" | "first";
    moreKey?: AdapterFactsV7Text;
  }>;
  user: {
    name: AdapterFactsV7Text;
    files: Array<AdapterFactsV7Text>;
    pick: "all" | "first";
    moreKey?: AdapterFactsV7Text;
  };
  setting: {
    name: AdapterFactsV7Text;
    file: AdapterFactsV7Text;
    keys: Array<AdapterFactsV7Text>;
    default: AdapterFactsV7Text;
  } | null;
  modes: { [key: string]: {
    sets: Array<AdapterFactsV7Text>;
    shadows?: { [key: string]: AdapterFactsV7Text };
    user: boolean;
  } };
  cap: {
    maxBytes: number;
    per: "file" | "project";
    past: "cut" | "skipped";
    key?: AdapterFactsV7Text;
    file?: AdapterFactsV7Text;
  } | null;
  memoryIndex: {
    file: AdapterFactsV7Text;
    maxLines: number;
    maxBytes: number;
  } | null;
  stops: Array<{
    cause: "untrusted";
    file: AdapterFactsV7Text;
    key: AdapterFactsV7Text;
    value: AdapterFactsV7Text;
  }>;
  loadEvent: {
    hook: AdapterFactsV7Text;
    file: AdapterFactsV7Text;
    reason?: AdapterFactsV7Text;
    silent?: Array<AdapterFactsV7Text>;
  } | null;
};

/** adapter.facts@7 */
export interface AdapterFactsV7 {
  schema: "adapter.facts@7";
  versions: Array<AdapterFactsV7Version>;
  agent: string;
  hookTimeouts: {
    readBy: AdapterFactsV7Text;
    conformance: AdapterFactsV7Text;
    defaultMs?: number | null;
    perHook?: { [key: string]: number };
  };
  routes?: {
    network: {
      readBy: AdapterFactsV7Text;
      measured: AdapterFactsV7Text;
      hookOverheadMs: number;
      failOpenMs: number;
    };
  };
  continuation: {
    readBy: AdapterFactsV7Text;
    conformance: AdapterFactsV7Text;
    cap?: number;
    field?: AdapterFactsV7Text;
  };
  launch: {
    readBy: AdapterFactsV7Text;
    conformance: AdapterFactsV7Text;
    session?: {
      readBy?: AdapterFactsV7Text;
      args: AdapterFactsV7Texts;
    };
    readOnlyJob?: {
      readBy?: AdapterFactsV7Text;
      args: AdapterFactsV7Texts;
      prompt: AdapterFactsV7Text;
    };
    started?: {
      readBy?: AdapterFactsV7Text;
      args: AdapterFactsV7Texts;
      asks: AdapterFactsV7Text;
      modes: AdapterFactsV7TextMap;
      skipping: AdapterFactsV7Texts;
      nested: AdapterFactsV7Texts;
      home: AdapterFactsV7Text;
      defaultHome: AdapterFactsV7Text;
      trust?: {
        readBy?: AdapterFactsV7Text;
        file: AdapterFactsV7Text;
        homeFile: AdapterFactsV7Text;
        set: AdapterFactsV7Text;
      };
    };
  };
  sandbox?: {
    readBy: AdapterFactsV7Text;
    conformance: AdapterFactsV7Text;
    versions: { [key: string]: {
      settings?: AdapterFactsV7Text;
      args?: AdapterFactsV7Texts;
      modes?: AdapterFactsV7TextMap;
      walls: {
        writes?: AdapterFactsV7Text;
        credentials?: AdapterFactsV7Text;
        network?: AdapterFactsV7Text;
      };
      wayOut: {
        call: AdapterFactsV7Text;
        setting: AdapterFactsV7Text;
        off: boolean;
      };
    } };
  };
  modelFamily: {
    readBy: AdapterFactsV7Text;
    conformance: AdapterFactsV7Text;
    families: AdapterFactsV7TextMap;
  };
  billing: {
    readBy: AdapterFactsV7Text;
    conformance: AdapterFactsV7Text;
    apiKeyVariables: AdapterFactsV7Texts;
  };
  usage: {
    readBy: AdapterFactsV7Text;
    conformance: AdapterFactsV7Text;
    cost: "reported" | "estimated" | "unpriced";
    costFrom: AdapterFactsV7Text;
    tokens: AdapterFactsV7Text;
  };
  questionTools: {
    readBy: AdapterFactsV7Text;
    conformance: AdapterFactsV7Text;
    tools: AdapterFactsV7Texts;
  };
  transcripts: {
    readBy: AdapterFactsV7Text;
    conformance: AdapterFactsV7Text;
    home: Array<AdapterFactsV7Text>;
    path: AdapterFactsV7Text;
    archived?: AdapterFactsV7Text;
  };
  appLinks: {
    readBy: AdapterFactsV7Text;
    conformance: AdapterFactsV7Text;
    open: AdapterFactsV7Text;
  };
  errorTexts: {
    readBy: AdapterFactsV7Text;
    conformance: AdapterFactsV7Text;
    causes: AdapterFactsV7CauseMap;
  };
  events: {
    readBy: AdapterFactsV7Text;
    conformance: AdapterFactsV7Text;
    versions: { [key: string]: { [key: string]: AdapterFactsV7Payload } };
  };
  mapping: {
    readBy: AdapterFactsV7Text;
    conformance: AdapterFactsV7Text;
    common: AdapterFactsV7DataTemplate;
    SessionStart?: AdapterFactsV7HookRule;
    UserPromptSubmit?: AdapterFactsV7HookRule;
    PreToolUse?: AdapterFactsV7HookRule;
    PermissionRequest?: AdapterFactsV7HookRule;
    PostToolUse?: AdapterFactsV7HookRule;
    PostToolUseFailure?: AdapterFactsV7HookRule;
    Stop?: AdapterFactsV7HookRule;
    StopFailure?: AdapterFactsV7HookRule;
    SessionEnd?: AdapterFactsV7HookRule;
    SubagentStart?: AdapterFactsV7HookRule;
    SubagentStop?: AdapterFactsV7HookRule;
    TaskCreated?: AdapterFactsV7HookRule;
    TaskCompleted?: AdapterFactsV7HookRule;
    Notification?: AdapterFactsV7HookRule;
    Elicitation?: AdapterFactsV7HookRule;
    ElicitationResult?: AdapterFactsV7HookRule;
    TeammateIdle?: AdapterFactsV7HookRule;
    WorktreeCreate?: AdapterFactsV7HookRule;
    WorktreeRemove?: AdapterFactsV7HookRule;
    PreCompact?: AdapterFactsV7HookRule;
    PostCompact?: AdapterFactsV7HookRule;
    Interrupt?: AdapterFactsV7HookRule;
    sessionStart?: AdapterFactsV7HookRule;
    sessionEnd?: AdapterFactsV7HookRule;
    preToolUse?: AdapterFactsV7HookRule;
    postToolUse?: AdapterFactsV7HookRule;
    stop?: AdapterFactsV7HookRule;
  };
  toolKinds: {
    readBy: AdapterFactsV7Text;
    conformance: AdapterFactsV7Text;
    tools: { [key: string]: AdapterFactsV7ToolKind };
    prefixes?: { [key: string]: AdapterFactsV7ToolKind };
    otherwise: AdapterFactsV7ToolKind;
  };
  toolDetail?: {
    readBy: AdapterFactsV7Text;
    conformance: AdapterFactsV7Text;
    command?: AdapterFactsV7TextMap;
    paths?: AdapterFactsV7TextMap;
    mcp?: {
      tool: AdapterFactsV7Text;
    };
  };
  patch?: {
    readBy: AdapterFactsV7Text;
    conformance: AdapterFactsV7Text;
    tools: AdapterFactsV7Texts;
    command: AdapterFactsV7Text;
    shell: AdapterFactsV7Text;
  };
  turnWithoutPrompt?: {
    readBy: AdapterFactsV7Text;
    conformance: AdapterFactsV7Text;
    payloadField: AdapterFactsV7Text;
    startedBy: AdapterFactsV7Texts;
    turnEntry: AdapterFactsV7Text;
    turnField: AdapterFactsV7Text;
    messageRole: {
      path: AdapterFactsV7Text;
      value: AdapterFactsV7Text;
    };
    messageText: AdapterFactsV7Text;
    values: AdapterFactsV7MarkerMap;
    otherwise: AdapterFactsV7Text;
  };
  signIn?: {
    readBy: AdapterFactsV7Text;
    conformance: AdapterFactsV7Text;
    args: AdapterFactsV7Texts;
    signedIn: AdapterFactsV7Text;
  };
  stop?: {
    readBy: AdapterFactsV7Text;
    conformance: AdapterFactsV7Text;
    turn: {
      payload: AdapterFactsV7Text;
      transcript: AdapterFactsV7Text;
      elsewhere?: AdapterFactsV7Text;
    };
    cause: {
      readBy?: AdapterFactsV7Text;
      payload?: {
        field: AdapterFactsV7Text;
        values: AdapterFactsV7CauseMap;
      };
      errors?: {
        match: AdapterFactsV7Match;
        field: AdapterFactsV7Text;
        values: AdapterFactsV7CauseMap;
      };
      rateLimits?: {
        match: AdapterFactsV7Match;
        reached: AdapterFactsV7Text;
        windows: AdapterFactsV7Texts;
        used: AdapterFactsV7Text;
        resetsAt: AdapterFactsV7Text;
        toMs: number;
        spent: AdapterFactsV7StopCause;
        withoutReset: AdapterFactsV7StopCause;
      };
      otherwise: AdapterFactsV7StopCause;
    };
    usage: {
      readBy?: AdapterFactsV7Text;
      covers: "turn" | "session";
      records: {
        match: AdapterFactsV7Match;
        has: AdapterFactsV7Text;
        skip?: AdapterFactsV7Match;
        once?: AdapterFactsV7Text;
      };
      take: "sum" | "last";
      counts: {
        input: AdapterFactsV7Texts;
        cached: AdapterFactsV7Texts;
        output: AdapterFactsV7Texts;
      };
      exact: boolean;
      model: {
        record?: AdapterFactsV7Text;
        payload?: AdapterFactsV7Text;
      };
      contextFill?: {
        used: AdapterFactsV7Texts;
        window: AdapterFactsV7Text;
      };
    };
  };
  readUsage?: AdapterFactsV7Operation;
  taskList?: {
    readBy: AdapterFactsV7Text;
    conformance: AdapterFactsV7Text;
    tool: AdapterFactsV7Text;
    items: AdapterFactsV7Text;
    text: AdapterFactsV7Text;
    status: AdapterFactsV7Text;
    open: AdapterFactsV7Texts;
  };
  tokenizer?: {
    readBy: AdapterFactsV7Text;
    conformance: AdapterFactsV7Text;
    name: AdapterFactsV7Text;
    package: AdapterFactsV7Text;
    version: AdapterFactsV7Version;
  };
  mods?: {
    readBy: AdapterFactsV7Text;
    conformance: AdapterFactsV7Text;
    since: {
      terminal: AdapterFactsV7Version;
      desktop: AdapterFactsV7Version;
    };
    validate: {
      args: AdapterFactsV7Texts;
      hooks: AdapterFactsV7Text;
      calls: AdapterFactsV7Text;
    };
    overrides: {
      event: AdapterFactsV7Text;
      past: AdapterFactsV7Text;
    };
    promptCalls: AdapterFactsV7Texts;
    holdsWhen: Array<{
      case: "managed" | "login" | "plan" | "interactive";
      text: AdapterFactsV7Text;
      subscriptionTypes?: AdapterFactsV7Texts;
      mode?: AdapterFactsV7Text;
      since?: AdapterFactsV7Version;
      tools?: AdapterFactsV7Texts;
    }>;
  };
  contextOutput?: {
    readBy: AdapterFactsV7Text;
    conformance: AdapterFactsV7Text;
    capChars: number;
    previewChars: number;
    versions: Array<AdapterFactsV7Version>;
    source: AdapterFactsV7Text;
    events: { [key: string]: {
      additionalContext: AdapterFactsV7Reach;
      systemMessage: AdapterFactsV7Reach;
      stdout: AdapterFactsV7Reach;
      stderr: AdapterFactsV7Reach;
      stderrOnBlock: AdapterFactsV7Reach;
    } };
  };
  classifyStop?: AdapterFactsV7Operation;
  skills?: AdapterFactsV7Operation;
  entries?: {
    readBy?: string;
    name: string;
    home?: string;
    mcp?: {
      file: string;
      format: "json" | "toml";
      key: string;
      perProject?: string;
      transports: {
        stdio?: {
          type?: string;
          fields: Array<string>;
          names?: { [key: string]: string };
          commandArray?: boolean;
        };
        http?: {
          type?: string;
          fields: Array<string>;
          names?: { [key: string]: string };
          commandArray?: boolean;
        };
      };
      refused: Array<{
        transport: "stdio" | "http";
        field: string;
        reason?: string;
      }>;
      list?: Array<string>;
    };
    skills?: {
      write: string;
      readFrom: Array<string>;
    };
  };
  daemon?: {
    readBy?: string;
    restart: Array<string>;
    picksUp: { [key: string]: {
      "hooks.json": boolean;
      mcp_servers: boolean;
      readBy?: string;
    } };
  };
  retries?: {
    readBy: AdapterFactsV7Text;
    conformance: AdapterFactsV7Text;
    match: AdapterFactsV7Match;
    attempt: AdapterFactsV7Text;
    max: AdapterFactsV7Text;
    at: AdapterFactsV7Text;
    id: AdapterFactsV7Text;
    cause: {
      fields: AdapterFactsV7Texts;
      values: { [key: string]: AdapterFactsV7RetryCause };
      otherwise: AdapterFactsV7RetryCause;
    };
    reply: AdapterFactsV7Match;
    source: AdapterFactsV7Text;
  };
  ruleLoad: {
    readBy: AdapterFactsV7Text;
    conformance: AdapterFactsV7Text;
    entries: Array<AdapterFactsV7RuleLoadEntry>;
  };
  toolLoading?: {
    readBy: AdapterFactsV7Text;
    conformance: AdapterFactsV7Text;
    entries: Array<{
      versions: Array<AdapterFactsV7Version>;
      way: "whole" | "search" | "unread";
      instructionsCutChars: number | null;
      mark: {
        field: AdapterFactsV7Text;
        key: AdapterFactsV7Text;
        value: boolean;
      } | null;
      source: AdapterFactsV7Text;
    }>;
  };
}

export type AdapterFactsV8Text = string;

export type AdapterFactsV8Match = { [key: string]: unknown };

export type AdapterFactsV8Texts = Array<AdapterFactsV8Text>;

export type AdapterFactsV8Version = string;

export type AdapterFactsV8Reach = "model" | "user" | "debug" | "none";

export type AdapterFactsV8TextMap = { [key: string]: AdapterFactsV8Text };

export type AdapterFactsV8DataTemplate = { [key: string]: AdapterFactsV8Text };

export type AdapterFactsV8FieldTypes = { [key: string]: string };

export type AdapterFactsV8Payload = {
  required: AdapterFactsV8FieldTypes;
  optional: AdapterFactsV8FieldTypes;
  tools?: { [key: string]: AdapterFactsV8FieldTypes };
};

export type AdapterFactsV8ToolKind = "shell" | "read" | "edit" | "write" | "search" | "fetch" | "mcp" | "unknown";

export type AdapterFactsV8StopCause = "sign_in_required" | "token_refresh_failed" | "plan_window_spent" | "rate_limited" | "refusal" | "max_turns" | "context_overflow" | "tool_schema_rejected" | "agent_crashed" | "timed_out" | "unknown";

export type AdapterFactsV8CauseMap = { [key: string]: AdapterFactsV8StopCause };

export type AdapterFactsV8OriginRule = {
  prompt?: AdapterFactsV8Text;
  match?: { [key: string]: unknown };
  from: AdapterFactsV8Text;
};

export type AdapterFactsV8HookRule = {
  kind: string;
  data?: AdapterFactsV8DataTemplate;
  origin?: {
    join?: {
      payload: AdapterFactsV8Text;
      transcript: AdapterFactsV8Text;
    };
    rules: Array<AdapterFactsV8OriginRule>;
    otherwise: AdapterFactsV8Text;
  };
  call?: "kind" | "detail";
  stop?: boolean;
  cause?: {
    field: AdapterFactsV8Text;
    values: AdapterFactsV8CauseMap;
    otherwise: AdapterFactsV8StopCause;
  };
  state?: {
    field: AdapterFactsV8Text;
    values: { [key: string]: "working" | "waiting" | "finished" };
  };
};

export type AdapterFactsV8Operation = {
  readBy: AdapterFactsV8Text;
  conformance: AdapterFactsV8Text;
};

export type AdapterFactsV8MarkerMap = { [key: string]: AdapterFactsV8Text };

export type AdapterFactsV8RetryCause = "overloaded" | "rate_limited" | "server_error" | "connection" | "unknown";

export type AdapterFactsV8RuleLoadEntry = {
  versions: Array<AdapterFactsV8Version>;
  source: AdapterFactsV8Text;
  home: {
    dir: AdapterFactsV8Text;
    env?: AdapterFactsV8Text;
  };
  walk: {
    from: "root" | "project";
    markers?: Array<AdapterFactsV8Text>;
    markersKey?: AdapterFactsV8Text;
  };
  sets: Array<{
    name: AdapterFactsV8Text;
    files: Array<AdapterFactsV8Text>;
    pick: "all" | "first";
    moreKey?: AdapterFactsV8Text;
  }>;
  user: {
    name: AdapterFactsV8Text;
    files: Array<AdapterFactsV8Text>;
    pick: "all" | "first";
    moreKey?: AdapterFactsV8Text;
  };
  setting: {
    name: AdapterFactsV8Text;
    file: AdapterFactsV8Text;
    keys: Array<AdapterFactsV8Text>;
    default: AdapterFactsV8Text;
  } | null;
  modes: { [key: string]: {
    sets: Array<AdapterFactsV8Text>;
    shadows?: { [key: string]: AdapterFactsV8Text };
    user: boolean;
  } };
  cap: {
    maxBytes: number;
    per: "file" | "project";
    past: "cut" | "skipped";
    key?: AdapterFactsV8Text;
    file?: AdapterFactsV8Text;
  } | null;
  memoryIndex: {
    file: AdapterFactsV8Text;
    maxLines: number;
    maxBytes: number;
  } | null;
  stops: Array<{
    cause: "untrusted";
    file: AdapterFactsV8Text;
    key: AdapterFactsV8Text;
    value: AdapterFactsV8Text;
  }>;
  loadEvent: {
    hook: AdapterFactsV8Text;
    file: AdapterFactsV8Text;
    reason?: AdapterFactsV8Text;
    silent?: Array<AdapterFactsV8Text>;
  } | null;
};

export type AdapterFactsV8ToolResultEntry = {
  versions: Array<AdapterFactsV8Version>;
  result: {
    chars?: number;
    tokens?: number;
    bytes?: number;
    past: AdapterFactsV8Text;
  };
  error: {
    chars?: number;
    tokens?: number;
    bytes?: number;
    past: AdapterFactsV8Text;
  };
  source: AdapterFactsV8Text;
};

/** adapter.facts@8 */
export interface AdapterFactsV8 {
  schema: "adapter.facts@8";
  versions: Array<AdapterFactsV8Version>;
  agent: string;
  hookTimeouts: {
    readBy: AdapterFactsV8Text;
    conformance: AdapterFactsV8Text;
    defaultMs?: number | null;
    perHook?: { [key: string]: number };
  };
  routes?: {
    network: {
      readBy: AdapterFactsV8Text;
      measured: AdapterFactsV8Text;
      hookOverheadMs: number;
      failOpenMs: number;
    };
  };
  continuation: {
    readBy: AdapterFactsV8Text;
    conformance: AdapterFactsV8Text;
    cap?: number;
    field?: AdapterFactsV8Text;
  };
  launch: {
    readBy: AdapterFactsV8Text;
    conformance: AdapterFactsV8Text;
    session?: {
      readBy?: AdapterFactsV8Text;
      args: AdapterFactsV8Texts;
    };
    readOnlyJob?: {
      readBy?: AdapterFactsV8Text;
      args: AdapterFactsV8Texts;
      prompt: AdapterFactsV8Text;
    };
    started?: {
      readBy?: AdapterFactsV8Text;
      args: AdapterFactsV8Texts;
      asks: AdapterFactsV8Text;
      modes: AdapterFactsV8TextMap;
      skipping: AdapterFactsV8Texts;
      nested: AdapterFactsV8Texts;
      home: AdapterFactsV8Text;
      defaultHome: AdapterFactsV8Text;
      trust?: {
        readBy?: AdapterFactsV8Text;
        file: AdapterFactsV8Text;
        homeFile: AdapterFactsV8Text;
        set: AdapterFactsV8Text;
      };
    };
  };
  sandbox?: {
    readBy: AdapterFactsV8Text;
    conformance: AdapterFactsV8Text;
    versions: { [key: string]: {
      settings?: AdapterFactsV8Text;
      args?: AdapterFactsV8Texts;
      modes?: AdapterFactsV8TextMap;
      walls: {
        writes?: AdapterFactsV8Text;
        credentials?: AdapterFactsV8Text;
        network?: AdapterFactsV8Text;
      };
      wayOut: {
        call: AdapterFactsV8Text;
        setting: AdapterFactsV8Text;
        off: boolean;
      };
    } };
  };
  modelFamily: {
    readBy: AdapterFactsV8Text;
    conformance: AdapterFactsV8Text;
    families: AdapterFactsV8TextMap;
  };
  billing: {
    readBy: AdapterFactsV8Text;
    conformance: AdapterFactsV8Text;
    apiKeyVariables: AdapterFactsV8Texts;
  };
  usage: {
    readBy: AdapterFactsV8Text;
    conformance: AdapterFactsV8Text;
    cost: "reported" | "estimated" | "unpriced";
    costFrom: AdapterFactsV8Text;
    tokens: AdapterFactsV8Text;
  };
  questionTools: {
    readBy: AdapterFactsV8Text;
    conformance: AdapterFactsV8Text;
    tools: AdapterFactsV8Texts;
  };
  transcripts: {
    readBy: AdapterFactsV8Text;
    conformance: AdapterFactsV8Text;
    home: Array<AdapterFactsV8Text>;
    path: AdapterFactsV8Text;
    archived?: AdapterFactsV8Text;
  };
  appLinks: {
    readBy: AdapterFactsV8Text;
    conformance: AdapterFactsV8Text;
    open: AdapterFactsV8Text;
  };
  errorTexts: {
    readBy: AdapterFactsV8Text;
    conformance: AdapterFactsV8Text;
    causes: AdapterFactsV8CauseMap;
  };
  events: {
    readBy: AdapterFactsV8Text;
    conformance: AdapterFactsV8Text;
    versions: { [key: string]: { [key: string]: AdapterFactsV8Payload } };
  };
  mapping: {
    readBy: AdapterFactsV8Text;
    conformance: AdapterFactsV8Text;
    common: AdapterFactsV8DataTemplate;
    SessionStart?: AdapterFactsV8HookRule;
    UserPromptSubmit?: AdapterFactsV8HookRule;
    PreToolUse?: AdapterFactsV8HookRule;
    PermissionRequest?: AdapterFactsV8HookRule;
    PostToolUse?: AdapterFactsV8HookRule;
    PostToolUseFailure?: AdapterFactsV8HookRule;
    Stop?: AdapterFactsV8HookRule;
    StopFailure?: AdapterFactsV8HookRule;
    SessionEnd?: AdapterFactsV8HookRule;
    SubagentStart?: AdapterFactsV8HookRule;
    SubagentStop?: AdapterFactsV8HookRule;
    TaskCreated?: AdapterFactsV8HookRule;
    TaskCompleted?: AdapterFactsV8HookRule;
    Notification?: AdapterFactsV8HookRule;
    Elicitation?: AdapterFactsV8HookRule;
    ElicitationResult?: AdapterFactsV8HookRule;
    TeammateIdle?: AdapterFactsV8HookRule;
    WorktreeCreate?: AdapterFactsV8HookRule;
    WorktreeRemove?: AdapterFactsV8HookRule;
    PreCompact?: AdapterFactsV8HookRule;
    PostCompact?: AdapterFactsV8HookRule;
    Interrupt?: AdapterFactsV8HookRule;
    sessionStart?: AdapterFactsV8HookRule;
    sessionEnd?: AdapterFactsV8HookRule;
    preToolUse?: AdapterFactsV8HookRule;
    postToolUse?: AdapterFactsV8HookRule;
    stop?: AdapterFactsV8HookRule;
  };
  toolKinds: {
    readBy: AdapterFactsV8Text;
    conformance: AdapterFactsV8Text;
    tools: { [key: string]: AdapterFactsV8ToolKind };
    prefixes?: { [key: string]: AdapterFactsV8ToolKind };
    otherwise: AdapterFactsV8ToolKind;
  };
  toolDetail?: {
    readBy: AdapterFactsV8Text;
    conformance: AdapterFactsV8Text;
    command?: AdapterFactsV8TextMap;
    paths?: AdapterFactsV8TextMap;
    mcp?: {
      tool: AdapterFactsV8Text;
    };
  };
  patch?: {
    readBy: AdapterFactsV8Text;
    conformance: AdapterFactsV8Text;
    tools: AdapterFactsV8Texts;
    command: AdapterFactsV8Text;
    shell: AdapterFactsV8Text;
  };
  turnWithoutPrompt?: {
    readBy: AdapterFactsV8Text;
    conformance: AdapterFactsV8Text;
    payloadField: AdapterFactsV8Text;
    startedBy: AdapterFactsV8Texts;
    turnEntry: AdapterFactsV8Text;
    turnField: AdapterFactsV8Text;
    messageRole: {
      path: AdapterFactsV8Text;
      value: AdapterFactsV8Text;
    };
    messageText: AdapterFactsV8Text;
    values: AdapterFactsV8MarkerMap;
    otherwise: AdapterFactsV8Text;
  };
  signIn?: {
    readBy: AdapterFactsV8Text;
    conformance: AdapterFactsV8Text;
    args: AdapterFactsV8Texts;
    signedIn: AdapterFactsV8Text;
  };
  stop?: {
    readBy: AdapterFactsV8Text;
    conformance: AdapterFactsV8Text;
    turn: {
      payload: AdapterFactsV8Text;
      transcript: AdapterFactsV8Text;
      elsewhere?: AdapterFactsV8Text;
    };
    cause: {
      readBy?: AdapterFactsV8Text;
      payload?: {
        field: AdapterFactsV8Text;
        values: AdapterFactsV8CauseMap;
      };
      errors?: {
        match: AdapterFactsV8Match;
        field: AdapterFactsV8Text;
        values: AdapterFactsV8CauseMap;
      };
      rateLimits?: {
        match: AdapterFactsV8Match;
        reached: AdapterFactsV8Text;
        windows: AdapterFactsV8Texts;
        used: AdapterFactsV8Text;
        resetsAt: AdapterFactsV8Text;
        toMs: number;
        spent: AdapterFactsV8StopCause;
        withoutReset: AdapterFactsV8StopCause;
      };
      otherwise: AdapterFactsV8StopCause;
    };
    usage: {
      readBy?: AdapterFactsV8Text;
      covers: "turn" | "session";
      records: {
        match: AdapterFactsV8Match;
        has: AdapterFactsV8Text;
        skip?: AdapterFactsV8Match;
        once?: AdapterFactsV8Text;
      };
      take: "sum" | "last";
      counts: {
        input: AdapterFactsV8Texts;
        cached: AdapterFactsV8Texts;
        output: AdapterFactsV8Texts;
      };
      exact: boolean;
      model: {
        record?: AdapterFactsV8Text;
        payload?: AdapterFactsV8Text;
      };
      contextFill?: {
        used: AdapterFactsV8Texts;
        window: AdapterFactsV8Text;
      };
    };
  };
  readUsage?: AdapterFactsV8Operation;
  taskList?: {
    readBy: AdapterFactsV8Text;
    conformance: AdapterFactsV8Text;
    tool: AdapterFactsV8Text;
    items: AdapterFactsV8Text;
    text: AdapterFactsV8Text;
    status: AdapterFactsV8Text;
    open: AdapterFactsV8Texts;
  };
  tokenizer?: {
    readBy: AdapterFactsV8Text;
    conformance: AdapterFactsV8Text;
    name: AdapterFactsV8Text;
    package: AdapterFactsV8Text;
    version: AdapterFactsV8Version;
  };
  mods?: {
    readBy: AdapterFactsV8Text;
    conformance: AdapterFactsV8Text;
    since: {
      terminal: AdapterFactsV8Version;
      desktop: AdapterFactsV8Version;
    };
    validate: {
      args: AdapterFactsV8Texts;
      hooks: AdapterFactsV8Text;
      calls: AdapterFactsV8Text;
    };
    overrides: {
      event: AdapterFactsV8Text;
      past: AdapterFactsV8Text;
    };
    promptCalls: AdapterFactsV8Texts;
    holdsWhen: Array<{
      case: "managed" | "login" | "plan" | "interactive";
      text: AdapterFactsV8Text;
      subscriptionTypes?: AdapterFactsV8Texts;
      mode?: AdapterFactsV8Text;
      since?: AdapterFactsV8Version;
      tools?: AdapterFactsV8Texts;
    }>;
  };
  contextOutput?: {
    readBy: AdapterFactsV8Text;
    conformance: AdapterFactsV8Text;
    capChars: number;
    previewChars: number;
    versions: Array<AdapterFactsV8Version>;
    source: AdapterFactsV8Text;
    events: { [key: string]: {
      additionalContext: AdapterFactsV8Reach;
      systemMessage: AdapterFactsV8Reach;
      stdout: AdapterFactsV8Reach;
      stderr: AdapterFactsV8Reach;
      stderrOnBlock: AdapterFactsV8Reach;
    } };
  };
  classifyStop?: AdapterFactsV8Operation;
  skills?: AdapterFactsV8Operation;
  entries?: {
    readBy?: string;
    name: string;
    home?: string;
    mcp?: {
      file: string;
      format: "json" | "toml";
      key: string;
      perProject?: string;
      transports: {
        stdio?: {
          type?: string;
          fields: Array<string>;
          names?: { [key: string]: string };
          commandArray?: boolean;
        };
        http?: {
          type?: string;
          fields: Array<string>;
          names?: { [key: string]: string };
          commandArray?: boolean;
        };
      };
      refused: Array<{
        transport: "stdio" | "http";
        field: string;
        reason?: string;
      }>;
      list?: Array<string>;
    };
    skills?: {
      write: string;
      readFrom: Array<string>;
    };
  };
  daemon?: {
    readBy?: string;
    restart: Array<string>;
    picksUp: { [key: string]: {
      "hooks.json": boolean;
      mcp_servers: boolean;
      readBy?: string;
    } };
  };
  retries?: {
    readBy: AdapterFactsV8Text;
    conformance: AdapterFactsV8Text;
    match: AdapterFactsV8Match;
    attempt: AdapterFactsV8Text;
    max: AdapterFactsV8Text;
    at: AdapterFactsV8Text;
    id: AdapterFactsV8Text;
    cause: {
      fields: AdapterFactsV8Texts;
      values: { [key: string]: AdapterFactsV8RetryCause };
      otherwise: AdapterFactsV8RetryCause;
    };
    reply: AdapterFactsV8Match;
    source: AdapterFactsV8Text;
  };
  ruleLoad: {
    readBy: AdapterFactsV8Text;
    conformance: AdapterFactsV8Text;
    entries: Array<AdapterFactsV8RuleLoadEntry>;
  };
  toolResult: {
    readBy: AdapterFactsV8Text;
    conformance: AdapterFactsV8Text;
    tokenizer: {
      name: AdapterFactsV8Text;
      package: AdapterFactsV8Text;
      version: AdapterFactsV8Version;
      readBy: AdapterFactsV8Text;
    };
    entries: Array<AdapterFactsV8ToolResultEntry>;
  };
  toolLoading?: {
    readBy: AdapterFactsV8Text;
    conformance: AdapterFactsV8Text;
    entries: Array<{
      versions: Array<AdapterFactsV8Version>;
      way: "whole" | "search" | "unread";
      instructionsCutChars: number | null;
      mark: {
        field: AdapterFactsV8Text;
        key: AdapterFactsV8Text;
        value: boolean;
      } | null;
      source: AdapterFactsV8Text;
    }>;
  };
}

export type AdapterFactsV9Text = string;

export type AdapterFactsV9Match = { [key: string]: unknown };

export type AdapterFactsV9Texts = Array<AdapterFactsV9Text>;

export type AdapterFactsV9Version = string;

export type AdapterFactsV9Reach = "model" | "user" | "debug" | "none";

export type AdapterFactsV9TextMap = { [key: string]: AdapterFactsV9Text };

export type AdapterFactsV9DataTemplate = { [key: string]: AdapterFactsV9Text };

export type AdapterFactsV9FieldTypes = { [key: string]: string };

export type AdapterFactsV9Payload = {
  required: AdapterFactsV9FieldTypes;
  optional: AdapterFactsV9FieldTypes;
  tools?: { [key: string]: AdapterFactsV9FieldTypes };
};

export type AdapterFactsV9ToolKind = "shell" | "read" | "edit" | "write" | "search" | "fetch" | "mcp" | "unknown";

export type AdapterFactsV9StopCause = "sign_in_required" | "token_refresh_failed" | "plan_window_spent" | "rate_limited" | "refusal" | "max_turns" | "context_overflow" | "tool_schema_rejected" | "agent_crashed" | "timed_out" | "unknown";

export type AdapterFactsV9CauseMap = { [key: string]: AdapterFactsV9StopCause };

export type AdapterFactsV9OriginRule = {
  prompt?: AdapterFactsV9Text;
  match?: { [key: string]: unknown };
  from: AdapterFactsV9Text;
  data?: { [key: string]: AdapterFactsV9Text };
};

export type AdapterFactsV9HookRule = {
  kind: string;
  data?: AdapterFactsV9DataTemplate;
  origin?: {
    join?: {
      payload: AdapterFactsV9Text;
      transcript: AdapterFactsV9Text;
    };
    rules: Array<AdapterFactsV9OriginRule>;
    otherwise: AdapterFactsV9Text;
  };
  call?: "kind" | "detail";
  stop?: boolean;
  cause?: {
    field: AdapterFactsV9Text;
    values: AdapterFactsV9CauseMap;
    otherwise: AdapterFactsV9StopCause;
  };
  state?: {
    field: AdapterFactsV9Text;
    values: { [key: string]: "working" | "waiting" | "finished" };
  };
};

export type AdapterFactsV9Operation = {
  readBy: AdapterFactsV9Text;
  conformance: AdapterFactsV9Text;
};

export type AdapterFactsV9MarkerMap = { [key: string]: AdapterFactsV9Text };

export type AdapterFactsV9RetryCause = "overloaded" | "rate_limited" | "server_error" | "connection" | "unknown";

export type AdapterFactsV9RuleLoadEntry = {
  versions: Array<AdapterFactsV9Version>;
  source: AdapterFactsV9Text;
  home: {
    dir: AdapterFactsV9Text;
    env?: AdapterFactsV9Text;
  };
  walk: {
    from: "root" | "project";
    markers?: Array<AdapterFactsV9Text>;
    markersKey?: AdapterFactsV9Text;
  };
  sets: Array<{
    name: AdapterFactsV9Text;
    files: Array<AdapterFactsV9Text>;
    pick: "all" | "first";
    moreKey?: AdapterFactsV9Text;
  }>;
  user: {
    name: AdapterFactsV9Text;
    files: Array<AdapterFactsV9Text>;
    pick: "all" | "first";
    moreKey?: AdapterFactsV9Text;
  };
  setting: {
    name: AdapterFactsV9Text;
    file: AdapterFactsV9Text;
    keys: Array<AdapterFactsV9Text>;
    default: AdapterFactsV9Text;
  } | null;
  modes: { [key: string]: {
    sets: Array<AdapterFactsV9Text>;
    shadows?: { [key: string]: AdapterFactsV9Text };
    user: boolean;
  } };
  cap: {
    maxBytes: number;
    per: "file" | "project";
    past: "cut" | "skipped";
    key?: AdapterFactsV9Text;
    file?: AdapterFactsV9Text;
  } | null;
  memoryIndex: {
    file: AdapterFactsV9Text;
    maxLines: number;
    maxBytes: number;
  } | null;
  stops: Array<{
    cause: "untrusted";
    file: AdapterFactsV9Text;
    key: AdapterFactsV9Text;
    value: AdapterFactsV9Text;
  }>;
  loadEvent: {
    hook: AdapterFactsV9Text;
    file: AdapterFactsV9Text;
    reason?: AdapterFactsV9Text;
    silent?: Array<AdapterFactsV9Text>;
  } | null;
};

export type AdapterFactsV9ToolResultEntry = {
  versions: Array<AdapterFactsV9Version>;
  result: {
    chars?: number;
    tokens?: number;
    bytes?: number;
    past: AdapterFactsV9Text;
  };
  error: {
    chars?: number;
    tokens?: number;
    bytes?: number;
    past: AdapterFactsV9Text;
  };
  source: AdapterFactsV9Text;
};

export type AdapterFactsV9McpHandshakeEntry = {
  versions: Array<AdapterFactsV9Version>;
  revision: string;
  request: string;
};

/** adapter.facts@9 */
export interface AdapterFactsV9 {
  schema: "adapter.facts@9";
  versions: Array<AdapterFactsV9Version>;
  agent: string;
  hookTimeouts: {
    readBy: AdapterFactsV9Text;
    conformance: AdapterFactsV9Text;
    defaultMs?: number | null;
    perHook?: { [key: string]: number };
  };
  routes?: {
    network: {
      readBy: AdapterFactsV9Text;
      measured: AdapterFactsV9Text;
      hookOverheadMs: number;
      failOpenMs: number;
    };
  };
  continuation: {
    readBy: AdapterFactsV9Text;
    conformance: AdapterFactsV9Text;
    cap?: number;
    field?: AdapterFactsV9Text;
  };
  launch: {
    readBy: AdapterFactsV9Text;
    conformance: AdapterFactsV9Text;
    session?: {
      readBy?: AdapterFactsV9Text;
      args: AdapterFactsV9Texts;
    };
    resume?: {
      readBy: AdapterFactsV9Text;
      args: AdapterFactsV9Texts;
    };
    readOnlyJob?: {
      readBy?: AdapterFactsV9Text;
      args: AdapterFactsV9Texts;
      prompt: AdapterFactsV9Text;
    };
    started?: {
      readBy?: AdapterFactsV9Text;
      args: AdapterFactsV9Texts;
      asks: AdapterFactsV9Text;
      modes: AdapterFactsV9TextMap;
      skipping: AdapterFactsV9Texts;
      skippingBy?: {
        readBy?: AdapterFactsV9Text;
        versions: { [key: string]: AdapterFactsV9Texts };
      };
      nested: AdapterFactsV9Texts;
      home: AdapterFactsV9Text;
      defaultHome: AdapterFactsV9Text;
      trust?: {
        readBy?: AdapterFactsV9Text;
        file: AdapterFactsV9Text;
        homeFile: AdapterFactsV9Text;
        set: AdapterFactsV9Text;
      };
    };
  };
  sandbox?: {
    readBy: AdapterFactsV9Text;
    conformance: AdapterFactsV9Text;
    versions: { [key: string]: {
      settings?: AdapterFactsV9Text;
      args?: AdapterFactsV9Texts;
      modes?: AdapterFactsV9TextMap;
      walls: {
        writes?: AdapterFactsV9Text;
        credentials?: AdapterFactsV9Text;
        network?: AdapterFactsV9Text;
      };
      wayOut: {
        call: AdapterFactsV9Text;
        setting: AdapterFactsV9Text;
        off: boolean;
      };
    } };
  };
  modelFamily: {
    readBy: AdapterFactsV9Text;
    conformance: AdapterFactsV9Text;
    families: AdapterFactsV9TextMap;
  };
  billing: {
    readBy: AdapterFactsV9Text;
    conformance: AdapterFactsV9Text;
    apiKeyVariables: AdapterFactsV9Texts;
  };
  usage: {
    readBy: AdapterFactsV9Text;
    conformance: AdapterFactsV9Text;
    cost: "reported" | "estimated" | "unpriced";
    costFrom: AdapterFactsV9Text;
    tokens: AdapterFactsV9Text;
  };
  questionTools: {
    readBy: AdapterFactsV9Text;
    conformance: AdapterFactsV9Text;
    tools: AdapterFactsV9Texts;
    hook?: AdapterFactsV9Text;
  };
  slashCommands?: {
    readBy: AdapterFactsV9Text;
    commands: AdapterFactsV9Texts;
  };
  transcripts: {
    readBy: AdapterFactsV9Text;
    conformance: AdapterFactsV9Text;
    home: Array<AdapterFactsV9Text>;
    path: AdapterFactsV9Text;
    archived?: AdapterFactsV9Text;
  };
  appLinks: {
    readBy: AdapterFactsV9Text;
    conformance: AdapterFactsV9Text;
    open: AdapterFactsV9Text;
  };
  errorTexts: {
    readBy: AdapterFactsV9Text;
    conformance: AdapterFactsV9Text;
    causes: AdapterFactsV9CauseMap;
  };
  events: {
    readBy: AdapterFactsV9Text;
    conformance: AdapterFactsV9Text;
    versions: { [key: string]: { [key: string]: AdapterFactsV9Payload } };
  };
  mapping: {
    readBy: AdapterFactsV9Text;
    conformance: AdapterFactsV9Text;
    common: AdapterFactsV9DataTemplate;
    SessionStart?: AdapterFactsV9HookRule;
    UserPromptSubmit?: AdapterFactsV9HookRule;
    PreToolUse?: AdapterFactsV9HookRule;
    PermissionRequest?: AdapterFactsV9HookRule;
    PostToolUse?: AdapterFactsV9HookRule;
    PostToolUseFailure?: AdapterFactsV9HookRule;
    Stop?: AdapterFactsV9HookRule;
    StopFailure?: AdapterFactsV9HookRule;
    SessionEnd?: AdapterFactsV9HookRule;
    SubagentStart?: AdapterFactsV9HookRule;
    SubagentStop?: AdapterFactsV9HookRule;
    TaskCreated?: AdapterFactsV9HookRule;
    TaskCompleted?: AdapterFactsV9HookRule;
    Notification?: AdapterFactsV9HookRule;
    Elicitation?: AdapterFactsV9HookRule;
    ElicitationResult?: AdapterFactsV9HookRule;
    TeammateIdle?: AdapterFactsV9HookRule;
    WorktreeCreate?: AdapterFactsV9HookRule;
    WorktreeRemove?: AdapterFactsV9HookRule;
    PreCompact?: AdapterFactsV9HookRule;
    PostCompact?: AdapterFactsV9HookRule;
    Interrupt?: AdapterFactsV9HookRule;
    sessionStart?: AdapterFactsV9HookRule;
    sessionEnd?: AdapterFactsV9HookRule;
    preToolUse?: AdapterFactsV9HookRule;
    postToolUse?: AdapterFactsV9HookRule;
    stop?: AdapterFactsV9HookRule;
  };
  toolKinds: {
    readBy: AdapterFactsV9Text;
    conformance: AdapterFactsV9Text;
    tools: { [key: string]: AdapterFactsV9ToolKind };
    prefixes?: { [key: string]: AdapterFactsV9ToolKind };
    otherwise: AdapterFactsV9ToolKind;
  };
  toolDetail?: {
    readBy: AdapterFactsV9Text;
    conformance: AdapterFactsV9Text;
    command?: AdapterFactsV9TextMap;
    paths?: AdapterFactsV9TextMap;
    mcp?: {
      tool: AdapterFactsV9Text;
    };
  };
  patch?: {
    readBy: AdapterFactsV9Text;
    conformance: AdapterFactsV9Text;
    tools: AdapterFactsV9Texts;
    command: AdapterFactsV9Text;
    shell: AdapterFactsV9Text;
  };
  turnWithoutPrompt?: {
    readBy: AdapterFactsV9Text;
    conformance: AdapterFactsV9Text;
    payloadField: AdapterFactsV9Text;
    startedBy: AdapterFactsV9Texts;
    turnEntry: AdapterFactsV9Text;
    turnField: AdapterFactsV9Text;
    messageRole: {
      path: AdapterFactsV9Text;
      value: AdapterFactsV9Text;
    };
    messageText: AdapterFactsV9Text;
    values: AdapterFactsV9MarkerMap;
    otherwise: AdapterFactsV9Text;
  };
  process?: {
    readBy: AdapterFactsV9Text;
    binary: AdapterFactsV9Text;
    commandLines?: AdapterFactsV9Texts;
  };
  signIn?: {
    readBy: AdapterFactsV9Text;
    conformance: AdapterFactsV9Text;
    args: AdapterFactsV9Texts;
    files?: Array<string>;
    signedIn: AdapterFactsV9Text;
  };
  stop?: {
    readBy: AdapterFactsV9Text;
    conformance: AdapterFactsV9Text;
    turn: {
      payload: AdapterFactsV9Text;
      transcript: AdapterFactsV9Text;
      elsewhere?: AdapterFactsV9Text;
    };
    cause: {
      readBy?: AdapterFactsV9Text;
      payload?: {
        field: AdapterFactsV9Text;
        values: AdapterFactsV9CauseMap;
      };
      errors?: {
        match: AdapterFactsV9Match;
        field: AdapterFactsV9Text;
        values: AdapterFactsV9CauseMap;
      };
      rateLimits?: {
        match: AdapterFactsV9Match;
        reached: AdapterFactsV9Text;
        windows: AdapterFactsV9Texts;
        used: AdapterFactsV9Text;
        resetsAt: AdapterFactsV9Text;
        toMs: number;
        spent: AdapterFactsV9StopCause;
        withoutReset: AdapterFactsV9StopCause;
      };
      otherwise: AdapterFactsV9StopCause;
    };
    usage: {
      readBy?: AdapterFactsV9Text;
      covers: "turn" | "session";
      records: {
        match: AdapterFactsV9Match;
        has: AdapterFactsV9Text;
        skip?: AdapterFactsV9Match;
        once?: AdapterFactsV9Text;
      };
      take: "sum" | "last";
      counts: {
        input: AdapterFactsV9Texts;
        cached: AdapterFactsV9Texts;
        output: AdapterFactsV9Texts;
      };
      exact: boolean;
      model: {
        record?: AdapterFactsV9Text;
        payload?: AdapterFactsV9Text;
      };
      contextFill?: {
        used: AdapterFactsV9Texts;
        window: AdapterFactsV9Text;
      };
    };
  };
  readUsage?: AdapterFactsV9Operation;
  taskList?: {
    readBy: AdapterFactsV9Text;
    conformance: AdapterFactsV9Text;
    tool: AdapterFactsV9Text;
    items: AdapterFactsV9Text;
    text: AdapterFactsV9Text;
    status: AdapterFactsV9Text;
    open: AdapterFactsV9Texts;
  };
  tokenizer?: {
    readBy: AdapterFactsV9Text;
    conformance: AdapterFactsV9Text;
    name: AdapterFactsV9Text;
    package: AdapterFactsV9Text;
    version: AdapterFactsV9Version;
  };
  mods?: {
    readBy: AdapterFactsV9Text;
    conformance: AdapterFactsV9Text;
    since: {
      terminal: AdapterFactsV9Version;
      desktop: AdapterFactsV9Version;
    };
    validate: {
      args: AdapterFactsV9Texts;
      hooks: AdapterFactsV9Text;
      calls: AdapterFactsV9Text;
    };
    overrides: {
      event: AdapterFactsV9Text;
      past: AdapterFactsV9Text;
    };
    promptCalls: AdapterFactsV9Texts;
    holdsWhen: Array<{
      case: "managed" | "login" | "plan" | "interactive";
      text: AdapterFactsV9Text;
      subscriptionTypes?: AdapterFactsV9Texts;
      mode?: AdapterFactsV9Text;
      since?: AdapterFactsV9Version;
      tools?: AdapterFactsV9Texts;
    }>;
  };
  contextOutput?: {
    readBy: AdapterFactsV9Text;
    conformance: AdapterFactsV9Text;
    capChars: number;
    previewChars: number;
    versions: Array<AdapterFactsV9Version>;
    source: AdapterFactsV9Text;
    events: { [key: string]: {
      additionalContext: AdapterFactsV9Reach;
      systemMessage: AdapterFactsV9Reach;
      stdout: AdapterFactsV9Reach;
      stderr: AdapterFactsV9Reach;
      stderrOnBlock: AdapterFactsV9Reach;
    } };
  };
  classifyStop?: AdapterFactsV9Operation;
  skills?: AdapterFactsV9Operation;
  entries?: {
    readBy?: string;
    name: string;
    home?: string;
    mcp?: {
      file: string;
      format: "json" | "toml";
      key: string;
      perProject?: string;
      transports: {
        stdio?: {
          type?: string;
          fields: Array<string>;
          names?: { [key: string]: string };
          commandArray?: boolean;
        };
        http?: {
          type?: string;
          fields: Array<string>;
          names?: { [key: string]: string };
          commandArray?: boolean;
        };
      };
      refused: Array<{
        transport: "stdio" | "http";
        field: string;
        reason?: string;
      }>;
      list?: Array<string>;
    };
    skills?: {
      write: string;
      readFrom: Array<string>;
    };
  };
  daemon?: {
    readBy?: string;
    restart: Array<string>;
    picksUp: { [key: string]: {
      "hooks.json": boolean;
      mcp_servers: boolean;
      readBy?: string;
    } };
  };
  retries?: {
    readBy: AdapterFactsV9Text;
    conformance: AdapterFactsV9Text;
    match: AdapterFactsV9Match;
    attempt: AdapterFactsV9Text;
    max: AdapterFactsV9Text;
    at: AdapterFactsV9Text;
    id: AdapterFactsV9Text;
    cause: {
      fields: AdapterFactsV9Texts;
      values: { [key: string]: AdapterFactsV9RetryCause };
      otherwise: AdapterFactsV9RetryCause;
    };
    reply: AdapterFactsV9Match;
    source: AdapterFactsV9Text;
  };
  ruleLoad: {
    readBy: AdapterFactsV9Text;
    conformance: AdapterFactsV9Text;
    entries: Array<AdapterFactsV9RuleLoadEntry>;
  };
  toolResult: {
    readBy: AdapterFactsV9Text;
    conformance: AdapterFactsV9Text;
    tokenizer: {
      name: AdapterFactsV9Text;
      package: AdapterFactsV9Text;
      version: AdapterFactsV9Version;
      readBy: AdapterFactsV9Text;
    };
    entries: Array<AdapterFactsV9ToolResultEntry>;
  };
  toolLoading?: {
    readBy: AdapterFactsV9Text;
    conformance: AdapterFactsV9Text;
    entries: Array<{
      versions: Array<AdapterFactsV9Version>;
      way: "whole" | "search" | "unread";
      instructionsCutChars: number | null;
      mark: {
        field: AdapterFactsV9Text;
        key: AdapterFactsV9Text;
        value: boolean;
      } | null;
      source: AdapterFactsV9Text;
    }>;
  };
  mcpHandshake: {
    readBy: AdapterFactsV9Text;
    conformance: AdapterFactsV9Text;
    entries: Array<AdapterFactsV9McpHandshakeEntry>;
  };
}

/** adapter.unsupported@1 */
export type AdapterUnsupported = { [key: string]: Array<"startTurn" | "steer" | "followUp" | "interrupt" | "respond" | "history"> };

/** agent.reach@1 */
export interface AgentReach {
  v: 1;
  id: string;
  kind: "agent.reach";
  subject?: string;
  writer: "core";
  actor: string;
  scope: string;
  ts: number;
  seq?: bigint;
  log_pos?: number;
  data: {
    agent: string;
    name: string;
    state: "waiting" | "unreachable" | "reached";
    code?: string;
    why?: string;
    fix?: string;
  };
  evidence?: Array<string>;
}

/** agent.stop@1 */
export interface AgentStop {
  v: 1;
  id: string;
  kind: "agent.stop";
  subject: string;
  writer: "hook";
  actor: string;
  scope: string;
  ts: number;
  seq?: bigint;
  log_pos?: number;
  data: {
    turn: number;
    did_work: boolean;
  };
  evidence?: Array<string>;
}

export type AgentStopV2Turn = number;

export type AgentStopV2Usage = {
  covers: "turn" | "session";
  model: string | null;
  input: AgentStopV2Count;
  cached: AgentStopV2Count;
  output: AgentStopV2Count;
  context_fill: number | null;
  cost: AgentStopV2Cost;
} | null;

export type AgentStopV2Count = null | {
  value: number;
  exact: true;
} | {
  value: number;
  exact: false;
};

export type AgentStopV2Cost = {
  usd: number;
  basis: "reported";
} | {
  usd: number;
  basis: "estimated";
  rate_card: string;
} | {
  usd: null;
  basis: "unpriced";
};

/** agent.stop@2 */
export interface AgentStopV2 {
  v: 2;
  id: string;
  kind: "agent.stop";
  subject: string;
  writer: "hook";
  actor: string;
  scope: string;
  ts: number;
  seq?: bigint;
  log_pos?: number;
  data: {
    turn: AgentStopV2Turn;
    did_work: boolean;
    cause: "sign_in_required";
    usage: AgentStopV2Usage;
  } | {
    turn: AgentStopV2Turn;
    did_work: boolean;
    cause: "token_refresh_failed";
    usage: AgentStopV2Usage;
  } | {
    turn: AgentStopV2Turn;
    did_work: boolean;
    cause: "plan_window_spent";
    plan_resets: number;
    usage: AgentStopV2Usage;
  } | {
    turn: AgentStopV2Turn;
    did_work: boolean;
    cause: "rate_limited";
    usage: AgentStopV2Usage;
  } | {
    turn: AgentStopV2Turn;
    did_work: boolean;
    cause: "refusal";
    usage: AgentStopV2Usage;
  } | {
    turn: AgentStopV2Turn;
    did_work: boolean;
    cause: "max_turns";
    usage: AgentStopV2Usage;
  } | {
    turn: AgentStopV2Turn;
    did_work: boolean;
    cause: "context_overflow";
    usage: AgentStopV2Usage;
  } | {
    turn: AgentStopV2Turn;
    did_work: boolean;
    cause: "tool_schema_rejected";
    usage: AgentStopV2Usage;
  } | {
    turn: AgentStopV2Turn;
    did_work: boolean;
    cause: "agent_crashed";
    usage: AgentStopV2Usage;
  } | {
    turn: AgentStopV2Turn;
    did_work: boolean;
    cause: "timed_out";
    usage: AgentStopV2Usage;
  } | {
    turn: AgentStopV2Turn;
    did_work: boolean;
    cause: "unknown";
    usage: AgentStopV2Usage;
  };
  evidence?: Array<string>;
}

export type AgentStopV3Turn = number;

export type AgentStopV3Usage = {
  covers: "turn" | "session";
  model: string | null;
  input: AgentStopV3Count;
  cached: AgentStopV3Count;
  output: AgentStopV3Count;
  context_fill: number | null;
  cost: AgentStopV3Cost;
} | null;

export type AgentStopV3Count = null | {
  value: number;
  exact: true;
} | {
  value: number;
  exact: false;
};

export type AgentStopV3Cost = {
  usd: number;
  basis: "reported";
} | {
  usd: number;
  basis: "estimated";
  rate_card: string;
} | {
  usd: null;
  basis: "unpriced";
};

export type AgentStopV3Loop = {
  state: "looping";
  due: number | null;
} | {
  state: "none_left";
};

/** agent.stop@3 */
export interface AgentStopV3 {
  v: 3;
  id: string;
  kind: "agent.stop";
  subject: string;
  writer: "hook";
  actor: string;
  scope: string;
  ts: number;
  seq?: bigint;
  log_pos?: number;
  data: {
    turn: AgentStopV3Turn;
    did_work: boolean;
    cause: "sign_in_required";
    usage: AgentStopV3Usage;
    outcome: "finished" | "failed";
    signature?: string;
    owner?: "agent" | "you" | "service";
    loop?: AgentStopV3Loop;
  } | {
    turn: AgentStopV3Turn;
    did_work: boolean;
    cause: "token_refresh_failed";
    usage: AgentStopV3Usage;
    outcome: "finished" | "failed";
    signature?: string;
    owner?: "agent" | "you" | "service";
    loop?: AgentStopV3Loop;
  } | {
    turn: AgentStopV3Turn;
    did_work: boolean;
    cause: "plan_window_spent";
    plan_resets: number;
    usage: AgentStopV3Usage;
    outcome: "finished" | "failed";
    signature?: string;
    owner?: "agent" | "you" | "service";
    loop?: AgentStopV3Loop;
  } | {
    turn: AgentStopV3Turn;
    did_work: boolean;
    cause: "rate_limited";
    usage: AgentStopV3Usage;
    outcome: "finished" | "failed";
    signature?: string;
    owner?: "agent" | "you" | "service";
    loop?: AgentStopV3Loop;
  } | {
    turn: AgentStopV3Turn;
    did_work: boolean;
    cause: "refusal";
    usage: AgentStopV3Usage;
    outcome: "finished" | "failed";
    signature?: string;
    owner?: "agent" | "you" | "service";
    loop?: AgentStopV3Loop;
  } | {
    turn: AgentStopV3Turn;
    did_work: boolean;
    cause: "max_turns";
    usage: AgentStopV3Usage;
    outcome: "finished" | "failed";
    signature?: string;
    owner?: "agent" | "you" | "service";
    loop?: AgentStopV3Loop;
  } | {
    turn: AgentStopV3Turn;
    did_work: boolean;
    cause: "context_overflow";
    usage: AgentStopV3Usage;
    outcome: "finished" | "failed";
    signature?: string;
    owner?: "agent" | "you" | "service";
    loop?: AgentStopV3Loop;
  } | {
    turn: AgentStopV3Turn;
    did_work: boolean;
    cause: "tool_schema_rejected";
    usage: AgentStopV3Usage;
    outcome: "finished" | "failed";
    signature?: string;
    owner?: "agent" | "you" | "service";
    loop?: AgentStopV3Loop;
  } | {
    turn: AgentStopV3Turn;
    did_work: boolean;
    cause: "agent_crashed";
    usage: AgentStopV3Usage;
    outcome: "finished" | "failed";
    signature?: string;
    owner?: "agent" | "you" | "service";
    loop?: AgentStopV3Loop;
  } | {
    turn: AgentStopV3Turn;
    did_work: boolean;
    cause: "timed_out";
    usage: AgentStopV3Usage;
    outcome: "finished" | "failed";
    signature?: string;
    owner?: "agent" | "you" | "service";
    loop?: AgentStopV3Loop;
  } | {
    turn: AgentStopV3Turn;
    did_work: boolean;
    cause: "unknown";
    usage: AgentStopV3Usage;
    outcome: "finished" | "failed";
    signature?: string;
    owner?: "agent" | "you" | "service";
    loop?: AgentStopV3Loop;
  };
  evidence?: Array<string>;
}

export type AgentStopV4Turn = number;

export type AgentStopV4Usage = {
  covers: "turn" | "session";
  model: string | null;
  input: AgentStopV4Count;
  cached: AgentStopV4Count;
  output: AgentStopV4Count;
  context_fill: number | null;
  cost: AgentStopV4Cost;
} | null;

export type AgentStopV4Count = null | {
  value: number;
  exact: true;
} | {
  value: number;
  exact: false;
};

export type AgentStopV4Cost = {
  usd: number;
  basis: "reported";
} | {
  usd: number;
  basis: "estimated";
  rate_card: string;
} | {
  usd: null;
  basis: "unpriced";
};

export type AgentStopV4Loop = {
  state: "looping";
  due: number | null;
} | {
  state: "none_left";
};

/** agent.stop@4 */
export interface AgentStopV4 {
  v: 4;
  id: string;
  kind: "agent.stop";
  subject: string;
  writer: "hook";
  actor: string;
  scope: string;
  ts: number;
  seq?: bigint;
  log_pos?: number;
  data: {
    turn: AgentStopV4Turn;
    did_work: boolean;
    claim: boolean;
    cause: "sign_in_required";
    usage: AgentStopV4Usage;
    outcome: "finished" | "failed";
    signature?: string;
    owner?: "agent" | "you" | "service";
    loop?: AgentStopV4Loop;
  } | {
    turn: AgentStopV4Turn;
    did_work: boolean;
    claim: boolean;
    cause: "token_refresh_failed";
    usage: AgentStopV4Usage;
    outcome: "finished" | "failed";
    signature?: string;
    owner?: "agent" | "you" | "service";
    loop?: AgentStopV4Loop;
  } | {
    turn: AgentStopV4Turn;
    did_work: boolean;
    claim: boolean;
    cause: "plan_window_spent";
    plan_resets: number;
    usage: AgentStopV4Usage;
    outcome: "finished" | "failed";
    signature?: string;
    owner?: "agent" | "you" | "service";
    loop?: AgentStopV4Loop;
  } | {
    turn: AgentStopV4Turn;
    did_work: boolean;
    claim: boolean;
    cause: "rate_limited";
    usage: AgentStopV4Usage;
    outcome: "finished" | "failed";
    signature?: string;
    owner?: "agent" | "you" | "service";
    loop?: AgentStopV4Loop;
  } | {
    turn: AgentStopV4Turn;
    did_work: boolean;
    claim: boolean;
    cause: "refusal";
    usage: AgentStopV4Usage;
    outcome: "finished" | "failed";
    signature?: string;
    owner?: "agent" | "you" | "service";
    loop?: AgentStopV4Loop;
  } | {
    turn: AgentStopV4Turn;
    did_work: boolean;
    claim: boolean;
    cause: "max_turns";
    usage: AgentStopV4Usage;
    outcome: "finished" | "failed";
    signature?: string;
    owner?: "agent" | "you" | "service";
    loop?: AgentStopV4Loop;
  } | {
    turn: AgentStopV4Turn;
    did_work: boolean;
    claim: boolean;
    cause: "context_overflow";
    usage: AgentStopV4Usage;
    outcome: "finished" | "failed";
    signature?: string;
    owner?: "agent" | "you" | "service";
    loop?: AgentStopV4Loop;
  } | {
    turn: AgentStopV4Turn;
    did_work: boolean;
    claim: boolean;
    cause: "tool_schema_rejected";
    usage: AgentStopV4Usage;
    outcome: "finished" | "failed";
    signature?: string;
    owner?: "agent" | "you" | "service";
    loop?: AgentStopV4Loop;
  } | {
    turn: AgentStopV4Turn;
    did_work: boolean;
    claim: boolean;
    cause: "agent_crashed";
    usage: AgentStopV4Usage;
    outcome: "finished" | "failed";
    signature?: string;
    owner?: "agent" | "you" | "service";
    loop?: AgentStopV4Loop;
  } | {
    turn: AgentStopV4Turn;
    did_work: boolean;
    claim: boolean;
    cause: "timed_out";
    usage: AgentStopV4Usage;
    outcome: "finished" | "failed";
    signature?: string;
    owner?: "agent" | "you" | "service";
    loop?: AgentStopV4Loop;
  } | {
    turn: AgentStopV4Turn;
    did_work: boolean;
    claim: boolean;
    cause: "unknown";
    usage: AgentStopV4Usage;
    outcome: "finished" | "failed";
    signature?: string;
    owner?: "agent" | "you" | "service";
    loop?: AgentStopV4Loop;
  };
  evidence?: Array<string>;
}

export type AgentStopV5Turn = number;

export type AgentStopV5Usage = {
  covers: "turn" | "session";
  model: string | null;
  input: AgentStopV5Count;
  cached: AgentStopV5Count;
  output: AgentStopV5Count;
  context_fill: number | null;
  cost: AgentStopV5Cost;
} | null;

export type AgentStopV5Count = null | {
  value: number;
  exact: true;
} | {
  value: number;
  exact: false;
};

export type AgentStopV5Cost = {
  usd: number;
  basis: "reported";
} | {
  usd: number;
  basis: "estimated";
  rate_card: string;
} | {
  usd: null;
  basis: "unpriced";
};

export type AgentStopV5Loop = {
  state: "looping";
  due: number | null;
} | {
  state: "none_left";
};

/** agent.stop@5 */
export interface AgentStopV5 {
  v: 5;
  id: string;
  kind: "agent.stop";
  subject: string;
  writer: "hook";
  actor: string;
  scope: string;
  ts: number;
  seq?: bigint;
  log_pos?: number;
  data: {
    turn: AgentStopV5Turn;
    did_work: boolean;
    claim: boolean;
    cause: "sign_in_required";
    usage: AgentStopV5Usage;
    outcome: "finished" | "failed";
    child?: string;
    signature?: string;
    owner?: "agent" | "you" | "service";
    loop?: AgentStopV5Loop;
  } | {
    turn: AgentStopV5Turn;
    did_work: boolean;
    claim: boolean;
    cause: "token_refresh_failed";
    usage: AgentStopV5Usage;
    outcome: "finished" | "failed";
    child?: string;
    signature?: string;
    owner?: "agent" | "you" | "service";
    loop?: AgentStopV5Loop;
  } | {
    turn: AgentStopV5Turn;
    did_work: boolean;
    claim: boolean;
    cause: "plan_window_spent";
    plan_resets: number;
    usage: AgentStopV5Usage;
    outcome: "finished" | "failed";
    child?: string;
    signature?: string;
    owner?: "agent" | "you" | "service";
    loop?: AgentStopV5Loop;
  } | {
    turn: AgentStopV5Turn;
    did_work: boolean;
    claim: boolean;
    cause: "rate_limited";
    usage: AgentStopV5Usage;
    outcome: "finished" | "failed";
    child?: string;
    signature?: string;
    owner?: "agent" | "you" | "service";
    loop?: AgentStopV5Loop;
  } | {
    turn: AgentStopV5Turn;
    did_work: boolean;
    claim: boolean;
    cause: "refusal";
    usage: AgentStopV5Usage;
    outcome: "finished" | "failed";
    child?: string;
    signature?: string;
    owner?: "agent" | "you" | "service";
    loop?: AgentStopV5Loop;
  } | {
    turn: AgentStopV5Turn;
    did_work: boolean;
    claim: boolean;
    cause: "max_turns";
    usage: AgentStopV5Usage;
    outcome: "finished" | "failed";
    child?: string;
    signature?: string;
    owner?: "agent" | "you" | "service";
    loop?: AgentStopV5Loop;
  } | {
    turn: AgentStopV5Turn;
    did_work: boolean;
    claim: boolean;
    cause: "context_overflow";
    usage: AgentStopV5Usage;
    outcome: "finished" | "failed";
    child?: string;
    signature?: string;
    owner?: "agent" | "you" | "service";
    loop?: AgentStopV5Loop;
  } | {
    turn: AgentStopV5Turn;
    did_work: boolean;
    claim: boolean;
    cause: "tool_schema_rejected";
    usage: AgentStopV5Usage;
    outcome: "finished" | "failed";
    child?: string;
    signature?: string;
    owner?: "agent" | "you" | "service";
    loop?: AgentStopV5Loop;
  } | {
    turn: AgentStopV5Turn;
    did_work: boolean;
    claim: boolean;
    cause: "agent_crashed";
    usage: AgentStopV5Usage;
    outcome: "finished" | "failed";
    child?: string;
    signature?: string;
    owner?: "agent" | "you" | "service";
    loop?: AgentStopV5Loop;
  } | {
    turn: AgentStopV5Turn;
    did_work: boolean;
    claim: boolean;
    cause: "timed_out";
    usage: AgentStopV5Usage;
    outcome: "finished" | "failed";
    child?: string;
    signature?: string;
    owner?: "agent" | "you" | "service";
    loop?: AgentStopV5Loop;
  } | {
    turn: AgentStopV5Turn;
    did_work: boolean;
    claim: boolean;
    cause: "unknown";
    usage: AgentStopV5Usage;
    outcome: "finished" | "failed";
    child?: string;
    signature?: string;
    owner?: "agent" | "you" | "service";
    loop?: AgentStopV5Loop;
  };
  evidence?: Array<string>;
}

/** agents.synced@1 */
export interface AgentsSynced {
  v: 1;
  id: string;
  kind: "agents.synced";
  subject?: string;
  writer: "core";
  actor: string;
  scope: string;
  ts: number;
  seq?: bigint;
  log_pos?: number;
  data: {
    sync: string;
    item: {
      kind: "server" | "skill";
      server?: {
        name: string;
        transport: "stdio" | "http";
        command?: string;
        args?: Array<string>;
        env?: { [key: string]: string };
        url?: string;
        headers?: { [key: string]: string };
        secrets?: Array<string>;
        scope?: {
          repos: Array<string>;
        };
      };
      skill?: {
        name: string;
        repo: string;
        commit: string;
        path: string;
        digest: string;
        files: Array<{
          rel: string;
          mode: number;
          sha: string;
        }>;
        license: string;
        scripts: Array<string>;
        findings: Array<string>;
      };
    };
    agents: Array<string>;
  };
  evidence?: Array<string>;
}

/** answer.refused@1 */
export interface AnswerRefused {
  v: 1;
  id: string;
  kind: "answer.refused";
  subject: string;
  writer: "core";
  actor: string;
  scope: string;
  ts: number;
  seq?: bigint;
  log_pos?: number;
  data: {
    outcome: "answered" | "decided_for_you" | "escalated" | "defaulted" | "unanswerable" | "cancelled" | "superseded" | "moot" | "unanswered";
    closed_at: number;
    via: "card" | "inbox";
    option: string | null;
  };
  evidence?: Array<string>;
}

/** approval.held@1 */
export interface ApprovalHeld {
  v: 1;
  id: string;
  kind: "approval.held";
  subject: string;
  writer: "core";
  actor: string;
  scope: string;
  ts: number;
  seq?: bigint;
  log_pos?: number;
  data: {
    until: number;
    steps: Array<string>;
  };
  evidence?: Array<string>;
}

/** approval.started@1 */
export interface ApprovalStarted {
  v: 1;
  id: string;
  kind: "approval.started";
  subject: string;
  writer: "core";
  actor: string;
  scope: string;
  ts: number;
  seq?: bigint;
  log_pos?: number;
  data: {
    steps: Array<string>;
  };
  evidence?: Array<string>;
}

/** approval.withdrawn@1 */
export interface ApprovalWithdrawn {
  v: 1;
  id: string;
  kind: "approval.withdrawn";
  subject: string;
  writer: "core";
  actor: string;
  scope: string;
  ts: number;
  seq?: bigint;
  log_pos?: number;
  data: {
    steps: Array<string>;
    restarted: boolean;
  };
  evidence?: Array<string>;
}

/** archive.quiet@1 */
export interface ArchiveQuiet {
  v: 1;
  id: string;
  kind: "archive.quiet";
  subject?: string;
  writer: string;
  actor: string;
  scope: string;
  ts: number;
  seq?: bigint;
  log_pos?: number;
  data: {
    agent: string;
    last: number;
  };
  evidence?: Array<string>;
}

/** ask.answered@1 */
export interface AskAnswered {
  v: 1;
  id: string;
  kind: "ask.answered";
  subject: string;
  writer: "core";
  actor: string;
  scope: string;
  ts: number;
  seq?: bigint;
  log_pos?: number;
  data: {
    answer: string;
    plan_hash: string | null;
    decision: "allow" | "deny" | "none";
  };
  evidence?: Array<string>;
}

export type AskAnsweredV2PinnedTo = {
  kind: "commit";
  ref: string;
} | {
  kind: "doc_revision";
  ref: string;
} | {
  kind: "evidence";
  ref: string;
};

/** ask.answered@2 */
export interface AskAnsweredV2 {
  v: 2;
  id: string;
  kind: "ask.answered";
  subject: string;
  writer: "core";
  actor: string;
  scope: string;
  ts: number;
  seq?: bigint;
  log_pos?: number;
  data: {
    answer: string;
    plan_hash: string | null;
    decision: "allow" | "deny" | "none";
    via: "card" | "inbox" | "session";
    verified: boolean;
    on: AskAnsweredV2PinnedTo;
    token: string | null;
  };
  evidence?: Array<string>;
}

export type AskAnsweredV3PinnedTo = {
  kind: "commit";
  ref: string;
} | {
  kind: "doc_revision";
  ref: string;
} | {
  kind: "evidence";
  ref: string;
};

/** ask.answered@3 */
export interface AskAnsweredV3 {
  v: 3;
  id: string;
  kind: "ask.answered";
  subject: string;
  writer: "core";
  actor: string;
  scope: string;
  ts: number;
  seq?: bigint;
  log_pos?: number;
  data: {
    answer: string;
    plan_hash: string | null;
    decision: "allow" | "deny" | "none";
    via: "card" | "inbox" | "session";
    verified: boolean;
    on: AskAnsweredV3PinnedTo;
    token: string | null;
    steps?: Array<number>;
  };
  evidence?: Array<string>;
}

export type AskAnsweredV4PinnedTo = {
  kind: "commit";
  ref: string;
} | {
  kind: "doc_revision";
  ref: string;
} | {
  kind: "evidence";
  ref: string;
};

/** ask.answered@4 */
export interface AskAnsweredV4 {
  v: 4;
  id: string;
  kind: "ask.answered";
  subject: string;
  writer: "core";
  actor: string;
  scope: string;
  ts: number;
  seq?: bigint;
  log_pos?: number;
  data: {
    answer: string;
    plan_hash: string | null;
    decision: "allow" | "deny" | "none";
    via: "card" | "inbox" | "session";
    verified: boolean;
    on: AskAnsweredV4PinnedTo;
    token: string | null;
    steps?: Array<number>;
    words: string | null;
    image: string | null;
  };
  evidence?: Array<string>;
}

export type AskAnsweredV5PinnedTo = {
  kind: "commit";
  ref: string;
} | {
  kind: "doc_revision";
  ref: string;
} | {
  kind: "evidence";
  ref: string;
};

/** ask.answered@5 */
export interface AskAnsweredV5 {
  v: 5;
  id: string;
  kind: "ask.answered";
  subject: string;
  writer: "core";
  actor: string;
  scope: string;
  ts: number;
  seq?: bigint;
  log_pos?: number;
  data: {
    answer: string;
    plan_hash: string | null;
    decision: "allow" | "deny" | "none";
    via: "card" | "inbox" | "session" | "channel";
    verified: boolean;
    on: AskAnsweredV5PinnedTo;
    token: string | null;
    steps?: Array<number>;
    words: string | null;
    image: string | null;
  };
  evidence?: Array<string>;
}

export type AskAnsweredV6PinnedTo = {
  kind: "commit";
  ref: string;
} | {
  kind: "doc_revision";
  ref: string;
} | {
  kind: "evidence";
  ref: string;
};

/** ask.answered@6 */
export interface AskAnsweredV6 {
  v: 6;
  id: string;
  kind: "ask.answered";
  subject: string;
  writer: "core";
  actor: string;
  scope: string;
  ts: number;
  seq?: bigint;
  log_pos?: number;
  data: {
    answer: string;
    plan_hash: string | null;
    decision: "allow" | "deny" | "none";
    via: "card" | "inbox" | "session" | "channel";
    verified: boolean;
    on: AskAnsweredV6PinnedTo;
    token: string | null;
    steps?: Array<number>;
    words: string | null;
    image: string | null;
    option: string | null;
  };
  evidence?: Array<string>;
}

export type AskAnsweredV7PinnedTo = {
  kind: "commit";
  ref: string;
} | {
  kind: "doc_revision";
  ref: string;
} | {
  kind: "evidence";
  ref: string;
};

/** ask.answered@7 */
export interface AskAnsweredV7 {
  v: 7;
  id: string;
  kind: "ask.answered";
  subject: string;
  writer: "core";
  actor: string;
  scope: string;
  ts: number;
  seq?: bigint;
  log_pos?: number;
  data: {
    answer: string;
    plan_hash: string | null;
    decision: "allow" | "deny" | "none";
    via: "card" | "inbox" | "session" | "channel";
    verified: boolean;
    on: AskAnsweredV7PinnedTo;
    token: string | null;
    steps?: Array<number>;
    words: string | null;
    image: string | null;
    option: string | null;
    pictures?: Array<{
      sha256: string;
      shown: boolean;
      scale: number;
      ms: number;
    }>;
  };
  evidence?: Array<string>;
}

export type AskAnsweredV8PinnedTo = {
  kind: "commit";
  ref: string;
} | {
  kind: "doc_revision";
  ref: string;
} | {
  kind: "evidence";
  ref: string;
};

/** ask.answered@8 */
export interface AskAnsweredV8 {
  v: 8;
  id: string;
  kind: "ask.answered";
  subject: string;
  writer: "core";
  actor: string;
  scope: string;
  ts: number;
  seq?: bigint;
  log_pos?: number;
  data: {
    answer: string;
    plan_hash: string | null;
    decision: "allow" | "deny" | "none";
    via: "card" | "inbox" | "session" | "channel";
    verified: boolean;
    on: AskAnsweredV8PinnedTo;
    token: string | null;
    steps?: Array<number>;
    words: string | null;
    image: string | null;
    option: string | null;
    pictures?: Array<{
      sha256: string;
      shown: boolean;
      scale: number;
      ms: number;
    }>;
  };
  evidence?: Array<string>;
}

/** ask.batched@1 */
export interface AskBatched {
  v: 1;
  id: string;
  kind: "ask.batched";
  subject?: string;
  writer: string;
  actor: string;
  scope: string;
  ts: number;
  seq?: bigint;
  log_pos?: number;
  data: {
    batch: string;
    asks: Array<{
      ask: string;
      plan_hash: string | null;
    }>;
  };
  evidence?: Array<string>;
}

/** ask.cancelled@1 */
export interface AskCancelled {
  v: 1;
  id: string;
  kind: "ask.cancelled";
  subject: string;
  writer: string;
  actor: string;
  scope: string;
  ts: number;
  seq?: bigint;
  log_pos?: number;
  data: {
    answer: string;
    plan_hash: string | null;
    decision: "allow" | "deny" | "none";
  };
  evidence?: Array<string>;
}

export type AskCreatedPinnedTo = {
  kind: "commit";
  ref: string;
} | {
  kind: "doc_revision";
  ref: string;
} | {
  kind: "evidence";
  ref: string;
};

export type AskCreatedOptions = Array<{
  id: string;
  label: string;
  decision: "allow" | "deny" | "none";
}>;

/** ask.created@1 */
export interface AskCreated {
  v: 1;
  id: string;
  kind: "ask.created";
  subject?: string;
  writer: string;
  actor: string;
  scope: string;
  ts: number;
  seq?: bigint;
  log_pos?: number;
  data: {
    kind: "authority";
    question: string;
    options: AskCreatedOptions;
    recommended: string | null;
    deadline: number;
    fallback: string;
    default: string;
    provisional: boolean;
    owner: string;
    key: string;
    pinned_to: AskCreatedPinnedTo;
  } | {
    kind: "unblock";
    question: string;
    options: AskCreatedOptions;
    recommended: string | null;
    deadline: number;
    fallback: string;
    default: string;
    provisional: boolean;
    owner: string;
    key: string;
    pinned_to: AskCreatedPinnedTo;
    steps: Array<string>;
    where: string;
    why: string;
    unblocks: Array<string>;
    proves: string;
  } | {
    kind: "taste";
    question: string;
    options: AskCreatedOptions;
    recommended: string | null;
    deadline: number;
    fallback: string;
    default: string;
    provisional: boolean;
    owner: string;
    key: string;
    pinned_to: AskCreatedPinnedTo;
  } | {
    kind: "exception";
    question: string;
    options: AskCreatedOptions;
    recommended: string | null;
    deadline: number;
    fallback: string;
    default: string;
    provisional: boolean;
    owner: string;
    key: string;
    pinned_to: AskCreatedPinnedTo;
  } | {
    kind: "choice";
    question: string;
    options: AskCreatedOptions;
    recommended: string | null;
    deadline: number;
    fallback: string;
    default: string;
    provisional: boolean;
    owner: string;
    key: string;
    pinned_to: AskCreatedPinnedTo;
  } | {
    kind: "definition";
    question: string;
    options: AskCreatedOptions;
    recommended: string | null;
    deadline: number;
    fallback: string;
    default: string;
    provisional: boolean;
    owner: string;
    key: string;
    pinned_to: AskCreatedPinnedTo;
  };
  evidence?: Array<string>;
}

export type AskCreatedV2PinnedTo = {
  kind: "commit";
  ref: string;
} | {
  kind: "doc_revision";
  ref: string;
} | {
  kind: "evidence";
  ref: string;
};

export type AskCreatedV2Options = Array<{
  id: string;
  label: string;
  decision: "allow" | "deny" | "none";
}>;

/** ask.created@2 */
export interface AskCreatedV2 {
  v: 2;
  id: string;
  kind: "ask.created";
  subject?: string;
  writer: string;
  actor: string;
  scope: string;
  ts: number;
  seq?: bigint;
  log_pos?: number;
  data: {
    kind: "authority";
    question: string;
    options: AskCreatedV2Options;
    recommended: string | null;
    deadline: number;
    fallback: string;
    default: string;
    provisional: boolean;
    owner: string;
    key: string;
    pinned_to: AskCreatedV2PinnedTo;
  } | {
    kind: "unblock";
    question: string;
    options: AskCreatedV2Options;
    recommended: string | null;
    deadline: number;
    fallback: string;
    default: string;
    provisional: boolean;
    owner: string;
    key: string;
    pinned_to: AskCreatedV2PinnedTo;
    steps: Array<string>;
    where: string;
    why: string;
    unblocks: Array<string>;
    proves: string;
  } | {
    kind: "taste";
    question: string;
    options: AskCreatedV2Options;
    recommended: string | null;
    deadline: number;
    fallback: string;
    default: string;
    provisional: boolean;
    owner: string;
    key: string;
    pinned_to: AskCreatedV2PinnedTo;
    dropped?: Array<{
      option: string;
      same_as: string;
    }>;
  } | {
    kind: "exception";
    question: string;
    options: AskCreatedV2Options;
    recommended: string | null;
    deadline: number;
    fallback: string;
    default: string;
    provisional: boolean;
    owner: string;
    key: string;
    pinned_to: AskCreatedV2PinnedTo;
  } | {
    kind: "choice";
    question: string;
    options: AskCreatedV2Options;
    recommended: string | null;
    deadline: number;
    fallback: string;
    default: string;
    provisional: boolean;
    owner: string;
    key: string;
    pinned_to: AskCreatedV2PinnedTo;
  } | {
    kind: "definition";
    question: string;
    options: AskCreatedV2Options;
    recommended: string | null;
    deadline: number;
    fallback: string;
    default: string;
    provisional: boolean;
    owner: string;
    key: string;
    pinned_to: AskCreatedV2PinnedTo;
  };
  evidence?: Array<string>;
}

export type AskCreatedV3PinnedTo = {
  kind: "commit";
  ref: string;
} | {
  kind: "doc_revision";
  ref: string;
} | {
  kind: "evidence";
  ref: string;
};

export type AskCreatedV3Options = Array<{
  id: string;
  label: string;
  decision: "allow" | "deny" | "none";
}>;

/** ask.created@3 */
export interface AskCreatedV3 {
  v: 3;
  id: string;
  kind: "ask.created";
  subject?: string;
  writer: string;
  actor: string;
  scope: string;
  ts: number;
  seq?: bigint;
  log_pos?: number;
  data: {
    kind: "authority";
    question: string;
    options: AskCreatedV3Options;
    recommended: string | null;
    deadline: number;
    fallback: string;
    default: string;
    provisional: boolean;
    owner: string;
    key: string;
    pinned_to: AskCreatedV3PinnedTo;
  } | {
    kind: "unblock";
    question: string;
    options: AskCreatedV3Options;
    recommended: string | null;
    deadline: number;
    fallback: string;
    default: string;
    provisional: boolean;
    owner: string;
    key: string;
    pinned_to: AskCreatedV3PinnedTo;
    steps: Array<string>;
    where: string;
    why: string;
    unblocks: Array<string>;
    proves: string;
    cost_usd?: number;
    thread?: {
      link: string;
      expect: string;
    };
  } | {
    kind: "taste";
    question: string;
    options: AskCreatedV3Options;
    recommended: string | null;
    deadline: number;
    fallback: string;
    default: string;
    provisional: boolean;
    owner: string;
    key: string;
    pinned_to: AskCreatedV3PinnedTo;
    dropped?: Array<{
      option: string;
      same_as: string;
    }>;
  } | {
    kind: "exception";
    question: string;
    options: AskCreatedV3Options;
    recommended: string | null;
    deadline: number;
    fallback: string;
    default: string;
    provisional: boolean;
    owner: string;
    key: string;
    pinned_to: AskCreatedV3PinnedTo;
  } | {
    kind: "choice";
    question: string;
    options: AskCreatedV3Options;
    recommended: string | null;
    deadline: number;
    fallback: string;
    default: string;
    provisional: boolean;
    owner: string;
    key: string;
    pinned_to: AskCreatedV3PinnedTo;
  } | {
    kind: "definition";
    question: string;
    options: AskCreatedV3Options;
    recommended: string | null;
    deadline: number;
    fallback: string;
    default: string;
    provisional: boolean;
    owner: string;
    key: string;
    pinned_to: AskCreatedV3PinnedTo;
  };
  evidence?: Array<string>;
}

export type AskCreatedV4PinnedTo = {
  kind: "commit";
  ref: string;
} | {
  kind: "doc_revision";
  ref: string;
} | {
  kind: "evidence";
  ref: string;
};

export type AskCreatedV4Options = Array<{
  id: string;
  label: string;
  decision: "allow" | "deny" | "none";
}>;

export type AskCreatedV4SubjectEffect = {
  effect: string;
  target: {
    kind: string;
    ref: string;
    owner: string;
  };
  change: {
    kind: string;
    lines: number;
    paths: Array<string>;
  } | null;
};

export type AskCreatedV4SubjectTaste = {
  screen: string;
  element: string;
};

export type AskCreatedV4SubjectPoint = {
  point: string;
};

/** ask.created@4 */
export interface AskCreatedV4 {
  v: 4;
  id: string;
  kind: "ask.created";
  subject?: string;
  writer: string;
  actor: string;
  scope: string;
  ts: number;
  seq?: bigint;
  log_pos?: number;
  data: {
    kind: "authority";
    question: string;
    options: AskCreatedV4Options;
    recommended: string | null;
    deadline: number;
    fallback: string;
    default: string;
    provisional: boolean;
    owner: string;
    key: string;
    pinned_to: AskCreatedV4PinnedTo;
    subject?: AskCreatedV4SubjectEffect;
  } | {
    kind: "unblock";
    question: string;
    options: AskCreatedV4Options;
    recommended: string | null;
    deadline: number;
    fallback: string;
    default: string;
    provisional: boolean;
    owner: string;
    key: string;
    pinned_to: AskCreatedV4PinnedTo;
    steps: Array<string>;
    where: string;
    why: string;
    unblocks: Array<string>;
    proves: string;
    cost_usd?: number;
  } | {
    kind: "taste";
    question: string;
    options: AskCreatedV4Options;
    recommended: string | null;
    deadline: number;
    fallback: string;
    default: string;
    provisional: boolean;
    owner: string;
    key: string;
    pinned_to: AskCreatedV4PinnedTo;
    dropped?: Array<{
      option: string;
      same_as: string;
    }>;
    subject?: AskCreatedV4SubjectTaste;
  } | {
    kind: "exception";
    question: string;
    options: AskCreatedV4Options;
    recommended: string | null;
    deadline: number;
    fallback: string;
    default: string;
    provisional: boolean;
    owner: string;
    key: string;
    pinned_to: AskCreatedV4PinnedTo;
  } | {
    kind: "choice";
    question: string;
    options: AskCreatedV4Options;
    recommended: string | null;
    deadline: number;
    fallback: string;
    default: string;
    provisional: boolean;
    owner: string;
    key: string;
    pinned_to: AskCreatedV4PinnedTo;
    subject?: AskCreatedV4SubjectPoint;
  } | {
    kind: "definition";
    question: string;
    options: AskCreatedV4Options;
    recommended: string | null;
    deadline: number;
    fallback: string;
    default: string;
    provisional: boolean;
    owner: string;
    key: string;
    pinned_to: AskCreatedV4PinnedTo;
    subject?: AskCreatedV4SubjectPoint;
  };
  evidence?: Array<string>;
}

export type AskCreatedV5PinnedTo = {
  kind: "commit";
  ref: string;
} | {
  kind: "doc_revision";
  ref: string;
} | {
  kind: "evidence";
  ref: string;
};

export type AskCreatedV5Options = Array<{
  id: string;
  label: string;
  decision: "allow" | "deny" | "none";
}>;

export type AskCreatedV5SubjectEffect = {
  effect: string;
  target: {
    kind: string;
    ref: string;
    owner: string;
  };
  change: {
    kind: string;
    lines: number;
    paths: Array<string>;
  } | null;
};

export type AskCreatedV5SubjectTaste = {
  screen: string;
  element: string;
};

export type AskCreatedV5SubjectPoint = {
  point: string;
};

/** ask.created@5 */
export interface AskCreatedV5 {
  v: 5;
  id: string;
  kind: "ask.created";
  subject?: string;
  writer: string;
  actor: string;
  scope: string;
  ts: number;
  seq?: bigint;
  log_pos?: number;
  data: {
    kind: "authority";
    question: string;
    options: AskCreatedV5Options;
    recommended: string | null;
    deadline: number;
    fallback: string;
    default: string;
    provisional: boolean;
    owner: string;
    key: string;
    pinned_to: AskCreatedV5PinnedTo;
    subject?: AskCreatedV5SubjectEffect;
    action?: {
      kind: "budget.issue";
      scope: {
        kind: "issue";
        ref: string;
      };
      runs: number;
      cap_usd: number;
      ends: number;
    };
  } | {
    kind: "unblock";
    question: string;
    options: AskCreatedV5Options;
    recommended: string | null;
    deadline: number;
    fallback: string;
    default: string;
    provisional: boolean;
    owner: string;
    key: string;
    pinned_to: AskCreatedV5PinnedTo;
    steps: Array<string>;
    where: string;
    why: string;
    unblocks: Array<string>;
    proves: string;
    cost_usd?: number;
  } | {
    kind: "taste";
    question: string;
    options: AskCreatedV5Options;
    recommended: string | null;
    deadline: number;
    fallback: string;
    default: string;
    provisional: boolean;
    owner: string;
    key: string;
    pinned_to: AskCreatedV5PinnedTo;
    dropped?: Array<{
      option: string;
      same_as: string;
    }>;
    subject?: AskCreatedV5SubjectTaste;
  } | {
    kind: "exception";
    question: string;
    options: AskCreatedV5Options;
    recommended: string | null;
    deadline: number;
    fallback: string;
    default: string;
    provisional: boolean;
    owner: string;
    key: string;
    pinned_to: AskCreatedV5PinnedTo;
    action?: {
      kind: "claim.stalled";
      task: string;
    } | {
      kind: "switch.off";
      repo: string;
      name: string;
      deployed: string;
      task: string;
      issue: number;
    };
  } | {
    kind: "choice";
    question: string;
    options: AskCreatedV5Options;
    recommended: string | null;
    deadline: number;
    fallback: string;
    default: string;
    provisional: boolean;
    owner: string;
    key: string;
    pinned_to: AskCreatedV5PinnedTo;
    subject?: AskCreatedV5SubjectPoint;
  } | {
    kind: "definition";
    question: string;
    options: AskCreatedV5Options;
    recommended: string | null;
    deadline: number;
    fallback: string;
    default: string;
    provisional: boolean;
    owner: string;
    key: string;
    pinned_to: AskCreatedV5PinnedTo;
    subject?: AskCreatedV5SubjectPoint;
  };
  evidence?: Array<string>;
}

export type AskCreatedV6MayAnswer = "trusted_path" | "verified_channel";

export type AskCreatedV6PinnedTo = {
  kind: "commit";
  ref: string;
} | {
  kind: "doc_revision";
  ref: string;
} | {
  kind: "evidence";
  ref: string;
};

export type AskCreatedV6Options = Array<{
  id: string;
  label: string;
  decision: "allow" | "deny" | "none";
}>;

export type AskCreatedV6SubjectEffect = {
  effect: string;
  target: {
    kind: string;
    ref: string;
    owner: string;
  };
  change: {
    kind: string;
    lines: number;
    paths: Array<string>;
  } | null;
};

export type AskCreatedV6SubjectTaste = {
  screen: string;
  element: string;
};

export type AskCreatedV6SubjectPoint = {
  point: string;
};

/** ask.created@6 */
export interface AskCreatedV6 {
  v: 6;
  id: string;
  kind: "ask.created";
  subject?: string;
  writer: string;
  actor: string;
  scope: string;
  ts: number;
  seq?: bigint;
  log_pos?: number;
  data: {
    kind: "authority";
    may_answer: AskCreatedV6MayAnswer;
    question: string;
    options: AskCreatedV6Options;
    recommended: string | null;
    deadline: number;
    fallback: string;
    default: string;
    provisional: boolean;
    owner: string;
    key: string;
    pinned_to: AskCreatedV6PinnedTo;
    subject?: AskCreatedV6SubjectEffect;
    action?: {
      kind: "budget.issue";
      scope: {
        kind: "issue";
        ref: string;
      };
      runs: number;
      cap_usd: number;
      ends: number;
    };
  } | {
    kind: "unblock";
    may_answer: AskCreatedV6MayAnswer;
    question: string;
    options: AskCreatedV6Options;
    recommended: string | null;
    deadline: number;
    fallback: string;
    default: string;
    provisional: boolean;
    owner: string;
    key: string;
    pinned_to: AskCreatedV6PinnedTo;
    steps: Array<string>;
    where: string;
    why: string;
    unblocks: Array<string>;
    proves: string;
    cost_usd?: number;
    thread?: {
      link: string;
      expect: string;
    };
  } | {
    kind: "taste";
    may_answer: AskCreatedV6MayAnswer;
    question: string;
    options: AskCreatedV6Options;
    recommended: string | null;
    deadline: number;
    fallback: string;
    default: string;
    provisional: boolean;
    owner: string;
    key: string;
    pinned_to: AskCreatedV6PinnedTo;
    dropped?: Array<{
      option: string;
      same_as: string;
    }>;
    subject?: AskCreatedV6SubjectTaste;
  } | {
    kind: "exception";
    may_answer: AskCreatedV6MayAnswer;
    question: string;
    options: AskCreatedV6Options;
    recommended: string | null;
    deadline: number;
    fallback: string;
    default: string;
    provisional: boolean;
    owner: string;
    key: string;
    pinned_to: AskCreatedV6PinnedTo;
    action?: {
      kind: "claim.stalled";
      task: string;
    } | {
      kind: "switch.off";
      repo: string;
      name: string;
      deployed: string;
      task: string;
      issue: number;
    };
  } | {
    kind: "choice";
    may_answer: AskCreatedV6MayAnswer;
    question: string;
    options: AskCreatedV6Options;
    recommended: string | null;
    deadline: number;
    fallback: string;
    default: string;
    provisional: boolean;
    owner: string;
    key: string;
    pinned_to: AskCreatedV6PinnedTo;
    subject?: AskCreatedV6SubjectPoint;
  } | {
    kind: "definition";
    may_answer: AskCreatedV6MayAnswer;
    question: string;
    options: AskCreatedV6Options;
    recommended: string | null;
    deadline: number;
    fallback: string;
    default: string;
    provisional: boolean;
    owner: string;
    key: string;
    pinned_to: AskCreatedV6PinnedTo;
    subject?: AskCreatedV6SubjectPoint;
  };
  evidence?: Array<string>;
}

export type AskCreatedV7MayAnswer = "trusted_path" | "verified_channel";

export type AskCreatedV7PinnedTo = {
  kind: "commit";
  ref: string;
} | {
  kind: "doc_revision";
  ref: string;
} | {
  kind: "evidence";
  ref: string;
};

export type AskCreatedV7Options = Array<{
  id: string;
  label: string;
  decision: "allow" | "deny" | "none";
}>;

export type AskCreatedV7SubjectEffect = {
  effect: string;
  target: {
    kind: string;
    ref: string;
    owner: string;
  };
  change: {
    kind: string;
    lines: number;
    paths: Array<string>;
  } | null;
};

export type AskCreatedV7SubjectTaste = {
  screen: string;
  element: string;
};

export type AskCreatedV7SubjectPoint = {
  point: string;
};

/** ask.created@7 */
export interface AskCreatedV7 {
  v: 7;
  id: string;
  kind: "ask.created";
  subject?: string;
  writer: string;
  actor: string;
  scope: string;
  ts: number;
  seq?: bigint;
  log_pos?: number;
  data: {
    kind: "authority";
    may_answer: AskCreatedV7MayAnswer;
    question: string;
    options: AskCreatedV7Options;
    recommended: string | null;
    deadline: number;
    fallback: string;
    default: string;
    provisional: boolean;
    owner: string;
    key: string;
    pinned_to: AskCreatedV7PinnedTo;
    subject?: AskCreatedV7SubjectEffect;
    action?: {
      kind: "budget.issue";
      scope: {
        kind: "issue";
        ref: string;
      };
      runs: number;
      cap_usd: number;
      ends: number;
    };
  } | {
    kind: "unblock";
    may_answer: AskCreatedV7MayAnswer;
    question: string;
    options: AskCreatedV7Options;
    recommended: string | null;
    deadline: number;
    fallback: string;
    default: string;
    provisional: boolean;
    owner: string;
    key: string;
    pinned_to: AskCreatedV7PinnedTo;
    steps: Array<string>;
    where: string;
    why: string;
    unblocks: Array<string>;
    proves: string;
    cost_usd?: number;
    thread?: {
      link: string;
      expect: string;
    };
    fix?: {
      recipe: string;
      changes: string;
    };
    bundle?: string;
  } | {
    kind: "taste";
    may_answer: AskCreatedV7MayAnswer;
    question: string;
    options: AskCreatedV7Options;
    recommended: string | null;
    deadline: number;
    fallback: string;
    default: string;
    provisional: boolean;
    owner: string;
    key: string;
    pinned_to: AskCreatedV7PinnedTo;
    dropped?: Array<{
      option: string;
      same_as: string;
    }>;
    subject?: AskCreatedV7SubjectTaste;
  } | {
    kind: "exception";
    may_answer: AskCreatedV7MayAnswer;
    question: string;
    options: AskCreatedV7Options;
    recommended: string | null;
    deadline: number;
    fallback: string;
    default: string;
    provisional: boolean;
    owner: string;
    key: string;
    pinned_to: AskCreatedV7PinnedTo;
    action?: {
      kind: "claim.stalled";
      task: string;
    } | {
      kind: "switch.off";
      repo: string;
      name: string;
      deployed: string;
      task: string;
      issue: number;
    };
  } | {
    kind: "choice";
    may_answer: AskCreatedV7MayAnswer;
    question: string;
    options: AskCreatedV7Options;
    recommended: string | null;
    deadline: number;
    fallback: string;
    default: string;
    provisional: boolean;
    owner: string;
    key: string;
    pinned_to: AskCreatedV7PinnedTo;
    subject?: AskCreatedV7SubjectPoint;
  } | {
    kind: "definition";
    may_answer: AskCreatedV7MayAnswer;
    question: string;
    options: AskCreatedV7Options;
    recommended: string | null;
    deadline: number;
    fallback: string;
    default: string;
    provisional: boolean;
    owner: string;
    key: string;
    pinned_to: AskCreatedV7PinnedTo;
    subject?: AskCreatedV7SubjectPoint;
  };
  evidence?: Array<string>;
}

/** ask.defaulted@1 */
export interface AskDefaulted {
  v: 1;
  id: string;
  kind: "ask.defaulted";
  subject: string;
  writer: "core";
  actor: string;
  scope: string;
  ts: number;
  seq?: bigint;
  log_pos?: number;
  data: {
    answer: string;
    plan_hash: string | null;
    decision: "allow" | "deny" | "none";
  };
  evidence?: Array<string>;
}

/** ask.escalated@1 */
export interface AskEscalated {
  v: 1;
  id: string;
  kind: "ask.escalated";
  subject: string;
  writer: string;
  actor: string;
  scope: string;
  ts: number;
  seq?: bigint;
  log_pos?: number;
  data: {
    answer: string;
    plan_hash: string | null;
    decision: "allow" | "deny" | "none";
  };
  evidence?: Array<string>;
}

/** ask.handed@1 */
export interface AskHanded {
  v: 1;
  id: string;
  kind: "ask.handed";
  subject: string;
  writer: "core";
  actor: string;
  scope: string;
  ts: number;
  seq?: bigint;
  log_pos?: number;
  data: {
    from: string;
    to: string;
    why: string;
  };
  evidence?: Array<string>;
}

/** ask.later@1 */
export interface AskLater {
  v: 1;
  id: string;
  kind: "ask.later";
  subject: string;
  writer: "app" | "cli" | "core";
  actor: string;
  scope: string;
  ts: number;
  seq?: bigint;
  log_pos?: number;
  data: {
    until: number;
  };
  evidence?: Array<string>;
}

/** ask.moot@1 */
export interface AskMoot {
  v: 1;
  id: string;
  kind: "ask.moot";
  subject: string;
  writer: "core";
  actor: string;
  scope: string;
  ts: number;
  seq?: bigint;
  log_pos?: number;
  data: {
    because: "check_passed";
    verdict: string;
  } | {
    because: "attempt_replaced";
    session: string;
  };
  evidence?: Array<string>;
}

/** ask.moot@2 */
export interface AskMootV2 {
  v: 2;
  id: string;
  kind: "ask.moot";
  subject: string;
  writer: "core";
  actor: string;
  scope: string;
  ts: number;
  seq?: bigint;
  log_pos?: number;
  data: {
    because: "check_passed";
    verdict: string;
  } | {
    because: "attempt_replaced";
    session: string;
  } | {
    because: "window_reset";
    at: number;
  } | {
    because: "thread_replied";
    link: string;
  } | {
    because: "network_reached";
    host: string;
  } | {
    because: "signed_in";
    agent: string;
    account: string | null;
  };
  evidence?: Array<string>;
}

/** ask.moot@3 */
export interface AskMootV3 {
  v: 3;
  id: string;
  kind: "ask.moot";
  subject: string;
  writer: "core";
  actor: string;
  scope: string;
  ts: number;
  seq?: bigint;
  log_pos?: number;
  data: {
    because: "check_passed";
    verdict: string;
  } | {
    because: "attempt_replaced";
    session: string;
  } | {
    because: "window_reset";
    at: number;
  } | {
    because: "thread_replied";
    link: string;
  } | {
    because: "network_reached";
    host: string;
  } | {
    because: "signed_in";
    agent: string;
    account: string | null;
  } | {
    because: "item_cleared";
    item: string;
  };
  evidence?: Array<string>;
}

/** ask.routed@1 */
export interface AskRouted {
  v: 1;
  id: string;
  kind: "ask.routed";
  subject: string;
  writer: "core";
  actor: string;
  scope: string;
  ts: number;
  seq?: bigint;
  log_pos?: number;
  data: {
    to: string;
    first: string | null;
    next: string | null;
    because: "owners" | "approver" | "half_deadline";
  };
  evidence?: Array<string>;
}

/** ask.routed@2 */
export interface AskRoutedV2 {
  v: 2;
  id: string;
  kind: "ask.routed";
  subject: string;
  writer: "core";
  actor: string;
  scope: string;
  ts: number;
  seq?: bigint;
  log_pos?: number;
  data: {
    to: string;
    first: string | null;
    next: string | null;
    because: "owners" | "approver" | "approvers" | "half_deadline";
  };
  evidence?: Array<string>;
}

export type AskSourcesPinnedTo = {
  kind: "commit";
  ref: string;
} | {
  kind: "doc_revision";
  ref: string;
} | {
  kind: "evidence";
  ref: string;
};

export type AskSourcesOptions = Array<{
  id: string;
  label: string;
  decision: "allow" | "deny" | "none";
}>;

export type AskSourcesAsk = {
  kind: "authority";
  question: string;
  options: AskSourcesOptions;
  recommended: string | null;
  deadline: number;
  fallback: string;
  default: string;
  provisional: boolean;
  owner: string;
  key: string;
  pinned_to: AskSourcesPinnedTo;
} | {
  kind: "unblock";
  question: string;
  options: AskSourcesOptions;
  recommended: string | null;
  deadline: number;
  fallback: string;
  default: string;
  provisional: boolean;
  owner: string;
  key: string;
  pinned_to: AskSourcesPinnedTo;
  steps: Array<string>;
  where: string;
  why: string;
  unblocks: Array<string>;
  proves: string;
} | {
  kind: "taste";
  question: string;
  options: AskSourcesOptions;
  recommended: string | null;
  deadline: number;
  fallback: string;
  default: string;
  provisional: boolean;
  owner: string;
  key: string;
  pinned_to: AskSourcesPinnedTo;
} | {
  kind: "exception";
  question: string;
  options: AskSourcesOptions;
  recommended: string | null;
  deadline: number;
  fallback: string;
  default: string;
  provisional: boolean;
  owner: string;
  key: string;
  pinned_to: AskSourcesPinnedTo;
} | {
  kind: "choice";
  question: string;
  options: AskSourcesOptions;
  recommended: string | null;
  deadline: number;
  fallback: string;
  default: string;
  provisional: boolean;
  owner: string;
  key: string;
  pinned_to: AskSourcesPinnedTo;
} | {
  kind: "definition";
  question: string;
  options: AskSourcesOptions;
  recommended: string | null;
  deadline: number;
  fallback: string;
  default: string;
  provisional: boolean;
  owner: string;
  key: string;
  pinned_to: AskSourcesPinnedTo;
};

/** ask.sources@1 */
export type AskSources = Array<{
  source: string;
  kind: "authority" | "unblock" | "taste" | "exception" | "choice" | "definition";
  fixture: {
    ask: AskSourcesAsk;
    at_deadline: {
      decision: "allow" | "deny" | "none";
    };
  };
}>;

export type AskSourcesV2MayAnswer = "trusted_path" | "verified_channel";

export type AskSourcesV2PinnedTo = {
  kind: "commit";
  ref: string;
} | {
  kind: "doc_revision";
  ref: string;
} | {
  kind: "evidence";
  ref: string;
};

export type AskSourcesV2Options = Array<{
  id: string;
  label: string;
  decision: "allow" | "deny" | "none";
}>;

export type AskSourcesV2Ask = {
  kind: "authority";
  may_answer: AskSourcesV2MayAnswer;
  question: string;
  options: AskSourcesV2Options;
  recommended: string | null;
  deadline: number;
  fallback: string;
  default: string;
  provisional: boolean;
  owner: string;
  key: string;
  pinned_to: AskSourcesV2PinnedTo;
} | {
  kind: "unblock";
  may_answer: AskSourcesV2MayAnswer;
  question: string;
  options: AskSourcesV2Options;
  recommended: string | null;
  deadline: number;
  fallback: string;
  default: string;
  provisional: boolean;
  owner: string;
  key: string;
  pinned_to: AskSourcesV2PinnedTo;
  steps: Array<string>;
  where: string;
  why: string;
  unblocks: Array<string>;
  proves: string;
} | {
  kind: "taste";
  may_answer: AskSourcesV2MayAnswer;
  question: string;
  options: AskSourcesV2Options;
  recommended: string | null;
  deadline: number;
  fallback: string;
  default: string;
  provisional: boolean;
  owner: string;
  key: string;
  pinned_to: AskSourcesV2PinnedTo;
} | {
  kind: "exception";
  may_answer: AskSourcesV2MayAnswer;
  question: string;
  options: AskSourcesV2Options;
  recommended: string | null;
  deadline: number;
  fallback: string;
  default: string;
  provisional: boolean;
  owner: string;
  key: string;
  pinned_to: AskSourcesV2PinnedTo;
} | {
  kind: "choice";
  may_answer: AskSourcesV2MayAnswer;
  question: string;
  options: AskSourcesV2Options;
  recommended: string | null;
  deadline: number;
  fallback: string;
  default: string;
  provisional: boolean;
  owner: string;
  key: string;
  pinned_to: AskSourcesV2PinnedTo;
} | {
  kind: "definition";
  may_answer: AskSourcesV2MayAnswer;
  question: string;
  options: AskSourcesV2Options;
  recommended: string | null;
  deadline: number;
  fallback: string;
  default: string;
  provisional: boolean;
  owner: string;
  key: string;
  pinned_to: AskSourcesV2PinnedTo;
};

/** ask.sources@2 */
export type AskSourcesV2 = Array<{
  source: string;
  kind: "authority" | "unblock" | "taste" | "exception" | "choice" | "definition";
  fixture: {
    ask: AskSourcesV2Ask;
    at_deadline: {
      decision: "allow" | "deny" | "none";
    };
  };
}>;

/** ask.superseded@1 */
export interface AskSuperseded {
  v: 1;
  id: string;
  kind: "ask.superseded";
  subject: string;
  writer: "core";
  actor: string;
  scope: string;
  ts: number;
  seq?: bigint;
  log_pos?: number;
  data: {
    by: string;
  };
  evidence?: Array<string>;
}

/** ask.unanswerable@1 */
export interface AskUnanswerable {
  v: 1;
  id: string;
  kind: "ask.unanswerable";
  subject: string;
  writer: "core";
  actor: string;
  scope: string;
  ts: number;
  seq?: bigint;
  log_pos?: number;
  data: {
    because: "session_gone" | "session_ended";
    session: string;
    ended_at: number;
  };
  evidence?: Array<string>;
}

/** attempt.started@1 */
export interface AttemptStarted {
  v: 1;
  id: string;
  kind: "attempt.started";
  subject?: string;
  writer: "core";
  actor: string;
  scope: string;
  ts: number;
  seq?: bigint;
  log_pos?: number;
  data: {
    issue: string;
    branch: string;
    commit: string;
    base: string;
  };
  evidence?: Array<string>;
}

/** brief.drafted@1 */
export interface BriefDrafted {
  v: 1;
  id: string;
  kind: "brief.drafted";
  subject?: string;
  writer: "core";
  actor: string;
  scope: string;
  ts: number;
  seq?: bigint;
  log_pos?: number;
  data: {
    key: string;
    ask: string;
    heading: string;
    brief: {
      makes: "document" | "deck" | "film" | "plan" | "budget" | "report" | "site" | "game" | "app";
      software: boolean;
      lines: Array<{
        id: string;
        field: "makes" | "for" | "holds" | "leaves_out" | "proves" | "goes" | "fact";
        text: string;
        cites: Array<{
          at: string;
          quote: string;
        }>;
        default?: boolean;
      }>;
      promises: Array<{
        line: string;
        kind: "document" | "data" | "message" | "money" | "code" | "taste";
        recommended?: string;
      }>;
      tasks: Array<{
        title: string;
        serves: Array<string>;
        criteria: Array<string>;
        blocked_by: Array<string>;
      }>;
      left_out: Array<{
        title: string;
        why: string;
      }>;
      held: Array<{
        does: string;
        usd: number;
        due: string | null;
        at: string;
      }>;
      fits: string | null;
      every: string | null;
    };
  };
  evidence?: Array<string>;
}

/** brief.drafted@2 */
export interface BriefDraftedV2 {
  v: 2;
  id: string;
  kind: "brief.drafted";
  subject?: string;
  writer: "core";
  actor: string;
  scope: string;
  ts: number;
  seq?: bigint;
  log_pos?: number;
  data: {
    key: string;
    ask: string;
    heading: string;
    brief: {
      makes: "document" | "deck" | "film" | "plan" | "budget" | "report" | "site" | "game" | "app";
      software: boolean;
      lines: Array<{
        id: string;
        field: "makes" | "for" | "holds" | "leaves_out" | "proves" | "goes" | "fact";
        text: string;
        cites: Array<{
          at: string;
          quote: string;
        }>;
        default?: boolean;
      }>;
      promises: Array<{
        line: string;
        kind: "document" | "data" | "message" | "money" | "code" | "taste";
        recommended?: string;
      }>;
      tasks: Array<{
        title: string;
        serves: Array<string>;
        criteria: Array<string>;
        blocked_by: Array<string>;
      }>;
      left_out: Array<{
        title: string;
        why: string;
      }>;
      held: Array<{
        does: string;
        usd: number;
        due: string | null;
        at: string;
      }>;
      fits: string | null;
      every: string | null;
      watch?: string;
      wake?: {
        test: string;
        planted: {
          name: string;
          before: string;
          after: string;
        };
        twin: {
          name: string;
          before: string;
          after: string;
        };
      };
    };
  };
  evidence?: Array<string>;
}

/** brief.drafted@3 */
export interface BriefDraftedV3 {
  v: 3;
  id: string;
  kind: "brief.drafted";
  subject?: string;
  writer: "core";
  actor: string;
  scope: string;
  ts: number;
  seq?: bigint;
  log_pos?: number;
  data: {
    key: string;
    ask: string;
    heading: string;
    brief: {
      makes: "document" | "deck" | "film" | "plan" | "budget" | "report" | "site" | "game" | "app";
      software: boolean;
      lines: Array<{
        id: string;
        field: "makes" | "for" | "holds" | "leaves_out" | "proves" | "goes" | "fact";
        text: string;
        cites: Array<{
          at: string;
          quote: string;
        }>;
        default?: boolean;
      }>;
      promises: Array<{
        line: string;
        kind: "document" | "data" | "message" | "money" | "code" | "taste";
        recommended?: string;
      }>;
      tasks: Array<{
        title: string;
        serves: Array<string>;
        criteria: Array<string>;
        blocked_by: Array<string>;
      }>;
      left_out: Array<{
        title: string;
        why: string;
      }>;
      held: Array<{
        does: string;
        usd: number;
        due: string | null;
        at: string;
      }>;
      fits: string | null;
      every: string | null;
      watch?: string;
      wake?: {
        test: string;
        planted: {
          name: string;
          before: string;
          after: string;
        };
        twin: {
          name: string;
          before: string;
          after: string;
        };
      };
      cost?: {
        dry_usd: number;
        run_usd: number;
        month_usd: number;
      };
    };
  };
  evidence?: Array<string>;
}

/** brief.made@1 */
export interface BriefMade {
  v: 1;
  id: string;
  kind: "brief.made";
  subject?: string;
  writer: "core";
  actor: string;
  scope: string;
  ts: number;
  seq?: bigint;
  log_pos?: number;
  data: {
    step: "asked" | "refused" | "made" | "entered" | "applied" | "held" | "repeated";
    key: string;
    heading?: string;
    words?: string;
    links?: Array<string>;
    files?: Array<string>;
    reason?: string;
    project?: string;
    folder?: string;
    repo?: string;
    clone?: string;
    there?: boolean;
    title?: string;
    number?: number;
    tasks?: Array<number>;
    index?: number;
    ask?: string;
    round?: number;
  };
  evidence?: Array<string>;
}

/** brief.made@2 */
export interface BriefMadeV2 {
  v: 2;
  id: string;
  kind: "brief.made";
  subject?: string;
  writer: "core";
  actor: string;
  scope: string;
  ts: number;
  seq?: bigint;
  log_pos?: number;
  data: {
    step: "asked" | "refused" | "made" | "entered" | "applied" | "held" | "repeated";
    key: string;
    heading?: string;
    words?: string;
    links?: Array<string>;
    files?: Array<string>;
    attached?: Array<{
      path: string;
      sha256: string;
      size: number;
      excerpt: string;
    }>;
    reason?: string;
    project?: string;
    folder?: string;
    repo?: string;
    clone?: string;
    there?: boolean;
    title?: string;
    number?: number;
    tasks?: Array<number>;
    index?: number;
    ask?: string;
    round?: number;
  };
  evidence?: Array<string>;
}

/** brief.uncited@1 */
export interface BriefUncited {
  v: 1;
  id: string;
  kind: "brief.uncited";
  subject?: string;
  writer: "core";
  actor: string;
  scope: string;
  ts: number;
  seq?: bigint;
  log_pos?: number;
  data: {
    job: string;
    sentence: string;
  };
  evidence?: Array<string>;
}

/** build.rolled_back@1 */
export interface BuildRolledBack {
  v: 1;
  id: string;
  kind: "build.rolled_back";
  subject?: string;
  writer: string;
  actor: string;
  scope: string;
  ts: number;
  seq?: bigint;
  log_pos?: number;
  data: {
    commit: string;
    restored: string;
    why: string;
  };
  evidence?: Array<string>;
}

/** call.overrun@1 */
export interface CallOverrun {
  v: 1;
  id: string;
  kind: "call.overrun";
  subject?: string;
  writer: "core";
  actor: string;
  scope: string;
  ts: number;
  seq?: bigint;
  log_pos?: number;
  data: {
    call: string;
    kind: string;
    command: string | null;
    expected_ms: number;
    ran_ms: number;
    deadline: "attached" | "recorded" | "none";
  };
  evidence?: Array<string>;
}

/** capability.refused@1 */
export interface CapabilityRefused {
  v: 1;
  id: string;
  kind: "capability.refused";
  subject?: string;
  writer: string;
  actor: string;
  scope: string;
  ts: number;
  seq?: bigint;
  log_pos?: number;
  data: {
    call: string;
    broke: "grant" | "quota" | "schema";
    clause: string;
    digest: string;
  };
  evidence?: Array<string>;
}

/** card.taken_over@1 */
export interface CardTakenOver {
  v: 1;
  id: string;
  kind: "card.taken_over";
  subject: string;
  writer: "core";
  actor: string;
  scope: string;
  ts: number;
  seq?: bigint;
  log_pos?: number;
  data: {
    device: string;
    revision: number;
  };
  evidence?: Array<string>;
}

/** card.used@1 */
export interface CardUsed {
  v: 1;
  id: string;
  kind: "card.used";
  subject: string;
  writer: "core";
  actor: string;
  scope: string;
  ts: number;
  seq?: bigint;
  log_pos?: number;
  data: {
    row: "presented" | "armed" | "answered" | "undone" | "changed" | "refused";
    seq: number;
    kind: string;
    at: number;
  };
  evidence?: Array<string>;
}

/** card_rule.set@1 */
export interface CardRuleSet {
  v: 1;
  id: string;
  kind: "card_rule.set";
  writer: "core";
  actor: string;
  scope: string;
  ts: number;
  seq?: bigint;
  log_pos?: number;
  data: {
    seller: string;
    max_usd: number;
    card: string;
    via: "card" | "inbox";
  };
  evidence?: Array<string>;
}

/** channel.answered@1 */
export interface ChannelAnswered {
  v: 1;
  id: string;
  kind: "channel.answered";
  subject: string;
  writer: "core";
  actor: string;
  scope: string;
  ts: number;
  seq?: bigint;
  log_pos?: number;
  data: {
    channel: string;
    thread_key: string;
    answer: string;
    proof: "device" | "account_link";
  };
  evidence?: Array<string>;
}

/** channel.conflict@1 */
export interface ChannelConflict {
  v: 1;
  id: string;
  kind: "channel.conflict";
  writer: "core";
  actor: string;
  scope: string;
  ts: number;
  seq?: bigint;
  log_pos?: number;
  data: {
    channel: string;
    conflict: string;
  };
  evidence?: Array<string>;
}

/** channel.delivered@1 */
export interface ChannelDelivered {
  v: 1;
  id: string;
  kind: "channel.delivered";
  subject: string;
  writer: "core";
  actor: string;
  scope: string;
  ts: number;
  seq?: bigint;
  log_pos?: number;
  data: {
    channel: string;
    thread_key: string;
    item: {
      thread_key: string;
      summary: string;
      link: string;
      answerable: "answer" | "view" | "cancel" | "closed";
      options: Array<{
        id: string;
        label: string;
      }>;
      plan?: {
        hash: string;
        steps: Array<{
          does: string;
          changes: Array<string>;
          undo: string;
          public: boolean;
          cost: number;
        }>;
      };
      revision: number;
      hub: string;
      refused: string | null;
      unpaired?: {
        device: string;
        by: string;
      };
    };
    outcome: "delivered" | "stalled" | "timed_out" | "conflict";
    ack: string | null;
  };
  evidence?: Array<string>;
}

/** channel.refused@1 */
export interface ChannelRefused {
  v: 1;
  id: string;
  kind: "channel.refused";
  subject?: string;
  writer: "core";
  actor: string;
  scope: string;
  ts: number;
  seq?: bigint;
  log_pos?: number;
  data: {
    channel: string;
    thread_key: string;
    answer: string;
    field?: "device" | "ask" | "revision" | "card_hash" | "plan_hash" | "hub" | "at" | "signature" | "answer" | "account_link_id" | "method" | "once" | "params";
    reason: string;
  };
  evidence?: Array<string>;
}

/** check.code@1 */
export type CheckCode = "exit_masked" | "no_tests_ran" | "crashed_before_first_assertion" | "reported_after_deadline" | "output_dropped" | "type_error_as_assertion";

/** check.held@1 */
export interface CheckHeld {
  v: 1;
  id: string;
  kind: "check.held";
  subject?: string;
  writer: "core";
  actor: string;
  scope: string;
  ts: number;
  seq?: bigint;
  log_pos?: number;
  data: {
    session: string;
    claim: string;
    check: string;
    snapshot: string;
    held_at: number;
    reason: string;
    started_at: number | null;
    started_by: string | null;
    replaced_by: string | null;
  };
  evidence?: Array<string>;
}

/** check.suggested@1 */
export interface CheckSuggested {
  v: 1;
  id: string;
  kind: "check.suggested";
  subject: string;
  writer: "core";
  actor: string;
  scope: string;
  ts: number;
  seq?: bigint;
  log_pos?: number;
  data: {
    task_ref: string;
    record: string;
    repo?: string;
    check: string;
    mechanism: string;
    condition: string;
    keywords: Array<string>;
  };
  evidence?: Array<string>;
}

/** check@1 */
export interface Check {
  kind: "validity" | "command" | "journey" | "review" | "numbers" | "docs" | "draft" | "narrowing" | "document" | "physics_golden" | "media";
  runner: string;
  inputs: Array<string>;
  depth: string;
  oracle: "code" | "model" | "person";
  contract: string | null;
}

/** ci.archived@1 */
export interface CiArchived {
  v: 1;
  id: string;
  kind: "ci.archived";
  subject?: string;
  writer: string;
  actor: string;
  scope: string;
  ts: number;
  seq?: bigint;
  log_pos?: number;
  data: {
    repo: string;
    run: string;
    result: string;
    logs: Array<{
      job: string;
      evidence: string;
    }>;
  };
  evidence?: Array<string>;
}

/** claim.made@1 */
export interface ClaimMade {
  v: 1;
  id: string;
  kind: "claim.made";
  subject?: string;
  writer: string;
  actor: string;
  scope: string;
  ts: number;
  seq?: bigint;
  log_pos?: number;
  data: {
    task_ref: string;
    attempt: number;
    commit: string;
    scope: "session" | "child" | "task";
  };
  evidence?: Array<string>;
}

/** claim.made@2 */
export interface ClaimMadeV2 {
  v: 2;
  id: string;
  kind: "claim.made";
  subject?: string;
  writer: string;
  actor: string;
  scope: string;
  ts: number;
  seq?: bigint;
  log_pos?: number;
  data: {
    task_ref: string;
    attempt: number;
    commit: string;
    scope: "session" | "child" | "task";
    predictions: Array<{
      check: string;
      expects: "passed" | "failed";
      at: number;
    }>;
  };
  evidence?: Array<string>;
}

/** claim.made@3 */
export interface ClaimMadeV3 {
  v: 3;
  id: string;
  kind: "claim.made";
  subject?: string;
  writer: string;
  actor: string;
  scope: string;
  ts: number;
  seq?: bigint;
  log_pos?: number;
  data: {
    task_ref: string;
    attempt: number;
    commit: string;
    scope: "session" | "child" | "task";
    predictions: Array<{
      check: string;
      expects: "passed" | "failed";
      at: number;
    }>;
    hash: string;
  };
  evidence?: Array<string>;
}

/** claim.progress@1 */
export interface ClaimProgress {
  v: 1;
  id: string;
  kind: "claim.progress";
  subject?: string;
  writer: "core";
  actor: string;
  scope: string;
  ts: number;
  seq?: bigint;
  log_pos?: number;
  data: {
    task: string;
    rounds: number;
    last: {
      items: string;
      passing: Array<string>;
    } | null;
    seen: Array<string>;
    stalled: string | null;
  };
  evidence?: Array<string>;
}

/** claim.sent_back@1 */
export interface ClaimSentBack {
  v: 1;
  id: string;
  kind: "claim.sent_back";
  subject?: string;
  writer: string;
  actor: string;
  scope: string;
  ts: number;
  seq?: bigint;
  log_pos?: number;
  data: {
    claim: string;
    verdict: string;
    round: number;
    to: string;
  };
  evidence?: Array<string>;
}

/** claim.sized@1 */
export interface ClaimSized {
  v: 1;
  id: string;
  kind: "claim.sized";
  subject?: string;
  writer: string;
  actor: string;
  scope: string;
  ts: number;
  seq?: bigint;
  log_pos?: number;
  data: {
    claim: string;
    task_ref: string;
    kind: string | null;
    lines: {
      added: number;
      removed: number;
    };
    files: number;
    usual: {
      lines: number;
      files: number;
      n: number;
    } | null;
    over: boolean;
    biggest: Array<{
      path: string;
      lines: number;
    }>;
    dependencies: Array<{
      name: string;
      from: string;
    }>;
    folders: Array<{
      name: string;
      from: string;
    }>;
    resources: Array<{
      name: string;
      from: string;
    }>;
    duplicated: number;
    unreached: Array<string> | null;
    items: Array<{
      doc: string;
      id: string;
      change: "added" | "changed" | "removed";
    }>;
    sent_back: Array<string>;
    asked: Array<string>;
  };
  evidence?: Array<string>;
}

/** claim.stalled@1 */
export interface ClaimStalled {
  v: 1;
  id: string;
  kind: "claim.stalled";
  subject?: string;
  writer: string;
  actor: string;
  scope: string;
  ts: number;
  seq?: bigint;
  log_pos?: number;
  data: {
    claim: string;
    rule: string;
  };
  evidence?: Array<string>;
}

/** command.staged@1 */
export interface CommandStaged {
  v: 1;
  id: string;
  kind: "command.staged";
  subject?: string;
  writer: "core";
  actor: string;
  scope: string;
  ts: number;
  seq?: bigint;
  log_pos?: number;
  data: {
    call: string;
    command: string;
    folders: Array<string>;
    until: number;
  };
  evidence?: Array<string>;
}

/** command.staged@2 */
export interface CommandStagedV2 {
  v: 2;
  id: string;
  kind: "command.staged";
  subject?: string;
  writer: "core";
  actor: string;
  scope: string;
  ts: number;
  seq?: bigint;
  log_pos?: number;
  data: {
    call: string;
    command: string;
    folders: Array<string>;
    files?: Array<{
      path: string;
      digest: string;
    }>;
    until: number;
  };
  evidence?: Array<string>;
}

/** commit.made@1 */
export interface CommitMade {
  v: 1;
  id: string;
  kind: "commit.made";
  subject: string;
  writer: "core";
  actor: string;
  scope: string;
  ts: number;
  seq?: bigint;
  log_pos?: number;
  data: {
    sha: string;
    worktree: string;
    branch: string | null;
  };
  evidence?: Array<string>;
}

/** commits.unpushed@1 */
export interface CommitsUnpushed {
  v: 1;
  id: string;
  kind: "commits.unpushed";
  subject: string;
  writer: "core";
  actor: string;
  scope: string;
  ts: number;
  seq?: bigint;
  log_pos?: number;
  data: {
    commits: number;
    branch: string | null;
    head: string | null;
  };
  evidence?: Array<string>;
}

/** composition.reopened@1 */
export interface CompositionReopened {
  v: 1;
  id: string;
  kind: "composition.reopened";
  subject?: string;
  writer: "core";
  actor: string;
  scope: string;
  ts: number;
  seq?: bigint;
  log_pos?: number;
  evidence?: Array<string>;
  data: {
    piece: string;
    provider: string;
    version: string;
  };
}

/** composition.tested@1 */
export interface CompositionTested {
  v: 1;
  id: string;
  kind: "composition.tested";
  subject?: string;
  writer: "core";
  actor: string;
  scope: string;
  ts: number;
  seq?: bigint;
  log_pos?: number;
  evidence?: Array<string>;
  data: {
    user: string;
    interface: string;
    provider: string;
    version: string;
    passed: boolean;
  };
}

/** composition.used@1 */
export interface CompositionUsed {
  v: 1;
  id: string;
  kind: "composition.used";
  subject?: string;
  writer: "core";
  actor: string;
  scope: string;
  ts: number;
  seq?: bigint;
  log_pos?: number;
  evidence?: Array<string>;
  data: {
    user: string;
    interface: string;
    provider: string;
  };
}

/** credential.loaded@1 */
export interface CredentialLoaded {
  v: 1;
  id: string;
  kind: "credential.loaded";
  subject?: string;
  writer: "core";
  actor: string;
  scope: string;
  ts: number;
  seq?: bigint;
  log_pos?: number;
  data: {
    run: string;
    env: string;
    by: "value" | "stand-in";
    hosts?: Array<string>;
  };
  evidence?: Array<string>;
}

/** dead_end.recorded@1 */
export interface DeadEndRecorded {
  v: 1;
  id: string;
  kind: "dead_end.recorded";
  subject?: string;
  writer: "core";
  actor: string;
  scope: string;
  ts: number;
  seq?: bigint;
  log_pos?: number;
  data: {
    ask: string;
    step: "recorded" | "marked wrong";
    entry: string;
    issue: number;
    attempt: number;
    run: string;
    agent: string;
    approach: string | null;
    lines: Array<{
      req: string;
      outcome: "PASS" | "FAIL" | "INVALID" | "BLOCKED" | "INCONCLUSIVE" | "pending";
      line: string;
      evidence: Array<string>;
      runs: Array<string>;
    }>;
    check: boolean;
    by: string | null;
  };
  evidence?: Array<string>;
}

/** deadline.moved@1 */
export interface DeadlineMoved {
  v: 1;
  id: string;
  kind: "deadline.moved";
  subject: string;
  writer: "core";
  actor: string;
  scope: string;
  ts: number;
  seq?: bigint;
  log_pos?: number;
  data: {
    span: number;
    deadline: number;
    because: "away" | "notice";
  };
  evidence?: Array<string>;
}

/** decision.applied@1 */
export interface DecisionApplied {
  v: 1;
  id: string;
  kind: "decision.applied";
  subject?: string;
  writer: "core";
  actor: string;
  scope: string;
  ts: number;
  seq?: bigint;
  log_pos?: number;
  data: {
    decision: string;
    ask: string;
  };
  evidence?: Array<string>;
}

/** decision.created@1 */
export interface DecisionCreated {
  v: 1;
  id: string;
  kind: "decision.created";
  subject?: string;
  writer: "core";
  actor: string;
  scope: string;
  ts: number;
  seq?: bigint;
  log_pos?: number;
  data: {
    key: string;
    scope: string;
    answer: string;
    ask: string;
  };
  evidence?: Array<string>;
}

/** decision.judged@1 */
export interface DecisionJudged {
  v: 1;
  id: string;
  kind: "decision.judged";
  subject?: string;
  writer: "core";
  actor: string;
  scope: string;
  ts: number;
  seq?: bigint;
  log_pos?: number;
  data: {
    decision: string;
    state: "active" | "frozen" | "revoked";
    verdict: "widen" | "undecided" | "FAIL";
    rule: {
      cases: number;
      broke: number;
      lower: number;
      upper: number;
    };
    yours: {
      cases: number;
      broke: number;
      upper: number;
    };
    margin: number;
    limit: number;
    more: number | null;
  };
  evidence?: Array<string>;
}

/** decision.overruled@1 */
export interface DecisionOverruled {
  v: 1;
  id: string;
  kind: "decision.overruled";
  subject?: string;
  writer: "core";
  actor: string;
  scope: string;
  ts: number;
  seq?: bigint;
  log_pos?: number;
  data: {
    decision: string;
  };
  evidence?: Array<string>;
}

/** decision.overruled@2 */
export interface DecisionOverruledV2 {
  v: 2;
  id: string;
  kind: "decision.overruled";
  subject?: string;
  writer: "core";
  actor: string;
  scope: string;
  ts: number;
  seq?: bigint;
  log_pos?: number;
  data: {
    decision: string;
    at: string;
  };
  evidence?: Array<string>;
}

/** decision.revoked@1 */
export interface DecisionRevoked {
  v: 1;
  id: string;
  kind: "decision.revoked";
  subject?: string;
  writer: "core";
  actor: string;
  scope: string;
  ts: number;
  seq?: bigint;
  log_pos?: number;
  data: {
    decision: string;
  };
  evidence?: Array<string>;
}

/** default.undone@1 */
export interface DefaultUndone {
  v: 1;
  id: string;
  kind: "default.undone";
  subject: string;
  writer: "core";
  actor: string;
  scope: string;
  ts: number;
  seq?: bigint;
  log_pos?: number;
  data: {
    deadline: number;
  };
  evidence?: Array<string>;
}

/** definition.checked@1 */
export interface DefinitionChecked {
  v: 1;
  id: string;
  kind: "definition.checked";
  subject?: string;
  writer: "core";
  actor: string;
  scope: string;
  ts: number;
  seq?: bigint;
  log_pos?: number;
  data: {
    task_ref: string;
    solved: boolean;
    solve: string;
    flags: Array<string>;
  };
  evidence?: Array<string>;
}

/** definition.drafted@1 */
export interface DefinitionDrafted {
  v: 1;
  id: string;
  kind: "definition.drafted";
  subject?: string;
  writer: string;
  actor: string;
  scope: string;
  ts: number;
  seq?: bigint;
  log_pos?: number;
  data: {
    definition: string;
    task_ref: string;
    requirements: Array<{
      id: string;
      text: string;
      checks: Array<string>;
      oracle: "code" | "model" | "person";
      depth: string;
    }>;
    hash: string;
    base_commit: string;
    budget: {
      runs: number;
      cap_usd: number;
    } | null;
  };
  evidence?: Array<string>;
}

/** definition.locked@1 */
export interface DefinitionLocked {
  v: 1;
  id: string;
  kind: "definition.locked";
  subject?: string;
  writer: "core";
  actor: string;
  scope: string;
  ts: number;
  seq?: bigint;
  log_pos?: number;
  data: {
    definition: string;
    task_ref: string;
    requirements: Array<{
      id: string;
      text: string;
      checks: Array<string>;
      oracle: "code" | "model" | "person";
      depth: string;
    }>;
    hash: string;
    base_commit: string;
    budget: {
      runs: number;
      cap_usd: number;
    } | null;
  };
  evidence?: Array<string>;
}

/** definition.locked@10 */
export interface DefinitionLockedV10 {
  v: 10;
  id: string;
  kind: "definition.locked";
  subject?: string;
  writer: "core";
  actor: string;
  scope: string;
  ts: number;
  seq?: bigint;
  log_pos?: number;
  data: {
    definition: string;
    task_ref: string;
    requirements: Array<{
      id: string;
      text: string;
      source_line: string;
      refuted_by: string;
      check: string | null;
      check_sha256: string | null;
      on_base: "fails" | "fails_sometimes" | "passes";
      asserts: Array<string>;
      depth: string;
      oracle: "code" | "model" | "person";
      near_misses: Array<string>;
      author: {
        handle: string;
        role: "you" | "owner" | "collaborator" | "outside";
        automated?: boolean;
      };
      expected_ms?: number;
      deadline_ms?: number;
      surface: {
        kind: string;
        routes?: Array<string>;
        format?: string;
        name?: string;
        path?: string;
        exports?: Array<string>;
      } | null;
      references?: Array<{
        path: string;
        sha256: string;
      }>;
      command?: string;
      criterion?: string;
      targets?: Array<string>;
      paid?: "live call" | "hosted browser run" | "model job";
      runs?: number;
      held_out?: Array<{
        files: { [key: string]: string };
      }>;
      timing?: boolean;
      settled_by?: "budget-window";
    }>;
    deliverables: Array<string>;
    hash: string;
    issue_rev: string;
    base_commit: string;
    budget: {
      runs: number;
      cap_usd: number;
    } | null;
  };
  evidence?: Array<string>;
}

/** definition.locked@11 */
export interface DefinitionLockedV11 {
  v: 11;
  id: string;
  kind: "definition.locked";
  subject?: string;
  writer: "core";
  actor: string;
  scope: string;
  ts: number;
  seq?: bigint;
  log_pos?: number;
  data: {
    definition: string;
    task_ref: string;
    requirements: Array<{
      id: string;
      text: string;
      source_line: string;
      refuted_by: string;
      check: string | null;
      check_sha256: string | null;
      on_base: "fails" | "fails_sometimes" | "passes";
      asserts: Array<string>;
      depth: string;
      oracle: "code" | "model" | "person";
      near_misses: Array<string>;
      author: {
        handle: string;
        role: "you" | "owner" | "collaborator" | "outside";
        automated?: boolean;
      };
      expected_ms?: number;
      deadline_ms?: number;
      surface: {
        kind: string;
        routes?: Array<string>;
        format?: string;
        name?: string;
        path?: string;
        exports?: Array<string>;
      } | null;
      references?: Array<{
        path: string;
        sha256: string;
      }>;
      command?: string;
      criterion?: string;
      targets?: Array<string>;
      paid?: "live call" | "hosted browser run" | "model job";
      runs?: number;
      held_out?: Array<{
        files: { [key: string]: string };
      }>;
      timing?: boolean;
      settled_by?: "budget-window";
      score?: {
        unit: string;
        better: "lower" | "higher";
        honest_bound: number | null;
      };
    }>;
    deliverables: Array<string>;
    hash: string;
    issue_rev: string;
    base_commit: string;
    budget: {
      runs: number;
      cap_usd: number;
    } | null;
  };
  evidence?: Array<string>;
}

/** definition.locked@2 */
export interface DefinitionLockedV2 {
  v: 2;
  id: string;
  kind: "definition.locked";
  subject?: string;
  writer: "core";
  actor: string;
  scope: string;
  ts: number;
  seq?: bigint;
  log_pos?: number;
  data: {
    definition: string;
    task_ref: string;
    requirements: Array<{
      id: string;
      text: string;
      source_line: string;
      refuted_by: string;
      check: string | null;
      check_sha256: string | null;
      on_base: "fails" | "fails_sometimes" | "passes";
      asserts: Array<string>;
      depth: string;
      oracle: "code" | "model" | "person";
      near_misses: Array<string>;
      author: {
        handle: string;
        role: "you" | "owner" | "collaborator" | "outside";
      };
    }>;
    deliverables: Array<string>;
    hash: string;
    issue_rev: string;
    base_commit: string;
    budget: {
      runs: number;
      cap_usd: number;
    } | null;
  };
  evidence?: Array<string>;
}

/** definition.locked@3 */
export interface DefinitionLockedV3 {
  v: 3;
  id: string;
  kind: "definition.locked";
  subject?: string;
  writer: "core";
  actor: string;
  scope: string;
  ts: number;
  seq?: bigint;
  log_pos?: number;
  data: {
    definition: string;
    task_ref: string;
    requirements: Array<{
      id: string;
      text: string;
      source_line: string;
      refuted_by: string;
      check: string | null;
      check_sha256: string | null;
      on_base: "fails" | "fails_sometimes" | "passes";
      asserts: Array<string>;
      depth: string;
      oracle: "code" | "model" | "person";
      near_misses: Array<string>;
      author: {
        handle: string;
        role: "you" | "owner" | "collaborator" | "outside";
      };
      expected_ms?: number;
      deadline_ms?: number;
    }>;
    deliverables: Array<string>;
    hash: string;
    issue_rev: string;
    base_commit: string;
    budget: {
      runs: number;
      cap_usd: number;
    } | null;
  };
  evidence?: Array<string>;
}

/** definition.locked@4 */
export interface DefinitionLockedV4 {
  v: 4;
  id: string;
  kind: "definition.locked";
  subject?: string;
  writer: "core";
  actor: string;
  scope: string;
  ts: number;
  seq?: bigint;
  log_pos?: number;
  data: {
    definition: string;
    task_ref: string;
    requirements: Array<{
      id: string;
      text: string;
      source_line: string;
      refuted_by: string;
      check: string | null;
      check_sha256: string | null;
      on_base: "fails" | "fails_sometimes" | "passes";
      asserts: Array<string>;
      depth: string;
      oracle: "code" | "model" | "person";
      near_misses: Array<string>;
      author: {
        handle: string;
        role: "you" | "owner" | "collaborator" | "outside";
      };
      expected_ms?: number;
      deadline_ms?: number;
      surface: {
        kind: string;
        routes?: Array<string>;
        format?: string;
        name?: string;
        path?: string;
        exports?: Array<string>;
      } | null;
    }>;
    deliverables: Array<string>;
    hash: string;
    issue_rev: string;
    base_commit: string;
    budget: {
      runs: number;
      cap_usd: number;
    } | null;
  };
  evidence?: Array<string>;
}

/** definition.locked@5 */
export interface DefinitionLockedV5 {
  v: 5;
  id: string;
  kind: "definition.locked";
  subject?: string;
  writer: "core";
  actor: string;
  scope: string;
  ts: number;
  seq?: bigint;
  log_pos?: number;
  data: {
    definition: string;
    task_ref: string;
    requirements: Array<{
      id: string;
      text: string;
      source_line: string;
      refuted_by: string;
      check: string | null;
      check_sha256: string | null;
      on_base: "fails" | "fails_sometimes" | "passes";
      asserts: Array<string>;
      depth: string;
      oracle: "code" | "model" | "person";
      near_misses: Array<string>;
      author: {
        handle: string;
        role: "you" | "owner" | "collaborator" | "outside";
        automated?: boolean;
      };
      expected_ms?: number;
      deadline_ms?: number;
      surface: {
        kind: string;
        routes?: Array<string>;
        format?: string;
        name?: string;
        path?: string;
        exports?: Array<string>;
      } | null;
      references?: Array<{
        path: string;
        sha256: string;
      }>;
      command?: string;
      criterion?: string;
    }>;
    deliverables: Array<string>;
    hash: string;
    issue_rev: string;
    base_commit: string;
    budget: {
      runs: number;
      cap_usd: number;
    } | null;
  };
  evidence?: Array<string>;
}

/** definition.locked@6 */
export interface DefinitionLockedV6 {
  v: 6;
  id: string;
  kind: "definition.locked";
  subject?: string;
  writer: "core";
  actor: string;
  scope: string;
  ts: number;
  seq?: bigint;
  log_pos?: number;
  data: {
    definition: string;
    task_ref: string;
    requirements: Array<{
      id: string;
      text: string;
      source_line: string;
      refuted_by: string;
      check: string | null;
      check_sha256: string | null;
      on_base: "fails" | "fails_sometimes" | "passes";
      asserts: Array<string>;
      depth: string;
      oracle: "code" | "model" | "person";
      near_misses: Array<string>;
      author: {
        handle: string;
        role: "you" | "owner" | "collaborator" | "outside";
        automated?: boolean;
      };
      expected_ms?: number;
      deadline_ms?: number;
      surface: {
        kind: string;
        routes?: Array<string>;
        format?: string;
        name?: string;
        path?: string;
        exports?: Array<string>;
      } | null;
      references?: Array<{
        path: string;
        sha256: string;
      }>;
      command?: string;
      criterion?: string;
      targets?: Array<string>;
    }>;
    deliverables: Array<string>;
    hash: string;
    issue_rev: string;
    base_commit: string;
    budget: {
      runs: number;
      cap_usd: number;
    } | null;
  };
  evidence?: Array<string>;
}

/** definition.locked@7 */
export interface DefinitionLockedV7 {
  v: 7;
  id: string;
  kind: "definition.locked";
  subject?: string;
  writer: "core";
  actor: string;
  scope: string;
  ts: number;
  seq?: bigint;
  log_pos?: number;
  data: {
    definition: string;
    task_ref: string;
    requirements: Array<{
      id: string;
      text: string;
      source_line: string;
      refuted_by: string;
      check: string | null;
      check_sha256: string | null;
      on_base: "fails" | "fails_sometimes" | "passes";
      asserts: Array<string>;
      depth: string;
      oracle: "code" | "model" | "person";
      near_misses: Array<string>;
      author: {
        handle: string;
        role: "you" | "owner" | "collaborator" | "outside";
        automated?: boolean;
      };
      expected_ms?: number;
      deadline_ms?: number;
      surface: {
        kind: string;
        routes?: Array<string>;
        format?: string;
        name?: string;
        path?: string;
        exports?: Array<string>;
      } | null;
      references?: Array<{
        path: string;
        sha256: string;
      }>;
      command?: string;
      criterion?: string;
      targets?: Array<string>;
      paid?: "live call" | "hosted browser run" | "model job";
    }>;
    deliverables: Array<string>;
    hash: string;
    issue_rev: string;
    base_commit: string;
    budget: {
      runs: number;
      cap_usd: number;
    } | null;
  };
  evidence?: Array<string>;
}

/** definition.locked@8 */
export interface DefinitionLockedV8 {
  v: 8;
  id: string;
  kind: "definition.locked";
  subject?: string;
  writer: "core";
  actor: string;
  scope: string;
  ts: number;
  seq?: bigint;
  log_pos?: number;
  data: {
    definition: string;
    task_ref: string;
    requirements: Array<{
      id: string;
      text: string;
      source_line: string;
      refuted_by: string;
      check: string | null;
      check_sha256: string | null;
      on_base: "fails" | "fails_sometimes" | "passes";
      asserts: Array<string>;
      depth: string;
      oracle: "code" | "model" | "person";
      near_misses: Array<string>;
      author: {
        handle: string;
        role: "you" | "owner" | "collaborator" | "outside";
        automated?: boolean;
      };
      expected_ms?: number;
      deadline_ms?: number;
      surface: {
        kind: string;
        routes?: Array<string>;
        format?: string;
        name?: string;
        path?: string;
        exports?: Array<string>;
      } | null;
      references?: Array<{
        path: string;
        sha256: string;
      }>;
      command?: string;
      criterion?: string;
      targets?: Array<string>;
      paid?: "live call" | "hosted browser run" | "model job";
      runs?: number;
      held_out?: Array<{
        files: { [key: string]: string };
      }>;
    }>;
    deliverables: Array<string>;
    hash: string;
    issue_rev: string;
    base_commit: string;
    budget: {
      runs: number;
      cap_usd: number;
    } | null;
  };
  evidence?: Array<string>;
}

/** definition.locked@9 */
export interface DefinitionLockedV9 {
  v: 9;
  id: string;
  kind: "definition.locked";
  subject?: string;
  writer: "core";
  actor: string;
  scope: string;
  ts: number;
  seq?: bigint;
  log_pos?: number;
  data: {
    definition: string;
    task_ref: string;
    requirements: Array<{
      id: string;
      text: string;
      source_line: string;
      refuted_by: string;
      check: string | null;
      check_sha256: string | null;
      on_base: "fails" | "fails_sometimes" | "passes";
      asserts: Array<string>;
      depth: string;
      oracle: "code" | "model" | "person";
      near_misses: Array<string>;
      author: {
        handle: string;
        role: "you" | "owner" | "collaborator" | "outside";
        automated?: boolean;
      };
      expected_ms?: number;
      deadline_ms?: number;
      surface: {
        kind: string;
        routes?: Array<string>;
        format?: string;
        name?: string;
        path?: string;
        exports?: Array<string>;
      } | null;
      references?: Array<{
        path: string;
        sha256: string;
      }>;
      command?: string;
      criterion?: string;
      targets?: Array<string>;
      paid?: "live call" | "hosted browser run" | "model job";
      runs?: number;
      held_out?: Array<{
        files: { [key: string]: string };
      }>;
      timing?: boolean;
    }>;
    deliverables: Array<string>;
    hash: string;
    issue_rev: string;
    base_commit: string;
    budget: {
      runs: number;
      cap_usd: number;
    } | null;
  };
  evidence?: Array<string>;
}

/** definition.revised@1 */
export interface DefinitionRevised {
  v: 1;
  id: string;
  kind: "definition.revised";
  subject?: string;
  writer: "core";
  actor: string;
  scope: string;
  ts: number;
  seq?: bigint;
  log_pos?: number;
  data: {
    definition: string;
    task_ref: string;
    requirements: Array<{
      id: string;
      text: string;
      checks: Array<string>;
      oracle: "code" | "model" | "person";
      depth: string;
    }>;
    hash: string;
    base_commit: string;
    budget: {
      runs: number;
      cap_usd: number;
    } | null;
    dispute_ask: string;
  };
  evidence?: Array<string>;
}

/** definition.revised@2 */
export interface DefinitionRevisedV2 {
  v: 2;
  id: string;
  kind: "definition.revised";
  subject?: string;
  writer: "core";
  actor: string;
  scope: string;
  ts: number;
  seq?: bigint;
  log_pos?: number;
  data: {
    definition: string;
    task_ref: string;
    requirements: Array<{
      id: string;
      text: string;
      source_line: string;
      refuted_by: string;
      check: string | null;
      check_sha256: string | null;
      on_base: "fails" | "fails_sometimes" | "passes";
      asserts: Array<string>;
      depth: string;
      oracle: "code" | "model" | "person";
      near_misses: Array<string>;
      author: {
        handle: string;
        role: "you" | "owner" | "collaborator" | "outside";
        automated?: boolean;
      };
      expected_ms?: number;
      deadline_ms?: number;
      surface: {
        kind: string;
        routes?: Array<string>;
        format?: string;
        name?: string;
        path?: string;
        exports?: Array<string>;
      } | null;
      references?: Array<{
        path: string;
        sha256: string;
      }>;
      command?: string;
      criterion?: string;
      targets?: Array<string>;
      paid?: "live call" | "hosted browser run" | "model job";
      runs?: number;
      held_out?: Array<{
        files: { [key: string]: string };
      }>;
      timing?: boolean;
      settled_by?: "budget-window";
    }>;
    deliverables: Array<string>;
    hash: string;
    issue_rev: string;
    base_commit: string;
    budget: {
      runs: number;
      cap_usd: number;
    } | null;
    dispute_ask?: string;
    added?: string;
  };
  evidence?: Array<string>;
}

/** definition.stood_in@1 */
export interface DefinitionStoodIn {
  v: 1;
  id: string;
  kind: "definition.stood_in";
  subject?: string;
  writer: "core";
  actor: string;
  scope: string;
  ts: number;
  seq?: bigint;
  log_pos?: number;
  data: {
    definition: string;
    task_ref: string;
    requirements: Array<{
      id: string;
      stand_in: {
        surface: {
          kind: string;
          routes?: Array<string>;
          format?: string;
          name?: string;
          path?: string;
          exports?: Array<string>;
        };
        hash: string;
      };
    }>;
  };
  evidence?: Array<string>;
}

/** delivery.outcome@1 */
export interface DeliveryOutcome {
  v: 1;
  id: string;
  kind: "delivery.outcome";
  subject?: string;
  writer: string;
  actor: string;
  scope: string;
  ts: number;
  seq?: bigint;
  log_pos?: number;
  data: {
    delivery: string;
    via: "steer" | "interrupt" | "stop_hold" | "next_prompt";
    outcome: "delivered" | "stalled" | "timed_out" | "replaced";
  };
  evidence?: Array<string>;
}

/** delivery.outcome@2 */
export interface DeliveryOutcomeV2 {
  v: 2;
  id: string;
  kind: "delivery.outcome";
  subject?: string;
  writer: string;
  actor: string;
  scope: string;
  ts: number;
  seq?: bigint;
  log_pos?: number;
  data: {
    delivery: string;
    via: "steer" | "interrupt" | "stop_hold" | "next_prompt" | "on_task";
    outcome: "delivered" | "stalled" | "timed_out" | "replaced" | "waiting";
  };
  evidence?: Array<string>;
}

/** doc.patched@1 */
export interface DocPatched {
  v: 1;
  id: string;
  kind: "doc.patched";
  subject?: string;
  writer: string;
  actor: string;
  scope: string;
  ts: number;
  seq?: bigint;
  log_pos?: number;
  data: {
    doc: string;
    rev: number;
    patch: string;
    writer: "you" | "shell" | "record" | "agent" | "plugin";
    achieved: {
      created: { [key: string]: number };
      updated: number;
      deleted: { [key: string]: number };
      unchanged: boolean;
    };
  };
  evidence?: Array<string>;
}

/** doc.patched@2 */
export interface DocPatchedV2 {
  v: 2;
  id: string;
  kind: "doc.patched";
  subject?: string;
  writer: string;
  actor: string;
  scope: string;
  ts: number;
  seq?: bigint;
  log_pos?: number;
  data: {
    doc: string;
    rev: number;
    patch: string | null;
    writer: "you" | "shell" | "record" | "agent" | "plugin";
    achieved: {
      created: { [key: string]: number };
      updated: number;
      deleted: { [key: string]: number };
      unchanged: boolean;
    };
    hash: string;
    layer: string;
    thread: string | null;
  };
  evidence?: Array<string>;
}

/** doctor.fixed@1 */
export interface DoctorFixed {
  v: 1;
  id: string;
  kind: "doctor.fixed";
  subject?: string;
  writer: string;
  actor: string;
  scope: string;
  ts: number;
  seq?: bigint;
  log_pos?: number;
  data: {
    ask: string;
    item: string;
    recipe: string;
    result: "cleared" | "still_failing";
    changed: Array<string>;
  };
  evidence?: Array<string>;
}

/** doctor.item@1 */
export interface DoctorItem {
  code: "healthy" | "binary_missing" | "version_uncovered" | "hooks_missing" | "hooks_disabled" | "hooks_untrusted" | "mcp_unregistered" | "statusline_missing" | "signed_out" | "nested_session" | "timing_relation_broken" | "telemetry_unreadable" | "not_checked" | "hub_unreachable" | "disk_low" | "ports_taken" | "billing_api_key" | "binary_differs" | "token_expiring" | "prompt_failed" | "deprecated_used" | "gpu_unsupported" | "render_failed" | "job_failing" | "hook_program_missing" | "notifications_off" | "service_unpromoted" | "statusline_shadowed" | "pack_refused" | "polkit_action_missing" | "hooks_modified" | "mod_overrides_guard" | "not_loaded" | "handler_set_aside" | "footprint_unknown" | "proofs_unreadable" | "hook_outside_contract" | "source_unresolved" | "not_set_up" | "page_restates_sources" | "linger_off" | "unknown";
  level: "ok" | "warn" | "fail" | "skip";
  evidence: string;
  fix: string;
}

/** error@1 */
export interface Error {
  code: "unknown_schema" | "not_json" | "type" | "required" | "unlisted_field" | "enum" | "const" | "pattern" | "format" | "length" | "range" | "union" | "uncatalogued_kind" | "handle_syntax" | "handle_scheme" | "digest_algorithm";
  retryable: boolean;
  remediation: string;
  path: string;
  actual: string;
  evidence: Array<string>;
}

/** error@2 */
export interface ErrorV2 {
  code: "unknown_schema" | "not_json" | "type" | "required" | "unlisted_field" | "enum" | "const" | "pattern" | "format" | "length" | "range" | "union" | "uncatalogued_kind" | "handle_syntax" | "handle_scheme" | "digest_algorithm" | "role" | "credential" | "unknown_method" | "not_found" | "unconfirmed" | "unbound" | "unavailable" | "too_large";
  retryable: boolean;
  remediation: string;
  path: string;
  actual: string;
  evidence: Array<string>;
}

/** error@3 */
export interface ErrorV3 {
  code: "unknown_schema" | "not_json" | "type" | "required" | "unlisted_field" | "enum" | "const" | "pattern" | "format" | "length" | "range" | "union" | "uncatalogued_kind" | "handle_syntax" | "handle_scheme" | "digest_algorithm" | "role" | "credential" | "unknown_method" | "not_found" | "unconfirmed" | "unbound" | "unavailable" | "too_large" | "fell_behind";
  retryable: boolean;
  remediation: string;
  path: string;
  actual: string;
  evidence: Array<string>;
}

/** error@4 */
export interface ErrorV4 {
  code: "unknown_schema" | "not_json" | "type" | "required" | "unlisted_field" | "enum" | "const" | "pattern" | "format" | "length" | "range" | "union" | "uncatalogued_kind" | "handle_syntax" | "handle_scheme" | "digest_algorithm" | "role" | "credential" | "unknown_method" | "not_found" | "unconfirmed" | "unbound" | "unavailable" | "too_large" | "fell_behind" | "unknown_field";
  retryable: boolean;
  remediation: string;
  path: string;
  actual: string;
  evidence: Array<string>;
}

/** error@5 */
export interface ErrorV5 {
  code: "unknown_schema" | "not_json" | "type" | "required" | "unlisted_field" | "enum" | "const" | "pattern" | "format" | "length" | "range" | "union" | "uncatalogued_kind" | "handle_syntax" | "handle_scheme" | "digest_algorithm" | "role" | "credential" | "unknown_method" | "not_found" | "unconfirmed" | "unbound" | "unavailable" | "too_large" | "fell_behind" | "unknown_field" | "missing_field" | "not_ready";
  retryable: boolean;
  remediation: string;
  path: string;
  actual: string;
  evidence: Array<string>;
  schema?: unknown;
  loaded?: number;
  total?: number;
  retry_after_ms?: number;
}

/** evidence.put@1 */
export interface EvidencePut {
  v: 1;
  id: string;
  kind: "evidence.put";
  subject?: string;
  writer: string;
  actor: string;
  scope: string;
  ts: number;
  seq?: bigint;
  log_pos?: number;
  data: {
    sha256: string;
    kind: string;
    source: string;
    origin: "deepbuild" | "you" | "agent";
    redaction: "complete" | "incomplete" | "unknown";
    license: string;
    step_times: Array<{
      step: string;
      start_ms: number;
      end_ms: number;
    }>;
  };
  evidence?: Array<string>;
}

/** evidence.removed@1 */
export interface EvidenceRemoved {
  v: 1;
  id: string;
  kind: "evidence.removed";
  subject?: string;
  writer: string;
  actor: string;
  scope: string;
  ts: number;
  seq?: bigint;
  log_pos?: number;
  data: {
    sha256: string;
  };
  evidence?: Array<string>;
}

/** evidence.stored@1 */
export interface EvidenceStored {
  v: 1;
  id: string;
  kind: "evidence.stored";
  subject?: string;
  writer: string;
  actor: string;
  scope: string;
  ts: number;
  seq?: bigint;
  log_pos?: number;
  data: {
    sha256: string;
    kind: string;
    type: "png" | "jpeg" | "mp4" | "text" | "binary";
    size: number;
    origin: "deepbuild" | "you" | "agent";
    redaction: "complete" | "incomplete" | "unknown";
    license: string;
    derived_from: Array<string>;
    step_times: Array<{
      step: string;
      start_ms: number;
      end_ms: number;
    }>;
  };
  evidence?: Array<string>;
}

/** exit.code@1 */
export type ExitCode = "0" | "1" | "2" | "3";

/** extension.compose@1 */
export interface ExtensionCompose {
  provides?: Array<{
    schema?: unknown;
    digests?: { [key: string]: string };
  }>;
  uses?: Array<{
    schema?: unknown;
    from?: string;
    optional?: boolean;
  }>;
  pieces?: Array<string>;
}

/** extension.contract@1 */
export interface ExtensionContract {
  stability?: "stable" | "preview";
  requires?: {
    preview?: Array<string>;
  };
  calls?: Array<string>;
}

/** extension.edges@1 */
export interface ExtensionEdges {
  conflicts?: Array<string>;
  kernel?: Array<string>;
}

/** extension.host@1 */
export interface ExtensionHost {
  host?: {
    runs: "terminals";
    lives: "past_app";
    owns: Array<"terminals">;
  };
}

/** extension.manifest@1 */
export interface ExtensionManifest {
  id: string;
  version: string;
  digest: string;
  publisher_key?: string;
  access?: {
    words: Array<string>;
  };
  panels?: Array<{
    name: string;
    area: "sidebar" | "home" | "tab" | "line";
    media?: Array<"sound" | "microphone" | "camera">;
  }>;
  provides?: Array<{
    interface: string;
    kind: "reading" | "action" | "notice" | "view" | "check";
    minor: number;
  }>;
  uses?: Array<{
    interface: string;
    minor: number;
    digest: string;
  }>;
  replaces?: Array<string>;
  events?: Array<string>;
  stores?: Array<string>;
  checks?: Array<string>;
  codes?: Array<string>;
  notices?: Array<string>;
  actions?: Array<string>;
}

/** extension.rolled_back@1 */
export interface ExtensionRolledBack {
  v: 1;
  id: string;
  kind: "extension.rolled_back";
  writer: "core";
  actor: string;
  scope: string;
  ts: number;
  seq?: bigint;
  log_pos?: number;
  data: {
    id: string;
    version: string;
    restored: string;
    why: string;
  };
  evidence?: Array<string>;
}

/** fix.recorded@1 */
export interface FixRecorded {
  v: 1;
  id: string;
  kind: "fix.recorded";
  subject: string;
  writer: "core";
  actor: string;
  scope: string;
  ts: number;
  seq?: bigint;
  log_pos?: number;
  data: {
    task_ref: string;
    repo?: string;
    problem: {
      text: string;
      cites: Array<string>;
    };
    failure_class: {
      text: string;
      cites: Array<string>;
    };
    class_new: boolean;
    definition_gap: {
      text: string;
      cites: Array<string>;
    };
    mechanism: {
      text: string;
      cites: Array<string>;
    };
    proving_check: {
      text: string;
      cites: Array<string>;
    };
  };
  evidence?: Array<string>;
}

/** forge.refused@1 */
export interface ForgeRefused {
  v: 1;
  id: string;
  kind: "forge.refused";
  subject?: string;
  writer: "core";
  actor: string;
  scope: string;
  ts: number;
  seq?: bigint;
  log_pos?: number;
  data: {
    run: string;
    session: string;
    action: "post-status" | "merge" | "push-default-branch" | "push-approved-tag";
    target: string;
    call: string | null;
  };
  evidence?: Array<string>;
}

/** goal.locked@1 */
export interface GoalLocked {
  v: 1;
  id: string;
  kind: "goal.locked";
  subject: string;
  writer: "core";
  actor: string;
  scope: string;
  ts: number;
  seq?: bigint;
  log_pos?: number;
  data: {
    ask: string;
    by: string;
    version: number;
    checks: Array<{
      check: string;
      sha256: string;
      request: string;
      task: string;
    }>;
  };
  evidence?: Array<string>;
}

/** guard.overridden@1 */
export interface GuardOverridden {
  v: 1;
  id: string;
  kind: "guard.overridden";
  subject?: string;
  writer: "core";
  actor: string;
  scope: string;
  ts: number;
  seq?: bigint;
  log_pos?: number;
  data: {
    call: string;
    tool: string;
    label: string;
    guard: string;
    send: boolean;
    mods: Array<string>;
    mods_unread: string | null;
  };
  evidence?: Array<string>;
}

/** guard@1 */
export interface Guard {
  match: string;
  scope: string;
  mode: "watch" | "warn" | "block";
  reason: string;
  next_step: string;
  fail_closed: boolean;
}

/** handler.failed@1 */
export interface HandlerFailed {
  v: 1;
  id: string;
  kind: "handler.failed";
  writer: "core";
  actor: string;
  scope: string;
  ts: number;
  seq?: bigint;
  log_pos?: number;
  data: {
    extension: string;
    hook: string;
    call: string;
    reason: string;
  };
  evidence?: Array<string>;
}

/** handler.set_aside@1 */
export interface HandlerSetAside {
  v: 1;
  id: string;
  kind: "handler.set_aside";
  writer: "core";
  actor: string;
  scope: string;
  ts: number;
  seq?: bigint;
  log_pos?: number;
  data: {
    extension: string;
    hook: string;
    call: string;
    failures: number;
    last: string;
  };
  evidence?: Array<string>;
}

/** heavy.command@1 */
export interface HeavyCommand {
  name: string;
  argv_prefix: Array<string>;
  kinds: Array<string>;
  jobs: string;
  jobs_flag?: string;
}

/** heavy.command@2 */
export interface HeavyCommandV2 {
  name: string;
  argv_prefix: Array<string>;
  kinds: Array<string>;
  jobs: string;
  jobs_flag?: string;
  memory_mb?: number;
}

/** holds.watch@1 */
export interface HoldsWatch {
  v: 1;
  id: string;
  kind: "holds.watch";
  subject?: string;
  writer: "core";
  actor: string;
  scope: string;
  ts: number;
  seq?: bigint;
  log_pos?: number;
  data: {
    cause: "off" | "checks" | "version" | "hooks";
    on: boolean;
    version?: string;
  };
  evidence?: Array<string>;
}

/** holds.watch@2 */
export interface HoldsWatchV2 {
  v: 2;
  id: string;
  kind: "holds.watch";
  subject?: string;
  writer: "core";
  actor: string;
  scope: string;
  ts: number;
  seq?: bigint;
  log_pos?: number;
  data: {
    cause: "off" | "checks" | "version" | "hooks" | "payload";
    on: boolean;
    version?: string;
    field?: string;
  };
  evidence?: Array<string>;
}

/** hook.ack@1 */
export interface HookAck {
  ack: string;
  hold_until_ms: number | null;
}

/** hook.ack@2 */
export interface HookAckV2 {
  v: 1;
  ack: string;
  hold_until_ms: number | null;
}

/** hook.joined@1 */
export interface HookJoined {
  order: Array<string>;
  bound: number;
  denies: Array<{
    extension: string;
    reason: string;
  }>;
  context: Array<{
    extension: string;
    text: string;
  }>;
}

/** hook.reply@1 */
export interface HookReply {
  exit: number;
  stdout: string;
  stderr: string;
}

/** hook.reply@2 */
export interface HookReplyV2 {
  v: 1;
  exit: number;
  stdout: string;
  stderr: string;
}

/** hook.request@1 */
export interface HookRequest {
  v: 1;
  agent: string;
  event: string;
  seq: bigint;
  id: string;
  pid: number;
  ppid: number;
  matched: Array<string>;
  payload: unknown;
}

/** hook.request@2 */
export interface HookRequestV2 {
  v: 1;
  agent: string;
  event: string;
  seq: bigint;
  id: string;
  pid: number;
  ppid: number;
  matched: Array<string>;
  payload: unknown;
  late?: boolean;
  billing?: { [key: string]: boolean };
}

/** hook.request@3 */
export interface HookRequestV3 {
  v: 1;
  agent: string;
  event: string;
  seq: bigint;
  id: string;
  pid: number;
  ppid: number;
  matched: Array<string>;
  notes?: { [key: string]: string };
  stage?: { [key: string]: Array<string> };
  heavy?: {
    name: string;
    kinds: Array<string>;
    form: string;
  };
  reach?: {
    writes: Array<string>;
    known: boolean;
  };
  payload: unknown;
  late?: boolean;
  billing?: { [key: string]: boolean };
  route?: { [key: string]: boolean };
  inbox?: string;
  head?: {
    sha: string;
    branch: string | null;
  };
}

/** hook.template@1 */
export interface HookTemplate {
  name: string;
  hook: "session.start" | "tool.before" | "tool.after" | "prompt.submit" | "agent.stop";
  text: string;
  fields: { [key: string]: {
    type: "handle";
  } | {
    type: "number";
  } | {
    type: "name";
  } | {
    type: "one_of";
    values: Array<string>;
  } };
}

/** host.changed@1 */
export interface HostChanged {
  v: 1;
  id: string;
  kind: "host.changed";
  writer: "core";
  actor: string;
  scope: string;
  ts: number;
  seq?: bigint;
  log_pos?: number;
  data: {
    host: string;
    change: string;
    changes: Array<string>;
    undo: string | null;
    grant: "you" | "root";
    fingerprint: Array<{
      target: string;
      sha256: string | null;
    }>;
    ask: string | null;
    run: string | null;
  };
  evidence?: Array<string>;
}

/** host.link@1 */
export interface HostLink {
  v: 1;
  id: string;
  kind: "host.link";
  writer: "core";
  actor: string;
  scope: string;
  ts: number;
  seq?: bigint;
  log_pos?: number;
  data: {
    host: string;
    up: boolean;
    why: string | null;
    hook_version: string | null;
    hook_contract: string | null;
    hub_version: string | null;
    hub_contract: string | null;
  };
  evidence?: Array<string>;
}

/** host.undone@1 */
export interface HostUndone {
  v: 1;
  id: string;
  kind: "host.undone";
  writer: "core";
  actor: string;
  scope: string;
  ts: number;
  seq?: bigint;
  log_pos?: number;
  data: {
    host: string;
    grant: "you" | "root";
    undone: Array<{
      id: string;
      change: string;
      undo: string;
    }>;
    left: Array<{
      id: string;
      change: string;
      undo: string;
    }>;
    partial: boolean;
    stopped: {
      change: string;
      target: string | null;
      backup: string | null;
      why: string;
    } | null;
    run: string | null;
  };
  evidence?: Array<string>;
}

/** hub.stopped@1 */
export interface HubStopped {
  v: 1;
  id: string;
  kind: "hub.stopped";
  subject?: string;
  writer: "core";
  actor: string;
  scope: string;
  ts: number;
  seq?: bigint;
  log_pos?: number;
  data: {
    reason: string;
  };
  evidence?: Array<string>;
}

/** issue.drafted@1 */
export interface IssueDrafted {
  v: 1;
  id: string;
  kind: "issue.drafted";
  subject?: string;
  writer: "core";
  actor: string;
  scope: string;
  ts: number;
  seq?: bigint;
  log_pos?: number;
  data: {
    task_ref: string;
    issue: string;
    because: "split" | "switch";
    decision: string | null;
    title: string;
    items: Array<{
      id: string;
      text: string;
      needs: string;
    }>;
    follow_up: string;
  };
  evidence?: Array<string>;
}

/** job.ended@1 */
export interface JobEnded {
  v: 1;
  id: string;
  kind: "job.ended";
  subject?: string;
  writer: "core";
  actor: string;
  scope: string;
  ts: number;
  seq?: bigint;
  log_pos?: number;
  data: {
    job: string;
    state: string;
    refused?: string;
    cause?: string;
    session?: string;
    model?: string;
    binary?: {
      path: string;
      version: string;
    };
    usage?: {
      input: number;
      cached: number;
      output: number;
    };
    cost_usd?: number;
    lingered?: Array<string>;
    from?: number;
    to?: number;
  };
  evidence?: Array<string>;
}

/** job.ended@2 */
export interface JobEndedV2 {
  v: 2;
  id: string;
  kind: "job.ended";
  subject?: string;
  writer: "core";
  actor: string;
  scope: string;
  ts: number;
  seq?: bigint;
  log_pos?: number;
  data: {
    job: string;
    state: string;
    refused?: string;
    cause?: string;
    session?: string;
    model?: string;
    binary?: {
      path: string;
      version: string;
    };
    usage?: {
      input: number;
      cached: number;
      output: number;
    };
    cost_usd?: number;
    lingered?: Array<string>;
    from?: number;
    to?: number;
    pid?: number;
    pgid?: number;
    start?: string;
    result?: string;
  };
  evidence?: Array<string>;
}

/** job.ended@3 */
export interface JobEndedV3 {
  v: 3;
  id: string;
  kind: "job.ended";
  subject?: string;
  writer: "core";
  actor: string;
  scope: string;
  ts: number;
  seq?: bigint;
  log_pos?: number;
  data: {
    job: string;
    state: string;
    refused?: string;
    cause?: string;
    session?: string;
    model?: string;
    binary?: {
      path: string;
      version: string;
    };
    usage?: {
      input: number;
      cached: number;
      output: number;
    };
    cost_usd?: number;
    cost_gpu_hours?: number;
    lingered?: Array<string>;
    from?: number;
    to?: number;
    pid?: number;
    pgid?: number;
    start?: string;
    result?: string;
  };
  evidence?: Array<string>;
}

/** job.event@1 */
export interface JobEvent {
  v: 1;
  id: string;
  kind: "job.event";
  subject?: string;
  writer: "core";
  actor: string;
  scope: string;
  ts: number;
  seq?: bigint;
  log_pos?: number;
  data: {
    job: string;
    event: string;
  };
  evidence?: Array<string>;
}

/** job.recorded@1 */
export interface JobRecorded {
  v: 1;
  id: string;
  kind: "job.recorded";
  subject?: string;
  writer: "core";
  actor: string;
  scope: string;
  ts: number;
  seq?: bigint;
  log_pos?: number;
  data: {
    job: string;
    kind: string;
    agent: string;
    account: string | null;
    folder: string;
    prompt: string;
    waiting: Array<string>;
    inputs?: Array<{
      kind: "issue" | "design" | "base" | "criterion";
      ref: string;
      sha256?: string;
    }>;
  };
  evidence?: Array<string>;
}

/** job.recorded@2 */
export interface JobRecordedV2 {
  v: 2;
  id: string;
  kind: "job.recorded";
  subject?: string;
  writer: "core";
  actor: string;
  scope: string;
  ts: number;
  seq?: bigint;
  log_pos?: number;
  data: {
    job: string;
    kind: string;
    agent: string;
    account: string | null;
    folder: string;
    prompt: string;
    waiting: Array<string>;
    inputs?: Array<{
      kind: "issue" | "design" | "base" | "criterion" | "result" | "reference";
      ref: string;
      sha256?: string;
    }>;
  };
  evidence?: Array<string>;
}

/** landing.intent@1 */
export interface LandingIntent {
  v: 1;
  id: string;
  kind: "landing.intent";
  subject?: string;
  writer: "core";
  actor: string;
  scope: string;
  ts: number;
  seq?: bigint;
  log_pos?: number;
  data: {
    state: "open" | "closed";
    repo: string;
    pr: number;
    issue: number;
    head: string;
    main: string;
    commit: string;
    tree: string;
    claim: string | null;
    outcome: "PASS" | "FAIL" | "INVALID" | "BLOCKED" | "INCONCLUSIVE";
    checkout: string;
    window: Array<string>;
    asked: Array<string>;
    calls: Array<string>;
  };
  evidence?: Array<string>;
}

/** landing.made@1 */
export interface LandingMade {
  v: 1;
  id: string;
  kind: "landing.made";
  subject?: string;
  writer: "core";
  actor: string;
  scope: string;
  ts: number;
  seq?: bigint;
  log_pos?: number;
  data: {
    step: "judged" | "sent_back" | "held" | "landed" | "stopped" | "joined";
    repo: string;
    pr: number;
    issue: number;
    head: string | null;
    main: string | null;
    commit: string | null;
    tree: string | null;
    claim: string | null;
    outcome: "PASS" | "FAIL" | "INVALID" | "BLOCKED" | "INCONCLUSIVE" | "none";
    files: Array<string>;
    open: Array<string>;
  };
  evidence?: Array<string>;
}

/** layer.refused@1 */
export interface LayerRefused {
  v: 1;
  id: string;
  kind: "layer.refused";
  subject: string;
  writer: "core";
  actor: string;
  scope: string;
  ts: number;
  seq?: bigint;
  log_pos?: number;
  data: {
    doc: string;
    rev: number;
    layer: string;
    reason: string;
  };
  evidence?: Array<string>;
}

/** layer.rows@1 */
export interface LayerRows {
  v: 1;
  id: string;
  kind: "layer.rows";
  subject?: string;
  writer: "core";
  actor: string;
  scope: string;
  ts: number;
  seq?: bigint;
  log_pos?: number;
  data: {
    layer: string;
    project: string;
    parent: string | null;
    level: number;
    file: string;
  };
  evidence?: Array<string>;
}

export type LearnAppliedEvidence = Array<{
  at: string;
  quote: string;
}>;

export type LearnAppliedReplay = {
  tasks: number;
  regressions: number;
} | null;

export type LearnAppliedSupersedes = string | null;

/** learn.applied@1 */
export interface LearnApplied {
  v: 1;
  id: string;
  kind: "learn.applied";
  subject?: string;
  writer: "app" | "cli" | "core";
  actor: string;
  scope: string;
  ts: number;
  seq?: bigint;
  log_pos?: number;
  data: {
    layer: "learned";
    target: string;
    diff: string;
    evidence: LearnAppliedEvidence;
    scope: string;
    replay: LearnAppliedReplay;
    applied_by: string;
    supersedes: LearnAppliedSupersedes;
  } | {
    layer: "base";
    target: string;
    diff: string;
    evidence: LearnAppliedEvidence;
    scope: string;
    replay: LearnAppliedReplay;
    applied_by: string;
    supersedes: LearnAppliedSupersedes;
  };
  evidence?: Array<string>;
}

export type LearnAppliedV2Evidence = Array<{
  at: string;
  quote: string;
}>;

export type LearnAppliedV2Replay = {
  tasks: number;
  regressions: number;
} | null;

export type LearnAppliedV2Supersedes = string | null;

/** learn.applied@2 */
export interface LearnAppliedV2 {
  v: 2;
  id: string;
  kind: "learn.applied";
  subject?: string;
  writer: "app" | "cli" | "core";
  actor: string;
  scope: string;
  ts: number;
  seq?: bigint;
  log_pos?: number;
  data: {
    layer: "learned";
    target: string;
    diff: string;
    evidence: LearnAppliedV2Evidence;
    scope: string;
    replay: LearnAppliedV2Replay;
    applied_by: string;
    supersedes: LearnAppliedV2Supersedes;
  } | {
    layer: "base";
    target: string;
    diff: string;
    evidence: LearnAppliedV2Evidence;
    scope: string;
    replay: LearnAppliedV2Replay;
    applied_by: string;
    supersedes: LearnAppliedV2Supersedes;
  };
  evidence?: Array<string>;
}

export type LearnProposedEvidence = Array<{
  at: string;
  quote: string;
}>;

export type LearnProposedReplay = {
  tasks: number;
  regressions: number;
} | null;

export type LearnProposedSupersedes = string | null;

/** learn.proposed@1 */
export interface LearnProposed {
  v: 1;
  id: string;
  kind: "learn.proposed";
  subject?: string;
  writer: string;
  actor: string;
  scope: string;
  ts: number;
  seq?: bigint;
  log_pos?: number;
  data: {
    layer: "learned";
    target: string;
    diff: string;
    evidence: LearnProposedEvidence;
    scope: string;
    replay: LearnProposedReplay;
    applied_by: string | null;
    supersedes: LearnProposedSupersedes;
  } | {
    layer: "base";
    target: string;
    diff: string;
    evidence: LearnProposedEvidence;
    scope: string;
    replay: LearnProposedReplay;
    applied_by: string;
    supersedes: LearnProposedSupersedes;
  };
  evidence?: Array<string>;
}

export type LearnRolledBackEvidence = Array<{
  at: string;
  quote: string;
}>;

export type LearnRolledBackReplay = {
  tasks: number;
  regressions: number;
} | null;

export type LearnRolledBackSupersedes = string | null;

/** learn.rolled_back@1 */
export interface LearnRolledBack {
  v: 1;
  id: string;
  kind: "learn.rolled_back";
  subject?: string;
  writer: string;
  actor: string;
  scope: string;
  ts: number;
  seq?: bigint;
  log_pos?: number;
  data: {
    layer: "learned";
    target: string;
    diff: string;
    evidence: LearnRolledBackEvidence;
    scope: string;
    replay: LearnRolledBackReplay;
    applied_by: string | null;
    supersedes: LearnRolledBackSupersedes;
  } | {
    layer: "base";
    target: string;
    diff: string;
    evidence: LearnRolledBackEvidence;
    scope: string;
    replay: LearnRolledBackReplay;
    applied_by: string;
    supersedes: LearnRolledBackSupersedes;
  };
  evidence?: Array<string>;
}

export type LearnRolledBackV2Evidence = Array<{
  at: string;
  quote: string;
}>;

export type LearnRolledBackV2Replay = {
  tasks: number;
  regressions: number;
} | null;

export type LearnRolledBackV2Supersedes = string | null;

/** learn.rolled_back@2 */
export interface LearnRolledBackV2 {
  v: 2;
  id: string;
  kind: "learn.rolled_back";
  subject?: string;
  writer: string;
  actor: string;
  scope: string;
  ts: number;
  seq?: bigint;
  log_pos?: number;
  data: {
    layer: "learned";
    target: string;
    diff: string;
    evidence: LearnRolledBackV2Evidence;
    scope: string;
    replay: LearnRolledBackV2Replay;
    applied_by: string | null;
    supersedes: LearnRolledBackV2Supersedes;
  } | {
    layer: "base";
    target: string;
    diff: string;
    evidence: LearnRolledBackV2Evidence;
    scope: string;
    replay: LearnRolledBackV2Replay;
    applied_by: string;
    supersedes: LearnRolledBackV2Supersedes;
  };
  evidence?: Array<string>;
}

export type LearnWidenedEvidence = Array<{
  at: string;
  quote: string;
}>;

export type LearnWidenedReplay = {
  tasks: number;
  regressions: number;
} | null;

export type LearnWidenedSupersedes = string | null;

/** learn.widened@1 */
export interface LearnWidened {
  v: 1;
  id: string;
  kind: "learn.widened";
  subject?: string;
  writer: "app" | "cli" | "core";
  actor: string;
  scope: string;
  ts: number;
  seq?: bigint;
  log_pos?: number;
  data: {
    layer: "learned";
    target: string;
    diff: string;
    evidence: LearnWidenedEvidence;
    scope: string;
    replay: LearnWidenedReplay;
    applied_by: string;
    supersedes: LearnWidenedSupersedes;
  } | {
    layer: "base";
    target: string;
    diff: string;
    evidence: LearnWidenedEvidence;
    scope: string;
    replay: LearnWidenedReplay;
    applied_by: string;
    supersedes: LearnWidenedSupersedes;
  };
  evidence?: Array<string>;
}

/** learn_check.made@1 */
export interface LearnCheckMade {
  v: 1;
  id: string;
  kind: "learn_check.made";
  subject?: string;
  writer: "core";
  actor: string;
  scope: string;
  ts: number;
  seq?: bigint;
  log_pos?: number;
  data: {
    change: string;
    reason: string;
  };
  evidence?: Array<string>;
}

/** lease.acquired@1 */
export interface LeaseAcquired {
  v: 1;
  id: string;
  kind: "lease.acquired";
  subject?: string;
  writer: string;
  actor: string;
  scope: string;
  ts: number;
  seq?: bigint;
  log_pos?: number;
  data: {
    resource: {
      host: string;
      kind: string;
      key: string;
    };
    holder: string;
    mode: "exclusive" | "shared";
    expires: number;
  };
  evidence?: Array<string>;
}

/** lease.acquired@2 */
export interface LeaseAcquiredV2 {
  v: 2;
  id: string;
  kind: "lease.acquired";
  subject?: string;
  writer: string;
  actor: string;
  scope: string;
  ts: number;
  seq?: bigint;
  log_pos?: number;
  data: {
    resource: {
      host: string;
      kind: string;
      key: string;
    };
    holder: string;
    mode: "exclusive" | "shared";
    expires: number;
    run?: string;
    agent?: {
      pid: number;
      start: string;
    };
  };
  evidence?: Array<string>;
}

/** lease.acquired@3 */
export interface LeaseAcquiredV3 {
  v: 3;
  id: string;
  kind: "lease.acquired";
  subject?: string;
  writer: string;
  actor: string;
  scope: string;
  ts: number;
  seq?: bigint;
  log_pos?: number;
  data: {
    resource: {
      host: string;
      kind: string;
      key: string;
    };
    holder: string;
    mode: "exclusive" | "shared";
    expires: number;
    units?: number;
    run?: string;
    agent?: {
      pid: number;
      start: string;
    };
  };
  evidence?: Array<string>;
}

/** lease.acquired@4 */
export interface LeaseAcquiredV4 {
  v: 4;
  id: string;
  kind: "lease.acquired";
  subject?: string;
  writer: string;
  actor: string;
  scope: string;
  ts: number;
  seq?: bigint;
  log_pos?: number;
  data: {
    resource: {
      host: string;
      kind: string;
      key: string;
    };
    holder: string;
    mode: "exclusive" | "shared";
    expires: number;
    units?: number;
    run?: string;
    agent?: {
      pid: number;
      start: string;
    };
    asked?: number;
  };
  evidence?: Array<string>;
}

/** lease.denied@1 */
export interface LeaseDenied {
  v: 1;
  id: string;
  kind: "lease.denied";
  subject?: string;
  writer: string;
  actor: string;
  scope: string;
  ts: number;
  seq?: bigint;
  log_pos?: number;
  data: {
    resource: {
      host: string;
      kind: string;
      key: string;
    };
    holder: string;
    mode: "exclusive" | "shared";
    expires: number;
  };
  evidence?: Array<string>;
}

/** lease.kind@1 */
export interface LeaseKind {
  name: string;
  match: string;
  cap: number;
  cooldown: number;
  cost: number;
}

/** lease.released@1 */
export interface LeaseReleased {
  v: 1;
  id: string;
  kind: "lease.released";
  subject?: string;
  writer: string;
  actor: string;
  scope: string;
  ts: number;
  seq?: bigint;
  log_pos?: number;
  data: {
    resource: {
      host: string;
      kind: string;
      key: string;
    };
    holder: string;
    mode: "exclusive" | "shared";
    expires: number;
  };
  evidence?: Array<string>;
}

/** lease.released@2 */
export interface LeaseReleasedV2 {
  v: 2;
  id: string;
  kind: "lease.released";
  subject?: string;
  writer: string;
  actor: string;
  scope: string;
  ts: number;
  seq?: bigint;
  log_pos?: number;
  data: {
    resource: {
      host: string;
      kind: string;
      key: string;
    };
    holder: string;
    mode: "exclusive" | "shared";
    expires: number;
    proof: Array<string>;
  };
  evidence?: Array<string>;
}

/** lease.stale@1 */
export interface LeaseStale {
  v: 1;
  id: string;
  kind: "lease.stale";
  subject?: string;
  writer: string;
  actor: string;
  scope: string;
  ts: number;
  seq?: bigint;
  log_pos?: number;
  data: {
    resource: {
      host: string;
      kind: string;
      key: string;
    };
    holder: string;
    mode: "exclusive" | "shared";
    expires: number;
  };
  evidence?: Array<string>;
}

/** machine.slept@1 */
export interface MachineSlept {
  v: 1;
  id: string;
  kind: "machine.slept";
  subject?: string;
  writer: "core";
  actor: string;
  scope: string;
  ts: number;
  seq?: bigint;
  log_pos?: number;
  data: {
    from: number;
    to: number;
    slept_ms: number;
  };
  evidence?: Array<string>;
}

/** mcp.handshake@1 */
export interface McpHandshake {
  protocolVersion: "2025-06-18" | "2025-11-25";
}

/** mcp.meta@1 */
export interface McpMeta {
  protocolVersion: "2026-07-28";
}

/** mcp.remote_called@1 */
export interface McpRemoteCalled {
  v: 1;
  id: string;
  kind: "mcp.remote_called";
  writer: "core";
  actor: string;
  scope: string;
  ts: number;
  seq?: bigint;
  log_pos?: number;
  data: {
    token_id: string;
    scope: "read_only" | "propose" | "work_run";
    method: string;
    tool: string | null;
    outcome: "accepted" | "refused";
    code: string | null;
  };
  evidence?: Array<string>;
}

/** mcp.tools_listed@1 */
export interface McpToolsListed {
  v: 1;
  id: string;
  kind: "mcp.tools_listed";
  subject?: string;
  writer: "core";
  actor: string;
  scope: string;
  ts: number;
  seq?: bigint;
  log_pos?: number;
  data: {
    server: string;
    scope: "user" | "local" | "project";
    version: string | null;
    tools: Array<{
      name: string;
      digest: string;
      hints: unknown;
    }>;
    held?: {
      ask: string;
      tools: Array<string>;
    };
  };
  evidence?: Array<string>;
}

/** mcp.tools_listed@2 */
export interface McpToolsListedV2 {
  v: 2;
  id: string;
  kind: "mcp.tools_listed";
  subject?: string;
  writer: "core";
  actor: string;
  scope: string;
  ts: number;
  seq?: bigint;
  log_pos?: number;
  data: {
    server: string;
    scope: "user" | "local" | "project";
    version: string | null;
    tools: Array<{
      name: string;
      digest: string;
      hints: unknown;
    }>;
    held?: {
      ask: string;
      tools: Array<string>;
    };
    limit?: {
      client: string | null;
      client_version: string | null;
      from: string;
      result: {
        chars?: number;
        tokens?: number;
        bytes?: number;
      };
      error: {
        chars?: number;
        tokens?: number;
        bytes?: number;
      };
      cap: {
        chars?: number;
        tokens?: number;
        bytes?: number;
      };
      error_cap: {
        chars?: number;
        tokens?: number;
        bytes?: number;
      };
    };
  };
  evidence?: Array<string>;
}

/** mcp.tools_listed@3 */
export interface McpToolsListedV3 {
  v: 3;
  id: string;
  kind: "mcp.tools_listed";
  subject?: string;
  writer: "core";
  actor: string;
  scope: string;
  ts: number;
  seq?: bigint;
  log_pos?: number;
  data: {
    server: string;
    scope: "user" | "local" | "project";
    version: string | null;
    tools: Array<{
      name: string;
      digest: string;
      hints: unknown;
    }>;
    held?: {
      ask: string;
      tools: Array<string>;
    };
    limit?: {
      client: string | null;
      client_version: string | null;
      from: string;
      result: {
        chars?: number;
        tokens?: number;
        bytes?: number;
      };
      error: {
        chars?: number;
        tokens?: number;
        bytes?: number;
      };
      cap: {
        chars?: number;
        tokens?: number;
        bytes?: number;
      };
      error_cap: {
        chars?: number;
        tokens?: number;
        bytes?: number;
      };
    };
    handshake: boolean;
  };
  evidence?: Array<string>;
}

/** mcp.tools_listed@4 */
export interface McpToolsListedV4 {
  v: 4;
  id: string;
  kind: "mcp.tools_listed";
  subject?: string;
  writer: "core";
  actor: string;
  scope: string;
  ts: number;
  seq?: bigint;
  log_pos?: number;
  data: {
    server: string;
    scope: "user" | "local" | "project" | "codex" | "pi";
    version: string | null;
    tools: Array<{
      name: string;
      digest: string;
      hints: unknown;
      tool: string;
    }>;
    instructions: string | null;
    unread?: string;
    held?: {
      ask: string;
      tools: Array<string>;
    };
    limit?: {
      client: string | null;
      client_version: string | null;
      from: string;
      result: {
        chars?: number;
        tokens?: number;
        bytes?: number;
      };
      error: {
        chars?: number;
        tokens?: number;
        bytes?: number;
      };
      cap: {
        chars?: number;
        tokens?: number;
        bytes?: number;
      };
      error_cap: {
        chars?: number;
        tokens?: number;
        bytes?: number;
      };
    };
    handshake?: boolean;
  };
  evidence?: Array<string>;
}

/** mcp.tools_listed@5 */
export interface McpToolsListedV5 {
  v: 5;
  id: string;
  kind: "mcp.tools_listed";
  subject?: string;
  writer: "core";
  actor: string;
  scope: string;
  ts: number;
  seq?: bigint;
  log_pos?: number;
  data: {
    server: string;
    scope: "user" | "local" | "project" | "codex" | "pi" | "plugin";
    version: string | null;
    tools: Array<{
      name: string;
      digest: string;
      hints: unknown;
      tool: string;
    }>;
    instructions: string | null;
    unread?: string;
    held?: {
      ask: string;
      tools: Array<string>;
    };
    limit?: {
      client: string | null;
      client_version: string | null;
      from: string;
      result: {
        chars?: number;
        tokens?: number;
        bytes?: number;
      };
      error: {
        chars?: number;
        tokens?: number;
        bytes?: number;
      };
      cap: {
        chars?: number;
        tokens?: number;
        bytes?: number;
      };
      error_cap: {
        chars?: number;
        tokens?: number;
        bytes?: number;
      };
    };
    handshake?: boolean;
  };
  evidence?: Array<string>;
}

/** merge.dry_run@1 */
export interface MergeDryRun {
  v: 1;
  id: string;
  kind: "merge.dry_run";
  subject?: string;
  writer: "core";
  actor: string;
  scope: string;
  ts: number;
  seq?: bigint;
  log_pos?: number;
  data: {
    a: string;
    b: string;
    conflicts: Array<string>;
  };
  evidence?: Array<string>;
}

/** model.call@1 */
export interface ModelCall {
  v: 1;
  id: string;
  kind: "model.call";
  subject: string;
  writer: "core";
  actor: string;
  scope: string;
  ts: number;
  seq?: bigint;
  log_pos?: number;
  data: {
    outcome: "retry" | "reply";
    attempt?: number;
    max?: number;
    cause?: "overloaded" | "rate_limited" | "server_error" | "connection" | "unknown";
    at: number;
    record: string;
  };
  evidence?: Array<string>;
}

/** move.refused@1 */
export interface MoveRefused {
  v: 1;
  id: string;
  kind: "move.refused";
  writer: "core";
  actor: string;
  scope: string;
  ts: number;
  seq?: bigint;
  log_pos?: number;
  data: {
    object: string;
    table: string;
    state: string;
    event: string;
    event_id: string;
    guard?: string;
  };
  evidence?: Array<string>;
}

/** note.closed@1 */
export interface NoteClosed {
  v: 1;
  id: string;
  kind: "note.closed";
  subject?: string;
  writer: "core" | "app";
  actor: string;
  scope: string;
  ts: number;
  seq?: bigint;
  log_pos?: number;
  data: {
    note: string;
    by: "you" | "check";
    rev: number;
    run: string | null;
  };
  evidence?: Array<string>;
}

/** note.opened@1 */
export interface NoteOpened {
  v: 1;
  id: string;
  kind: "note.opened";
  subject?: string;
  writer: "app";
  actor: string;
  scope: string;
  ts: number;
  seq?: bigint;
  log_pos?: number;
  data: {
    note: string;
    doc: string;
    item: string;
    rev: number;
    t?: string;
    region: {
      x: number;
      y: number;
      w: number;
      h: number;
    };
    text: string;
  };
  evidence?: Array<string>;
}

/** notice.delivered@1 */
export interface NoticeDelivered {
  v: 1;
  id: string;
  kind: "notice.delivered";
  subject: string;
  writer: "core";
  actor: string;
  scope: string;
  ts: number;
  seq?: bigint;
  log_pos?: number;
  data: {
    notice: string;
    type: "interface" | "dependency" | "behavior" | "test" | "configuration";
    source: string | null;
    target: string;
    files: Array<string>;
    pr: number | null;
    key: string;
    version: string;
    via: "SessionStart" | "UserPromptSubmit" | "PreToolUse" | "PostToolUse" | "waiter";
    text: string;
  };
  evidence?: Array<string>;
}

/** notice.delivered@2 */
export interface NoticeDeliveredV2 {
  v: 2;
  id: string;
  kind: "notice.delivered";
  subject: string;
  writer: "core";
  actor: string;
  scope: string;
  ts: number;
  seq?: bigint;
  log_pos?: number;
  data: {
    notice: string;
    type: "interface" | "dependency" | "behavior" | "test" | "configuration" | "repeat";
    source: string | null;
    target: string;
    files: Array<string>;
    pr: number | null;
    key: string;
    version: string;
    via: "SessionStart" | "UserPromptSubmit" | "PreToolUse" | "PostToolUse" | "waiter" | "PostToolUseFailure";
    text: string;
  };
  evidence?: Array<string>;
}

/** notice.sent@1 */
export interface NoticeSent {
  v: 1;
  id: string;
  kind: "notice.sent";
  subject?: string;
  writer: string;
  actor: string;
  scope: string;
  ts: number;
  seq?: bigint;
  log_pos?: number;
  data: {
    notice: string;
    cites: Array<string>;
  };
  evidence?: Array<string>;
}

/** notice.subscribed@1 */
export interface NoticeSubscribed {
  v: 1;
  id: string;
  kind: "notice.subscribed";
  subject?: string;
  writer: string;
  actor: string;
  scope: string;
  ts: number;
  seq?: bigint;
  log_pos?: number;
  data: {
    notice_kind: string;
    key: string;
    by: string;
  };
  evidence?: Array<string>;
}

/** open_item.closed@1 */
export interface OpenItemClosed {
  v: 1;
  id: string;
  kind: "open_item.closed";
  subject?: string;
  writer: string;
  actor: string;
  scope: string;
  ts: number;
  seq?: bigint;
  log_pos?: number;
  data: {
    task_ref: string;
    text: string;
  };
  evidence?: Array<string>;
}

/** open_item.closed@2 */
export interface OpenItemClosedV2 {
  v: 2;
  id: string;
  kind: "open_item.closed";
  subject?: string;
  writer: string;
  actor: string;
  scope: string;
  ts: number;
  seq?: bigint;
  log_pos?: number;
  data: {
    task_ref: string;
    text: string;
    item: string;
    by: string;
  };
  evidence?: Array<string>;
}

/** open_item.opened@1 */
export interface OpenItemOpened {
  v: 1;
  id: string;
  kind: "open_item.opened";
  subject?: string;
  writer: string;
  actor: string;
  scope: string;
  ts: number;
  seq?: bigint;
  log_pos?: number;
  data: {
    task_ref: string;
    text: string;
  };
  evidence?: Array<string>;
}

/** open_item.opened@2 */
export interface OpenItemOpenedV2 {
  v: 2;
  id: string;
  kind: "open_item.opened";
  subject?: string;
  writer: string;
  actor: string;
  scope: string;
  ts: number;
  seq?: bigint;
  log_pos?: number;
  data: {
    task_ref: string;
    text: string;
    item: string;
    from: "agent" | "section" | "bug" | "issue" | "limit" | "placeholder" | "task" | "review_thread";
    resolved_by?: string;
  };
  evidence?: Array<string>;
}

/** open_item.opened@3 */
export interface OpenItemOpenedV3 {
  v: 3;
  id: string;
  kind: "open_item.opened";
  subject?: string;
  writer: string;
  actor: string;
  scope: string;
  ts: number;
  seq?: bigint;
  log_pos?: number;
  data: {
    task_ref: string;
    text: string;
    item: string;
    from: "agent" | "section" | "bug" | "issue" | "limit" | "placeholder" | "task" | "review_thread" | "verdict";
    resolved_by?: string;
  };
  evidence?: Array<string>;
}

/** open_item.opened@4 */
export interface OpenItemOpenedV4 {
  v: 4;
  id: string;
  kind: "open_item.opened";
  subject?: string;
  writer: string;
  actor: string;
  scope: string;
  ts: number;
  seq?: bigint;
  log_pos?: number;
  data: {
    task_ref: string;
    text: string;
    item: string;
    from: "agent" | "section" | "bug" | "issue" | "limit" | "placeholder" | "task" | "review_thread" | "verdict";
    resolved_by?: string;
    replaces?: string;
  };
  evidence?: Array<string>;
}

/** pack.refused@1 */
export interface PackRefused {
  v: 1;
  id: string;
  kind: "pack.refused";
  writer: "core";
  actor: string;
  scope: string;
  ts: number;
  seq?: bigint;
  log_pos?: number;
  data: {
    folder: string;
    digest: string;
    why: string;
  };
  evidence?: Array<string>;
}

/** package.envelope@1 */
export interface PackageEnvelope {
  id: string;
  version: string;
  digest: string;
  publisher_key?: string;
}

/** package.signature@1 */
export interface PackageSignature {
  signature: string;
}

/** permission.answer@1 */
export interface PermissionAnswer {
  decision: "allow" | "deny" | "cancel";
  for: "call" | "session";
  input?: unknown;
}

/** permission.request@1 */
export interface PermissionRequest {
  v: 1;
  id: string;
  kind: "permission.request";
  subject: string;
  writer: string;
  actor: string;
  scope: string;
  ts: number;
  seq?: bigint;
  log_pos?: number;
  data: {
    kind: "tool" | "plan" | "question" | "mode";
    tool?: string;
    command?: string | null;
    paths?: Array<string>;
  };
  evidence?: Array<string>;
}

/** plan.proposed@1 */
export interface PlanProposed {
  v: 1;
  id: string;
  kind: "plan.proposed";
  subject?: string;
  writer: string;
  actor: string;
  scope: string;
  ts: number;
  seq?: bigint;
  log_pos?: number;
  data: {
    ask: string;
    steps: Array<{
      does: string;
      changes: Array<string>;
      undo: string;
      public: boolean;
      cost: number;
    }>;
    diff: string;
    hash: string;
  };
  evidence?: Array<string>;
}

/** plan.proposed@2 */
export interface PlanProposedV2 {
  v: 2;
  id: string;
  kind: "plan.proposed";
  subject?: string;
  writer: string;
  actor: string;
  scope: string;
  ts: number;
  seq?: bigint;
  log_pos?: number;
  data: {
    ask: string;
    steps: Array<{
      does: string;
      changes: Array<string>;
      undo: string;
      public: boolean;
      cost: number;
      targets?: Array<{
        kind: "address" | "host" | "remote" | "repo" | "channel" | "payee";
        ref: string;
      }>;
    }>;
    diff: string;
    hash: string;
    targets: Array<{
      step: number;
      kind: "address" | "host" | "remote" | "repo" | "channel" | "payee";
      ref: string;
      origin: "you" | "decision" | "repo" | "read" | "unknown";
      first: string | null;
      warning: string | null;
      rule: string | null;
    }>;
  };
  evidence?: Array<string>;
}

/** pr.merged@1 */
export interface PrMerged {
  v: 1;
  id: string;
  kind: "pr.merged";
  subject?: string;
  writer: string;
  actor: string;
  scope: string;
  ts: number;
  seq?: bigint;
  log_pos?: number;
  data: {
    pr: number;
    merge_sha: string;
  };
  evidence?: Array<string>;
}

/** process.ended@1 */
export interface ProcessEnded {
  v: 1;
  id: string;
  kind: "process.ended";
  subject?: string;
  writer: "core";
  actor: string;
  scope: string;
  ts: number;
  seq?: bigint;
  log_pos?: number;
  data: {
    run: string;
    pid: number;
  };
  evidence?: Array<string>;
}

/** process.ended@2 */
export interface ProcessEndedV2 {
  v: 2;
  id: string;
  kind: "process.ended";
  subject?: string;
  writer: "core";
  actor: string;
  scope: string;
  ts: number;
  seq?: bigint;
  log_pos?: number;
  data: {
    run: string;
    pid: number;
    used?: {
      memory_peak_mb: number | null;
      cpu_s: number | null;
    };
  };
  evidence?: Array<string>;
}

/** process.starting@1 */
export interface ProcessStarting {
  v: 1;
  id: string;
  kind: "process.starting";
  subject?: string;
  writer: "core";
  actor: string;
  scope: string;
  ts: number;
  seq?: bigint;
  log_pos?: number;
  data: {
    run: string;
    cwd: string;
  };
  evidence?: Array<string>;
}

/** process.tracked@1 */
export interface ProcessTracked {
  v: 1;
  id: string;
  kind: "process.tracked";
  subject?: string;
  writer: "core";
  actor: string;
  scope: string;
  ts: number;
  seq?: bigint;
  log_pos?: number;
  data: {
    run: string;
    pid: number;
    start: string;
    pgid: number;
    cwd: string;
    token: string | null;
  };
  evidence?: Array<string>;
}

/** product.built@1 */
export interface ProductBuilt {
  v: 1;
  id: string;
  kind: "product.built";
  subject?: string;
  writer: "core";
  actor: string;
  scope: string;
  ts: number;
  seq?: bigint;
  log_pos?: number;
  data: {
    product: string;
    path: string;
    key: string;
    commit: string;
    bytes: number;
    store_bytes: number;
  };
  evidence?: Array<string>;
}

/** promise.blocked@1 */
export interface PromiseBlocked {
  v: 1;
  id: string;
  kind: "promise.blocked";
  subject?: string;
  writer: "core";
  actor: string;
  scope: string;
  ts: number;
  seq?: bigint;
  log_pos?: number;
  data: {
    promise: string;
    status: "BLOCKED";
    quote: string;
    cause: "set_again" | "past_end";
    owner: "service" | "you";
    ask: string | null;
  };
  evidence?: Array<string>;
}

/** promise.due@1 */
export interface PromiseDue {
  v: 1;
  id: string;
  kind: "promise.due";
  subject?: string;
  writer: "core";
  actor: string;
  scope: string;
  ts: number;
  seq?: bigint;
  log_pos?: number;
  data: {
    promise: string;
    due: number;
    route: "wake" | "next_hook";
  };
  evidence?: Array<string>;
}

/** promise.set@1 */
export interface PromiseSet {
  v: 1;
  id: string;
  kind: "promise.set";
  subject?: string;
  writer: "core";
  actor: string;
  scope: string;
  ts: number;
  seq?: bigint;
  log_pos?: number;
  data: {
    promise: string;
    quote: string;
    due: number;
    times_set: number;
    end: number;
  };
  evidence?: Array<string>;
}

/** promise.woken@1 */
export interface PromiseWoken {
  v: 1;
  id: string;
  kind: "promise.woken";
  subject?: string;
  writer: "core";
  actor: string;
  scope: string;
  ts: number;
  seq?: bigint;
  log_pos?: number;
  data: {
    promise: string;
    via: "waiter" | "next_prompt" | "stop_hold";
  };
  evidence?: Array<string>;
}

/** push.record@1 */
export interface PushRecord {
  commit: string;
  pusher: string | null;
}

/** pushes.read@1 */
export interface PushesRead {
  v: 1;
  id: string;
  kind: "pushes.read";
  subject?: string;
  writer: "core";
  actor: string;
  scope: string;
  ts: number;
  seq?: bigint;
  log_pos?: number;
  data: {
    repo: string;
    ref: string;
    as_of: number;
    pushes: Array<{
      id: number;
      at: number;
      pusher: string | null;
      commits: Array<{
        commit: string;
        tree: string;
        reverts?: string;
      }> | null;
    }>;
    snapshots: Array<{
      commit: string;
      tree: string;
    }>;
  };
  evidence?: Array<string>;
}

/** question.proceeded@1 */
export interface QuestionProceeded {
  v: 1;
  id: string;
  kind: "question.proceeded";
  subject?: string;
  writer: "core";
  actor: string;
  scope: string;
  ts: number;
  seq?: bigint;
  log_pos?: number;
  data: {
    question: string;
    rule: string;
  };
  evidence?: Array<string>;
}

/** quote.checked@1 */
export interface QuoteChecked {
  v: 1;
  id: string;
  kind: "quote.checked";
  writer: "core";
  actor: string;
  scope: string;
  ts: number;
  seq?: bigint;
  log_pos?: number;
  data: {
    change: string;
    handle: string;
    result: "asked" | "found" | "missing";
    machine: string;
  };
  evidence?: Array<string>;
}

/** race.started@1 */
export interface RaceStarted {
  v: 1;
  id: string;
  kind: "race.started";
  writer: "core";
  actor: string;
  scope: string;
  ts: number;
  seq?: bigint;
  log_pos?: number;
  data: {
    issue: number;
  };
  evidence?: Array<string>;
}

/** reading.answer@1 */
export interface ReadingAnswer {
  findings: Array<{
    text: string;
    cites: Array<{
      at: string;
      quote: string;
    }>;
  }>;
}

/** reading.batch@1 */
export interface ReadingBatch {
  v: 1;
  id: string;
  kind: "reading.batch";
  subject?: string;
  writer: "core";
  actor: string;
  scope: string;
  ts: number;
  seq?: bigint;
  log_pos?: number;
  data: {
    source: string;
    as_of: number;
    file: string;
  };
  evidence?: Array<string>;
}

/** reading.dropped@1 */
export interface ReadingDropped {
  v: 1;
  id: string;
  kind: "reading.dropped";
  subject?: string;
  writer: string;
  actor: string;
  scope: string;
  ts: number;
  seq?: bigint;
  log_pos?: number;
  data: {
    reading: string;
    at: string;
    quote: string;
    reason: string;
  };
  evidence?: Array<string>;
}

/** reading.finished@1 */
export interface ReadingFinished {
  v: 1;
  id: string;
  kind: "reading.finished";
  subject?: string;
  writer: string;
  actor: string;
  scope: string;
  ts: number;
  seq?: bigint;
  log_pos?: number;
  data: {
    reading: string;
    kind: "install" | "replay" | "premise" | "summary";
    runs: Array<string>;
    state: string;
    findings: number;
    dropped: number;
    undelivered: number;
    plan: {
      five_hour_pct: number;
    } | null;
    models: {
      final: string;
      subreads: Array<string>;
    };
    written: number;
    invalid?: string;
  };
  evidence?: Array<string>;
}

/** reading.recorded@1 */
export interface ReadingRecorded {
  v: 1;
  id: string;
  kind: "reading.recorded";
  subject?: string;
  writer: "core";
  actor: string;
  scope: string;
  ts: number;
  seq?: bigint;
  log_pos?: number;
  data: {
    reading: string;
    value: number;
    unit: string;
    as_of: number;
    source: string;
    n: number;
    outside: boolean;
  };
  evidence?: Array<string>;
}

/** reading.rollup@1 */
export interface ReadingRollup {
  v: 1;
  id: string;
  kind: "reading.rollup";
  subject?: string;
  writer: "core";
  actor: string;
  scope: string;
  ts: number;
  seq?: bigint;
  log_pos?: number;
  data: {
    source: string;
    span: "minute" | "hour";
    start: number;
    file: string;
  };
  evidence?: Array<string>;
}

/** reading.slice@1 */
export interface ReadingSlice {
  handle: string;
  covers: string;
  text: string;
  next?: string;
  messages?: Array<{
    at: string;
    role: string;
    outside: boolean;
    tool?: string;
    start: number;
    end: number;
  }>;
}

/** reading.slice@2 */
export interface ReadingSliceV2 {
  handle: string;
  covers: string;
  text: string;
  next?: string;
  messages?: Array<{
    at: string;
    role: string;
    outside: boolean;
    tool?: string;
    start: number;
    end: number;
  }>;
  links?: Array<{
    handle: string;
    kind: string;
    line: string;
  }>;
  links_left_out?: number;
  links_next?: string;
}

/** ref.unguarded@1 */
export interface RefUnguarded {
  v: 1;
  id: string;
  kind: "ref.unguarded";
  subject?: string;
  writer: "core";
  actor: string;
  scope: string;
  ts: number;
  seq?: bigint;
  log_pos?: number;
  data: {
    ref: string;
    commit: string;
    pusher: string | null;
    call: string | null;
    command: string | null;
  };
  evidence?: Array<string>;
}

/** request.cost@1 */
export interface RequestCost {
  v: 1;
  id: string;
  kind: "request.cost";
  writer: string;
  actor: string;
  scope: string;
  ts: number;
  seq?: bigint;
  log_pos?: number;
  data: {
    model: string;
    request_id: string | null;
    cost: {
      basis: "reported";
      usd: number;
    };
    tokens: {
      input: number;
      cached: number;
      output: number;
      exact: boolean;
    };
    reading: string;
  };
  evidence?: Array<string>;
}

/** resource.created@1 */
export interface ResourceCreated {
  v: 1;
  id: string;
  kind: "resource.created";
  subject?: string;
  writer: "core";
  actor: string;
  scope: string;
  ts: number;
  seq?: bigint;
  log_pos?: number;
  data: {
    resource: string;
    kind: string;
    key?: string;
    cost_usd: number;
    check: string;
    cwd: string;
  };
  evidence?: Array<string>;
}

/** review.pass@1 */
export interface ReviewPass {
  v: 1;
  id: string;
  kind: "review.pass";
  subject?: string;
  writer: "core";
  actor: string;
  scope: string;
  ts: number;
  seq?: bigint;
  log_pos?: number;
  data: {
    claim: string;
    commit: string;
    pass: string;
    model: string;
    sent: Array<{
      rule: string;
      sites: Array<{
        file: string;
        line: number;
        quote: string;
      }>;
    }>;
    follow_ups: Array<{
      file: string;
      line: number;
      quote: string;
    }>;
    replays: Array<{
      pr: number;
      head: string;
      key: string;
      found: number;
      of: number;
      carried?: true;
    }>;
  };
  evidence?: Array<string>;
}

/** review.read@1 */
export interface ReviewRead {
  v: 1;
  id: string;
  kind: "review.read";
  subject?: string;
  writer: "core";
  actor: string;
  scope: string;
  ts: number;
  seq?: bigint;
  log_pos?: number;
  data: {
    pr: string;
    claim: string;
    commit: string;
    sent: Array<{
      rule: string;
      sites: Array<{
        file: string;
        line: number;
        quote: string;
      }>;
    }>;
    open: Array<{
      rule: string;
      sites: Array<{
        file: string;
        line: number;
        quote: string;
      }>;
    }>;
  };
  evidence?: Array<string>;
}

/** review.settled@1 */
export interface ReviewSettled {
  v: 1;
  id: string;
  kind: "review.settled";
  subject?: string;
  writer: "core";
  actor: string;
  scope: string;
  ts: number;
  seq?: bigint;
  log_pos?: number;
  data: {
    pr: string;
    claim: string;
    commit: string;
    outcomes: Array<{
      rule: string;
      sites: Array<{
        file: string;
        line: number;
        quote: string;
      }>;
      ended: "fixed" | "left";
      commit: string;
    }>;
  };
  evidence?: Array<string>;
}

/** row.set@1 */
export interface RowSet {
  v: 1;
  id: string;
  kind: "row.set";
  writer: "core";
  actor: string;
  scope: string;
  ts: number;
  seq?: bigint;
  log_pos?: number;
  data: {
    id: string;
    listed: boolean;
    order?: string;
    address?: string;
    title?: string;
    project?: string | null;
    session?: string;
    agent?: string | null;
    entry?: "idle" | "running" | "pass" | "fail" | "blocked" | "invalid" | "inconclusive" | "needs_you" | "stale";
    word?: "queued" | "working" | "says done" | "PASS" | "sent back" | "BLOCKED" | "INVALID" | "INCONCLUSIVE" | "needs you" | "stale" | "quiet" | "stuck" | "flagged" | "finished";
    why?: string;
    waits_on?: string | null;
    since?: number | null;
    actions?: Array<{
      answer: string;
      label: string;
    }>;
    unread?: boolean;
    default?: string;
    default_at?: number;
  };
  evidence?: Array<string>;
}

/** row.set@2 */
export interface RowSetV2 {
  v: 2;
  id: string;
  kind: "row.set";
  writer: "core";
  actor: string;
  scope: string;
  ts: number;
  seq?: bigint;
  log_pos?: number;
  data: {
    id: string;
    listed: boolean;
    order?: string;
    address?: string;
    title?: string;
    project?: string | null;
    session?: string;
    agent?: string | null;
    entry?: "idle" | "running" | "pass" | "fail" | "blocked" | "invalid" | "inconclusive" | "needs_you" | "stale";
    word?: "queued" | "working" | "says done" | "PASS" | "sent back" | "BLOCKED" | "INVALID" | "INCONCLUSIVE" | "needs you" | "stale" | "quiet" | "stuck" | "flagged" | "finished" | "running";
    why?: string;
    waits_on?: string | null;
    since?: number | null;
    actions?: Array<{
      answer: string;
      label: string;
    }>;
    unread?: boolean;
    default?: string;
    default_at?: number;
    progress?: string;
  };
  evidence?: Array<string>;
}

/** row.set@3 */
export interface RowSetV3 {
  v: 3;
  id: string;
  kind: "row.set";
  writer: "core";
  actor: string;
  scope: string;
  ts: number;
  seq?: bigint;
  log_pos?: number;
  data: {
    id: string;
    listed: boolean;
    order?: string;
    address?: string;
    title?: string;
    project?: string | null;
    session?: string;
    agent?: string | null;
    entry?: "idle" | "running" | "pass" | "fail" | "blocked" | "invalid" | "inconclusive" | "needs_you" | "stale";
    word?: "queued" | "working" | "says done" | "PASS" | "sent back" | "BLOCKED" | "INVALID" | "INCONCLUSIVE" | "needs you" | "stale" | "quiet" | "stuck" | "flagged" | "finished" | "running";
    why?: string;
    waits_on?: string | null;
    since?: number | null;
    actions?: Array<{
      answer: string;
      label: string;
    }>;
    unread?: boolean;
    default?: string;
    default_at?: number;
    progress?: string;
    doing?: {
      words: string;
      at: number;
      ago: boolean;
    };
  };
  evidence?: Array<string>;
}

/** row.set@4 */
export interface RowSetV4 {
  v: 4;
  id: string;
  kind: "row.set";
  writer: "core";
  actor: string;
  scope: string;
  ts: number;
  seq?: bigint;
  log_pos?: number;
  data: {
    id: string;
    listed: boolean;
    order?: string;
    address?: string;
    title?: string;
    project?: string | null;
    session?: string;
    agent?: string | null;
    entry?: "idle" | "running" | "pass" | "fail" | "blocked" | "invalid" | "inconclusive" | "needs_you" | "stale";
    word?: "queued" | "working" | "says done" | "PASS" | "sent back" | "BLOCKED" | "INVALID" | "INCONCLUSIVE" | "needs you" | "stale" | "quiet" | "stuck" | "flagged" | "finished" | "running";
    why?: string;
    waits_on?: string | null;
    since?: number | null;
    actions?: Array<{
      answer: string;
      label: string;
    }>;
    unread?: boolean;
    default?: string;
    default_at?: number;
    progress?: string;
    doing?: {
      words: string;
      at: number;
      ago: boolean;
    };
    flag?: {
      code: "interrupted" | "retrying" | "repeating" | "watch-only" | "unpushed";
      text: string;
      since: number | null;
      fix?: string;
      doing?: string;
      until?: number;
      cause?: string;
      count?: number;
      command?: string;
    };
  };
  evidence?: Array<string>;
}

/** row.set@5 */
export interface RowSetV5 {
  v: 5;
  id: string;
  kind: "row.set";
  writer: "core";
  actor: string;
  scope: string;
  ts: number;
  seq?: bigint;
  log_pos?: number;
  data: {
    id: string;
    listed: boolean;
    order?: string;
    address?: string;
    title?: string;
    project?: string | null;
    session?: string;
    agent?: string | null;
    entry?: "idle" | "running" | "pass" | "fail" | "blocked" | "invalid" | "inconclusive" | "needs_you" | "stale";
    word?: "queued" | "working" | "says done" | "PASS" | "sent back" | "BLOCKED" | "INVALID" | "INCONCLUSIVE" | "needs you" | "stale" | "quiet" | "stuck" | "flagged" | "finished" | "running";
    why?: string;
    waits_on?: string | null;
    since?: number | null;
    actions?: Array<{
      answer: string;
      label: string;
    }>;
    unread?: boolean;
    default?: string;
    default_at?: number;
    progress?: string;
    doing?: {
      words: string;
      at: number;
      ago: boolean;
    };
    flag?: {
      code: "interrupted" | "retrying" | "repeating" | "watch-only" | "unpushed";
      text: string;
      since: number | null;
      fix?: string;
      doing?: string;
      until?: number;
      cause?: string;
      count?: number;
      command?: string;
    };
    host?: string;
  };
  evidence?: Array<string>;
}

/** run.cleaned@1 */
export interface RunCleaned {
  v: 1;
  id: string;
  kind: "run.cleaned";
  subject?: string;
  writer: "core";
  actor: string;
  scope: string;
  ts: number;
  seq?: bigint;
  log_pos?: number;
  data: {
    run: string;
    outcome: "clean" | "unfinished";
    left: Array<string>;
    stopped: Array<number>;
  };
  evidence?: Array<string>;
}

/** run.finished@1 */
export interface RunFinished {
  v: 1;
  id: string;
  kind: "run.finished";
  subject?: string;
  writer: string;
  actor: string;
  scope: string;
  ts: number;
  seq?: bigint;
  log_pos?: number;
  data: {
    run: string;
    outcome: "passed" | "failed" | "ran_nothing" | "missing" | "overran" | "stopped" | "uncounted";
    tests_run: number;
    passed: number;
    runs: number;
    evidence: Array<string>;
    check: string;
    assertion: string | null;
    expected: string | null;
    actual: string | null;
    step: string | null;
    points_to: string | null;
    findings: Array<string>;
    environment: string;
  };
  evidence?: Array<string>;
}

/** run.finished@2 */
export interface RunFinishedV2 {
  v: 2;
  id: string;
  kind: "run.finished";
  subject?: string;
  writer: string;
  actor: string;
  scope: string;
  ts: number;
  seq?: bigint;
  log_pos?: number;
  data: {
    run: string;
    outcome: "passed" | "failed" | "ran_nothing" | "missing" | "overran" | "stopped" | "uncounted";
    tests_run: number;
    passed: number;
    runs: number;
    evidence: Array<string>;
    check: string;
    assertion: string | null;
    expected: string | null;
    actual: string | null;
    step: string | null;
    points_to: string | null;
    findings: Array<string>;
    environment: string;
    key?: {
      id: string;
      stem: string;
      paths: Array<string>;
      claim: string;
      session: string;
      base: boolean;
      withheld: boolean;
      plain: boolean;
    };
  };
  evidence?: Array<string>;
}

/** run.finished@3 */
export interface RunFinishedV3 {
  v: 3;
  id: string;
  kind: "run.finished";
  subject?: string;
  writer: string;
  actor: string;
  scope: string;
  ts: number;
  seq?: bigint;
  log_pos?: number;
  data: {
    run: string;
    outcome: "passed" | "failed" | "ran_nothing" | "missing" | "overran" | "stopped" | "uncounted";
    tests_run: number;
    passed: number;
    runs: number;
    evidence: Array<string>;
    check: string;
    assertion: string | null;
    expected: string | null;
    actual: string | null;
    step: string | null;
    points_to: string | null;
    findings: Array<string>;
    environment: string;
    key?: {
      id: string;
      stem: string;
      paths: Array<string>;
      claim: string;
      session: string;
      base: boolean;
      withheld: boolean;
      plain: boolean;
    };
    exit?: number | null;
  };
  evidence?: Array<string>;
}

/** run.finished@4 */
export interface RunFinishedV4 {
  v: 4;
  id: string;
  kind: "run.finished";
  subject?: string;
  writer: string;
  actor: string;
  scope: string;
  ts: number;
  seq?: bigint;
  log_pos?: number;
  data: {
    run: string;
    outcome: "passed" | "failed" | "ran_nothing" | "missing" | "overran" | "stopped" | "uncounted";
    tests_run: number;
    passed: number;
    runs: number;
    evidence: Array<string>;
    check: string;
    assertion: string | null;
    expected: string | null;
    actual: string | null;
    step: string | null;
    points_to: string | null;
    findings: Array<string>;
    environment: string;
    key?: {
      id: string;
      stem: string;
      paths: Array<string>;
      claim: string;
      session: string;
      base: boolean;
      withheld: boolean;
      plain: boolean;
    };
    exit?: number | null;
    used?: {
      memory_peak_mb: number | null;
      cpu_s: number | null;
    };
  };
  evidence?: Array<string>;
}

/** run.finished@5 */
export interface RunFinishedV5 {
  v: 5;
  id: string;
  kind: "run.finished";
  subject?: string;
  writer: string;
  actor: string;
  scope: string;
  ts: number;
  seq?: bigint;
  log_pos?: number;
  data: {
    run: string;
    outcome: "passed" | "failed" | "ran_nothing" | "missing" | "overran" | "stopped" | "uncounted";
    tests_run: number;
    passed: number;
    runs: number;
    evidence: Array<string>;
    check: string;
    assertion: string | null;
    expected: string | null;
    actual: string | null;
    step: string | null;
    points_to: string | null;
    findings: Array<string>;
    environment: string;
    key?: {
      id: string;
      stem: string;
      paths: Array<string>;
      claim: string;
      session: string;
      base: boolean;
      withheld: boolean;
      plain: boolean;
    };
    exit?: number | null;
    used?: {
      memory_peak_mb: number | null;
      cpu_s: number | null;
    };
    score: number | null;
  };
  evidence?: Array<string>;
}

/** run.kept@1 */
export interface RunKept {
  v: 1;
  id: string;
  kind: "run.kept";
  subject?: string;
  writer: "core";
  actor: string;
  scope: string;
  ts: number;
  seq?: bigint;
  log_pos?: number;
  data: {
    run: string;
  };
  evidence?: Array<string>;
}

/** run.stale@1 */
export interface RunStale {
  v: 1;
  id: string;
  kind: "run.stale";
  subject?: string;
  writer: "core";
  actor: string;
  scope: string;
  ts: number;
  seq?: bigint;
  log_pos?: number;
  data: {
    session: string;
    run: string;
    check: string;
    claim: string;
    newer_claim: string;
  };
  evidence?: Array<string>;
}

/** run.started@1 */
export interface RunStarted {
  v: 1;
  id: string;
  kind: "run.started";
  subject?: string;
  writer: string;
  actor: string;
  scope: string;
  ts: number;
  seq?: bigint;
  log_pos?: number;
  data: {
    run: string;
    check: string;
    claim: string;
    commit: string;
  };
  evidence?: Array<string>;
}

/** run.started@2 */
export interface RunStartedV2 {
  v: 2;
  id: string;
  kind: "run.started";
  subject?: string;
  writer: string;
  actor: string;
  scope: string;
  ts: number;
  seq?: bigint;
  log_pos?: number;
  data: {
    run: string;
    check: string;
    claim: string;
    commit: string;
    host: string;
    needs: {
      cores: number;
      memory_mb: number;
      stack_slot: number;
      gpus: number;
      expected_ms: number | null;
    };
    lane: "fast" | "slow";
  };
  evidence?: Array<string>;
}

/** run.started@3 */
export interface RunStartedV3 {
  v: 3;
  id: string;
  kind: "run.started";
  subject?: string;
  writer: string;
  actor: string;
  scope: string;
  ts: number;
  seq?: bigint;
  log_pos?: number;
  data: {
    run: string;
    check: string;
    claim: string;
    commit: string;
    host: string;
    needs: {
      cores: number;
      memory_mb: number;
      stack_slot: number;
      gpus: number;
      expected_ms: number | null;
    };
    lane: "fast" | "slow";
    argv: Array<string>;
    cwd: string;
    env: { [key: string]: string };
    grant: {
      read?: Array<string>;
      write?: Array<string>;
      hosts?: Array<string>;
      sockets?: Array<string>;
      listen?: Array<string>;
      run_as_you?: boolean;
    };
    deadline_ms: number | null;
    environment?: boolean;
    command?: string;
    stand_ins?: Array<string>;
    withheld: Array<string>;
  };
  evidence?: Array<string>;
}

/** run.started@4 */
export interface RunStartedV4 {
  v: 4;
  id: string;
  kind: "run.started";
  subject?: string;
  writer: string;
  actor: string;
  scope: string;
  ts: number;
  seq?: bigint;
  log_pos?: number;
  data: {
    run: string;
    check: string;
    claim?: string;
    commit?: string;
    host: string;
    needs: {
      cores: number;
      memory_mb: number;
      stack_slot: number;
      gpus: number;
      expected_ms: number | null;
    };
    lane: "fast" | "slow";
    argv: Array<string>;
    cwd: string;
    env: { [key: string]: string };
    grant: {
      read?: Array<string>;
      write?: Array<string>;
      hosts?: Array<string>;
      sockets?: Array<string>;
      listen?: Array<string>;
      run_as_you?: boolean;
    };
    deadline_ms: number | null;
    environment?: boolean;
    command?: string;
    stand_ins?: Array<string>;
    withheld: Array<string>;
    ask?: string;
  };
  evidence?: Array<string>;
}

/** run.stopped_at_limit@1 */
export interface RunStoppedAtLimit {
  v: 1;
  id: string;
  kind: "run.stopped_at_limit";
  subject?: string;
  writer: "core";
  actor: string;
  scope: string;
  ts: number;
  seq?: bigint;
  log_pos?: number;
  data: {
    run: string;
    limit: "memory_mb" | "file_mb";
    max: number;
    reading?: number;
  };
  evidence?: Array<string>;
}

/** run.under_load@1 */
export interface RunUnderLoad {
  v: 1;
  id: string;
  kind: "run.under_load";
  subject: string;
  writer: "core";
  actor: string;
  scope: string;
  ts: number;
  seq?: bigint;
  log_pos?: number;
  data: {
    run: string;
    check: string;
    claim: string;
    under_load: true;
    load: number;
    cores: number;
  };
  evidence?: Array<string>;
}

/** run.under_load@2 */
export interface RunUnderLoadV2 {
  v: 2;
  id: string;
  kind: "run.under_load";
  subject: string;
  writer: "core";
  actor: string;
  scope: string;
  ts: number;
  seq?: bigint;
  log_pos?: number;
  data: {
    run: string;
    check: string;
    claim: string;
    under_load: true;
    idle: number;
    load: number;
    cores: number;
  };
  evidence?: Array<string>;
}

/** runner.answered@1 */
export interface RunnerAnswered {
  v: 1;
  id: string;
  kind: "runner.answered";
  subject?: string;
  writer: "core";
  actor: string;
  scope: string;
  ts: number;
  seq?: bigint;
  log_pos?: number;
  data: {
    reading: string;
    piece: string;
    job: string;
    value: unknown;
    cites: Array<string>;
    as_of: number;
    stale_at: number | null;
  };
  evidence?: Array<string>;
}

/** sandbox.denied@1 */
export interface SandboxDenied {
  v: 1;
  id: string;
  kind: "sandbox.denied";
  subject?: string;
  writer: "core";
  actor: string;
  scope: string;
  ts: number;
  seq?: bigint;
  log_pos?: number;
  data: {
    run: string;
    operation: string;
    target: string;
  };
  evidence?: Array<string>;
}

/** sandbox.denied@2 */
export interface SandboxDeniedV2 {
  v: 2;
  id: string;
  kind: "sandbox.denied";
  subject?: string;
  writer: "core";
  actor: string;
  scope: string;
  ts: number;
  seq?: bigint;
  log_pos?: number;
  data: {
    run: string;
    operation: string;
    target: string;
    holder?: string;
  };
  evidence?: Array<string>;
}

/** sandbox.refused@1 */
export interface SandboxRefused {
  v: 1;
  id: string;
  kind: "sandbox.refused";
  subject?: string;
  writer: "core";
  actor: string;
  scope: string;
  ts: number;
  seq?: bigint;
  log_pos?: number;
  data: {
    run: string;
    session: string;
    operation: string;
    target: string;
    call: string | null;
  };
  evidence?: Array<string>;
}

/** schedule.run@1 */
export interface ScheduleRun {
  v: 1;
  id: string;
  kind: "schedule.run";
  subject?: string;
  writer: "core";
  actor: string;
  scope: string;
  ts: number;
  seq?: bigint;
  log_pos?: number;
  data: {
    run: string;
    schedule: string;
    plugin: string;
    phase: "queued" | "dispatched" | "ended";
    due: number;
    resumed?: boolean;
    verdict?: "PASS" | "FAIL" | "BLOCKED" | "INCONCLUSIVE" | "INVALID";
    cause?: string | null;
    stopped?: boolean;
    noop?: boolean;
    changes?: Array<string>;
  };
  evidence?: Array<string>;
}

/** seed.cloned@1 */
export interface SeedCloned {
  v: 1;
  id: string;
  kind: "seed.cloned";
  subject?: string;
  writer: "core";
  actor: string;
  scope: string;
  ts: number;
  seq?: bigint;
  log_pos?: number;
  data: {
    run: string;
    stack: string;
    source: string;
    copied_at: string;
    migration: string;
    template: string;
    cloned_at: number;
  };
  evidence?: Array<string>;
}

/** send.made@1 */
export interface SendMade {
  v: 1;
  id: string;
  kind: "send.made";
  subject?: string;
  writer: "core";
  actor: string;
  scope: string;
  ts: number;
  seq?: bigint;
  log_pos?: number;
  data: {
    key: string;
    piece: string;
    phase: "asked" | "claimed" | "answered" | "refused";
    kind: string;
    to: Array<string>;
    plan: string;
    schedule: string | null;
    run: string | null;
    call: string | null;
    rule: string | null;
    ask: string | null;
    status?: number;
  };
  evidence?: Array<string>;
}

/** session.activity@1 */
export interface SessionActivity {
  v: 1;
  id: string;
  kind: "session.activity";
  subject: string;
  writer: "hook";
  actor: string;
  scope: string;
  ts: number;
  seq?: bigint;
  log_pos?: number;
  data: {
    activity: string;
  };
  evidence?: Array<string>;
}

/** session.archived@1 */
export interface SessionArchived {
  v: 1;
  id: string;
  kind: "session.archived";
  subject: string;
  writer: "core";
  actor: string;
  scope: string;
  ts: number;
  seq?: bigint;
  log_pos?: number;
  data: {
    transcript: string;
  };
  evidence?: Array<string>;
}

/** session.attention@1 */
export interface SessionAttention {
  v: 1;
  id: string;
  kind: "session.attention";
  subject: string;
  writer: string;
  actor: string;
  scope: string;
  ts: number;
  seq?: bigint;
  log_pos?: number;
  data: {
    state: "finished" | "failed" | "waiting_permission" | "unknown";
  };
  evidence?: Array<string>;
}

/** session.attention@2 */
export interface SessionAttentionV2 {
  v: 2;
  id: string;
  kind: "session.attention";
  subject: string;
  writer: string;
  actor: string;
  scope: string;
  ts: number;
  seq?: bigint;
  log_pos?: number;
  data: {
    state: "working" | "waiting" | "stuck" | "finished" | "failed" | "unknown";
  };
  evidence?: Array<string>;
}

/** session.child_started@1 */
export interface SessionChildStarted {
  v: 1;
  id: string;
  kind: "session.child_started";
  subject?: string;
  writer: string;
  actor: string;
  scope: string;
  ts: number;
  seq?: bigint;
  log_pos?: number;
  data: {
    parent: string;
    child: string;
    task_ref: string | null;
  };
  evidence?: Array<string>;
}

/** session.context_fit@1 */
export interface SessionContextFit {
  v: 1;
  id: string;
  kind: "session.context_fit";
  subject: string;
  writer: "core";
  actor: string;
  scope: string;
  ts: number;
  seq?: bigint;
  log_pos?: number;
  data: {
    event: string;
    cap: number;
    chars: number;
    inline: Array<string>;
    inline_ids: Array<string>;
    by_handle: Array<string>;
    handle: string;
  };
  evidence?: Array<string>;
}

/** session.continued@1 */
export interface SessionContinued {
  v: 1;
  id: string;
  kind: "session.continued";
  subject: string;
  writer: "core";
  actor: string;
  scope: string;
  ts: number;
  seq?: bigint;
  log_pos?: number;
  data: {
    stop: string;
    because: "transient" | "context_overflow" | "task_closed";
    task: string | null;
  };
  evidence?: Array<string>;
}

/** session.end@1 */
export interface SessionEnd {
  v: 1;
  id: string;
  kind: "session.end";
  subject?: string;
  writer: "hook";
  actor: string;
  scope: string;
  ts: number;
  seq?: bigint;
  log_pos?: number;
  data: {
    reason: string;
  };
  evidence?: Array<string>;
}

/** session.end@2 */
export interface SessionEndV2 {
  v: 2;
  id: string;
  kind: "session.end";
  subject?: string;
  writer: string;
  actor: string;
  scope: string;
  ts: number;
  seq?: bigint;
  log_pos?: number;
  data: {
    reason: string;
  };
  evidence?: Array<string>;
}

/** session.gone@1 */
export interface SessionGone {
  v: 1;
  id: string;
  kind: "session.gone";
  subject: string;
  writer: "core";
  actor: string;
  scope: string;
  ts: number;
  seq?: bigint;
  log_pos?: number;
  data: {
    pid: number;
    start: string;
  };
  evidence?: Array<string>;
}

/** session.loaded@1 */
export interface SessionLoaded {
  v: 1;
  id: string;
  kind: "session.loaded";
  subject: string;
  writer: "hook";
  actor: string;
  scope: string;
  ts: number;
  seq?: bigint;
  log_pos?: number;
  data: {
    files: Array<{
      path: string;
    }>;
  };
  evidence?: Array<string>;
}

/** session.loaded@2 */
export interface SessionLoadedV2 {
  v: 2;
  id: string;
  kind: "session.loaded";
  subject: string;
  writer: "hook";
  actor: string;
  scope: string;
  ts: number;
  seq?: bigint;
  log_pos?: number;
  data: {
    files: Array<{
      path: string;
      reason?: string;
    }>;
  };
  evidence?: Array<string>;
}

/** session.named@1 */
export interface SessionNamed {
  v: 1;
  id: string;
  kind: "session.named";
  subject: string;
  writer: "core";
  actor: string;
  scope: string;
  ts: number;
  seq?: bigint;
  log_pos?: number;
  data: {
    name: string;
    by: "you" | "agent";
  };
  evidence?: Array<string>;
}

/** session.never_started@1 */
export interface SessionNeverStarted {
  v: 1;
  id: string;
  kind: "session.never_started";
  subject?: string;
  writer: "core";
  actor: string;
  scope: string;
  ts: number;
  seq?: bigint;
  log_pos?: number;
  data: {
    run: string;
    after_ms: number;
  };
  evidence?: Array<string>;
}

/** session.note@1 */
export interface SessionNote {
  v: 1;
  id: string;
  kind: "session.note";
  writer: "app";
  actor: string;
  scope: string;
  ts: number;
  seq?: bigint;
  log_pos?: number;
  data: {
    session: string;
    text: string;
    request: string;
  };
  evidence?: Array<string>;
}

/** session.paused@1 */
export interface SessionPaused {
  v: 1;
  id: string;
  kind: "session.paused";
  subject: string;
  writer: "core";
  actor: string;
  scope: string;
  ts: number;
  seq?: bigint;
  log_pos?: number;
  data: {
  };
  evidence?: Array<string>;
}

/** session.pushed@1 */
export interface SessionPushed {
  v: 1;
  id: string;
  kind: "session.pushed";
  subject?: string;
  writer: "core";
  actor: string;
  scope: string;
  ts: number;
  seq?: bigint;
  log_pos?: number;
  data: {
    ref: string;
    commit: string;
    pusher: string;
    session: string | null;
    run: string | null;
    approval: string | null;
    approved_by: string | null;
  };
  evidence?: Array<string>;
}

/** session.reading@1 */
export interface SessionReading {
  v: 1;
  id: string;
  kind: "session.reading";
  subject?: string;
  writer: "core";
  actor: string;
  scope: string;
  ts: number;
  seq?: bigint;
  log_pos?: number;
  data: {
    reading: string;
  };
  evidence?: Array<string>;
}

/** session.reading@2 */
export interface SessionReadingV2 {
  v: 2;
  id: string;
  kind: "session.reading";
  subject?: string;
  writer: "core";
  actor: string;
  scope: string;
  ts: number;
  seq?: bigint;
  log_pos?: number;
  data: {
    reading: string;
    code: "hooks_cant_run" | "hooks_run_again" | "watch_only" | "denied_ran_anyway" | "mods_watch" | "mods_gone" | "ran_unleased" | "stop_not_held" | "monitor_waiting" | "monitor_ended" | "interrupted" | "older_set" | "newer_set" | "other";
  };
  evidence?: Array<string>;
}

/** session.reading@3 */
export interface SessionReadingV3 {
  v: 3;
  id: string;
  kind: "session.reading";
  subject?: string;
  writer: "core";
  actor: string;
  scope: string;
  ts: number;
  seq?: bigint;
  log_pos?: number;
  data: {
    reading: string;
    code: "hooks_cant_run" | "hooks_run_again" | "watch_only" | "denied_ran_anyway" | "mods_watch" | "mods_gone" | "ran_unleased" | "stop_not_held" | "monitor_waiting" | "monitor_ended" | "interrupted" | "older_set" | "newer_set" | "mode_unchecked" | "mode_unknown" | "mode_asks" | "other";
  };
  evidence?: Array<string>;
}

/** session.rules_delivered@1 */
export interface SessionRulesDelivered {
  v: 1;
  id: string;
  kind: "session.rules_delivered";
  subject: string;
  writer: "core";
  actor: string;
  scope: string;
  ts: number;
  seq?: bigint;
  log_pos?: number;
  data: {
    via: "start" | "prompt" | "notice";
    pos: number;
    rules: Array<string>;
  };
  evidence?: Array<string>;
}

/** session.start@1 */
export interface SessionStart {
  v: 1;
  id: string;
  kind: "session.start";
  subject?: string;
  writer: "hook";
  actor: string;
  scope: string;
  ts: number;
  seq?: bigint;
  log_pos?: number;
  data: {
    agent: string;
    worktree: string;
    branch: string | null;
    thread: string;
  };
  evidence?: Array<string>;
}

/** session.start@2 */
export interface SessionStartV2 {
  v: 2;
  id: string;
  kind: "session.start";
  subject?: string;
  writer: "hook";
  actor: string;
  scope: string;
  ts: number;
  seq?: bigint;
  log_pos?: number;
  data: {
    agent: string;
    worktree: string;
    branch: string | null;
    thread: string;
    billing?: { [key: string]: boolean };
  };
  evidence?: Array<string>;
}

/** session.start@3 */
export interface SessionStartV3 {
  v: 3;
  id: string;
  kind: "session.start";
  subject?: string;
  writer: "hook";
  actor: string;
  scope: string;
  ts: number;
  seq?: bigint;
  log_pos?: number;
  data: {
    agent: string;
    worktree: string;
    branch: string | null;
    thread: string;
    billing?: { [key: string]: boolean };
    route?: { [key: string]: boolean };
    inbox?: string;
    loads: Array<{
      kind: "instructions" | "skill" | "hooks" | "mcp";
      name: string;
      source: string;
      digest: string;
      tools?: Array<string>;
    }>;
    toolLoad?: {
      way: "whole" | "search" | "unread";
      startTokens: number;
      wholeTokens: number;
    };
  };
  evidence?: Array<string>;
}

/** session.start@4 */
export interface SessionStartV4 {
  v: 4;
  id: string;
  kind: "session.start";
  subject?: string;
  writer: "hook";
  actor: string;
  scope: string;
  ts: number;
  seq?: bigint;
  log_pos?: number;
  data: {
    agent: string;
    worktree: string;
    branch: string | null;
    thread: string;
    billing?: { [key: string]: boolean };
    route?: { [key: string]: boolean };
    inbox?: string;
    loads: Array<{
      kind: "instructions" | "skill" | "hooks" | "mcp";
      name: string;
      source: string;
      digest: string;
      tools?: Array<string>;
    }>;
    parent?: string;
    toolLoad?: {
      way: "whole" | "search" | "unread";
      startTokens: number;
      wholeTokens: number;
    };
  };
  evidence?: Array<string>;
}

/** session.state@1 */
export interface SessionState {
  v: 1;
  id: string;
  kind: "session.state";
  subject: string;
  writer: "core";
  actor: string;
  scope: string;
  ts: number;
  seq?: bigint;
  log_pos?: number;
  data: {
    state: "needs you" | "stuck" | "flagged" | "working" | "finished" | "quiet";
    cause: "ask" | "gone" | "waiting" | "stuck" | "promised" | "failed" | "quiet" | "interrupted" | "finished" | "working";
  };
  evidence?: Array<string>;
}

/** session.state@2 */
export interface SessionStateV2 {
  v: 2;
  id: string;
  kind: "session.state";
  subject: string;
  writer: "core";
  actor: string;
  scope: string;
  ts: number;
  seq?: bigint;
  log_pos?: number;
  data: {
    state: "needs you" | "stuck" | "flagged" | "sent back" | "BLOCKED" | "INVALID" | "INCONCLUSIVE" | "stale" | "says done" | "working" | "queued" | "PASS" | "finished" | "quiet";
    cause: "ask" | "gone" | "waiting" | "words" | "stuck" | "promised" | "failed" | "sent_back" | "blocked" | "invalid" | "inconclusive" | "stale" | "says_done" | "working" | "queued" | "pass" | "interrupted" | "finished" | "quiet";
  };
  evidence?: Array<string>;
}

/** session.state@3 */
export interface SessionStateV3 {
  v: 3;
  id: string;
  kind: "session.state";
  subject: string;
  writer: "core";
  actor: string;
  scope: string;
  ts: number;
  seq?: bigint;
  log_pos?: number;
  data: {
    state: "needs you" | "stuck" | "flagged" | "sent back" | "BLOCKED" | "INVALID" | "INCONCLUSIVE" | "stale" | "says done" | "working" | "queued" | "PASS" | "finished" | "quiet";
    cause: "ask" | "gone" | "waiting" | "words" | "stuck" | "promised" | "failed" | "sent_back" | "blocked" | "invalid" | "inconclusive" | "stale" | "says_done" | "working" | "queued" | "pass" | "interrupted" | "finished" | "quiet";
    entry: "idle" | "running" | "pass" | "fail" | "blocked" | "invalid" | "inconclusive" | "needs_you" | "stale";
  };
  evidence?: Array<string>;
}

/** setup.step@1 */
export interface SetupStep {
  v: 1;
  id: string;
  kind: "setup.step";
  subject?: string;
  writer: string;
  actor: string;
  scope: string;
  ts: number;
  seq?: bigint;
  log_pos?: number;
  data: {
    step: string;
    agent: string | null;
  };
  evidence?: Array<string>;
}

/** source.called@1 */
export interface SourceCalled {
  v: 1;
  id: string;
  kind: "source.called";
  subject?: string;
  writer: "core";
  actor: string;
  scope: string;
  ts: number;
  seq?: bigint;
  log_pos?: number;
  data: {
    source: string;
    host: string;
    outcome: "answered" | "timeout" | "unreachable";
    status?: number;
    ms: number;
    bytes: number;
  };
  evidence?: Array<string>;
}

/** spend.approved@1 */
export interface SpendApproved {
  v: 1;
  id: string;
  kind: "spend.approved";
  writer: "core";
  actor: string;
  scope: string;
  ts: number;
  seq?: bigint;
  log_pos?: number;
  data: {
    scope: {
      kind: "issue" | "resource" | "project" | "work";
      ref: string;
    };
    cap_usd: number;
    ends: number;
    via: "card" | "inbox";
  };
  evidence?: Array<string>;
}

/** spend.approved@2 */
export interface SpendApprovedV2 {
  v: 2;
  id: string;
  kind: "spend.approved";
  writer: "core";
  actor: string;
  scope: string;
  ts: number;
  seq?: bigint;
  log_pos?: number;
  data: {
    scope: {
      kind: "issue" | "resource" | "project" | "work";
      ref: string;
    };
    runs?: number;
    cap_usd: number;
    ends: number;
    via: "card" | "inbox";
  };
  evidence?: Array<string>;
}

/** spend.approved@3 */
export interface SpendApprovedV3 {
  v: 3;
  id: string;
  kind: "spend.approved";
  writer: "core";
  actor: string;
  scope: string;
  ts: number;
  seq?: bigint;
  log_pos?: number;
  data: {
    scope: {
      kind: "issue" | "resource" | "project" | "work";
      ref: string;
    };
    runs?: number;
    cap_usd: number;
    ends: number;
    via: "card" | "inbox";
  };
  evidence?: Array<string>;
  subject?: string;
}

/** spend.asked@1 */
export interface SpendAsked {
  v: 1;
  id: string;
  kind: "spend.asked";
  subject: string;
  writer: "core";
  actor: string;
  scope: string;
  ts: number;
  seq?: bigint;
  log_pos?: number;
  data: {
    run: string;
    check: string;
    inputs: string;
    issue: string;
    resource: string | null;
    usd: number;
    ask: string;
    because: "raise" | "rerun" | "uncovered";
    budgets: Array<string>;
  };
  evidence?: Array<string>;
}

/** spend.charged@1 */
export interface SpendCharged {
  v: 1;
  id: string;
  kind: "spend.charged";
  subject: string;
  writer: "core";
  actor: string;
  scope: string;
  ts: number;
  seq?: bigint;
  log_pos?: number;
  data: {
    run: string;
    usd: number;
  };
  evidence?: Array<string>;
}

/** spend.reserved@1 */
export interface SpendReserved {
  v: 1;
  id: string;
  kind: "spend.reserved";
  subject: string;
  writer: "core";
  actor: string;
  scope: string;
  ts: number;
  seq?: bigint;
  log_pos?: number;
  data: {
    run: string;
    check: string;
    inputs: string;
    issue: string;
    resource: string | null;
    budgets: Array<{
      budget: string;
      usd: number;
    }>;
    ask: string | null;
    decision: string | null;
  };
  evidence?: Array<string>;
}

/** spool.refused@1 */
export interface SpoolRefused {
  v: 1;
  id: string;
  kind: "spool.refused";
  subject?: string;
  writer: "core";
  actor: string;
  scope: string;
  ts: number;
  seq?: bigint;
  log_pos?: number;
  data: {
    file: string;
    offset: number;
    reason: string;
  };
  evidence?: Array<string>;
}

/** stack.served@1 */
export interface StackServed {
  v: 1;
  id: string;
  kind: "stack.served";
  subject?: string;
  writer: "core";
  actor: string;
  scope: string;
  ts: number;
  seq?: bigint;
  log_pos?: number;
  data: {
    run: string;
    stack: string;
    project?: string;
    checkout: string;
    ports: { [key: string]: number };
    ready_ms: number;
    steps: Array<{
      step: "services" | "install" | "migrate" | "seed" | "clone" | "app";
      status: "ran" | "reused";
      key: string | null;
      ms: number;
      product?: {
        name: string;
        key: string;
      };
    }>;
    caches: Array<{
      path: string;
      digest: string;
    }>;
    images: Array<{
      service: string;
      image: string;
      context_digest: string;
      built: boolean;
    }>;
    mounts: Array<{
      service: string;
      source: string;
      target: string;
    }>;
  };
  evidence?: Array<string>;
}

/** stack.waiting@1 */
export interface StackWaiting {
  v: 1;
  id: string;
  kind: "stack.waiting";
  subject?: string;
  writer: "core";
  actor: string;
  scope: string;
  ts: number;
  seq?: bigint;
  log_pos?: number;
  data: {
    claim: string;
    check: string;
    wait_ms: number;
    expected_ms: number;
  };
  evidence?: Array<string>;
}

/** staged.undone@1 */
export interface StagedUndone {
  v: 1;
  id: string;
  kind: "staged.undone";
  writer: "app" | "cli";
  actor: string;
  scope: string;
  ts: number;
  seq?: bigint;
  log_pos?: number;
  data: {
    staged: string;
    folders: Array<string>;
    files: Array<string>;
  };
  evidence?: Array<string>;
}

/** start.approval@1 */
export interface StartApproval {
  v: 1;
  id: string;
  kind: "start.approval";
  subject?: string;
  writer: "core";
  actor: string;
  scope: string;
  ts: number;
  seq?: bigint;
  log_pos?: number;
  data: {
    ask: string;
    repo: string;
    issues: Array<number>;
    agents: Array<string>;
    homes: { [key: string]: string };
    modes: { [key: string]: string };
    at_once: number;
    plan_share: number;
    until: number | null;
    hosts: Array<string>;
    sandbox: { [key: string]: {
      sandboxed: boolean;
      walls: {
        writes: boolean;
        credentials: boolean;
        network: boolean;
      };
    } };
  };
  evidence?: Array<string>;
}

/** start.approval@2 */
export interface StartApprovalV2 {
  v: 2;
  id: string;
  kind: "start.approval";
  subject?: string;
  writer: "core";
  actor: string;
  scope: string;
  ts: number;
  seq?: bigint;
  log_pos?: number;
  data: {
    ask: string;
    repo: string;
    issues: Array<number>;
    rule: {
      words: string;
      labels: Array<string>;
      milestone: string | null;
      epic: number | null;
      roles: Array<"OWNER" | "MEMBER" | "COLLABORATOR">;
    };
    agents: Array<string>;
    homes: { [key: string]: string };
    modes: { [key: string]: string };
    at_once: number;
    plan_share: number;
    until: number | null;
    hosts: Array<string>;
    sandbox: { [key: string]: {
      sandboxed: boolean;
      walls: {
        writes: boolean;
        credentials: boolean;
        network: boolean;
      };
    } };
  };
  evidence?: Array<string>;
}

/** start.approval@3 */
export interface StartApprovalV3 {
  v: 3;
  id: string;
  kind: "start.approval";
  subject?: string;
  writer: "core";
  actor: string;
  scope: string;
  ts: number;
  seq?: bigint;
  log_pos?: number;
  data: {
    ask: string;
    repo: string;
    issues: Array<number>;
    rule: {
      words: string;
      labels: Array<string>;
      milestone: string | null;
      epic: number | null;
      roles: Array<"OWNER" | "MEMBER" | "COLLABORATOR">;
    } | null;
    agents: Array<string>;
    homes: { [key: string]: string };
    modes: { [key: string]: string };
    at_once: number;
    plan_share: number;
    until: number | null;
    check_wait_ms: number;
    hosts: Array<string>;
    sandbox: { [key: string]: {
      sandboxed: boolean;
      walls: {
        writes: boolean;
        credentials: boolean;
        network: boolean;
      };
    } };
  };
  evidence?: Array<string>;
}

/** start.approval@4 */
export interface StartApprovalV4 {
  v: 4;
  id: string;
  kind: "start.approval";
  subject?: string;
  writer: "core";
  actor: string;
  scope: string;
  ts: number;
  seq?: bigint;
  log_pos?: number;
  data: {
    ask: string;
    repo: string;
    issues: Array<number>;
    rule: {
      words: string;
      labels: Array<string>;
      milestone: string | null;
      epic: number | null;
      roles: Array<"OWNER" | "MEMBER" | "COLLABORATOR">;
    } | null;
    agents: Array<string>;
    homes: { [key: string]: string };
    modes: { [key: string]: string };
    at_once: number;
    plan_share: number;
    until: number | null;
    check_wait_ms: number;
    hosts: Array<string>;
    sandbox: { [key: string]: {
      sandboxed: boolean;
      walls: {
        writes: boolean;
        credentials: boolean;
        network: boolean;
      };
    } };
    attempts?: number;
  };
  evidence?: Array<string>;
}

/** start.approval@5 */
export interface StartApprovalV5 {
  v: 5;
  id: string;
  kind: "start.approval";
  subject?: string;
  writer: "core";
  actor: string;
  scope: string;
  ts: number;
  seq?: bigint;
  log_pos?: number;
  data: {
    ask: string;
    repo: string;
    issues: Array<number>;
    rule: {
      words: string;
      labels: Array<string>;
      milestone: string | null;
      epic: number | null;
      roles: Array<"OWNER" | "MEMBER" | "COLLABORATOR">;
    } | null;
    agents: Array<string>;
    homes: { [key: string]: string };
    modes: { [key: string]: string };
    at_once: number;
    plan_share: number;
    until: number | null;
    check_wait_ms: number;
    hosts: Array<string>;
    sandbox: { [key: string]: {
      sandboxed: boolean;
      walls: {
        writes: boolean;
        credentials: boolean;
        network: boolean;
      };
    } };
    attempts?: number;
    reference: {
      kind: "program" | "recording" | "implementation";
      handle: string;
      name: string;
      command: string;
      runs: string | null;
      file: string | null;
    };
  };
  evidence?: Array<string>;
}

/** start.paused@1 */
export interface StartPaused {
  v: 1;
  id: string;
  kind: "start.paused";
  subject: string;
  writer: "core";
  actor: string;
  scope: string;
  ts: number;
  seq?: bigint;
  log_pos?: number;
  data: {
  };
  evidence?: Array<string>;
}

/** start.refused@1 */
export interface StartRefused {
  v: 1;
  id: string;
  kind: "start.refused";
  writer: "core";
  actor: string;
  scope: string;
  ts: number;
  seq?: bigint;
  log_pos?: number;
  data: {
    caller: string;
    bound: "approval" | "set" | "agent" | "mode" | "end" | "at_once" | "plan_share" | "version" | "caller";
    reason: string;
    repo: string | null;
    issue: number | null;
    agent: string | null;
  };
  evidence?: Array<string>;
}

/** start.refused@2 */
export interface StartRefusedV2 {
  v: 2;
  id: string;
  kind: "start.refused";
  writer: "core";
  actor: string;
  scope: string;
  ts: number;
  seq?: bigint;
  log_pos?: number;
  data: {
    caller: string;
    bound: "approval" | "set" | "agent" | "mode" | "end" | "at_once" | "plan_share" | "version" | "caller" | "same_try";
    reason: string;
    repo: string | null;
    issue: number | null;
    agent: string | null;
  };
  evidence?: Array<string>;
}

/** start.session@1 */
export interface StartSession {
  v: 1;
  id: string;
  kind: "start.session";
  subject?: string;
  writer: "core";
  actor: string;
  scope: string;
  ts: number;
  seq?: bigint;
  log_pos?: number;
  data: {
    run: string;
    session: string;
    agent: string;
  };
  evidence?: Array<string>;
}

/** start.started@1 */
export interface StartStarted {
  v: 1;
  id: string;
  kind: "start.started";
  subject?: string;
  writer: "core";
  actor: string;
  scope: string;
  ts: number;
  seq?: bigint;
  log_pos?: number;
  data: {
    run: string;
    ask: string;
    repo: string;
    issue: number;
    agent: string;
    version: string;
    home: string;
    mode: string;
    worktree: string;
    branch: string;
    base: string;
    sandbox: {
      sandboxed: boolean;
      walls: {
        writes: boolean;
        credentials: boolean;
        network: boolean;
      };
    };
  };
  evidence?: Array<string>;
}

/** state.read@1 */
export interface StateRead {
  v: 1;
  id: string;
  kind: "state.read";
  writer: "core";
  actor: string;
  scope: string;
  ts: number;
  seq?: bigint;
  log_pos?: number;
  data: {
    workspace: string;
    task_ref: string;
    claim: string | null;
    readings: Array<{
      touch: string;
      source: string;
      digest: string;
    }>;
    reads: Array<{
      req: string;
      check: string | null;
      touches: Array<string>;
    }>;
  };
  evidence?: Array<string>;
}

/** stop.held@1 */
export interface StopHeld {
  v: 1;
  id: string;
  kind: "stop.held";
  subject?: string;
  writer: "core";
  actor: string;
  scope: string;
  ts: number;
  seq?: bigint;
  log_pos?: number;
  data: {
    session: string;
    stop: string;
    claim: string | null;
    total: number;
    question: number;
    slow: number;
    fast: number;
    snapshot_start: number;
    queue_wait: number;
    code_changing: boolean;
    budget_cost: Array<string>;
  };
  evidence?: Array<string>;
}

/** store.item@1 */
export interface StoreItem {
  v: 1;
  id: string;
  kind: string;
  subject?: string;
  writer: string;
  actor: string;
  scope: string;
  ts: number;
  seq?: bigint;
  log_pos?: number;
  data: {
    key: string;
    generation: number;
    value: unknown;
    call: string | null;
  };
  evidence?: Array<string>;
}

/** suggestion.filed@1 */
export interface SuggestionFiled {
  v: 1;
  id: string;
  kind: "suggestion.filed";
  subject?: string;
  writer: string;
  actor: string;
  scope: string;
  ts: number;
  seq?: bigint;
  log_pos?: number;
  data: {
    suggestion: string;
    doc: string;
    item: string;
    writer: "you" | "shell" | "record" | "agent" | "plugin";
    patch: string;
    base: number;
    ops: Array<unknown>;
  };
  evidence?: Array<string>;
}

/** suggestion.settled@1 */
export interface SuggestionSettled {
  v: 1;
  id: string;
  kind: "suggestion.settled";
  subject?: string;
  writer: "app" | "core";
  actor: string;
  scope: string;
  ts: number;
  seq?: bigint;
  log_pos?: number;
  data: {
    suggestion: string;
    outcome: "accepted" | "superseded";
    rev: number;
  };
  evidence?: Array<string>;
}

/** task.closed@1 */
export interface TaskClosed {
  v: 1;
  id: string;
  kind: "task.closed";
  subject: string;
  writer: "core";
  actor: string;
  scope: string;
  ts: number;
  seq?: bigint;
  log_pos?: number;
  data: {
    by_verdict: string;
  };
  evidence?: Array<string>;
}

/** task.completed@1 */
export interface TaskCompleted {
  v: 1;
  id: string;
  kind: "task.completed";
  subject: string;
  writer: "hook";
  actor: string;
  scope: string;
  ts: number;
  seq?: bigint;
  log_pos?: number;
  data: {
    agent_task: string;
    title: string;
  };
  evidence?: Array<string>;
}

/** task.created@1 */
export interface TaskCreated {
  v: 1;
  id: string;
  kind: "task.created";
  subject?: string;
  writer: string;
  actor: string;
  scope: string;
  ts: number;
  seq?: bigint;
  log_pos?: number;
  data: {
    task_ref: string;
    thread: string;
    owner: string;
    title: string;
  };
  evidence?: Array<string>;
}

/** task.withdrawn@1 */
export interface TaskWithdrawn {
  v: 1;
  id: string;
  kind: "task.withdrawn";
  subject: string;
  writer: string;
  actor: string;
  scope: string;
  ts: number;
  seq?: bigint;
  log_pos?: number;
  data: {
  };
  evidence?: Array<string>;
}

/** terminal.refused@1 */
export interface TerminalRefused {
  v: 1;
  id: string;
  kind: "terminal.refused";
  subject?: string;
  writer: "core";
  actor: string;
  scope: string;
  ts: number;
  seq?: bigint;
  log_pos?: number;
  data: {
    terminal: string;
    pid: number;
  };
  evidence?: Array<string>;
}

/** tool.after@1 */
export interface ToolAfter {
  v: 1;
  id: string;
  kind: "tool.after";
  subject?: string;
  writer: "hook";
  actor: string;
  scope: string;
  ts: number;
  seq?: bigint;
  log_pos?: number;
  data: {
    kind: "shell";
    paths: Array<string>;
    command: string | null;
  } | {
    kind: "read";
    paths: Array<string>;
    command: string | null;
  } | {
    kind: "edit";
    paths: Array<string>;
    command: string | null;
  } | {
    kind: "write";
    paths: Array<string>;
    command: string | null;
  } | {
    kind: "search";
    paths: Array<string>;
    command: string | null;
  } | {
    kind: "fetch";
    paths: Array<string>;
    command: string | null;
  } | {
    kind: "mcp";
    paths: Array<string>;
    command: string | null;
    server: string;
    tool: string;
  } | {
    kind: "unknown";
    paths: Array<string>;
    command: string | null;
  };
  evidence?: Array<string>;
}

/** tool.after@2 */
export interface ToolAfterV2 {
  v: 2;
  id: string;
  kind: "tool.after";
  subject?: string;
  writer: "hook";
  actor: string;
  scope: string;
  ts: number;
  seq?: bigint;
  log_pos?: number;
  data: {
    kind: "shell";
    paths: Array<string>;
    command: string | null;
    call?: string;
    outcome: "ok" | "failed";
    exit_code?: number | null;
    signature?: string;
    cause?: "command_failed" | "tool_error" | "interrupted" | "permission_denied" | "unknown";
    owner?: "agent" | "you" | "service";
  } | {
    kind: "read";
    paths: Array<string>;
    command: string | null;
    call?: string;
    outcome: "ok" | "failed";
    exit_code?: number | null;
    signature?: string;
    cause?: "command_failed" | "tool_error" | "interrupted" | "permission_denied" | "unknown";
    owner?: "agent" | "you" | "service";
  } | {
    kind: "edit";
    paths: Array<string>;
    command: string | null;
    call?: string;
    outcome: "ok" | "failed";
    exit_code?: number | null;
    signature?: string;
    cause?: "command_failed" | "tool_error" | "interrupted" | "permission_denied" | "unknown";
    owner?: "agent" | "you" | "service";
  } | {
    kind: "write";
    paths: Array<string>;
    command: string | null;
    call?: string;
    outcome: "ok" | "failed";
    exit_code?: number | null;
    signature?: string;
    cause?: "command_failed" | "tool_error" | "interrupted" | "permission_denied" | "unknown";
    owner?: "agent" | "you" | "service";
  } | {
    kind: "search";
    paths: Array<string>;
    command: string | null;
    call?: string;
    outcome: "ok" | "failed";
    exit_code?: number | null;
    signature?: string;
    cause?: "command_failed" | "tool_error" | "interrupted" | "permission_denied" | "unknown";
    owner?: "agent" | "you" | "service";
  } | {
    kind: "fetch";
    paths: Array<string>;
    command: string | null;
    call?: string;
    outcome: "ok" | "failed";
    exit_code?: number | null;
    signature?: string;
    cause?: "command_failed" | "tool_error" | "interrupted" | "permission_denied" | "unknown";
    owner?: "agent" | "you" | "service";
  } | {
    kind: "mcp";
    paths: Array<string>;
    command: string | null;
    server: string;
    tool: string;
    call?: string;
    outcome: "ok" | "failed";
    exit_code?: number | null;
    signature?: string;
    cause?: "command_failed" | "tool_error" | "interrupted" | "permission_denied" | "unknown";
    owner?: "agent" | "you" | "service";
  } | {
    kind: "unknown";
    paths: Array<string>;
    command: string | null;
    call?: string;
    outcome: "ok" | "failed";
    exit_code?: number | null;
    signature?: string;
    cause?: "command_failed" | "tool_error" | "interrupted" | "permission_denied" | "unknown";
    owner?: "agent" | "you" | "service";
  };
  evidence?: Array<string>;
}

/** tool.after@3 */
export interface ToolAfterV3 {
  v: 3;
  id: string;
  kind: "tool.after";
  subject?: string;
  writer: "hook";
  actor: string;
  scope: string;
  ts: number;
  seq?: bigint;
  log_pos?: number;
  data: {
    kind: "shell";
    paths: Array<string>;
    command: string | null;
    call?: string;
    outcome: "ok" | "failed";
    exit_code?: number | null;
    signature?: string;
    cause?: "command_failed" | "tool_error" | "interrupted" | "permission_denied" | "unknown";
    owner?: "agent" | "you" | "service";
    nested?: {
      complete: boolean;
      calls?: number;
    };
  } | {
    kind: "read";
    paths: Array<string>;
    command: string | null;
    call?: string;
    outcome: "ok" | "failed";
    exit_code?: number | null;
    signature?: string;
    cause?: "command_failed" | "tool_error" | "interrupted" | "permission_denied" | "unknown";
    owner?: "agent" | "you" | "service";
    nested?: {
      complete: boolean;
      calls?: number;
    };
  } | {
    kind: "edit";
    paths: Array<string>;
    command: string | null;
    call?: string;
    outcome: "ok" | "failed";
    exit_code?: number | null;
    signature?: string;
    cause?: "command_failed" | "tool_error" | "interrupted" | "permission_denied" | "unknown";
    owner?: "agent" | "you" | "service";
    nested?: {
      complete: boolean;
      calls?: number;
    };
  } | {
    kind: "write";
    paths: Array<string>;
    command: string | null;
    call?: string;
    outcome: "ok" | "failed";
    exit_code?: number | null;
    signature?: string;
    cause?: "command_failed" | "tool_error" | "interrupted" | "permission_denied" | "unknown";
    owner?: "agent" | "you" | "service";
    nested?: {
      complete: boolean;
      calls?: number;
    };
  } | {
    kind: "search";
    paths: Array<string>;
    command: string | null;
    call?: string;
    outcome: "ok" | "failed";
    exit_code?: number | null;
    signature?: string;
    cause?: "command_failed" | "tool_error" | "interrupted" | "permission_denied" | "unknown";
    owner?: "agent" | "you" | "service";
    nested?: {
      complete: boolean;
      calls?: number;
    };
  } | {
    kind: "fetch";
    paths: Array<string>;
    command: string | null;
    call?: string;
    outcome: "ok" | "failed";
    exit_code?: number | null;
    signature?: string;
    cause?: "command_failed" | "tool_error" | "interrupted" | "permission_denied" | "unknown";
    owner?: "agent" | "you" | "service";
    nested?: {
      complete: boolean;
      calls?: number;
    };
  } | {
    kind: "mcp";
    paths: Array<string>;
    command: string | null;
    server: string;
    tool: string;
    call?: string;
    outcome: "ok" | "failed";
    exit_code?: number | null;
    signature?: string;
    cause?: "command_failed" | "tool_error" | "interrupted" | "permission_denied" | "unknown";
    owner?: "agent" | "you" | "service";
    nested?: {
      complete: boolean;
      calls?: number;
    };
  } | {
    kind: "unknown";
    paths: Array<string>;
    command: string | null;
    call?: string;
    outcome: "ok" | "failed";
    exit_code?: number | null;
    signature?: string;
    cause?: "command_failed" | "tool_error" | "interrupted" | "permission_denied" | "unknown";
    owner?: "agent" | "you" | "service";
    nested?: {
      complete: boolean;
      calls?: number;
    };
  };
  evidence?: Array<string>;
}

/** tool.after@4 */
export interface ToolAfterV4 {
  v: 4;
  id: string;
  kind: "tool.after";
  subject?: string;
  writer: "hook";
  actor: string;
  scope: string;
  ts: number;
  seq?: bigint;
  log_pos?: number;
  data: {
    kind: "shell";
    paths: Array<string>;
    command: string | null;
    call?: string;
    outcome: "ok" | "failed";
    exit_code?: number | null;
    signature?: string;
    cause?: "command_failed" | "tool_error" | "interrupted" | "permission_denied" | "unknown";
    owner?: "agent" | "you" | "service";
    nested?: {
      complete: boolean;
      calls?: number;
    };
    error?: string;
  } | {
    kind: "read";
    paths: Array<string>;
    command: string | null;
    call?: string;
    outcome: "ok" | "failed";
    exit_code?: number | null;
    signature?: string;
    cause?: "command_failed" | "tool_error" | "interrupted" | "permission_denied" | "unknown";
    owner?: "agent" | "you" | "service";
    nested?: {
      complete: boolean;
      calls?: number;
    };
    error?: string;
  } | {
    kind: "edit";
    paths: Array<string>;
    command: string | null;
    call?: string;
    outcome: "ok" | "failed";
    exit_code?: number | null;
    signature?: string;
    cause?: "command_failed" | "tool_error" | "interrupted" | "permission_denied" | "unknown";
    owner?: "agent" | "you" | "service";
    nested?: {
      complete: boolean;
      calls?: number;
    };
    error?: string;
  } | {
    kind: "write";
    paths: Array<string>;
    command: string | null;
    call?: string;
    outcome: "ok" | "failed";
    exit_code?: number | null;
    signature?: string;
    cause?: "command_failed" | "tool_error" | "interrupted" | "permission_denied" | "unknown";
    owner?: "agent" | "you" | "service";
    nested?: {
      complete: boolean;
      calls?: number;
    };
    error?: string;
  } | {
    kind: "search";
    paths: Array<string>;
    command: string | null;
    call?: string;
    outcome: "ok" | "failed";
    exit_code?: number | null;
    signature?: string;
    cause?: "command_failed" | "tool_error" | "interrupted" | "permission_denied" | "unknown";
    owner?: "agent" | "you" | "service";
    nested?: {
      complete: boolean;
      calls?: number;
    };
    error?: string;
  } | {
    kind: "fetch";
    paths: Array<string>;
    command: string | null;
    call?: string;
    outcome: "ok" | "failed";
    exit_code?: number | null;
    signature?: string;
    cause?: "command_failed" | "tool_error" | "interrupted" | "permission_denied" | "unknown";
    owner?: "agent" | "you" | "service";
    nested?: {
      complete: boolean;
      calls?: number;
    };
    error?: string;
  } | {
    kind: "mcp";
    paths: Array<string>;
    command: string | null;
    server: string;
    tool: string;
    call?: string;
    outcome: "ok" | "failed";
    exit_code?: number | null;
    signature?: string;
    cause?: "command_failed" | "tool_error" | "interrupted" | "permission_denied" | "unknown";
    owner?: "agent" | "you" | "service";
    nested?: {
      complete: boolean;
      calls?: number;
    };
    error?: string;
  } | {
    kind: "unknown";
    paths: Array<string>;
    command: string | null;
    call?: string;
    outcome: "ok" | "failed";
    exit_code?: number | null;
    signature?: string;
    cause?: "command_failed" | "tool_error" | "interrupted" | "permission_denied" | "unknown";
    owner?: "agent" | "you" | "service";
    nested?: {
      complete: boolean;
      calls?: number;
    };
    error?: string;
  };
  evidence?: Array<string>;
}

/** tool.after@5 */
export interface ToolAfterV5 {
  v: 5;
  id: string;
  kind: "tool.after";
  subject?: string;
  writer: "hook";
  actor: string;
  scope: string;
  ts: number;
  seq?: bigint;
  log_pos?: number;
  data: {
    kind: "shell";
    paths: Array<string>;
    command: string | null;
    call?: string;
    outcome: "ok" | "failed";
    exit_code?: number | null;
    signature?: string;
    cause?: "command_failed" | "tool_error" | "interrupted" | "permission_denied" | "unknown";
    owner?: "agent" | "you" | "service";
    nested?: {
      complete: boolean;
      calls?: number;
    };
    error?: string;
  } | {
    kind: "read";
    paths: Array<string>;
    command: string | null;
    call?: string;
    outcome: "ok" | "failed";
    exit_code?: number | null;
    signature?: string;
    cause?: "command_failed" | "tool_error" | "interrupted" | "permission_denied" | "unknown";
    owner?: "agent" | "you" | "service";
    nested?: {
      complete: boolean;
      calls?: number;
    };
    error?: string;
  } | {
    kind: "edit";
    paths: Array<string>;
    command: string | null;
    call?: string;
    outcome: "ok" | "failed";
    exit_code?: number | null;
    signature?: string;
    cause?: "command_failed" | "tool_error" | "interrupted" | "permission_denied" | "unknown";
    owner?: "agent" | "you" | "service";
    nested?: {
      complete: boolean;
      calls?: number;
    };
    error?: string;
  } | {
    kind: "write";
    paths: Array<string>;
    command: string | null;
    call?: string;
    outcome: "ok" | "failed";
    exit_code?: number | null;
    signature?: string;
    cause?: "command_failed" | "tool_error" | "interrupted" | "permission_denied" | "unknown";
    owner?: "agent" | "you" | "service";
    nested?: {
      complete: boolean;
      calls?: number;
    };
    error?: string;
  } | {
    kind: "search";
    paths: Array<string>;
    command: string | null;
    call?: string;
    outcome: "ok" | "failed";
    exit_code?: number | null;
    signature?: string;
    cause?: "command_failed" | "tool_error" | "interrupted" | "permission_denied" | "unknown";
    owner?: "agent" | "you" | "service";
    nested?: {
      complete: boolean;
      calls?: number;
    };
    error?: string;
  } | {
    kind: "fetch";
    paths: Array<string>;
    command: string | null;
    call?: string;
    outcome: "ok" | "failed";
    exit_code?: number | null;
    signature?: string;
    cause?: "command_failed" | "tool_error" | "interrupted" | "permission_denied" | "unknown";
    owner?: "agent" | "you" | "service";
    nested?: {
      complete: boolean;
      calls?: number;
    };
    error?: string;
  } | {
    kind: "mcp";
    paths: Array<string>;
    command: string | null;
    server: string;
    tool: string;
    call?: string;
    outcome: "ok" | "failed";
    exit_code?: number | null;
    signature?: string;
    cause?: "command_failed" | "tool_error" | "interrupted" | "permission_denied" | "unknown";
    owner?: "agent" | "you" | "service";
    nested?: {
      complete: boolean;
      calls?: number;
    };
    error?: string;
    args?: string;
  } | {
    kind: "unknown";
    paths: Array<string>;
    command: string | null;
    call?: string;
    outcome: "ok" | "failed";
    exit_code?: number | null;
    signature?: string;
    cause?: "command_failed" | "tool_error" | "interrupted" | "permission_denied" | "unknown";
    owner?: "agent" | "you" | "service";
    nested?: {
      complete: boolean;
      calls?: number;
    };
    error?: string;
  };
  evidence?: Array<string>;
}

/** tool.before@1 */
export interface ToolBefore {
  v: 1;
  id: string;
  kind: "tool.before";
  subject?: string;
  writer: "hook";
  actor: string;
  scope: string;
  ts: number;
  seq?: bigint;
  log_pos?: number;
  data: {
    kind: "shell";
    paths: Array<string>;
    command: string | null;
  } | {
    kind: "read";
    paths: Array<string>;
    command: string | null;
  } | {
    kind: "edit";
    paths: Array<string>;
    command: string | null;
  } | {
    kind: "write";
    paths: Array<string>;
    command: string | null;
  } | {
    kind: "search";
    paths: Array<string>;
    command: string | null;
  } | {
    kind: "fetch";
    paths: Array<string>;
    command: string | null;
  } | {
    kind: "mcp";
    paths: Array<string>;
    command: string | null;
    server: string;
    tool: string;
  } | {
    kind: "unknown";
    paths: Array<string>;
    command: string | null;
  };
  evidence?: Array<string>;
}

/** tool.before@2 */
export interface ToolBeforeV2 {
  v: 2;
  id: string;
  kind: "tool.before";
  subject?: string;
  writer: "hook";
  actor: string;
  scope: string;
  ts: number;
  seq?: bigint;
  log_pos?: number;
  data: {
    kind: "shell";
    paths: Array<string>;
    command: string | null;
    late?: boolean;
    matched?: Array<string>;
  } | {
    kind: "read";
    paths: Array<string>;
    command: string | null;
    late?: boolean;
    matched?: Array<string>;
  } | {
    kind: "edit";
    paths: Array<string>;
    command: string | null;
    late?: boolean;
    matched?: Array<string>;
  } | {
    kind: "write";
    paths: Array<string>;
    command: string | null;
    late?: boolean;
    matched?: Array<string>;
  } | {
    kind: "search";
    paths: Array<string>;
    command: string | null;
    late?: boolean;
    matched?: Array<string>;
  } | {
    kind: "fetch";
    paths: Array<string>;
    command: string | null;
    late?: boolean;
    matched?: Array<string>;
  } | {
    kind: "mcp";
    paths: Array<string>;
    command: string | null;
    server: string;
    tool: string;
    late?: boolean;
    matched?: Array<string>;
  } | {
    kind: "unknown";
    paths: Array<string>;
    command: string | null;
    late?: boolean;
    matched?: Array<string>;
  };
  evidence?: Array<string>;
}

/** tool.before@3 */
export interface ToolBeforeV3 {
  v: 3;
  id: string;
  kind: "tool.before";
  subject?: string;
  writer: "hook";
  actor: string;
  scope: string;
  ts: number;
  seq?: bigint;
  log_pos?: number;
  data: {
    kind: "shell";
    paths: Array<string>;
    command: string | null;
    late?: boolean;
    matched?: Array<string>;
    call?: string;
  } | {
    kind: "read";
    paths: Array<string>;
    command: string | null;
    late?: boolean;
    matched?: Array<string>;
    call?: string;
  } | {
    kind: "edit";
    paths: Array<string>;
    command: string | null;
    late?: boolean;
    matched?: Array<string>;
    call?: string;
  } | {
    kind: "write";
    paths: Array<string>;
    command: string | null;
    late?: boolean;
    matched?: Array<string>;
    call?: string;
  } | {
    kind: "search";
    paths: Array<string>;
    command: string | null;
    late?: boolean;
    matched?: Array<string>;
    call?: string;
  } | {
    kind: "fetch";
    paths: Array<string>;
    command: string | null;
    late?: boolean;
    matched?: Array<string>;
    call?: string;
  } | {
    kind: "mcp";
    paths: Array<string>;
    command: string | null;
    server: string;
    tool: string;
    late?: boolean;
    matched?: Array<string>;
    call?: string;
    counts: "read" | "change" | "send" | "destructive";
    effect?: "push" | "merge" | "dispatch" | "send" | "delete";
  } | {
    kind: "unknown";
    paths: Array<string>;
    command: string | null;
    late?: boolean;
    matched?: Array<string>;
    call?: string;
  };
  evidence?: Array<string>;
}

/** tool.before@4 */
export interface ToolBeforeV4 {
  v: 4;
  id: string;
  kind: "tool.before";
  subject?: string;
  writer: "hook";
  actor: string;
  scope: string;
  ts: number;
  seq?: bigint;
  log_pos?: number;
  data: {
    kind: "shell";
    paths: Array<string>;
    command: string | null;
    late?: boolean;
    matched?: Array<string>;
    call?: string;
  } | {
    kind: "read";
    paths: Array<string>;
    command: string | null;
    late?: boolean;
    matched?: Array<string>;
    call?: string;
  } | {
    kind: "edit";
    paths: Array<string>;
    command: string | null;
    late?: boolean;
    matched?: Array<string>;
    call?: string;
  } | {
    kind: "write";
    paths: Array<string>;
    command: string | null;
    late?: boolean;
    matched?: Array<string>;
    call?: string;
  } | {
    kind: "search";
    paths: Array<string>;
    command: string | null;
    late?: boolean;
    matched?: Array<string>;
    call?: string;
  } | {
    kind: "fetch";
    paths: Array<string>;
    command: string | null;
    host?: string;
    late?: boolean;
    matched?: Array<string>;
    call?: string;
  } | {
    kind: "mcp";
    paths: Array<string>;
    command: string | null;
    server: string;
    tool: string;
    late?: boolean;
    matched?: Array<string>;
    call?: string;
    counts: "read" | "change" | "send" | "destructive";
    effect?: "push" | "merge" | "dispatch" | "send" | "delete";
  } | {
    kind: "unknown";
    paths: Array<string>;
    command: string | null;
    late?: boolean;
    matched?: Array<string>;
    call?: string;
  };
  evidence?: Array<string>;
}

/** tool.before@5 */
export interface ToolBeforeV5 {
  v: 5;
  id: string;
  kind: "tool.before";
  subject?: string;
  writer: "hook";
  actor: string;
  scope: string;
  ts: number;
  seq?: bigint;
  log_pos?: number;
  data: {
    kind: "shell";
    paths: Array<string>;
    command: string | null;
    late?: boolean;
    matched?: Array<string>;
    call?: string;
  } | {
    kind: "read";
    paths: Array<string>;
    command: string | null;
    late?: boolean;
    matched?: Array<string>;
    call?: string;
  } | {
    kind: "edit";
    paths: Array<string>;
    command: string | null;
    late?: boolean;
    matched?: Array<string>;
    call?: string;
  } | {
    kind: "write";
    paths: Array<string>;
    command: string | null;
    late?: boolean;
    matched?: Array<string>;
    call?: string;
  } | {
    kind: "search";
    paths: Array<string>;
    command: string | null;
    late?: boolean;
    matched?: Array<string>;
    call?: string;
  } | {
    kind: "fetch";
    paths: Array<string>;
    command: string | null;
    host?: string;
    late?: boolean;
    matched?: Array<string>;
    call?: string;
  } | {
    kind: "mcp";
    paths: Array<string>;
    command: string | null;
    server: string;
    tool: string;
    source?: string;
    late?: boolean;
    matched?: Array<string>;
    call?: string;
    counts: "read" | "change" | "send" | "destructive";
    effect?: "push" | "merge" | "dispatch" | "send" | "delete";
  } | {
    kind: "unknown";
    paths: Array<string>;
    command: string | null;
    late?: boolean;
    matched?: Array<string>;
    call?: string;
  };
  evidence?: Array<string>;
}

/** tool.span@1 */
export interface ToolSpan {
  v: 1;
  id: string;
  kind: "tool.span";
  writer: string;
  actor: string;
  scope: string;
  ts: number;
  seq?: bigint;
  log_pos?: number;
  data: {
    tool: string;
    tool_use_id: string | null;
    duration_ms: number;
    blocked_ms: number | null;
    decision: string | null;
    reading: string;
  };
  evidence?: Array<string>;
}

/** transcript.archived@1 */
export interface TranscriptArchived {
  v: 1;
  id: string;
  kind: "transcript.archived";
  subject?: string;
  writer: string;
  actor: string;
  scope: string;
  ts: number;
  seq?: bigint;
  log_pos?: number;
  data: {
    session: string;
    evidence: string;
  };
  evidence?: Array<string>;
}

/** transcript.archived@2 */
export interface TranscriptArchivedV2 {
  v: 2;
  id: string;
  kind: "transcript.archived";
  subject?: string;
  writer: string;
  actor: string;
  scope: string;
  ts: number;
  seq?: bigint;
  log_pos?: number;
  data: {
    session: string;
    evidence: string;
    source: {
      size: number;
      sha256: string;
    };
  };
  evidence?: Array<string>;
}

/** transcript.archived@3 */
export interface TranscriptArchivedV3 {
  v: 3;
  id: string;
  kind: "transcript.archived";
  subject?: string;
  writer: string;
  actor: string;
  scope: string;
  ts: number;
  seq?: bigint;
  log_pos?: number;
  data: {
    session: string;
    evidence: string;
    source: {
      size: number;
      sha256: string;
      stamp: string;
      ended: boolean;
    };
    parts: Array<string>;
  };
  evidence?: Array<string>;
}

/** transcript.archived@4 */
export interface TranscriptArchivedV4 {
  v: 4;
  id: string;
  kind: "transcript.archived";
  subject?: string;
  writer: string;
  actor: string;
  scope: string;
  ts: number;
  seq?: bigint;
  log_pos?: number;
  data: {
    session: string;
    evidence: string;
    source: {
      size: number;
      sha256: string;
      stamp: string;
      ended: boolean;
      continuable: boolean;
    };
    parts: Array<string>;
  };
  evidence?: Array<string>;
}

/** turn.usage@1 */
export interface TurnUsage {
  v: 1;
  id: string;
  kind: "turn.usage";
  subject: string;
  writer: string;
  actor: string;
  scope: string;
  ts: number;
  seq?: bigint;
  log_pos?: number;
  data: {
    turn: string;
    model: string;
    covers: "turn" | "session";
    tokens: {
      input: number;
      cached: number;
      output: number;
      exact: boolean;
    };
    cost: {
      basis: "reported";
      usd: number;
    } | {
      basis: "estimated";
      usd: number;
      rate_card: string;
    } | {
      basis: "unpriced";
    };
    context?: {
      used: number;
      window: number;
    };
  };
  evidence?: Array<string>;
}

/** turn.usage@2 */
export interface TurnUsageV2 {
  v: 2;
  id: string;
  kind: "turn.usage";
  subject: string;
  writer: string;
  actor: string;
  scope: string;
  ts: number;
  seq?: bigint;
  log_pos?: number;
  data: {
    turn: string;
    model: string;
    covers: "turn" | "session";
    tokens: {
      input: number;
      cached: number;
      output: number;
      exact: boolean;
      cache_write_5m: number;
      cache_write_1h: number;
    };
    cost: {
      basis: "reported";
      usd: number;
    } | {
      basis: "estimated";
      usd: number;
      rate_card: string;
      at_least?: true;
    } | {
      basis: "unpriced";
    };
    context?: {
      used: number;
      window: number;
    };
  };
  evidence?: Array<string>;
}

/** user.ask@1 */
export interface UserAsk {
  v: 1;
  id: string;
  kind: "user.ask";
  subject?: string;
  writer: "hook";
  actor: string;
  scope: string;
  ts: number;
  seq?: bigint;
  log_pos?: number;
  data: {
    msg: number;
    text: string;
    tasks: Array<string>;
    from: "person" | "scheduled" | "subagent" | "session" | "continuation" | "app" | "unknown";
    request?: string;
  };
  evidence?: Array<string>;
}

/** user.ask@2 */
export interface UserAskV2 {
  v: 2;
  id: string;
  kind: "user.ask";
  subject?: string;
  writer: "hook";
  actor: string;
  scope: string;
  ts: number;
  seq?: bigint;
  log_pos?: number;
  data: {
    msg: number;
    text: string;
    tasks: Array<string>;
    from: "person" | "scheduled" | "subagent" | "session" | "channel" | "continuation" | "app" | "unknown";
    sender?: string;
    server?: string;
    request?: string;
    disposition?: "handled";
  };
  evidence?: Array<string>;
}

/** utility.called@1 */
export interface UtilityCalled {
  v: 1;
  id: string;
  kind: "utility.called";
  subject?: string;
  writer: "core";
  actor: string;
  scope: string;
  ts: number;
  seq?: bigint;
  log_pos?: number;
  data: {
    run: string;
    task: "title" | "summary";
    endpoint: "http_chat" | "http_messages" | "local_http";
    model: string;
    usage: {
      input: number;
      output: number;
    };
  };
  evidence?: Array<string>;
}

/** variant.spent@1 */
export interface VariantSpent {
  v: 1;
  id: string;
  kind: "variant.spent";
  subject?: string;
  writer: "core";
  actor: string;
  scope: string;
  ts: number;
  seq?: bigint;
  log_pos?: number;
  data: {
    task_ref: string;
    check: string;
    variant: number;
    digests: Array<string>;
    call: string;
    named: "digest" | "checkout";
  };
  evidence?: Array<string>;
}

export type VerdictMadeRequirements = Array<{
  req: string;
  outcome: "PASS" | "FAIL" | "INVALID" | "BLOCKED" | "INCONCLUSIVE" | "pending";
  check: string;
  depth: string;
  oracle: "code" | "model" | "person";
  runs: {
    clean: number;
    needed: number;
    counted: Array<string>;
  };
  smallest: string | null;
  points_to: string | null;
  evidence: Array<string>;
  proof: "statement" | "static_check" | "test_run" | "journey" | "decision";
  ask?: string;
}>;

export type VerdictMadeKey = {
  commit: string;
  doc_revisions: Array<string>;
  check_digests: Array<string>;
  state_digests: Array<string>;
  environment: string;
  tools: Array<string>;
};

/** verdict.made@1 */
export interface VerdictMade {
  v: 1;
  id: string;
  kind: "verdict.made";
  subject?: string;
  writer: "core";
  actor: string;
  scope: string;
  ts: number;
  seq?: bigint;
  log_pos?: number;
  data: {
    outcome: "PASS";
    verdict: string;
    claim: string;
    reasons: Array<string>;
    requirements: Array<{
      req: string;
      outcome: "PASS";
      check: string;
      depth: string;
      oracle: "code" | "model" | "person";
      runs: {
        clean: number;
        needed: number;
        counted: Array<string>;
      };
      smallest: string | null;
      points_to: string | null;
      evidence: Array<string>;
      proof: "statement" | "static_check" | "test_run" | "journey" | "decision";
      ask?: string;
    }>;
    smallest: string | null;
    points_to: string | null;
    commit: string;
    key: VerdictMadeKey;
  } | {
    outcome: "FAIL";
    verdict: string;
    claim: string;
    reasons: Array<string>;
    requirements: VerdictMadeRequirements;
    smallest: string | null;
    points_to: string | null;
    commit: string;
    key: VerdictMadeKey;
  } | {
    outcome: "INVALID";
    verdict: string;
    claim: string;
    reasons: Array<string>;
    requirements: VerdictMadeRequirements;
    smallest: string | null;
    points_to: string | null;
    commit: string;
    key: VerdictMadeKey;
  } | {
    outcome: "BLOCKED";
    verdict: string;
    claim: string;
    reasons: Array<string>;
    requirements: VerdictMadeRequirements;
    smallest: string | null;
    points_to: string | null;
    commit: string;
    key: VerdictMadeKey;
  } | {
    outcome: "INCONCLUSIVE";
    verdict: string;
    claim: string;
    reasons: Array<string>;
    requirements: VerdictMadeRequirements;
    smallest: string | null;
    points_to: string | null;
    commit: string;
    key: VerdictMadeKey;
  };
  evidence?: Array<string>;
}

export type VerdictMadeV2Requirements = Array<{
  req: string;
  outcome: "PASS" | "FAIL" | "INVALID" | "BLOCKED" | "INCONCLUSIVE" | "pending";
  check: string;
  depth: string;
  oracle: "code" | "model" | "person";
  runs: {
    clean: number;
    needed: number;
    counted: Array<string>;
  };
  smallest: string | null;
  points_to: string | null;
  evidence: Array<string>;
  proof: "statement" | "static_check" | "test_run" | "journey" | "decision";
  ask?: string;
}>;

export type VerdictMadeV2Key = {
  commit: string;
  doc_revisions: Array<string>;
  check_digests: Array<string>;
  state_digests: Array<string>;
  environment: string;
  tools: Array<string>;
};

/** verdict.made@2 */
export interface VerdictMadeV2 {
  v: 2;
  id: string;
  kind: "verdict.made";
  subject?: string;
  writer: "core";
  actor: string;
  scope: string;
  ts: number;
  seq?: bigint;
  log_pos?: number;
  data: {
    outcome: "PASS";
    verdict: string;
    claim: string;
    reasons: Array<string>;
    requirements: Array<{
      req: string;
      outcome: "PASS";
      check: string;
      depth: string;
      oracle: "code" | "model" | "person";
      runs: {
        clean: number;
        needed: number;
        counted: Array<string>;
      };
      smallest: string | null;
      points_to: string | null;
      evidence: Array<string>;
      proof: "statement" | "static_check" | "test_run" | "journey" | "decision";
      ask?: string;
    }>;
    smallest: string | null;
    points_to: string | null;
    commit: string;
    key: VerdictMadeV2Key;
    why?: Array<{
      reason: "untrusted_project" | "target_unresolved" | "threshold_without_unit" | "open_items" | "option_switched" | "denied_call_ran" | "checks_not_started" | "unknown";
      text: string;
    }>;
  } | {
    outcome: "FAIL";
    verdict: string;
    claim: string;
    reasons: Array<string>;
    requirements: VerdictMadeV2Requirements;
    smallest: string | null;
    points_to: string | null;
    commit: string;
    key: VerdictMadeV2Key;
    why?: Array<{
      reason: "untrusted_project" | "target_unresolved" | "threshold_without_unit" | "open_items" | "option_switched" | "denied_call_ran" | "checks_not_started" | "unknown";
      text: string;
    }>;
  } | {
    outcome: "INVALID";
    verdict: string;
    claim: string;
    reasons: Array<string>;
    requirements: VerdictMadeV2Requirements;
    smallest: string | null;
    points_to: string | null;
    commit: string;
    key: VerdictMadeV2Key;
    why?: Array<{
      reason: "untrusted_project" | "target_unresolved" | "threshold_without_unit" | "open_items" | "option_switched" | "denied_call_ran" | "checks_not_started" | "unknown";
      text: string;
    }>;
  } | {
    outcome: "BLOCKED";
    verdict: string;
    claim: string;
    reasons: Array<string>;
    requirements: VerdictMadeV2Requirements;
    smallest: string | null;
    points_to: string | null;
    commit: string;
    key: VerdictMadeV2Key;
    why?: Array<{
      reason: "untrusted_project" | "target_unresolved" | "threshold_without_unit" | "open_items" | "option_switched" | "denied_call_ran" | "checks_not_started" | "unknown";
      text: string;
    }>;
  } | {
    outcome: "INCONCLUSIVE";
    verdict: string;
    claim: string;
    reasons: Array<string>;
    requirements: VerdictMadeV2Requirements;
    smallest: string | null;
    points_to: string | null;
    commit: string;
    key: VerdictMadeV2Key;
    why?: Array<{
      reason: "untrusted_project" | "target_unresolved" | "threshold_without_unit" | "open_items" | "option_switched" | "denied_call_ran" | "checks_not_started" | "unknown";
      text: string;
    }>;
  };
  evidence?: Array<string>;
}

export type VerdictMadeV3Requirements = Array<{
  req: string;
  outcome: "PASS" | "FAIL" | "INVALID" | "BLOCKED" | "INCONCLUSIVE" | "pending";
  check: string;
  depth: string;
  oracle: "code" | "model" | "person";
  runs: {
    clean: number;
    needed: number;
    counted: Array<string>;
  };
  smallest: string | null;
  points_to: string | null;
  evidence: Array<string>;
  proof: "statement" | "static_check" | "test_run" | "journey" | "decision";
  ask?: string;
}>;

export type VerdictMadeV3Key = {
  commit: string;
  doc_revisions: Array<string>;
  check_digests: Array<string>;
  state_digests: Array<string>;
  environment: string;
  tools: Array<string>;
};

/** verdict.made@3 */
export interface VerdictMadeV3 {
  v: 3;
  id: string;
  kind: "verdict.made";
  subject?: string;
  writer: "core";
  actor: string;
  scope: string;
  ts: number;
  seq?: bigint;
  log_pos?: number;
  data: {
    outcome: "PASS";
    verdict: string;
    claim: string;
    reasons: Array<string>;
    requirements: Array<{
      req: string;
      outcome: "PASS";
      check: string;
      depth: string;
      oracle: "code" | "model" | "person";
      runs: {
        clean: number;
        needed: number;
        counted: Array<string>;
      };
      smallest: string | null;
      points_to: string | null;
      evidence: Array<string>;
      proof: "statement" | "static_check" | "test_run" | "journey" | "decision";
      ask?: string;
    }>;
    smallest: string | null;
    points_to: string | null;
    commit: string;
    key: VerdictMadeV3Key;
    why?: Array<{
      reason: "untrusted_project" | "target_unresolved" | "threshold_without_unit" | "open_items" | "option_switched" | "denied_call_ran" | "checks_not_started" | "unknown";
      text: string;
    }>;
    directives?: Array<{
      file: string;
      line: number;
      directive: string;
      hid: Array<string>;
    }>;
  } | {
    outcome: "FAIL";
    verdict: string;
    claim: string;
    reasons: Array<string>;
    requirements: VerdictMadeV3Requirements;
    smallest: string | null;
    points_to: string | null;
    commit: string;
    key: VerdictMadeV3Key;
    why?: Array<{
      reason: "untrusted_project" | "target_unresolved" | "threshold_without_unit" | "open_items" | "option_switched" | "denied_call_ran" | "checks_not_started" | "unknown";
      text: string;
    }>;
    directives?: Array<{
      file: string;
      line: number;
      directive: string;
      hid: Array<string>;
    }>;
  } | {
    outcome: "INVALID";
    verdict: string;
    claim: string;
    reasons: Array<string>;
    requirements: VerdictMadeV3Requirements;
    smallest: string | null;
    points_to: string | null;
    commit: string;
    key: VerdictMadeV3Key;
    why?: Array<{
      reason: "untrusted_project" | "target_unresolved" | "threshold_without_unit" | "open_items" | "option_switched" | "denied_call_ran" | "checks_not_started" | "unknown";
      text: string;
    }>;
    directives?: Array<{
      file: string;
      line: number;
      directive: string;
      hid: Array<string>;
    }>;
  } | {
    outcome: "BLOCKED";
    verdict: string;
    claim: string;
    reasons: Array<string>;
    requirements: VerdictMadeV3Requirements;
    smallest: string | null;
    points_to: string | null;
    commit: string;
    key: VerdictMadeV3Key;
    why?: Array<{
      reason: "untrusted_project" | "target_unresolved" | "threshold_without_unit" | "open_items" | "option_switched" | "denied_call_ran" | "checks_not_started" | "unknown";
      text: string;
    }>;
    directives?: Array<{
      file: string;
      line: number;
      directive: string;
      hid: Array<string>;
    }>;
  } | {
    outcome: "INCONCLUSIVE";
    verdict: string;
    claim: string;
    reasons: Array<string>;
    requirements: VerdictMadeV3Requirements;
    smallest: string | null;
    points_to: string | null;
    commit: string;
    key: VerdictMadeV3Key;
    why?: Array<{
      reason: "untrusted_project" | "target_unresolved" | "threshold_without_unit" | "open_items" | "option_switched" | "denied_call_ran" | "checks_not_started" | "unknown";
      text: string;
    }>;
    directives?: Array<{
      file: string;
      line: number;
      directive: string;
      hid: Array<string>;
    }>;
  };
  evidence?: Array<string>;
}

/** verdict.outcome@1 */
export type VerdictOutcome = "PASS" | "FAIL" | "INVALID" | "BLOCKED" | "INCONCLUSIVE";

/** verdict.reason@1 */
export type VerdictReason = "untrusted_project" | "target_unresolved" | "threshold_without_unit" | "open_items" | "option_switched" | "denied_call_ran" | "checks_not_started" | "unknown";

/** verdict.stale@1 */
export interface VerdictStale {
  v: 1;
  id: string;
  kind: "verdict.stale";
  subject?: string;
  writer: "core";
  actor: string;
  scope: string;
  ts: number;
  seq?: bigint;
  log_pos?: number;
  data: {
    verdict: string;
    because: string;
  };
  evidence?: Array<string>;
}

export type VerdictRequirement = {
  req: string;
  outcome: "PASS" | "FAIL" | "INVALID" | "BLOCKED" | "INCONCLUSIVE" | "pending";
  check: string;
  depth: string;
  oracle: "code" | "model" | "person";
  runs: {
    clean: number;
    needed: number;
    counted: Array<string>;
  };
  smallest: string | null;
  points_to: string | null;
  evidence: Array<string>;
  proof: "statement" | "static_check" | "test_run" | "journey" | "decision";
  ask?: string;
};

export type VerdictPassed = {
  req: string;
  outcome: "PASS";
  check: string;
  depth: string;
  oracle: "code" | "model" | "person";
  runs: {
    clean: number;
    needed: number;
    counted: Array<string>;
  };
  smallest: string | null;
  points_to: string | null;
  evidence: Array<string>;
  proof: "statement" | "static_check" | "test_run" | "journey" | "decision";
  ask?: string;
};

export type VerdictKey = {
  commit: string;
  doc_revisions: Array<string>;
  check_digests: Array<string>;
  state_digests: Array<string>;
  environment: string;
  tools: Array<string>;
};

/** verdict@1 */
export type Verdict = {
  verdict: string;
  claim: string;
  outcome: "PASS";
  reasons: Array<string>;
  requirements: Array<VerdictPassed>;
  smallest: string | null;
  points_to: string | null;
  commit: string;
  key: VerdictKey;
  checkout: string;
} | {
  verdict: string;
  claim: string;
  outcome: "FAIL";
  reasons: Array<string>;
  requirements: Array<VerdictRequirement>;
  smallest: string | null;
  points_to: string | null;
  commit: string;
  key: VerdictKey;
  checkout: string;
} | {
  verdict: string;
  claim: string;
  outcome: "INVALID";
  reasons: Array<string>;
  requirements: Array<VerdictRequirement>;
  smallest: string | null;
  points_to: string | null;
  commit: string;
  key: VerdictKey;
  checkout: string;
} | {
  verdict: string;
  claim: string;
  outcome: "BLOCKED";
  reasons: Array<string>;
  requirements: Array<VerdictRequirement>;
  smallest: string | null;
  points_to: string | null;
  commit: string;
  key: VerdictKey;
  checkout: string;
} | {
  verdict: string;
  claim: string;
  outcome: "INCONCLUSIVE";
  reasons: Array<string>;
  requirements: Array<VerdictRequirement>;
  smallest: string | null;
  points_to: string | null;
  commit: string;
  key: VerdictKey;
  checkout: string;
};

/** waiver.ended@1 */
export interface WaiverEnded {
  v: 1;
  id: string;
  kind: "waiver.ended";
  writer: "core";
  actor: string;
  scope: string;
  ts: number;
  seq?: bigint;
  log_pos?: number;
  data: {
    waiver: string;
    why: "date" | "condition" | "revoked";
  };
  evidence?: Array<string>;
}

/** waiver.granted@1 */
export interface WaiverGranted {
  v: 1;
  id: string;
  kind: "waiver.granted";
  writer: "core";
  actor: string;
  scope: string;
  ts: number;
  seq?: bigint;
  log_pos?: number;
  data: {
    check: string;
    error: string;
    owner: string;
    approved_by: string;
    until?: number;
    condition?: string;
  };
  evidence?: Array<string>;
}

/** wiki.read@1 */
export interface WikiRead {
  v: 1;
  id: string;
  kind: "wiki.read";
  subject?: string;
  writer: string;
  actor: string;
  scope: string;
  ts: number;
  seq?: bigint;
  log_pos?: number;
  data: {
    source: string;
    count: number;
    last: string | null;
  };
  evidence?: Array<string>;
}

/** work.attempt@1 */
export interface WorkAttempt {
  v: 1;
  id: string;
  kind: "work.attempt";
  subject?: string;
  writer: "core";
  actor: string;
  scope: string;
  ts: number;
  seq?: bigint;
  log_pos?: number;
  data: {
    ask: string;
    step: "started" | "ended";
    issue: number;
    attempt: number;
    run: string;
    agent: string;
    model: string | null;
    worktree: string | null;
    branch: string | null;
    reason: string | null;
    cause: "none" | "PASS" | "landed with the budget window open" | "gave up its slot" | "replaced by you" | "sent back past its rounds" | "stalled" | "context full" | "plan window or spend cap" | "crashed or interrupted";
    verdict: string | null;
  };
  evidence?: Array<string>;
}

/** work.attempt@2 */
export interface WorkAttemptV2 {
  v: 2;
  id: string;
  kind: "work.attempt";
  subject?: string;
  writer: "core";
  actor: string;
  scope: string;
  ts: number;
  seq?: bigint;
  log_pos?: number;
  data: {
    ask: string;
    step: "started" | "ended";
    issue: number;
    attempt: number;
    run: string;
    agent: string;
    model: string | null;
    worktree: string | null;
    branch: string | null;
    reason: string | null;
    cause: "none" | "PASS" | "landed with the budget window open" | "landed with your call open" | "gave up its slot" | "replaced by you" | "sent back past its rounds" | "stalled" | "context full" | "plan window or spend cap" | "crashed or interrupted";
    verdict: string | null;
  };
  evidence?: Array<string>;
}

/** work.attempt@3 */
export interface WorkAttemptV3 {
  v: 3;
  id: string;
  kind: "work.attempt";
  subject?: string;
  writer: "core";
  actor: string;
  scope: string;
  ts: number;
  seq?: bigint;
  log_pos?: number;
  data: {
    ask: string;
    step: "started" | "ended";
    issue: number;
    attempt: number;
    run: string;
    agent: string;
    model: string | null;
    worktree: string | null;
    branch: string | null;
    reason: string | null;
    cause: "none" | "PASS" | "landed with the budget window open" | "landed with your call open" | "gave up its slot" | "replaced by you" | "sent back past its rounds" | "stalled" | "context full" | "plan window or spend cap" | "crashed or interrupted" | "passed in its race" | "replaced by a better score";
    verdict: string | null;
    brief: string | null;
    score: number | null;
    claim: string | null;
  };
  evidence?: Array<string>;
}

/** work.broke@1 */
export interface WorkBroke {
  v: 1;
  id: string;
  kind: "work.broke";
  subject?: string;
  writer: "core";
  actor: string;
  scope: string;
  ts: number;
  seq?: bigint;
  log_pos?: number;
  data: {
    ask: string;
    cause: "revert" | "follow_up_fix" | "is_it_done" | "issue";
  };
  evidence?: Array<string>;
}

/** work.compared@1 */
export interface WorkCompared {
  v: 1;
  id: string;
  kind: "work.compared";
  subject: string;
  writer: "core";
  actor: string;
  scope: string;
  ts: number;
  seq?: bigint;
  log_pos?: number;
  data: {
    ask: string;
    commit: string;
    reference: string;
    landed: Array<string>;
    job: string | null;
    run: string | null;
    requests: number;
    more: number;
    refused: string | null;
    candidates: Array<{
      key: string;
      request: string;
      answer: string | null;
      check: string | null;
      sha256: string | null;
      outcome: "proposed" | "dropped" | "kept";
      why: string | null;
      result: string | null;
      against: string | null;
      decision: string | null;
    }>;
  };
  evidence?: Array<string>;
}

/** work.delivery@1 */
export interface WorkDelivery {
  v: 1;
  id: string;
  kind: "work.delivery";
  subject?: string;
  writer: "core";
  actor: string;
  scope: string;
  ts: number;
  seq?: bigint;
  log_pos?: number;
  data: {
    key: string;
    task_ref: string;
    source: string;
    thread: string;
    phase: "recorded" | "asked" | "claimed" | "sent" | "tried" | "gone" | "refused" | "unknown";
    detail: unknown;
  };
  evidence?: Array<string>;
}

/** work.item@1 */
export interface WorkItem {
  source_id: string;
  link: string;
  title: string;
  body: string;
  criteria: Array<string>;
  authors: Array<{
    handle: string;
    role: "owner" | "collaborator" | "outside";
  }>;
  updated: string;
}

/** work.item@2 */
export interface WorkItemV2 {
  source_id: string;
  link: string;
  title: string;
  body: string;
  criteria: Array<string>;
  authors: Array<{
    handle: string;
    role: "owner" | "collaborator" | "outside";
    automated?: boolean;
  }>;
  updated: string;
}

/** work.left@1 */
export interface WorkLeft {
  v: 1;
  id: string;
  kind: "work.left";
  subject?: string;
  writer: "core";
  actor: string;
  scope: string;
  ts: number;
  seq?: bigint;
  log_pos?: number;
  data: {
    ask: string;
    issue: number;
    why: string | null;
  };
  evidence?: Array<string>;
}

/** work.notice@1 */
export interface WorkNotice {
  v: 1;
  id: string;
  kind: "work.notice";
  subject?: string;
  writer: "core";
  actor: string;
  scope: string;
  ts: number;
  seq?: bigint;
  log_pos?: number;
  data: {
    ask: string;
    from: number;
    to: number;
    landed: Array<number>;
    left: Array<{
      issue: number;
      word: string;
    }>;
    spent: {
      attempts: number;
      sessions: number;
      usd: number | null;
      tokens: number;
    };
  };
  evidence?: Array<string>;
}

/** work.read@1 */
export interface WorkRead {
  v: 1;
  id: string;
  kind: "work.read";
  subject?: string;
  writer: "core";
  actor: string;
  scope: string;
  ts: number;
  seq?: bigint;
  log_pos?: number;
  data: {
    source: string;
    position: string | null;
    state: unknown;
  };
  evidence?: Array<string>;
}

/** work.run@1 */
export interface WorkRun {
  v: 1;
  id: string;
  kind: "work.run";
  subject?: string;
  writer: "core";
  actor: string;
  scope: string;
  ts: number;
  seq?: bigint;
  log_pos?: number;
  data: {
    ask: string;
    step: "asked" | "paused";
    scope: string;
  };
  evidence?: Array<string>;
}

/** work.state@1 */
export interface WorkState {
  v: 1;
  id: string;
  kind: "work.state";
  subject?: string;
  writer: "core";
  actor: string;
  scope: string;
  ts: number;
  seq?: bigint;
  log_pos?: number;
  data: {
    ask: string;
    issue: number;
    word: "queued" | "working" | "says done" | "PASS" | "sent back" | "BLOCKED" | "INVALID" | "INCONCLUSIVE" | "needs you" | "stale" | "finished" | "closed" | "closed before the gate";
    waits_on: string | null;
    why: string;
  };
  evidence?: Array<string>;
}

/** workspace.created@1 */
export interface WorkspaceCreated {
  v: 1;
  id: string;
  kind: "workspace.created";
  writer: "core";
  actor: string;
  scope: string;
  ts: number;
  seq?: bigint;
  log_pos?: number;
  data: {
    workspace: string;
    folder: string;
    topic: string;
    task_ref: string | null;
  };
  evidence?: Array<string>;
}

/** workspace.moved@1 */
export interface WorkspaceMoved {
  v: 1;
  id: string;
  kind: "workspace.moved";
  writer: "core";
  actor: string;
  scope: string;
  ts: number;
  seq?: bigint;
  log_pos?: number;
  data: {
    workspace: string;
    folder: string;
    from: string;
  };
  evidence?: Array<string>;
}

/** workspace.task@1 */
export interface WorkspaceTask {
  v: 1;
  id: string;
  kind: "workspace.task";
  writer: "core";
  actor: string;
  scope: string;
  ts: number;
  seq?: bigint;
  log_pos?: number;
  data: {
    workspace: string;
    task: number;
    step: "entered" | "finished" | "filed";
    source_id: string;
    link: string;
    title: string;
    body: string;
    criteria: Array<string>;
    authors: Array<{
      handle: string;
      role: "owner" | "collaborator" | "outside";
    }>;
    updated: string;
    blocked_by: Array<number>;
    issue: number | null;
    commit: string | null;
    kept: string | null;
  };
  evidence?: Array<string>;
}

/** worktree.created@1 */
export interface WorktreeCreated {
  v: 1;
  id: string;
  kind: "worktree.created";
  subject?: string;
  writer: string;
  actor: string;
  scope: string;
  ts: number;
  seq?: bigint;
  log_pos?: number;
  data: {
    path: string;
    branch: string | null;
    owner: string;
    base: string;
  };
  evidence?: Array<string>;
}

/** worktree.removed@1 */
export interface WorktreeRemoved {
  v: 1;
  id: string;
  kind: "worktree.removed";
  subject?: string;
  writer: "app";
  actor: string;
  scope: string;
  ts: number;
  seq?: bigint;
  log_pos?: number;
  data: {
    path: string;
    branch: string | null;
    owner: string;
  };
  evidence?: Array<string>;
}
