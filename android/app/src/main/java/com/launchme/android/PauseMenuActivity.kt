package com.launchme.android

import android.app.Activity
import android.content.Context
import android.content.Intent
import android.graphics.Color
import android.graphics.Typeface
import android.graphics.drawable.GradientDrawable
import android.graphics.drawable.StateListDrawable
import android.os.Bundle
import android.util.TypedValue
import android.view.Gravity
import android.view.KeyEvent
import android.view.View
import android.widget.Button
import android.widget.FrameLayout
import android.widget.LinearLayout
import android.widget.TextView
import androidx.appcompat.app.AppCompatActivity

/**
 * The in-game pause menu, drawn over the game (a translucent activity, so LibretroDroid pauses the emulator while
 * it is open). Works with touch and with a controller's D-pad and A. B or Back resumes.
 * Returns the chosen action to GameActivity: save, load, reset or quit (nothing = resume).
 */
class PauseMenuActivity : AppCompatActivity() {
    // Text in the launcher's language (UiLang).
    override fun attachBaseContext(newBase: Context) {
        super.attachBaseContext(UiLang.wrap(newBase))
    }

    companion object {
        const val EXTRA_TITLE = "title"
        const val EXTRA_HAS_STATE = "hasState"
        const val EXTRA_ACTION = "action"
        private const val ACCENT = 0xFFE5322D.toInt()
    }

    private fun dp(v: Float) = TypedValue.applyDimension(TypedValue.COMPLEX_UNIT_DIP, v, resources.displayMetrics).toInt()

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        val panel = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setPadding(dp(28f), dp(24f), dp(28f), dp(24f))
            background = GradientDrawable().apply {
                setColor(0xF20B0C11.toInt())
                cornerRadius = dp(18f).toFloat()
                setStroke(dp(1f), 0x33FFFFFF)
            }
        }
        panel.addView(TextView(this).apply {
            text = getString(R.string.pause_paused)
            setTextColor(0xFF9AA0AE.toInt())
            textSize = 13f
            letterSpacing = 0.2f
        })
        panel.addView(TextView(this).apply {
            text = intent.getStringExtra(EXTRA_TITLE) ?: ""
            setTextColor(Color.WHITE)
            textSize = 22f
            typeface = Typeface.DEFAULT_BOLD
            setPadding(0, dp(4f), 0, dp(16f))
        })
        val hasState = intent.getBooleanExtra(EXTRA_HAS_STATE, false)
        val items = listOf(
            R.string.pause_resume to null,
            R.string.pause_save to "save",
            R.string.pause_load to "load",
            R.string.pause_reset to "reset",
            R.string.pause_quit to "quit",
        )
        var first: View? = null
        for ((label, action) in items) {
            val b = menuButton(getString(label), enabled = action != "load" || hasState) { done(action) }
            panel.addView(b)
            if (first == null) first = b
        }
        val root = FrameLayout(this).apply {
            setBackgroundColor(0x99000000.toInt())
            setOnClickListener { done(null) }
            addView(panel, FrameLayout.LayoutParams(dp(340f), FrameLayout.LayoutParams.WRAP_CONTENT, Gravity.CENTER))
        }
        panel.isClickable = true
        setContentView(root)
        first?.requestFocus()
    }

    private fun menuButton(label: String, enabled: Boolean, onClick: () -> Unit) = Button(this).apply {
        text = label
        isAllCaps = false
        textSize = 17f
        gravity = Gravity.CENTER_VERTICAL or Gravity.START
        setPadding(dp(18f), 0, dp(18f), 0)
        isEnabled = enabled
        setTextColor(if (enabled) Color.WHITE else 0x66FFFFFF)
        isFocusable = true
        // Not focusable in touch mode: one tap presses a row (with a controller the focus still moves).
        stateListAnimator = null
        background = StateListDrawable().apply {
            val on = GradientDrawable().apply { setColor(ACCENT); cornerRadius = dp(12f).toFloat() }
            val off = GradientDrawable().apply { setColor(0x14FFFFFF); cornerRadius = dp(12f).toFloat() }
            addState(intArrayOf(android.R.attr.state_focused), on)
            addState(intArrayOf(android.R.attr.state_pressed), on)
            addState(intArrayOf(), off)
        }
        layoutParams = LinearLayout.LayoutParams(LinearLayout.LayoutParams.MATCH_PARENT, dp(52f)).apply { topMargin = dp(8f) }
        setOnClickListener { onClick() }
    }

    override fun dispatchKeyEvent(event: KeyEvent): Boolean {
        // Controller A presses the focused item; B, Back and Guide resume.
        if (event.action == KeyEvent.ACTION_UP) {
            when (event.keyCode) {
                KeyEvent.KEYCODE_BUTTON_B, KeyEvent.KEYCODE_BACK, KeyEvent.KEYCODE_BUTTON_MODE -> {
                    done(null); return true
                }
                KeyEvent.KEYCODE_BUTTON_A -> {
                    currentFocus?.performClick(); return true
                }
            }
        }
        if (event.keyCode == KeyEvent.KEYCODE_BUTTON_A || event.keyCode == KeyEvent.KEYCODE_BUTTON_B) return true
        return super.dispatchKeyEvent(event)
    }

    private fun done(action: String?) {
        setResult(Activity.RESULT_OK, Intent().putExtra(EXTRA_ACTION, action))
        finish()
        @Suppress("DEPRECATION")
        overridePendingTransition(0, 0)
    }
}
