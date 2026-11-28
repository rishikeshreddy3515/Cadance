const { AndroidConfig, withAndroidManifest } = require('expo/config-plugins');

const PERMISSION = 'android.permission.PACKAGE_USAGE_STATS';

/** Adds PACKAGE_USAGE_STATS (a protected, Settings-granted permission) with lint's ProtectedPermissions ignored. */
function addUsageStatsPermission(androidManifest) {
  AndroidConfig.Manifest.ensureToolsAvailable(androidManifest);
  const manifest = androidManifest.manifest;
  manifest['uses-permission'] = manifest['uses-permission'] || [];
  let entry = manifest['uses-permission'].find((p) => p.$ && p.$['android:name'] === PERMISSION);
  if (!entry) {
    entry = { $: { 'android:name': PERMISSION } };
    manifest['uses-permission'].push(entry);
  }
  entry.$['tools:ignore'] = 'ProtectedPermissions';
  return androidManifest;
}

module.exports = function withUsageStatsPermission(config) {
  return withAndroidManifest(config, (cfg) => {
    addUsageStatsPermission(cfg.modResults);
    return cfg;
  });
};
module.exports.addUsageStatsPermission = addUsageStatsPermission;
