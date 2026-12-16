package com.launchme.android

import android.app.ActivityManager
import android.content.Context
import android.opengl.EGL14
import android.opengl.EGLConfig
import android.opengl.GLES20
import android.os.Build
import android.provider.Settings
import com.getcapacitor.JSObject
import java.io.File

/** What the hardware check (A4) knows about the device before it measures anything. */
object DeviceInfo {
    fun read(ctx: Context): JSObject {
        val o = JSObject()
        val name = Settings.Global.getString(ctx.contentResolver, "device_name")
        o.put("name", if (name.isNullOrBlank()) "${Build.MANUFACTURER} ${Build.MODEL}" else name)
        o.put("manufacturer", Build.MANUFACTURER)
        o.put("model", Build.MODEL)
        o.put("soc", if (Build.VERSION.SDK_INT >= 31) "${Build.SOC_MANUFACTURER} ${Build.SOC_MODEL}" else Build.HARDWARE)
        o.put("android", Build.VERSION.RELEASE)
        val mem = ActivityManager.MemoryInfo()
        (ctx.getSystemService(Context.ACTIVITY_SERVICE) as ActivityManager).getMemoryInfo(mem)
        o.put("ramGb", Math.round(mem.totalMem / 1073741824.0 * 10) / 10.0)
        val cores = Runtime.getRuntime().availableProcessors()
        o.put("cores", cores)
        val maxKhz = (0 until cores).maxOfOrNull { cpuMaxKhz(it) } ?: 0L
        o.put("cpuGhz", Math.round(maxKhz / 100000.0) / 10.0)
        val (vendor, renderer) = gpu()
        o.put("gpuVendor", vendor)
        o.put("gpu", renderer)
        return o
    }

    private fun cpuMaxKhz(i: Int): Long =
        try {
            File("/sys/devices/system/cpu/cpu$i/cpufreq/cpuinfo_max_freq").readText().trim().toLong()
        } catch (_: Exception) {
            0L
        }

    /** GPU vendor and renderer strings from a throwaway 1x1 OpenGL ES context. */
    private fun gpu(): Pair<String, String> {
        val display = EGL14.eglGetDisplay(EGL14.EGL_DEFAULT_DISPLAY)
        if (display == EGL14.EGL_NO_DISPLAY) return "" to ""
        val v = IntArray(2)
        // No eglTerminate afterwards: the display is shared with the game screen's GL surface in this process.
        if (!EGL14.eglInitialize(display, v, 0, v, 1)) return "" to ""
        run {
            val attrs = intArrayOf(EGL14.EGL_RENDERABLE_TYPE, EGL14.EGL_OPENGL_ES2_BIT, EGL14.EGL_SURFACE_TYPE, EGL14.EGL_PBUFFER_BIT, EGL14.EGL_NONE)
            val configs = arrayOfNulls<EGLConfig>(1)
            val n = IntArray(1)
            if (!EGL14.eglChooseConfig(display, attrs, 0, configs, 0, 1, n, 0) || n[0] == 0) return "" to ""
            val ctx = EGL14.eglCreateContext(display, configs[0], EGL14.EGL_NO_CONTEXT, intArrayOf(EGL14.EGL_CONTEXT_CLIENT_VERSION, 2, EGL14.EGL_NONE), 0)
            val surface = EGL14.eglCreatePbufferSurface(display, configs[0], intArrayOf(EGL14.EGL_WIDTH, 1, EGL14.EGL_HEIGHT, 1, EGL14.EGL_NONE), 0)
            EGL14.eglMakeCurrent(display, surface, surface, ctx)
            val result = (GLES20.glGetString(GLES20.GL_VENDOR) ?: "") to (GLES20.glGetString(GLES20.GL_RENDERER) ?: "")
            EGL14.eglMakeCurrent(display, EGL14.EGL_NO_SURFACE, EGL14.EGL_NO_SURFACE, EGL14.EGL_NO_CONTEXT)
            EGL14.eglDestroySurface(display, surface)
            EGL14.eglDestroyContext(display, ctx)
            return result
        }
    }
}
