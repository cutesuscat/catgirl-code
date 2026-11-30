package expo.modules.t3stayconnected

/** How long connections stay up once the app leaves the screen. */
enum class StayMode {
  OFF,
  TEN_MINUTES,
  WHILE_WORKING,
  ALWAYS;

  companion object {
    fun parse(value: String?): StayMode = when (value) {
      "10m" -> TEN_MINUTES
      "agent" -> WHILE_WORKING
      "always" -> ALWAYS
      else -> OFF
    }
  }
}

object StayWindow {
  const val WINDOW_MS = 10 * 60 * 1000L

  /**
   * Milliseconds left in a window that started [elapsedMs] ago, or null while nothing ends it
   * (Always, or an agent still working). Zero means it is over.
   */
  fun remainingMs(mode: StayMode, elapsedMs: Long, agentWorking: Boolean): Long? = when (mode) {
    StayMode.OFF -> 0L
    StayMode.ALWAYS -> null
    StayMode.TEN_MINUTES -> (WINDOW_MS - elapsedMs).coerceAtLeast(0L)
    StayMode.WHILE_WORKING ->
      if (agentWorking) null else (WINDOW_MS - elapsedMs).coerceAtLeast(0L)
  }

  /** Whether leaving the app starts a window at all. */
  fun startsOnLeave(mode: StayMode, machines: Int): Boolean = mode != StayMode.OFF && machines > 0
}
