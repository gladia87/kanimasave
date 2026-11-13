// @ts-check
/**
 * ESLint de los frontends (web de gestión y PWA de campo).
 *
 * - TypeScript: reglas recomendadas de typescript-eslint, más las que dependen de tipos y
 *   protegen el flujo offline (promesas sin gestionar, promesas en manejadores).
 * - Angular: buenas prácticas de angular-eslint (prefijo `cnp`, OnPush, signals…).
 * - Plantillas: reglas recomendadas y de ACCESIBILIDAD (WCAG 2.2 AA es requisito del proyecto).
 *
 * La API usa oxlint (ver apps/api/package.json). Ejecutar: `pnpm lint`.
 */
import eslint from '@eslint/js';
import angular from 'angular-eslint';
import tseslint from 'typescript-eslint';

const FRONTENDS = ['apps/admin-web', 'apps/field-pwa'];

export default tseslint.config(
  {
    ignores: [
      '**/node_modules/**',
      '**/dist/**',
      '**/.angular/**',
      '**/www/**',
      'apps/admin-web/public/**',
      'apps/admin-web/src/styles/**',
      'apps/api/**',
      'packages/**',
      'e2e/**',
      'tools/**',
      'docs/**',
      'infra/**',
    ],
  },
  {
    files: FRONTENDS.map((a) => `${a}/src/**/*.ts`),
    extends: [
      eslint.configs.recommended,
      ...tseslint.configs.recommended,
      ...tseslint.configs.stylistic,
      ...angular.configs.tsRecommended,
    ],
    processor: angular.processInlineTemplates,
    languageOptions: {
      parserOptions: {
        project: FRONTENDS.flatMap((a) => [`${a}/tsconfig.app.json`, `${a}/tsconfig.spec.json`]),
        tsconfigRootDir: import.meta.dirname,
      },
    },
    rules: {
      '@angular-eslint/component-selector': [
        'error',
        { type: 'element', prefix: ['cnp', 'app'], style: 'kebab-case' },
      ],
      '@angular-eslint/directive-selector': [
        'error',
        { type: 'attribute', prefix: 'cnp', style: 'camelCase' },
      ],
      '@angular-eslint/prefer-on-push-component-change-detection': 'error',
      '@angular-eslint/prefer-signals': 'error',
      '@angular-eslint/no-async-lifecycle-method': 'error',
      // Flujo offline: ninguna promesa puede quedar sin esperar ni marcar con `void`.
      '@typescript-eslint/no-floating-promises': 'error',
      '@typescript-eslint/no-misused-promises': ['error', { checksVoidReturn: { attributes: false } }],
      '@typescript-eslint/consistent-type-imports': ['error', { fixStyle: 'inline-type-imports' }],
      '@typescript-eslint/no-unused-vars': ['error', { argsIgnorePattern: '^_', varsIgnorePattern: '^_' }],
      'no-console': ['error', { allow: ['warn', 'error', 'info'] }],
      eqeqeq: ['error', 'smart'],
    },
  },
  {
    files: FRONTENDS.map((a) => `${a}/src/**/*.spec.ts`),
    rules: {
      '@typescript-eslint/no-non-null-assertion': 'off',
    },
  },
  {
    files: FRONTENDS.map((a) => `${a}/src/**/*.html`),
    extends: [...angular.configs.templateRecommended, ...angular.configs.templateAccessibility],
    rules: {
      '@angular-eslint/template/prefer-control-flow': 'error',
      '@angular-eslint/template/prefer-self-closing-tags': 'error',
      '@angular-eslint/template/no-any': 'warn',
      '@angular-eslint/template/button-has-type': 'error',
    },
  },
);
