import js from "@eslint/js";
import prettier from "eslint-config-prettier";
import tseslint from "typescript-eslint";

export default tseslint.config(
  {
    ignores: [
      "**/dist/**",
      "**/build/**",
      "**/coverage/**",
      "**/node_modules/**",
      "**/*.tsbuildinfo",
    ],
  },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  {
    files: ["**/*.ts", "**/*.tsx"],
    languageOptions: {
      parserOptions: {
        ecmaVersion: "latest",
        sourceType: "module",
      },
    },
    rules: {
      "@typescript-eslint/no-unused-vars": [
        "error",
        {
          argsIgnorePattern: "^_",
          varsIgnorePattern: "^_",
        },
      ],
      "@typescript-eslint/consistent-type-imports": [
        "error",
        {
          prefer: "type-imports",
          fixStyle: "inline-type-imports",
        },
      ],
    },
  },
  {
    // Enforce platform independence in core/domain/learning/shared packages.
    files: [
      "packages/domain/**/*.ts",
      "packages/core/**/*.ts",
      "packages/learning/**/*.ts",
      "packages/shared/**/*.ts",
    ],
    rules: {
      "no-restricted-globals": [
        "error",
        "window",
        "document",
        "navigator",
        "HTMLElement",
        "MutationObserver",
        "localStorage",
        "sessionStorage",
        "indexedDB",
        "chrome",
      ],
      "no-restricted-imports": [
        "error",
        {
          patterns: [
            {
              group: ["react", "react-*", "webextension-polyfill", "@curate/adapters*"],
              message:
                "Shared domain, core, learning, and utility packages must remain independent of browser, DOM, and UI frameworks.",
            },
          ],
        },
      ],
    },
  },
  {
    files: ["**/*.mjs", "**/scripts/**/*.ts"],
    languageOptions: {
      globals: {
        console: "readonly",
        process: "readonly",
      },
    },
  },
  prettier,
);
