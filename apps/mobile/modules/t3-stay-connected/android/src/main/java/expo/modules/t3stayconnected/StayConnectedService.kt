package expo.modules.t3stayconnected

import android.app.Service
import android.content.Intent
import android.content.pm.ServiceInfo
import android.os.Build
import android.os.IBinder
import android.util.Log
import androidx.core.app.ServiceCompat

/** Exists only to hold the app in the foreground state while a window is open. */
class StayConnectedService : Service() {
  override fun onBind(intent: Intent?): IBinder? = null

  override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
    try {
      ServiceCompat.startForeground(
        this,
        StayConnected.NOTIFICATION_ID,
        StayConnected.notification(this),
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.UPSIDE_DOWN_CAKE) {
          ServiceInfo.FOREGROUND_SERVICE_TYPE_SPECIAL_USE
        } else {
          0
        }
      )
    } catch (error: RuntimeException) {
      Log.w("T3StayConnected", "startForeground failed", error)
      StayConnected.onServiceFailed(applicationContext)
      stopSelf()
    }
    // Never restarted by the system: a killed app has no connections to keep.
    return START_NOT_STICKY
  }

  // Swiped away from recents: close the connections and leave nothing behind.
  override fun onTaskRemoved(rootIntent: Intent?) {
    StayConnected.end(applicationContext, "task-removed")
    StayConnected.release(applicationContext)
    super.onTaskRemoved(rootIntent)
  }

  override fun onDestroy() {
    ServiceCompat.stopForeground(this, ServiceCompat.STOP_FOREGROUND_REMOVE)
    super.onDestroy()
  }
}
