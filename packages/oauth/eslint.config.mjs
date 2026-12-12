// eslint.config.mjs (ESM via the .mjs extension; package.json has no "type").
// The base rules are core's (packages/core/eslint.config.mjs).
import eslintPluginTs from "@typescript-eslint/eslint-plugin";
import parserTs from "@typescript-eslint/parser";

export default [
  {
    ignores: ["**/dist/**", "**/build/**", "node_modules/**", "coverage/**"],
  },
  {
    files: ["**/*.ts"],
    languageOptions: {
      parser: parserTs,
      parserOptions: {
        ecmaVersion: "latest",
        sourceType: "module",
      },
      globals: {
        require: "readonly",
        module: "readonly",
        process: "readonly",
        __dirname: "readonly",
      },
    },
    plugins: {
      "@typescript-eslint": eslintPluginTs,
    },
    rules: {
      semi: ["error", "always"],
      quotes: ["error", "double"],
      "no-console": "off",
      // A leading underscore marks a deliberately unused name.
      "@typescript-eslint/no-unused-vars": [
        "warn",
        {
          argsIgnorePattern: "^_",
          varsIgnorePattern: "^_",
          caughtErrorsIgnorePattern: "^_",
          destructuredArrayIgnorePattern: "^_",
          // `const { omitted, ...rest } = value` drops a key on purpose.
          ignoreRestSiblings: true,
        },
      ],
      "@typescript-eslint/no-explicit-any": "warn",
    },
  },
  // Everything the package uses from core goes through src/core.ts, so the list
  // of what it depends on stays in one place.
  {
    files: ["src/**/*.ts"],
    ignores: ["src/core.ts", "src/**/*.test.ts", "src/testing/**"],
    rules: {
      "no-restricted-imports": [
        "error",
        {
          patterns: [
            {
              group: ["@meghjs/core", "@meghjs/core/*"],
              message: "Import core through ./core.",
            },
          ],
        },
      ],
    },
  },
];
