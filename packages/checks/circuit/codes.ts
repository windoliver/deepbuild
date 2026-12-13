export const CODES = {
  'circuit.drawn.symbol': {
    meaning: 'A part the diagram shows has no symbol or more than one, a part its parts leave out has one, or a symbol draws no part of the circuit.',
    fix: 'Draw each part the diagram shows with one symbol, from the circuit the diagram names.',
  },
  'circuit.drawn.wire': {
    meaning: 'A drawn wire joins terminals the circuit gives different nodes, or terminals one node joins aren\'t all joined by drawn wire.',
    fix: 'Join each pair of terminals by wire exactly when the circuit gives them one node: patch the wire back, or change the circuit.',
  },
  'circuit.drawn.through': {
    meaning: 'A wire runs through a symbol it doesn\'t end at.',
    fix: 'Give the diagram more room, or let its layout place the parts again.',
  },
  'circuit.drawn.overlap': {
    meaning: 'Two symbols overlap.',
    fix: 'Give the diagram more room, or let its layout place the parts again.',
  },
  'circuit.drawn.state': {
    meaning: 'At the step named, a part draws a state other than its on: open, closed, or a changeover\'s way.',
    fix: 'Draw the part\'s state from its own on in the circuit\'s solve, not from a control or another part.',
  },
  'circuit.drawn.arrow': {
    meaning: 'At the step named, a wire draws an arrow while it carries no current, or none while it carries current.',
    fix: 'Draw the wire\'s arrow from the current of the part it leads to, at the step drawn.',
  },
} as const;
export type Code = keyof typeof CODES;
