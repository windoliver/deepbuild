export interface About {
  source: string;
  subject: { effect: string; target: { kind: string; ref: string; owner: string }; change: null };
  question: string;
  options: [string, string];
}
