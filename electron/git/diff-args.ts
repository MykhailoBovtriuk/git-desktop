// Longer than any file, yet git's 2 × context sum still fits the 32-bit long it is built with on Windows.
const WHOLE_FILE = 1_000_000_000;

export const diffArgs = (ignoreWhitespace: boolean, wholeFile: boolean): string[] => [
  ...(ignoreWhitespace ? ['-w'] : []),
  ...(wholeFile ? [`--unified=${WHOLE_FILE}`] : []),
];
