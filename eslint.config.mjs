import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  // Override default ignores of eslint-config-next.
  globalIgnores([
    // Default ignores of eslint-config-next:
    ".next/**",
    "out/**",
    "build/**",
    "next-env.d.ts",
    // macOS AppleDouble sidecars — the project lives on an external volume,
    // so ._* files reappear on every Finder/tar touch and are not parseable.
    "**/._*",
    // The phone app is its own Expo project, with its own tooling.
    "mobile/**",
  ]),
]);

export default eslintConfig;
