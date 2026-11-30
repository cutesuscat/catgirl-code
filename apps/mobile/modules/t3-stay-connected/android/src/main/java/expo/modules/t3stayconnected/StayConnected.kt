package expo.modules.t3stayconnected

import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.os.Build
import android.os.Handler
import android.os.Looper
import android.os.SystemClock
import android.util.Log
import androidx.core.app.NotificationCompat
import androidx.core.app.NotificationManagerCompat
import androidx.core.content.ContextCompat

/** What JS last reported: the setting, the machines, and the notification's text in her language. */
data class StayConfig(
  val mode: StayMode,
  /** Enabled machines; leaving the app with none starts nothing. */
  val machines: Int,
  val agentWorking: Boolean,
  val channelName: String,
  val title: String,
  val text: String,
  val disconnectLabel: String
) {
  companion object {
    val OFF = StayConfig(StayMode.OFF, 0, false, "Staying connected", "Staying connected", "", "Disconnect")
  }
}

class StayConnectedDisconnectReceiver : BroadcastReceiver() {
  override fun onReceive(context: Context, intent: Intent) {
    StayConnected.end(context.applicationContext, "disconnect")
  }
}

/**
 * Catgirl Code: keeps the app's connections alive for a while after she leaves it. Android 15
 * blocks a cached app's network seconds after it leaves the screen, so without a foreground
 * service every return reconnects every machine. JS decides nothing here: it reports its
 * settings, hears when the window ends, closes its connections, then calls [release].
 */
object StayConnected {
  private const val TAG = "T3StayConnected"
  const val CHANNEL = "stay-connected"
  const val NOTIFICATION_ID = 73002
  // How long JS gets to close its connections cleanly before the service stops anyway.
  private const val RELEASE_GRACE_MS = 5_000L

  private val handler = Handler(Looper.getMainLooper())
  private var appContext: Context? = null

  @Volatile var config: StayConfig = StayConfig.OFF
    private set

  /** Set while the JS runtime listens; it receives the reason a window ended. */
  @Volatile var listener: ((String) -> Unit)? = null

  /** A window is open: the service was started for this visit to the background. */
  @Volatile var holding = false
    private set
  private var ending = false
  private var startedAt = 0L

  private val checkWindow = Runnable { appContext?.let { evaluate(it) } }
  private val forceRelease = Runnable { appContext?.let { stop(it) } }

  @Synchronized
  fun configure(context: Context, next: StayConfig) {
    appContext = context.applicationContext
    val previous = config
    config = next
    if (!holding) return
    if (next.mode == StayMode.OFF) {
      end(context, "off")
      return
    }
    if (next != previous) {
      refreshNotification(context)
      evaluate(context)
    }
  }

  /** The activity is pausing, still visible, so Android allows a foreground service to start. */
  @Synchronized
  fun onLeave(context: Context) {
    appContext = context.applicationContext
    if (holding || !StayWindow.startsOnLeave(config.mode, config.machines)) return
    try {
      ContextCompat.startForegroundService(context, Intent(context, StayConnectedService::class.java))
    } catch (error: RuntimeException) {
      // ForegroundServiceStartNotAllowedException and friends: the app falls back to its grace.
      Log.w(TAG, "Could not start the stay-connected service", error)
      return
    }
    holding = true
    ending = false
    startedAt = SystemClock.elapsedRealtime()
    evaluate(context)
  }

  /** Back on screen: connections are the app's own again. */
  @Synchronized
  fun onReturn(context: Context) {
    if (!holding) return
    stop(context)
  }

  /** Ends the window: JS closes its connections and then releases, or the service stops anyway. */
  @Synchronized
  fun end(context: Context, reason: String) {
    appContext = context.applicationContext
    if (!holding || ending) return
    ending = true
    handler.removeCallbacks(checkWindow)
    val listener = listener
    if (listener == null) {
      stop(context)
      return
    }
    listener(reason)
    handler.postDelayed(forceRelease, RELEASE_GRACE_MS)
  }

  /** JS has closed its connections. */
  @Synchronized
  fun release(context: Context) {
    if (holding) stop(context)
  }

  @Synchronized
  fun onServiceFailed(context: Context) {
    if (!holding) return
    holding = false
    ending = false
    handler.removeCallbacks(checkWindow)
    handler.removeCallbacks(forceRelease)
    Log.w(TAG, "The stay-connected service could not enter the foreground")
    listener?.invoke("failed")
    context.stopService(Intent(context, StayConnectedService::class.java))
  }

  private fun stop(context: Context) {
    holding = false
    ending = false
    handler.removeCallbacks(checkWindow)
    handler.removeCallbacks(forceRelease)
    context.stopService(Intent(context, StayConnectedService::class.java))
  }

  private fun remainingMs(): Long? = StayWindow.remainingMs(
    config.mode,
    SystemClock.elapsedRealtime() - startedAt,
    config.agentWorking
  )

  @Synchronized
  private fun evaluate(context: Context) {
    if (!holding || ending) return
    handler.removeCallbacks(checkWindow)
    val remaining = remainingMs()
    when {
      remaining == null -> Unit
      remaining <= 0L -> end(context, "time")
      else -> handler.postDelayed(checkWindow, remaining)
    }
  }

  fun createChannel(context: Context) {
    if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return
    val channel = NotificationChannel(
      CHANNEL,
      config.channelName,
      NotificationManager.IMPORTANCE_LOW
    ).apply {
      setSound(null, null)
      enableVibration(false)
      setShowBadge(false)
    }
    context.getSystemService(NotificationManager::class.java).createNotificationChannel(channel)
  }

  fun notification(context: Context): android.app.Notification {
    createChannel(context)
    val current = config
    val builder = NotificationCompat.Builder(context, CHANNEL)
      .setSmallIcon(smallIcon(context))
      .setContentTitle(current.title)
      .setContentText(current.text)
      .setOngoing(true)
      .setSilent(true)
      .setOnlyAlertOnce(true)
      .setPriority(NotificationCompat.PRIORITY_LOW)
      .setCategory(NotificationCompat.CATEGORY_SERVICE)
      .setVisibility(NotificationCompat.VISIBILITY_PUBLIC)
      .setShowWhen(false)
    openApp(context)?.let { builder.setContentIntent(it) }
    builder.addAction(0, current.disconnectLabel, disconnect(context))
    val remaining = if (holding) remainingMs() else null
    if (remaining != null && remaining > 0L) {
      // Counts down to the end of the window.
      builder.setWhen(System.currentTimeMillis() + remaining)
        .setShowWhen(true)
        .setUsesChronometer(true)
        .setChronometerCountDown(true)
    }
    return builder.build()
  }

  private fun refreshNotification(context: Context) {
    try {
      NotificationManagerCompat.from(context).notify(NOTIFICATION_ID, notification(context))
    } catch (_: SecurityException) {
      // Notifications are off; the service runs without a visible notification.
    }
  }

  private fun smallIcon(context: Context): Int {
    val appIcon = context.resources.getIdentifier("notification_icon", "drawable", context.packageName)
    return if (appIcon != 0) appIcon else context.applicationInfo.icon
  }

  private fun openApp(context: Context): PendingIntent? {
    val intent = context.packageManager.getLaunchIntentForPackage(context.packageName) ?: return null
    intent.addFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP or Intent.FLAG_ACTIVITY_REORDER_TO_FRONT)
    return PendingIntent.getActivity(
      context,
      NOTIFICATION_ID,
      intent,
      PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
    )
  }

  private fun disconnect(context: Context): PendingIntent = PendingIntent.getBroadcast(
    context,
    NOTIFICATION_ID,
    Intent(context, StayConnectedDisconnectReceiver::class.java),
    PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
  )
}
