package com.launchme.android

import android.content.Context
import java.io.File

/**
 * Where LaunchME keeps a player's game data, all inside the app's private storage (filesDir):
 *   saves/<gameId>.srm     in-game saves (cartridge SRAM)
 *   states/<gameId>.state  the Continue point (save state), written on quit and from the pause menu
 *   states/<gameId>.png    the picture of that moment, shown on the Continue shelf
 *   system/                the cores' system folder (SNES and N64 need no BIOS)
 *   core-saves/            anything a core writes on its own
 */
object GameFiles {
    private fun dir(ctx: Context, name: String) = File(ctx.filesDir, name).apply { mkdirs() }

    fun saves(ctx: Context) = dir(ctx, "saves")
    fun states(ctx: Context) = dir(ctx, "states")
    fun system(ctx: Context) = dir(ctx, "system")
    fun coreSaves(ctx: Context) = dir(ctx, "core-saves")

    fun sram(ctx: Context, id: String) = File(saves(ctx), "$id.srm")
    fun state(ctx: Context, id: String) = File(states(ctx), "$id.state")
    fun picture(ctx: Context, id: String) = File(states(ctx), "$id.png")

    /**
     * The game as a file, for a core that only loads games from a path (bsnes: need_fullpath). The ROM sits in the
     * APK's assets; its copy goes to the app's cache as roms/<name of the asset> and is rewritten when it differs.
     */
    fun romFile(ctx: Context, assetPath: String, bytes: ByteArray): File {
        val file = File(File(ctx.cacheDir, "roms").apply { mkdirs() }, File(assetPath).name)
        if (!file.exists() || file.length() != bytes.size.toLong() || !file.readBytes().contentEquals(bytes)) writeAtomic(file, bytes)
        return file
    }

    /** Writes through a temporary file so a crash mid-write never leaves half a save. */
    fun writeAtomic(file: File, bytes: ByteArray) {
        val tmp = File(file.parentFile, file.name + ".tmp")
        tmp.writeBytes(bytes)
        if (!tmp.renameTo(file)) {
            file.delete()
            tmp.renameTo(file)
        }
    }
}
