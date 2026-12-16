package com.launchme.android

import android.content.Context
import android.hardware.input.InputManager
import android.os.Build
import android.os.Handler
import android.os.Looper
import android.os.SystemClock
import android.os.VibrationEffect
import android.os.Vibrator
import android.view.InputDevice
import android.view.KeyEvent
import android.view.MotionEvent

/**
 * Controllers in the launcher. The WebView gets no gamepad buttons, so MainActivity hands controller input here and
 * it goes to the renderer as its pad:nav keys (event "padNav" of LaunchMePlugin), like the Windows app's gamepad.ts:
 *  - D-pad, hat and left stick → up/down/left/right, repeating while held and speeding up
 *  - face buttons by position: bottom → a, right → b, left → x (short press; hold → xhold, then xup), top → y
 *    (Settings → Button layout "Nintendo" swaps a/b and x/y, as on Windows: nintendo = true)
 *  - L1/R1 → lb/rb, L2/R2 → lt/rt, Start/Select → start/back, sticks pressed → ls/rs, Guide → guide,
 *    right stick up/down → pgup/pgdn
 * Connected controllers are listed by pads(); "padsChanged" fires when one comes or goes.
 */
class LauncherPad(private val context: Context, private val send: (String) -> Unit, private val changed: () -> Unit) {
    companion object {
        private const val REPEAT_DELAY = 380L
        private const val X_HOLD_MS = 350L
        private const val STICK = 0.5f
        private const val TRIGGER = 0.5f
        private fun dirRate(heldMs: Long) = if (heldMs < 1000) 110L else if (heldMs < 2200) 60L else 30L
        private val DIRS = setOf("up", "down", "left", "right")
        private val REPEATS = DIRS + setOf("pgup", "pgdn", "lt", "rt")

        fun isController(d: InputDevice?): Boolean = d != null && !d.isVirtual &&
            (d.sources and InputDevice.SOURCE_GAMEPAD == InputDevice.SOURCE_GAMEPAD ||
                d.sources and InputDevice.SOURCE_JOYSTICK == InputDevice.SOURCE_JOYSTICK)
    }

    private val handler = Handler(Looper.getMainLooper())
    private val inputManager = context.getSystemService(Context.INPUT_SERVICE) as InputManager
    /** Settings → Button layout is Nintendo (set from src/bridge.ts). */
    var nintendo = false
    /** The controller that last moved through the launcher ("this one" in Settings → Controllers). */
    private var currentDevice = -1

    // Keys held from axes (stick, hat, triggers) per device, so a key fires once on crossing and once on release.
    private val axisHeld = HashMap<Int, MutableSet<String>>()
    private val repeating = HashMap<String, Runnable>()
    private var xDownAt = 0L
    private var xHoldSent = false
    private val xHold = Runnable { xHoldSent = true; send("xhold") }

    private val listener = object : InputManager.InputDeviceListener {
        override fun onInputDeviceAdded(deviceId: Int) = changed()
        override fun onInputDeviceRemoved(deviceId: Int) = changed()
        override fun onInputDeviceChanged(deviceId: Int) {}
    }

    fun start() = inputManager.registerInputDeviceListener(listener, handler)
    fun stop() {
        inputManager.unregisterInputDeviceListener(listener)
        releaseAll()
    }

    /** A key event from MainActivity. True when it was a controller's and was used. */
    fun onKey(event: KeyEvent): Boolean {
        val fromPad = event.isFromSource(InputDevice.SOURCE_GAMEPAD) || event.isFromSource(InputDevice.SOURCE_JOYSTICK) ||
            (event.isFromSource(InputDevice.SOURCE_DPAD) && isController(event.device))
        if (!fromPad) return false
        val raw = when (event.keyCode) {
            KeyEvent.KEYCODE_DPAD_UP -> "up"
            KeyEvent.KEYCODE_DPAD_DOWN -> "down"
            KeyEvent.KEYCODE_DPAD_LEFT -> "left"
            KeyEvent.KEYCODE_DPAD_RIGHT -> "right"
            KeyEvent.KEYCODE_BUTTON_A, KeyEvent.KEYCODE_DPAD_CENTER -> "a"
            KeyEvent.KEYCODE_BUTTON_B -> "b"
            KeyEvent.KEYCODE_BUTTON_X -> "x"
            KeyEvent.KEYCODE_BUTTON_Y -> "y"
            KeyEvent.KEYCODE_BUTTON_L1 -> "lb"
            KeyEvent.KEYCODE_BUTTON_R1 -> "rb"
            KeyEvent.KEYCODE_BUTTON_L2 -> "lt"
            KeyEvent.KEYCODE_BUTTON_R2 -> "rt"
            KeyEvent.KEYCODE_BUTTON_START -> "start"
            KeyEvent.KEYCODE_BUTTON_SELECT -> "back"
            KeyEvent.KEYCODE_BUTTON_THUMBL -> "ls"
            KeyEvent.KEYCODE_BUTTON_THUMBR -> "rs"
            KeyEvent.KEYCODE_BUTTON_MODE -> "guide"
            else -> return false
        }
        currentDevice = event.deviceId
        val key = if (!nintendo) raw else when (raw) { "a" -> "b"; "b" -> "a"; "x" -> "y"; "y" -> "x"; else -> raw }
        // Android repeats held keys itself; the launcher's own repeat (with its speed-up) is used instead.
        if (event.repeatCount > 0) return true
        if (event.action == KeyEvent.ACTION_DOWN) press(key) else if (event.action == KeyEvent.ACTION_UP) release(key)
        return true
    }

    /** Stick, hat and analog trigger movement from MainActivity. */
    fun onMotion(event: MotionEvent): Boolean {
        if (!event.isFromSource(InputDevice.SOURCE_JOYSTICK) && !event.isFromSource(InputDevice.SOURCE_GAMEPAD)) return false
        currentDevice = event.deviceId
        val now = HashSet<String>()
        val x = event.getAxisValue(MotionEvent.AXIS_X) + event.getAxisValue(MotionEvent.AXIS_HAT_X)
        val y = event.getAxisValue(MotionEvent.AXIS_Y) + event.getAxisValue(MotionEvent.AXIS_HAT_Y)
        // One direction at a time: the stronger axis wins, so a diagonal stick does not move two ways.
        if (maxOf(kotlin.math.abs(x), kotlin.math.abs(y)) > STICK) {
            if (kotlin.math.abs(x) > kotlin.math.abs(y)) now.add(if (x > 0) "right" else "left") else now.add(if (y > 0) "down" else "up")
        }
        val rz = event.getAxisValue(MotionEvent.AXIS_RZ)
        if (rz < -STICK) now.add("pgup") else if (rz > STICK) now.add("pgdn")
        if (maxOf(event.getAxisValue(MotionEvent.AXIS_LTRIGGER), event.getAxisValue(MotionEvent.AXIS_BRAKE)) > TRIGGER) now.add("lt")
        if (maxOf(event.getAxisValue(MotionEvent.AXIS_RTRIGGER), event.getAxisValue(MotionEvent.AXIS_GAS)) > TRIGGER) now.add("rt")
        val before = axisHeld.getOrPut(event.deviceId) { HashSet() }
        for (k in before - now) release(k)
        for (k in now - before) press(k)
        before.clear()
        before.addAll(now)
        return true
    }

    private fun press(key: String) {
        if (key == "x") {
            xDownAt = SystemClock.uptimeMillis()
            xHoldSent = false
            handler.postDelayed(xHold, X_HOLD_MS)
            return
        }
        send(key)
        if (key in REPEATS) {
            val since = SystemClock.uptimeMillis()
            val rate: (Long) -> Long = when {
                key in DIRS -> ::dirRate
                key.startsWith("pg") -> { _ -> 200L }
                else -> { _ -> 260L }
            }
            val r = object : Runnable {
                override fun run() {
                    send(key)
                    handler.postDelayed(this, rate(SystemClock.uptimeMillis() - since))
                }
            }
            repeating.put(key, r)?.let { handler.removeCallbacks(it) }
            handler.postDelayed(r, REPEAT_DELAY)
        }
    }

    private fun release(key: String) {
        if (key == "x") {
            handler.removeCallbacks(xHold)
            if (xDownAt == 0L) return
            xDownAt = 0L
            send(if (xHoldSent) "xup" else "x")
            return
        }
        repeating.remove(key)?.let { handler.removeCallbacks(it) }
    }

    /** The launcher went to the background (a game started): nothing stays held. */
    fun releaseAll() {
        for (r in repeating.values) handler.removeCallbacks(r)
        repeating.clear()
        axisHeld.clear()
        handler.removeCallbacks(xHold)
        xDownAt = 0L
    }

    /** Connected controllers in Android's order: slot, battery (0–3, or null when unknown) and the current one. */
    fun pads(): List<Triple<Int, Int?, Boolean>> {
        return controllers().take(4).mapIndexed { slot, d -> Triple(slot, battery(d), d.id == currentDevice) }
    }

    /** Connected controllers; one physical controller can show up as several input devices (same descriptor). */
    private fun controllers(): List<InputDevice> {
        val list = ArrayList<InputDevice>()
        for (id in InputDevice.getDeviceIds()) {
            val d: InputDevice = InputDevice.getDevice(id) ?: continue
            if (isController(d) && list.none { it.descriptor == d.descriptor }) list.add(d)
        }
        return list
    }

    private fun battery(d: InputDevice): Int? {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.S) return null
        val b = d.batteryState
        if (!b.isPresent) return null
        val c = b.capacity
        if (c.isNaN()) return null
        return when {
            c < 0.15f -> 0
            c < 0.45f -> 1
            c < 0.8f -> 2
            else -> 3
        }
    }

    /** Rumbles one controller (Settings → Controllers: "which one am I?"). False when it cannot vibrate. */
    fun identify(slot: Int): Boolean {
        val d = controllers().getOrNull(slot) ?: return false
        val effect = VibrationEffect.createWaveform(longArrayOf(0, 180, 120, 180), -1)
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
            val vm = d.vibratorManager
            if (vm.vibratorIds.isEmpty()) return false
            vm.vibrate(android.os.CombinedVibration.createParallel(effect))
            return true
        }
        @Suppress("DEPRECATION")
        val v: Vibrator = d.vibrator
        if (!v.hasVibrator()) return false
        v.vibrate(effect)
        return true
    }
}
