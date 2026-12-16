package com.launchme.android

import android.content.Context
import android.content.Intent

/** Free edition (LaunchME Retro): no Wii and no Dolphin, so there is nothing to start. */
object WiiLauncher {
    @Suppress("UNUSED_PARAMETER")
    fun intent(context: Context, id: String, path: String, title: String): Intent? = null
}
