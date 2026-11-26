const fs = require('fs');
const path = require('path');
const {
  withDangerousMod,
  withGradleProperties,
  withProjectBuildGradle,
} = require('expo/config-plugins');

const CMAKE_POOLS_MARKER = '// @cadence/withGradleMemoryConfig:cmake-job-pools';

const CMAKE_POOLS_SCRIPT = `\
# Restrict Ninja C++ compile/link concurrency inside every native module
# (Skia, Reanimated, Worklets, App) to prevent OOM kills on 15.6 GB EAS builders.
set_property(GLOBAL PROPERTY JOB_POOLS compile_pool=2 link_pool=1)
set(CMAKE_JOB_POOL_COMPILE compile_pool)
set(CMAKE_JOB_POOL_LINK link_pool)
`;

const ROOT_BUILD_GRADLE_SNIPPET = `
${CMAKE_POOLS_MARKER}
subprojects { subproject ->
  def applyCmakePools = {
    def cmakeIncludeFile = new File(rootDir, "cmake/android_job_pools.cmake")
    if (!cmakeIncludeFile.exists()) return
    def cmakeIncludePath = cmakeIncludeFile.absolutePath.replace('\\\\', '/')
    def androidExt = subproject.extensions.findByName("android")
    if (androidExt != null) {
      androidExt.defaultConfig {
        externalNativeBuild {
          cmake {
            arguments("-DCMAKE_PROJECT_INCLUDE=" + cmakeIncludePath)
          }
        }
      }
    }
  }
  subproject.plugins.withId("com.android.application") { applyCmakePools() }
  subproject.plugins.withId("com.android.library") { applyCmakePools() }
}
`;

function upsertGradleProperty(properties, key, value) {
  const existing = properties.find((item) => item.type === 'property' && item.key === key);
  if (existing) {
    existing.value = value;
  } else {
    properties.push({ type: 'property', key, value });
  }
}

module.exports = function withGradleMemoryConfig(config) {
  config = withGradleProperties(config, (cfg) => {
    upsertGradleProperty(
      cfg.modResults,
      'org.gradle.jvmargs',
      '-Xmx3072m -XX:MaxMetaspaceSize=768m -XX:+HeapDumpOnOutOfMemoryError -Dfile.encoding=UTF-8'
    );
    upsertGradleProperty(
      cfg.modResults,
      'kotlin.daemon.jvmargs',
      '-Xmx1280m -XX:MaxMetaspaceSize=384m -Dfile.encoding=UTF-8'
    );
    upsertGradleProperty(cfg.modResults, 'org.gradle.parallel', 'false');
    upsertGradleProperty(cfg.modResults, 'org.gradle.workers.max', '1');
    upsertGradleProperty(cfg.modResults, 'org.gradle.caching', 'true');
    return cfg;
  });

  config = withDangerousMod(config, [
    'android',
    async (cfg) => {
      const cmakeDir = path.join(cfg.modRequest.platformProjectRoot, 'cmake');
      await fs.promises.mkdir(cmakeDir, { recursive: true });
      await fs.promises.writeFile(
        path.join(cmakeDir, 'android_job_pools.cmake'),
        CMAKE_POOLS_SCRIPT,
        'utf8'
      );
      return cfg;
    },
  ]);

  config = withProjectBuildGradle(config, (cfg) => {
    if (cfg.modResults.language !== 'groovy') {
      throw new Error('withGradleMemoryConfig expected Groovy android/build.gradle.');
    }
    if (!cfg.modResults.contents.includes(CMAKE_POOLS_MARKER)) {
      cfg.modResults.contents = `${cfg.modResults.contents.trimEnd()}\n${ROOT_BUILD_GRADLE_SNIPPET}`;
    }
    return cfg;
  });

  return config;
};
