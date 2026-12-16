package com.launchme.android

import android.content.Context
import android.content.Intent
import android.graphics.drawable.GradientDrawable
import android.hardware.input.InputManager
import android.graphics.Bitmap
import android.graphics.Color
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.util.Log
import android.view.Gravity
import android.view.InputDevice
import android.view.View
import android.view.KeyEvent
import android.view.MotionEvent
import android.view.PixelCopy
import android.view.WindowManager
import android.widget.FrameLayout
import android.widget.TextView
import android.widget.Toast
import androidx.activity.addCallback
import androidx.appcompat.app.AppCompatActivity
import androidx.core.view.WindowCompat
import androidx.core.view.WindowInsetsCompat
import androidx.core.view.WindowInsetsControllerCompat
import androidx.lifecycle.lifecycleScope
import com.swordfish.radialgamepad.library.RadialGamePad
import com.swordfish.libretrodroid.GLRetroView
import com.swordfish.libretrodroid.GLRetroViewData
import com.swordfish.libretrodroid.ShaderConfig
import com.swordfish.libretrodroid.Variable
import kotlinx.coroutines.launch
import java.io.File
import java.io.FileOutputStream

/**
 * Plays one game with LibretroDroid: Snes9x for SNES (free edition: bsnes, BuildConfig.SNES_CORE), Mupen64Plus-Next
 * (GLideN64) for N64 (personal edition only).
 * The ROM is read straight from the APK's assets; saves and states live in the app's own storage (GameFiles).
 * Back, the controller's Guide button, Select+Start or the on-screen pause button open the pause menu (PauseMenuActivity).
 * Without a controller, on-screen gamepads (TouchPad) sit over the game; they hide while a controller is connected.
 * Quitting saves the in-game save and a Continue point with its picture, then reports back to the launcher.
 */
class GameActivity : AppCompatActivity() {
    // Text in the launcher's language (UiLang).
    override fun attachBaseContext(newBase: Context) {
        super.attachBaseContext(UiLang.wrap(newBase))
    }

    companion object {
        const val EXTRA_ID = "id"
        const val EXTRA_CONSOLE = "console"
        const val EXTRA_PATH = "path"
        const val EXTRA_TITLE = "title"
        const val EXTRA_RESUME = "resume"
        const val EXTRA_SNES_FILTER = "snesFilter"
        /** Hardware check (A4): run the game muted at BENCH_SPEED for a few seconds and report emulated frames per
         *  second instead of playing. The value is the label shown on screen, e.g. "1 of 2". */
        const val EXTRA_BENCH = "bench"
        private const val BENCH_SPEED = 10
        private const val BENCH_WARMUP_MS = 4000L
        private const val BENCH_MEASURE_MS = 8000L
        private const val MENU_REQUEST = 41
        private const val TAG = "LaunchME"

        // The SNES core is the edition's (build.gradle productFlavors): Snes9x (personal) or bsnes (free).
        val SNES_CORE: String = BuildConfig.SNES_CORE
        const val N64_CORE = "libmupen64plus_next_gles3_libretro_android.so"

        private val N64_VARIABLES = arrayOf(
            Variable("mupen64plus-rdp-plugin", "gliden64"),
            Variable("mupen64plus-rsp-plugin", "hle"),
            Variable("mupen64plus-cpucore", "dynamic_recompiler"),
            Variable("mupen64plus-43screensize", "640x480"),
        )
    }

    private lateinit var retroView: GLRetroView
    private lateinit var gameId: String
    private lateinit var gameTitle: String
    private var startedAt = 0L
    private var resumeState: ByteArray? = null
    private var menuShot: Bitmap? = null
    private var menuOpening = false
    private var pendingAction: String? = null
    private var finishing = false
    private var reported = false
    private var error: String? = null
    private val held = HashSet<Int>()
    private var bench: String? = null
    private var benchFrames = 0
    private var benchCounting = false
    private var benchFps = 0.0
    private var touchPads: Pair<RadialGamePad, RadialGamePad>? = null
    private lateinit var inputManager: InputManager
    private val padListener = object : InputManager.InputDeviceListener {
        override fun onInputDeviceAdded(deviceId: Int) = updateTouchPads()
        override fun onInputDeviceRemoved(deviceId: Int) = updateTouchPads()
        override fun onInputDeviceChanged(deviceId: Int) = updateTouchPads()
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        window.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
        hideSystemBars()

        gameId = intent.getStringExtra(EXTRA_ID) ?: return finish()
        gameTitle = intent.getStringExtra(EXTRA_TITLE) ?: gameId
        val console = intent.getStringExtra(EXTRA_CONSOLE) ?: "snes"
        val path = intent.getStringExtra(EXTRA_PATH) ?: return finish()
        startedAt = System.currentTimeMillis()
        bench = intent.getStringExtra(EXTRA_BENCH)

        val rom = try {
            assets.open(path).use { it.readBytes() }
        } catch (e: Exception) {
            Log.e(TAG, "Cannot read $path", e)
            error = "The game file is missing from the app ($path)"
            return finish()
        }
        val n64 = console == "n64"
        val data = GLRetroViewData(this).apply {
            coreFilePath = File(applicationInfo.nativeLibraryDir, if (n64) N64_CORE else SNES_CORE).absolutePath
            // bsnes loads games only from a file path (need_fullpath); given bytes, LibretroDroid passes it no game
            // at all and it runs without a cartridge: black picture, silence (v1.0.0, plan.md F5). Snes9x and
            // Mupen64Plus-Next take the bytes.
            if (!n64 && BuildConfig.SNES_BACKEND == "bsnes") gameFilePath = GameFiles.romFile(this@GameActivity, path, rom).absolutePath
            else gameFileBytes = rom
            systemDirectory = GameFiles.system(this@GameActivity).absolutePath
            savesDirectory = GameFiles.coreSaves(this@GameActivity).absolutePath
            saveRAMState = if (bench != null) null else GameFiles.sram(this@GameActivity, gameId).takeIf { it.exists() }?.readBytes()
            shader = if (n64) ShaderConfig.Default else snesShader(intent.getStringExtra(EXTRA_SNES_FILTER))
            variables = if (n64) N64_VARIABLES else arrayOf()
            preferLowLatencyAudio = true
            rumbleEventsEnabled = false
        }
        if (intent.getBooleanExtra(EXTRA_RESUME, false)) {
            resumeState = GameFiles.state(this, gameId).takeIf { it.exists() }?.readBytes()
        }

        retroView = GLRetroView(this, data)
        lifecycle.addObserver(retroView)
        val root = FrameLayout(this).apply { setBackgroundColor(Color.BLACK) }
        root.addView(
            retroView,
            FrameLayout.LayoutParams(FrameLayout.LayoutParams.WRAP_CONTENT, FrameLayout.LayoutParams.WRAP_CONTENT, Gravity.CENTER)
        )
        setContentView(root)
        if (bench != null) {
            retroView.audioEnabled = false
            root.addView(
                TextView(this).apply {
                    text = getString(R.string.bench_running, bench, gameTitle)
                    setTextColor(Color.WHITE)
                    textSize = 18f
                    setPadding(36, 18, 36, 18)
                    setBackgroundColor(0xCC0B0C11.toInt())
                },
                FrameLayout.LayoutParams(FrameLayout.LayoutParams.WRAP_CONTENT, FrameLayout.LayoutParams.WRAP_CONTENT, Gravity.TOP or Gravity.CENTER_HORIZONTAL)
                    .apply { topMargin = 40 }
            )
        }
        if (bench == null) addTouchControls(root, if (n64) "n64" else "snes")
        var firstFrame = true

        lifecycleScope.launch {
            retroView.getGLRetroEvents().collect { event ->
                // Continue: the state goes in once the core has drawn its first frame.
                if (event is GLRetroView.GLRetroEvents.FrameRendered) {
                    if (firstFrame) {
                        firstFrame = false
                        if (bench != null) startBench()
                    }
                    if (benchCounting) benchFrames++
                    resumeState?.let {
                        resumeState = null
                        val ok = retroView.unserializeState(it)
                        Log.i(TAG, "Continue point for $gameId: ${if (ok) "loaded" else "failed"} (${it.size} bytes)")
                        if (!ok) toast("Could not load the Continue point")
                    }
                }
            }
        }
        lifecycleScope.launch {
            retroView.getGLRetroErrors().collect { code ->
                Log.e(TAG, "Core error $code for $gameId")
                error = "The emulator stopped (error $code)"
                finishing = true
                finish()
            }
        }
        onBackPressedDispatcher.addCallback(this) { openMenu() }
    }

    // ---------- touch controls (A5) ----------
    private fun dp(v: Float) = (v * resources.displayMetrics.density).toInt()

    private fun addTouchControls(root: FrameLayout, console: String) {
        val pads = TouchPad.pads(this, console)
        touchPads = pads
        pads.first.gravityX = -1f
        pads.first.gravityY = 1f
        pads.second.gravityX = 1f
        pads.second.gravityY = 1f
        // Thumb-sized on tablets too: without a cap the dials grow to the full screen height.
        for (p in listOf(pads.first, pads.second)) {
            p.primaryDialMaxSizeDp = 150f
            p.spacingBottom = dp(12f)
        }
        root.addView(pads.first, FrameLayout.LayoutParams(0, FrameLayout.LayoutParams.MATCH_PARENT, Gravity.START))
        root.addView(pads.second, FrameLayout.LayoutParams(0, FrameLayout.LayoutParams.MATCH_PARENT, Gravity.END))
        // Each pad takes a little under half the screen's width.
        root.addOnLayoutChangeListener { _, l, _, r, _, _, _, _, _ ->
            val w = ((r - l) * 0.42f).toInt()
            for (p in listOf(pads.first, pads.second)) if (p.layoutParams.width != w) {
                p.layoutParams = (p.layoutParams as FrameLayout.LayoutParams).apply { width = w }
            }
        }
        for (p in listOf(pads.first, pads.second)) {
            lifecycleScope.launch { p.events().collect { TouchPad.forward(it, retroView) } }
        }

        // Pause button, top left: touch players have no Back or Guide button.
        root.addView(
            TextView(this).apply {
                text = "❚❚"
                contentDescription = getString(R.string.pause_button)
                gravity = Gravity.CENTER
                setTextColor(0xDDFFFFFF.toInt())
                textSize = 16f
                background = GradientDrawable().apply {
                    shape = GradientDrawable.OVAL
                    setColor(0x55000000)
                    setStroke(dp(1.5f), 0x55FFFFFF)
                }
                alpha = 0.8f
                setOnClickListener { openMenu() }
            },
            FrameLayout.LayoutParams(dp(48f), dp(48f), Gravity.TOP or Gravity.START).apply {
                topMargin = dp(16f)
                leftMargin = dp(16f)
            }
        )

        inputManager = getSystemService(Context.INPUT_SERVICE) as InputManager
        inputManager.registerInputDeviceListener(padListener, Handler(Looper.getMainLooper()))
        updateTouchPads()
    }

    /** The on-screen pads hide while a game controller is connected. */
    private fun updateTouchPads() {
        val pads = touchPads ?: return
        val visible = if (controllerConnected()) View.GONE else View.VISIBLE
        pads.first.visibility = visible
        pads.second.visibility = visible
    }

    private fun controllerConnected(): Boolean = InputDevice.getDeviceIds().any { id ->
        val d = InputDevice.getDevice(id) ?: return@any false
        !d.isVirtual && (d.sources and InputDevice.SOURCE_GAMEPAD == InputDevice.SOURCE_GAMEPAD ||
            d.sources and InputDevice.SOURCE_JOYSTICK == InputDevice.SOURCE_JOYSTICK)
    }

    /** Controllers report face buttons by position (the bottom one is BUTTON_A); LibretroDroid reads them by name
     *  (BUTTON_A is the RetroPad's right button). Swap them so the bottom button is the RetroPad's B, as on a SNES. */
    private fun byPosition(event: KeyEvent): KeyEvent {
        val code = when (event.keyCode) {
            KeyEvent.KEYCODE_BUTTON_A -> KeyEvent.KEYCODE_BUTTON_B
            KeyEvent.KEYCODE_BUTTON_B -> KeyEvent.KEYCODE_BUTTON_A
            KeyEvent.KEYCODE_BUTTON_X -> KeyEvent.KEYCODE_BUTTON_Y
            KeyEvent.KEYCODE_BUTTON_Y -> KeyEvent.KEYCODE_BUTTON_X
            else -> return event
        }
        return KeyEvent(event.downTime, event.eventTime, event.action, code, event.repeatCount, event.metaState,
            event.deviceId, event.scanCode, event.flags, event.source)
    }

    /** Fast-forward, skip the warm-up (boot logos), then count rendered frames. Each one is BENCH_SPEED core frames. */
    private fun startBench() {
        retroView.frameSpeed = BENCH_SPEED
        retroView.postDelayed({
            benchFrames = 0
            benchCounting = true
            val t0 = System.nanoTime()
            retroView.postDelayed({
                benchCounting = false
                val seconds = (System.nanoTime() - t0) / 1e9
                benchFps = benchFrames * BENCH_SPEED / seconds
                Log.i(TAG, "Bench $gameId: $benchFrames frames x$BENCH_SPEED in ${"%.2f".format(seconds)} s = ${"%.1f".format(benchFps)} fps")
                finishing = true
                finish()
            }, BENCH_MEASURE_MS)
        }, BENCH_WARMUP_MS)
    }

    private fun snesShader(filter: String?): ShaderConfig = when (filter) {
        "smooth" -> ShaderConfig.Default
        "crt" -> ShaderConfig.CRT
        else -> ShaderConfig.Sharp
    }

    // ---------- input ----------
    override fun dispatchKeyEvent(event: KeyEvent): Boolean {
        val code = event.keyCode
        if (code == KeyEvent.KEYCODE_BACK || code == KeyEvent.KEYCODE_BUTTON_MODE) {
            if (event.action == KeyEvent.ACTION_UP) openMenu()
            return true
        }
        if (event.action == KeyEvent.ACTION_DOWN) {
            held.add(code)
            if (KeyEvent.KEYCODE_BUTTON_SELECT in held && KeyEvent.KEYCODE_BUTTON_START in held) {
                held.clear()
                openMenu()
                return true
            }
            val e = byPosition(event)
            if (retroView.onKeyDown(e.keyCode, e)) return true
        } else if (event.action == KeyEvent.ACTION_UP) {
            held.remove(code)
            val e = byPosition(event)
            if (retroView.onKeyUp(e.keyCode, e)) return true
        }
        return super.dispatchKeyEvent(event)
    }

    override fun dispatchGenericMotionEvent(event: MotionEvent): Boolean =
        retroView.onGenericMotionEvent(event) || super.dispatchGenericMotionEvent(event)

    // ---------- pause menu ----------
    private fun openMenu() {
        if (finishing) return
        if (bench != null) {
            // Back during the check stops it.
            error = "cancelled"
            finishing = true
            return finish()
        }
        // The picture for the Continue shelf is also taken now, while the game is on screen; savePicture uses it when
        // its own copy (after the menu closes) is blank. With the bsnes core (free edition) both copies come out black
        // on the Tab S7, so no picture is written and the launcher shows the game's cover instead (src/bridge.ts).
        if (menuOpening) return
        menuOpening = true
        copyGame { shot ->
            menuShot = shot
            menuOpening = false
            val i = Intent(this, PauseMenuActivity::class.java)
                .putExtra(PauseMenuActivity.EXTRA_TITLE, gameTitle)
                .putExtra(PauseMenuActivity.EXTRA_HAS_STATE, GameFiles.state(this, gameId).exists())
            @Suppress("DEPRECATION")
            startActivityForResult(i, MENU_REQUEST)
        }
    }

    @Deprecated("Activity result API kept simple here")
    override fun onActivityResult(requestCode: Int, resultCode: Int, data: Intent?) {
        super.onActivityResult(requestCode, resultCode, data)
        if (requestCode == MENU_REQUEST) pendingAction = data?.getStringExtra(PauseMenuActivity.EXTRA_ACTION)
    }

    override fun onResume() {
        super.onResume()
        hideSystemBars()
        // Menu actions run once the emulator is running again (the menu paused it).
        val action = pendingAction ?: return
        pendingAction = null
        retroView.postDelayed({ runAction(action) }, 120)
    }

    private fun runAction(action: String) {
        when (action) {
            "save" -> saveState { ok -> toast(getString(if (ok) R.string.toast_saved else R.string.toast_save_failed)) }
            "load" -> {
                val f = GameFiles.state(this, gameId)
                val ok = f.exists() && retroView.unserializeState(f.readBytes())
                toast(getString(if (ok) R.string.toast_loaded else R.string.toast_no_state))
            }
            "reset" -> retroView.reset()
            "quit" -> quit()
        }
    }

    // ---------- saving ----------
    private fun writeSram(onEmulationThread: Boolean) {
        try {
            val sram = retroView.serializeSRAM(onEmulationThread)
            if (sram.isNotEmpty()) GameFiles.writeAtomic(GameFiles.sram(this, gameId), sram)
        } catch (e: Exception) {
            Log.e(TAG, "SRAM save failed for $gameId", e)
        }
    }

    /** Save state plus a picture of the screen for the Continue shelf. */
    private fun saveState(done: (Boolean) -> Unit) {
        val bytes = try {
            retroView.serializeState()
        } catch (e: Exception) {
            Log.e(TAG, "State save failed for $gameId", e)
            null
        }
        if (bytes == null || bytes.isEmpty()) return done(false)
        GameFiles.writeAtomic(GameFiles.state(this, gameId), bytes)
        savePicture { done(true) }
    }

    private fun savePicture(done: () -> Unit) {
        copyGame { fresh ->
            val shot = fresh ?: menuShot
            if (shot != null) {
                try {
                    val scaled = if (shot.width > 640) Bitmap.createScaledBitmap(shot, 640, shot.height * 640 / shot.width, true) else shot
                    FileOutputStream(GameFiles.picture(this, gameId)).use { scaled.compress(Bitmap.CompressFormat.PNG, 100, it) }
                } catch (e: Exception) {
                    Log.e(TAG, "Picture save failed for $gameId", e)
                }
            } else Log.w(TAG, "No picture for $gameId: the screen copy was blank")
            done()
        }
    }

    /** Copies the 4:3 game area of the screen; null when the copy fails or comes out blank (all black). */
    private fun copyGame(done: (Bitmap?) -> Unit) {
        val vw = retroView.width
        val vh = retroView.height
        if (vw <= 0 || vh <= 0) return done(null)
        // The view fills the screen and draws the 4:3 game centred in it: copy only the game, not the black bars.
        val w = minOf(vw, vh * 4 / 3)
        val h = minOf(vh, w * 3 / 4)
        val x = (vw - w) / 2
        val y = (vh - h) / 2
        val shot = Bitmap.createBitmap(w, h, Bitmap.Config.ARGB_8888)
        PixelCopy.request(retroView, android.graphics.Rect(x, y, x + w, y + h), shot, { result ->
            done(if (result == PixelCopy.SUCCESS && !isBlank(shot)) shot else null)
        }, Handler(Looper.getMainLooper()))
    }

    /** True when a 24x18 grid of samples is all black. */
    private fun isBlank(b: Bitmap): Boolean {
        for (gy in 0 until 18) for (gx in 0 until 24) {
            val c = b.getPixel((gx * 2 + 1) * b.width / 48, (gy * 2 + 1) * b.height / 36)
            if ((c shr 16 and 0xff) > 8 || (c shr 8 and 0xff) > 8 || (c and 0xff) > 8) return false
        }
        return true
    }

    private fun quit() {
        if (finishing) return
        finishing = true
        writeSram(true)
        saveState { finish() }
    }

    override fun onStop() {
        super.onStop()
        // Leaving the app (Home, a call): keep the in-game save. The emulator is paused here, so no thread switch.
        if (!finishing && bench == null && ::retroView.isInitialized) writeSram(false)
    }

    override fun onDestroy() {
        super.onDestroy()
        if (::inputManager.isInitialized) inputManager.unregisterInputDeviceListener(padListener)
        if (isFinishing && !reported && ::gameId.isInitialized) {
            reported = true
            if (bench != null) LaunchMePlugin.benchDone(gameId, benchFps, error)
            else LaunchMePlugin.gameExited(gameId, startedAt, error)
        }
    }

    // ---------- helpers ----------
    private fun toast(text: String) = Toast.makeText(this, text, Toast.LENGTH_SHORT).show()

    private fun hideSystemBars() {
        WindowCompat.setDecorFitsSystemWindows(window, false)
        val c = WindowCompat.getInsetsController(window, window.decorView)
        c.hide(WindowInsetsCompat.Type.systemBars())
        c.systemBarsBehavior = WindowInsetsControllerCompat.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE
    }
}
