package expo.modules.t3stayconnected

import android.app.Application
import android.content.Intent
import java.util.concurrent.TimeUnit
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.RuntimeEnvironment
import org.robolectric.Shadows.shadowOf
import org.robolectric.annotation.Config
import org.robolectric.shadows.ShadowLooper

class StayWindowTest {
  @Test
  fun tenMinutesEndsAfterTenMinutes() {
    assertEquals(StayWindow.WINDOW_MS, StayWindow.remainingMs(StayMode.TEN_MINUTES, 0, true))
    assertEquals(60_000L, StayWindow.remainingMs(StayMode.TEN_MINUTES, 540_000, false))
    assertEquals(0L, StayWindow.remainingMs(StayMode.TEN_MINUTES, 700_000, true))
  }

  @Test
  fun whileWorkingHoldsUntilTheAgentStopsAndTenMinutesPassed() {
    assertNull(StayWindow.remainingMs(StayMode.WHILE_WORKING, 3_600_000, true))
    assertEquals(0L, StayWindow.remainingMs(StayMode.WHILE_WORKING, 3_600_000, false))
    assertEquals(420_000L, StayWindow.remainingMs(StayMode.WHILE_WORKING, 180_000, false))
  }

  @Test
  fun alwaysNeverEndsAndOffNeverStarts() {
    assertNull(StayWindow.remainingMs(StayMode.ALWAYS, Long.MAX_VALUE / 2, false))
    assertFalse(StayWindow.startsOnLeave(StayMode.OFF, 3))
    assertFalse(StayWindow.startsOnLeave(StayMode.ALWAYS, 0))
    assertTrue(StayWindow.startsOnLeave(StayMode.TEN_MINUTES, 1))
    assertEquals(StayMode.WHILE_WORKING, StayMode.parse("agent"))
    assertEquals(StayMode.OFF, StayMode.parse("bogus"))
  }
}

@RunWith(RobolectricTestRunner::class)
@Config(sdk = [36])
class StayConnectedTest {
  private lateinit var context: Application
  private val ended = mutableListOf<String>()

  @Before
  fun setUp() {
    context = RuntimeEnvironment.getApplication()
    StayConnected.listener = { reason -> ended.add(reason) }
  }

  @After
  fun tearDown() {
    StayConnected.release(context)
    StayConnected.configure(context, StayConfig.OFF)
    StayConnected.listener = null
  }

  private fun configure(mode: StayMode, machines: Int = 3, working: Boolean = false) =
    StayConnected.configure(
      context,
      StayConfig(mode, machines, working, "Staying connected", "Staying connected", "Connected to 3 machines", "Disconnect")
    )

  private fun startedService(): Intent? = shadowOf(context).nextStartedService

  @Test
  fun leavingStartsTheServiceAndReturningStopsIt() {
    configure(StayMode.TEN_MINUTES)
    StayConnected.onLeave(context)
    assertTrue(StayConnected.holding)
    assertEquals(StayConnectedService::class.java.name, startedService()?.component?.className)

    StayConnected.onReturn(context)
    assertFalse(StayConnected.holding)
    assertEquals(
      StayConnectedService::class.java.name,
      shadowOf(context).nextStoppedService?.component?.className
    )
    assertTrue(ended.isEmpty())
  }

  @Test
  fun offOrNoMachinesStartsNothing() {
    configure(StayMode.OFF)
    StayConnected.onLeave(context)
    configure(StayMode.ALWAYS, machines = 0)
    StayConnected.onLeave(context)
    assertFalse(StayConnected.holding)
    assertNull(startedService())
  }

  @Test
  fun theWindowEndsAfterTenMinutesAndWaitsForJsToRelease() {
    configure(StayMode.TEN_MINUTES)
    StayConnected.onLeave(context)
    ShadowLooper.idleMainLooper(9, TimeUnit.MINUTES)
    assertTrue(ended.isEmpty())
    ShadowLooper.idleMainLooper(1, TimeUnit.MINUTES)
    assertEquals(listOf("time"), ended)
    assertTrue(StayConnected.holding)

    StayConnected.release(context)
    assertFalse(StayConnected.holding)
  }

  @Test
  fun aSilentJsRuntimeDoesNotKeepTheServiceRunning() {
    configure(StayMode.TEN_MINUTES)
    StayConnected.onLeave(context)
    ShadowLooper.idleMainLooper(10, TimeUnit.MINUTES)
    assertEquals(listOf("time"), ended)
    ShadowLooper.idleMainLooper(5, TimeUnit.SECONDS)
    assertFalse(StayConnected.holding)
  }

  @Test
  fun aWorkingAgentHoldsTheWindowUntilItStops() {
    configure(StayMode.WHILE_WORKING, working = true)
    StayConnected.onLeave(context)
    ShadowLooper.idleMainLooper(30, TimeUnit.MINUTES)
    assertTrue(ended.isEmpty())

    configure(StayMode.WHILE_WORKING, working = false)
    assertEquals(listOf("time"), ended)
  }

  @Test
  fun disconnectEndsTheWindowAtOnce() {
    configure(StayMode.ALWAYS)
    StayConnected.onLeave(context)
    StayConnectedDisconnectReceiver().onReceive(context, Intent())
    assertEquals(listOf("disconnect"), ended)
    StayConnected.release(context)
    assertFalse(StayConnected.holding)
  }

  @Test
  fun theNotificationCountsDownAndOffersDisconnect() {
    configure(StayMode.TEN_MINUTES)
    StayConnected.onLeave(context)
    val notification = StayConnected.notification(context)
    assertEquals(StayConnected.CHANNEL, notification.channelId)
    assertEquals("Disconnect", notification.actions.single().title.toString())
    assertTrue(notification.`when` > System.currentTimeMillis())
  }
}
