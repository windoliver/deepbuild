export const texTokens = (source: string): string[] => source.match(/\\[A-Za-z]+|\\[^A-Za-z]|\S/g) ?? [];

export const displayFormula = (upper: number, shift: number): string =>
  `\\begin{aligned} F_1 &= \\int_0^{${upper}} \\frac{\\sqrt{x^2+${shift}}}{1+\\frac{1}{x}} dx \\\\ A &= \\begin{pmatrix} \\sqrt{a} & \\frac{b}{c} \\\\ d & e \\end{pmatrix} \\end{aligned}`;

export const distinctFormula = (i: number): string => displayFormula(100 + (i % 900), 100 + (Math.floor(i / 900) % 900));

export const paramsOfParts = (parts: readonly string[], macros: readonly string[] = []) => ({
  syntax: 'latex_math', parts: parts.map((source) => ({ source })), display: true, font: 'new_computer_modern_math', macros: [...macros],
});

export const quantile = (values: readonly number[], q: number): number => {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.max(0, Math.ceil(q * sorted.length) - 1)]!;
};

export const CORPUS: Record<string, string[]> = {
  pythagoras: ['a^2', '+', 'b^2', '=', 'c^2'],
  quadratic: ['x =', '\\frac{-b \\pm \\sqrt{b^2 - 4ac}}{2a}'],
  integral: ['\\int_{0}^{1}', 'x^{2}\\,dx', '=', '\\frac{1}{3}'],
  series: ['\\sum_{n=1}^{\\infty}', '\\frac{1}{n^2}', '=', '\\frac{\\pi^2}{6}'],
  determinant: ['\\det', '\\begin{pmatrix} a & b \\\\ c & d \\end{pmatrix}', '=', 'ad-bc'],
  delimiters: ['\\left( \\frac{a}{b} \\right)', '+', '\\hat{x}', '+', '\\vec{v}'],
};
