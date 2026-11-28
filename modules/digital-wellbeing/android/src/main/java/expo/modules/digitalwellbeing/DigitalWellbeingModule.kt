package expo.modules.digitalwellbeing

import android.Manifest
import android.annotation.SuppressLint
import android.app.AppOpsManager
import android.app.usage.UsageEvents
import android.app.usage.UsageStatsManager
import android.content.ActivityNotFoundException
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.net.Uri
import android.os.Build
import android.os.Process
import android.provider.Settings
import expo.modules.kotlin.exception.Exceptions
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import java.time.Instant
import java.time.ZoneId
import java.time.temporal.ChronoUnit

/**
 * Reads UsageStatsManager events and returns ONLY per-hour aggregates to JS.
 * Package names, per-app timelines and installed-app lists never leave this file.
 */
class DigitalWellbeingModule : Module() {
  private val context: Context
    get() = appContext.reactContext ?: throw Exceptions.ReactContextLost()

  override fun definition() = ModuleDefinition {
    Name("DigitalWellbeing")

    Function("hasUsageAccessPermission") {
      return@Function hasUsageAccess()
    }

    Function("openUsageAccessSettings") {
      openSettings()
    }

    AsyncFunction("getHourlyUsageBuckets") { startMs: Double, endMs: Double, distractionPackages: List<String> ->
      return@AsyncFunction hourlyBuckets(startMs, endMs, distractionPackages.toHashSet())
    }
  }

  private fun hasUsageAccess(): Boolean {
    val appOps = context.getSystemService(Context.APP_OPS_SERVICE) as AppOpsManager
    val mode = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
      appOps.unsafeCheckOpNoThrow(AppOpsManager.OPSTR_GET_USAGE_STATS, Process.myUid(), context.packageName)
    } else {
      @Suppress("DEPRECATION")
      appOps.checkOpNoThrow(AppOpsManager.OPSTR_GET_USAGE_STATS, Process.myUid(), context.packageName)
    }
    // MODE_DEFAULT means "defer to the manifest permission grant" on some OEM builds
    if (mode == AppOpsManager.MODE_DEFAULT) {
      return context.checkCallingOrSelfPermission(Manifest.permission.PACKAGE_USAGE_STATS) ==
        PackageManager.PERMISSION_GRANTED
    }
    return mode == AppOpsManager.MODE_ALLOWED
  }

  private fun openSettings() {
    val attempts = listOf(
      Intent(Settings.ACTION_USAGE_ACCESS_SETTINGS, Uri.fromParts("package", context.packageName, null)),
      Intent(Settings.ACTION_USAGE_ACCESS_SETTINGS),
      Intent(Settings.ACTION_SETTINGS),
    )
    for (intent in attempts) {
      try {
        context.startActivity(intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
        return
      } catch (e: ActivityNotFoundException) {
        // try the next, more general screen
      }
    }
  }

  @SuppressLint("InlinedApi") // event-type ints are compile-time constants; on older APIs they simply never occur
  @Suppress("DEPRECATION") // MOVE_TO_FOREGROUND/BACKGROUND == ACTIVITY_RESUMED/PAUSED and exist on every API level
  private fun hourlyBuckets(startMs: Double, endMs: Double, distractionPackages: Set<String>): List<Map<String, Any>> {
    if (!(endMs > startMs) || !hasUsageAccess()) return emptyList()
    val start = startMs.toLong()
    val end = minOf(endMs.toLong(), System.currentTimeMillis())
    if (end <= start) return emptyList()

    val zone = ZoneId.systemDefault()
    val totalMs = LongArray(24)
    val distractionMs = LongArray(24)
    val unlocks = IntArray(24)
    val screenOns = IntArray(24)
    var sawKeyguard = false

    fun hourOf(ms: Long) = Instant.ofEpochMilli(ms).atZone(zone).hour

    fun addSession(pkg: String, from: Long, to: Long) {
      val isDistraction = pkg in distractionPackages
      var cursor = maxOf(from, start)
      val stop = minOf(to, end)
      while (cursor < stop) {
        val local = Instant.ofEpochMilli(cursor).atZone(zone)
        val nextHour = local.truncatedTo(ChronoUnit.HOURS).plusHours(1).toInstant().toEpochMilli()
        val sliceEnd = minOf(stop, nextHour)
        totalMs[local.hour] += sliceEnd - cursor
        if (isDistraction) distractionMs[local.hour] += sliceEnd - cursor
        cursor = sliceEnd
      }
    }

    // One foreground timeline: at most one activity is "current", so minutes never double count.
    var curPkg: String? = null
    var curClass: String? = null
    var curSince = 0L
    var sawResume = false

    fun closeCurrent(at: Long) {
      curPkg?.let { addSession(it, curSince, at) }
      curPkg = null
      curClass = null
    }

    val events = (context.getSystemService(Context.USAGE_STATS_SERVICE) as UsageStatsManager).queryEvents(start, end)
    val event = UsageEvents.Event()
    while (events.hasNextEvent()) {
      events.getNextEvent(event)
      val t = event.timeStamp
      when (event.eventType) {
        UsageEvents.Event.MOVE_TO_FOREGROUND -> {
          closeCurrent(t)
          curPkg = event.packageName
          curClass = event.className
          curSince = t
          sawResume = true
        }
        UsageEvents.Event.MOVE_TO_BACKGROUND -> {
          if (curPkg == event.packageName && curClass == event.className) {
            closeCurrent(t)
          } else if (!sawResume && curPkg == null) {
            // Pause before any resume: this app was already in front when the window opened
            addSession(event.packageName, start, t)
          }
          sawResume = true
        }
        UsageEvents.Event.SCREEN_NON_INTERACTIVE, UsageEvents.Event.DEVICE_SHUTDOWN -> closeCurrent(t)
        UsageEvents.Event.KEYGUARD_HIDDEN -> {
          sawKeyguard = true
          unlocks[hourOf(t)]++
        }
        UsageEvents.Event.SCREEN_INTERACTIVE -> screenOns[hourOf(t)]++
      }
    }
    closeCurrent(end)

    // Devices without a lock screen never emit KEYGUARD_HIDDEN; count screen-ons as pickups there
    val pickups = if (sawKeyguard) unlocks else screenOns
    return (0 until 24)
      .filter { totalMs[it] > 0 || pickups[it] > 0 }
      .map {
        mapOf(
          "hour" to it,
          "totalForegroundMinutes" to totalMs[it] / 60_000.0,
          "distractionMinutes" to distractionMs[it] / 60_000.0,
          "pickupCount" to pickups[it],
        )
      }
  }
}
