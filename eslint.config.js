import perfectionist from 'eslint-plugin-perfectionist';
import tseslint from 'typescript-eslint';

const app = (name) => `@holodori/${name}`;
const apps = ['account', 'api', 'game-gateway', 'web'];

export default [
  { ignores: ['**/dist/**', '**/.nuxt/**', '**/.output/**', 'docs/design/**'] },
  ...tseslint.configs.recommended,
  {
    plugins: { perfectionist },
    rules: {
      'perfectionist/sort-imports': 'error',
      'perfectionist/sort-interfaces': 'error',
      'perfectionist/sort-named-exports': 'error',
      'perfectionist/sort-named-imports': 'error',
      'perfectionist/sort-object-types': 'error',
    },
  },
  // Dependency direction (docs/architecture.md): apps depend on packages,
  // never on each other; packages never depend on apps; core depends on no
  // other workspace package.
  ...apps.map((name) => ({
    files: [`apps/${name}/**/*.{js,ts}`],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              regex: `^(?:${apps
                .filter((other) => other !== name)
                .map(app)
                .join('|')})(?:$|/)|(?:^|/)apps/`,
              message: 'An app must not import another app.',
            },
          ],
        },
      ],
    },
  })),
  {
    files: ['packages/**/*.{js,ts}'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              regex: `^(?:${apps.map(app).join('|')})(?:$|/)|(?:^|/)apps/`,
              message: 'Packages must not import apps.',
            },
          ],
        },
      ],
    },
  },
  {
    files: ['packages/core/**/*.{js,ts}'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              regex: '^@holodori/(?!core(?:$|/))|(?:^|/)apps/',
              message:
                '@holodori/core must not depend on other workspace packages.',
            },
          ],
        },
      ],
    },
  },
];
