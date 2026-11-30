package expo.modules.t3stayconnected

import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

class T3StayConnectedModule : Module() {
  override fun definition() = ModuleDefinition {
    Name("T3StayConnected")
    Events("onEnd")

    OnCreate {
      StayConnected.listener = { reason -> sendEvent("onEnd", mapOf("reason" to reason)) }
    }

    OnDestroy {
      StayConnected.listener = null
      appContext.reactContext?.let { StayConnected.release(it) }
    }

    Function("configure") {
        mode: String,
        machines: Int,
        agentWorking: Boolean,
        texts: Map<String, String>
      ->
      val context = appContext.reactContext ?: return@Function
      StayConnected.configure(
        context,
        StayConfig(
          mode = StayMode.parse(mode),
          machines = machines,
          agentWorking = agentWorking,
          channelName = texts["channel"] ?: StayConfig.OFF.channelName,
          title = texts["title"] ?: StayConfig.OFF.title,
          text = texts["text"] ?: "",
          disconnectLabel = texts["disconnect"] ?: StayConfig.OFF.disconnectLabel
        )
      )
    }

    Function("isHolding") { StayConnected.holding }

    Function("release") {
      appContext.reactContext?.let { StayConnected.release(it) }
    }

    // onPause: the activity is still visible, so starting a foreground service is allowed.
    OnActivityEntersBackground {
      appContext.reactContext?.let { StayConnected.onLeave(it) }
    }

    OnActivityEntersForeground {
      appContext.reactContext?.let { StayConnected.onReturn(it) }
    }
  }
}
