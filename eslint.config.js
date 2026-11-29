import antfu from '@antfu/eslint-config'

// Same setup as TIM (~/Work/TIM).
export default antfu(
  {
    formatters: true,
    vue: true,
    typescript: true,
    // Plans and notes, not code.
    ignores: ['docs/**'],
  },
  {
    files: ['**/*.vue'],
    rules: {
      'vue/operator-linebreak': ['error', 'before'],
      'vue/component-name-in-template-casing': ['error', 'kebab-case', {
        registeredComponentsOnly: false,
        ignores: [],
      }],
      // Vuetify's table slots are named after columns: #item.name is a name, not a modifier.
      'vue/valid-v-slot': ['error', { allowModifiers: true }],
    },
  },
  {
    rules: {
      'style/semi': ['error', 'never'],
      'no-console': 'off',
      'arrow-parens': ['error', 'as-needed'],
      'ts/ban-ts-comment': 'off',
      'style/eol-last': 'off',
      'style/arrow-parens': 'off',
      'unused-imports/no-unused-vars': 'warn',
      'node/prefer-global/process': 'off',
      'regexp/no-unused-capturing-group': ['error', { fixable: true }],
      'import/no-duplicates': 'off',
      'import/no-self-import': 'off',
      // Tests run on node:test (no vitest dependency).
      'test/no-import-node-test': 'off',
      // Dense code on purpose: not one item per line in every array/object.
      'antfu/reasonable-newline': 'off',
    },
  },
)
