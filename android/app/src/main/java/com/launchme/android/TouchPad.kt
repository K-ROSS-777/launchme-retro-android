package com.launchme.android

import android.content.Context
import android.view.KeyEvent
import com.swordfish.libretrodroid.GLRetroView
import com.swordfish.radialgamepad.library.RadialGamePad
import com.swordfish.radialgamepad.library.config.ButtonConfig
import com.swordfish.radialgamepad.library.config.CrossConfig
import com.swordfish.radialgamepad.library.config.PrimaryDialConfig
import com.swordfish.radialgamepad.library.config.RadialGamePadConfig
import com.swordfish.radialgamepad.library.config.RadialGamePadTheme
import com.swordfish.radialgamepad.library.config.SecondaryDialConfig
import com.swordfish.radialgamepad.library.event.Event

/**
 * On-screen gamepads (RadialGamePad) for players without a controller: a left and a right pad per console.
 * Button ids are Android keycodes, which LibretroDroid turns into RetroPad buttons by name
 * (BUTTON_A → RetroPad A, the right face button; BUTTON_B → RetroPad B, the bottom one).
 * Direction ids are GLRetroView motion sources (D-pad, left stick, right stick).
 *
 * N64 on Mupen64Plus-Next's RetroPad: N64 A = RetroPad B, N64 B = RetroPad Y, Z = L2, L = L, R = R,
 * C buttons = right stick.
 */
object TouchPad {
    /** Translucent, so the game shows through where a pad overlaps it. */
    private val THEME = RadialGamePadTheme(
        0x55FFFFFF, // normal
        0x99FFFFFF.toInt(), // pressed
        0x77FFFFFF, // simulated
        0xDDFFFFFF.toInt(), // text
        0x22000000, // background
        0x33FFFFFF, // light
        1.5f,
        0x33FFFFFF, // normal stroke
        0x22FFFFFF, // light stroke
        0x00000000 // background stroke
    )

    private fun button(code: Int, label: String) = ButtonConfig(code, label, true, null, label, emptySet(), true, null)
    private fun cross(id: Int) = CrossConfig(id, CrossConfig.Shape.STANDARD, null, emptySet(), com.swordfish.radialgamepad.library.config.CrossContentDescription(), true, null)

    fun pads(context: Context, console: String): Pair<RadialGamePad, RadialGamePad> =
        if (console == "n64") n64(context) else snes(context)

    private fun snes(context: Context): Pair<RadialGamePad, RadialGamePad> {
        val left = RadialGamePadConfig(
            12,
            PrimaryDialConfig.Cross(cross(GLRetroView.MOTION_SOURCE_DPAD)),
            listOf(
                SecondaryDialConfig.SingleButton(2, 1f, 0f, button(KeyEvent.KEYCODE_BUTTON_L1, "L")),
                SecondaryDialConfig.SingleButton(4, 1f, 0f, button(KeyEvent.KEYCODE_BUTTON_SELECT, "SELECT")),
            ),
            theme = THEME
        )
        val right = RadialGamePadConfig(
            12,
            // Dials go counter-clockwise from the right: A right, X top, Y left, B bottom (the SNES layout).
            PrimaryDialConfig.PrimaryButtons(
                listOf(
                    button(KeyEvent.KEYCODE_BUTTON_A, "A"),
                    button(KeyEvent.KEYCODE_BUTTON_X, "X"),
                    button(KeyEvent.KEYCODE_BUTTON_Y, "Y"),
                    button(KeyEvent.KEYCODE_BUTTON_B, "B"),
                )
            ),
            listOf(
                SecondaryDialConfig.SingleButton(4, 1f, 0f, button(KeyEvent.KEYCODE_BUTTON_R1, "R")),
                SecondaryDialConfig.SingleButton(2, 1f, 0f, button(KeyEvent.KEYCODE_BUTTON_START, "START")),
            ),
            theme = THEME
        )
        return RadialGamePad(left, 8f, context) to RadialGamePad(right, 8f, context)
    }

    private fun n64(context: Context): Pair<RadialGamePad, RadialGamePad> {
        val left = RadialGamePadConfig(
            12,
            PrimaryDialConfig.Stick(GLRetroView.MOTION_SOURCE_ANALOG_LEFT),
            listOf(
                SecondaryDialConfig.SingleButton(2, 1f, 0f, button(KeyEvent.KEYCODE_BUTTON_L1, "L")),
                SecondaryDialConfig.SingleButton(4, 1f, 0f, button(KeyEvent.KEYCODE_BUTTON_L2, "Z")),
                SecondaryDialConfig.Cross(8, 2, 1.5f, 0f, cross(GLRetroView.MOTION_SOURCE_DPAD)),
            ),
            theme = THEME
        )
        val right = RadialGamePadConfig(
            12,
            PrimaryDialConfig.PrimaryButtons(
                listOf(
                    button(KeyEvent.KEYCODE_BUTTON_B, "A"),
                    button(KeyEvent.KEYCODE_BUTTON_Y, "B"),
                ),
                rotationInDegrees = 225f
            ),
            listOf(
                SecondaryDialConfig.SingleButton(4, 1f, 0f, button(KeyEvent.KEYCODE_BUTTON_R1, "R")),
                SecondaryDialConfig.SingleButton(2, 1f, 0f, button(KeyEvent.KEYCODE_BUTTON_START, "START")),
                SecondaryDialConfig.Stick(8, 2, 1.5f, 0f, GLRetroView.MOTION_SOURCE_ANALOG_RIGHT, contentDescription = "C"),
            ),
            theme = THEME
        )
        return RadialGamePad(left, 8f, context) to RadialGamePad(right, 8f, context)
    }

    /** Sends a pad's events to the game (port 0). */
    fun forward(event: Event, view: GLRetroView) {
        when (event) {
            is Event.Button -> view.sendKeyEvent(event.action, event.id, 0)
            is Event.Direction -> view.sendMotionEvent(event.id, event.xAxis, event.yAxis, 0)
            else -> {}
        }
    }
}
