export default {
  extends: ['stylelint-config-standard'],
  plugins: ['stylelint-use-logical'],
  ignoreFiles: ['**/dist/**', 'tmp/**', 'test-results/**'],
  rules: {
    // margin-inline and padding-block, not margin-left and padding-top.
    'csstools/use-logical': 'always',
    // Rules are grouped by the part of the page that they are for, which is not the order of specificity.
    'no-descending-specificity': null,
  },
};
