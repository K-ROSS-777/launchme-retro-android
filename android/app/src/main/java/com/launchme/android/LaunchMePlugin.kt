package com.launchme.android

import android.content.Intent
import com.getcapacitor.JSArray
import com.getcapacitor.JSObject
import com.getcapacitor.Plugin
import com.getcapacitor.PluginCall
import com.getcapacitor.PluginMethod
import com.getcapacitor.annotation.CapacitorPlugin

/**
 * The launcher's door to the native side (used by src/bridge.ts as Capacitor plugin "LaunchMe").
 *   launch({ id, console, path, title, resume, snesFilter })  starts GameActivity (Wii: WiiLaunchActivity, Dolphin);
 *                                                             resolves at once
 *   states()                                                  game ids with a Continue point, and the states folder
 *   deviceInfo()                                              chip, GPU, memory, CPU (hardware check, A4)
 *   bench({ id, console, path, title, label })                runs a game as a benchmark (hardware check, A4)
 *   pads()                                                    connected controllers { pads: [{ slot, battery, current }] }
 *   setPadLayout({ nintendo })                                Settings → Button layout for the launcher's keys
 *   identifyPad({ slot })                                     rumbles one controller; { ok }
 * Event "gameExited" { gameId, startedAt, endedAt, error } fires when a game closes; "benchDone" { gameId, fps,
 * error } when a benchmark run ends; "padNav" { key } for controller input in the launcher (LauncherPad);
 * "padsChanged" when a controller connects or disconnects.
 */
@CapacitorPlugin(name = "LaunchMe")
class LaunchMePlugin : Plugin() {
    companion object {
        private var instance: LaunchMePlugin? = null
        /** Set by MainActivity. */
        var pad: LauncherPad? = null

        fun padNav(key: String) {
            val data = JSObject()
            data.put("key", key)
            instance?.notifyListeners("padNav", data)
        }

        fun padsChanged() {
            instance?.notifyListeners("padsChanged", JSObject())
        }

        fun gameExited(gameId: String, startedAt: Long, error: String?) {
            val data = JSObject()
            data.put("gameId", gameId)
            data.put("startedAt", startedAt)
            data.put("endedAt", System.currentTimeMillis())
            if (error != null) data.put("error", error)
            instance?.notifyListeners("gameExited", data, true)
        }

        fun benchDone(gameId: String, fps: Double, error: String?) {
            val data = JSObject()
            data.put("gameId", gameId)
            data.put("fps", fps)
            if (error != null) data.put("error", error)
            instance?.notifyListeners("benchDone", data, true)
        }
    }

    override fun load() {
        instance = this
    }

    @PluginMethod
    fun launch(call: PluginCall) {
        val id = call.getString("id") ?: return call.reject("No game id")
        call.getString("lang")?.let { UiLang.tag = it }
        val path = call.getString("path") ?: return call.reject("No game file")
        val console = call.getString("console") ?: "snes"
        if (console == "wii") {
            // Personal edition: LaunchME's own Dolphin (android/wii); the game file is on the device's storage, not in
            // the APK. The free edition has no Wii (WiiLauncher gives no intent).
            val wii = WiiLauncher.intent(context, id, path, call.getString("title") ?: id)
                ?: return call.reject("Wii games do not run in this edition")
            activity.startActivity(wii)
            val result = JSObject()
            result.put("backend", "Dolphin")
            return call.resolve(result)
        }
        if (console != "snes" && console != "n64") return call.reject("$console games do not run on Android")
        val intent = Intent(context, GameActivity::class.java)
            .putExtra(GameActivity.EXTRA_ID, id)
            .putExtra(GameActivity.EXTRA_CONSOLE, console)
            .putExtra(GameActivity.EXTRA_PATH, path)
            .putExtra(GameActivity.EXTRA_TITLE, call.getString("title") ?: id)
            .putExtra(GameActivity.EXTRA_RESUME, call.getBoolean("resume", false) == true)
            .putExtra(GameActivity.EXTRA_SNES_FILTER, call.getString("snesFilter") ?: "sharp")
        activity.startActivity(intent)
        val result = JSObject()
        result.put("backend", if (console == "n64") "Mupen64Plus-Next" else BuildConfig.SNES_BACKEND)
        call.resolve(result)
    }

    /** Hardware check: chip, GPU, memory (DeviceInfo). Runs off the main thread (it makes a GL context). */
    @PluginMethod
    fun deviceInfo(call: PluginCall) {
        Thread { call.resolve(DeviceInfo.read(context)) }.start()
    }

    /** Hardware check: run one game as a benchmark ({ id, console, path, title, label }); the result arrives as
     *  event "benchDone" { gameId, fps, error }. */
    @PluginMethod
    fun bench(call: PluginCall) {
        val id = call.getString("id") ?: return call.reject("No game id")
        call.getString("lang")?.let { UiLang.tag = it }
        val path = call.getString("path") ?: return call.reject("No game file")
        val intent = Intent(context, GameActivity::class.java)
            .putExtra(GameActivity.EXTRA_ID, id)
            .putExtra(GameActivity.EXTRA_CONSOLE, call.getString("console") ?: "n64")
            .putExtra(GameActivity.EXTRA_PATH, path)
            .putExtra(GameActivity.EXTRA_TITLE, call.getString("title") ?: id)
            .putExtra(GameActivity.EXTRA_BENCH, call.getString("label") ?: "")
        activity.startActivity(intent)
        call.resolve()
    }

    @PluginMethod
    fun pads(call: PluginCall) {
        val list = JSArray()
        pad?.pads()?.forEach { (slot, battery, current) ->
            val o = JSObject()
            o.put("slot", slot)
            o.put("battery", battery ?: JSObject.NULL)
            o.put("current", current)
            list.put(o)
        }
        val result = JSObject()
        result.put("pads", list)
        call.resolve(result)
    }

    /** Settings → Button layout: { nintendo } swaps A/B and X/Y in the launcher. */
    @PluginMethod
    fun setPadLayout(call: PluginCall) {
        pad?.nintendo = call.getBoolean("nintendo", false) == true
        call.resolve()
    }

    @PluginMethod
    fun identifyPad(call: PluginCall) {
        val result = JSObject()
        result.put("ok", pad?.identify(call.getInt("slot") ?: 0) == true)
        call.resolve(result)
    }

    @PluginMethod
    fun states(call: PluginCall) {
        val dir = GameFiles.states(context)
        val ids = JSArray()
        dir.listFiles { f -> f.name.endsWith(".state") }?.forEach { ids.put(it.name.removeSuffix(".state")) }
        val pictures = JSArray()
        dir.listFiles { f -> f.name.endsWith(".png") }?.forEach { pictures.put(it.name.removeSuffix(".png")) }
        val result = JSObject()
        result.put("ids", ids)
        result.put("pictures", pictures)
        result.put("dir", dir.absolutePath)
        call.resolve(result)
    }
}
