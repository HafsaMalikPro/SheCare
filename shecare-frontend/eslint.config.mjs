import next from 'eslint-config-next';

export default [
  ...next,
  { ignores: ['.next*.nosync/**', '.next-e2e.nosync/**', 'qa-results/**', 'coverage/**', 'test-results/**', 'playwright-report/**'] },
  { rules: { 'react/no-unescaped-entities': 'off' } },
];
