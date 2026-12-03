// Keeps MainActivity alive when the system font size or display density
// changes: without these in configChanges Android recreated the activity,
// which remounted navigation (dev banner « linking configured in multiple
// places ») and dropped the screen in use back to Home.
const { withAndroidManifest } = require("expo/config-plugins")

const EXTRA = ["fontScale", "density"]

module.exports = function withConfigChanges(config) {
  return withAndroidManifest(config, (cfg) => {
    const app = cfg.modResults.manifest.application?.[0]
    const main = app?.activity?.find((a) => a.$["android:name"] === ".MainActivity")
    if (main) {
      const current = (main.$["android:configChanges"] ?? "").split("|").filter(Boolean)
      main.$["android:configChanges"] = [...new Set([...current, ...EXTRA])].join("|")
    }
    return cfg
  })
}
