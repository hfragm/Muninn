// The phone app's own lint config. The website's eslint.config.mjs one level up
// ignores mobile/ entirely, so this file must exist for `npx expo lint` to run.
const { defineConfig } = require("eslint/config")
const expoConfig = require("eslint-config-expo/flat")

module.exports = defineConfig([
  expoConfig,
  {
    ignores: ["dist/*", "android/*", "**/._*"],
  },
])
