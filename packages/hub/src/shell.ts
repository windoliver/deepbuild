/** One argument to a POSIX shell, including whitespace and single quotes. */
export const shellQuote = (value: string): string => `'${value.replaceAll("'", "'\\''")}'`;
export const fields = (printed: string): string[][] => printed.split('\n').map((l) => l.split('\t'));
