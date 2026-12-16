package com.launchme.android

import android.content.Context
import android.content.res.Configuration
import java.util.Locale

/**
 * The launcher's language (Settings → Language, kept in the WebView) for the native game screens: GameActivity and
 * PauseMenuActivity show their text in it (res/values, res/values-es), whatever the device's language. The launcher
 * sends it with each launch (LaunchMePlugin); until then the device's language is used.
 */
object UiLang {
    @Volatile var tag: String? = null

    fun wrap(base: Context): Context {
        val t = tag ?: return base
        val cfg = Configuration(base.resources.configuration)
        cfg.setLocale(Locale.forLanguageTag(t))
        return base.createConfigurationContext(cfg)
    }
}
