package com.launchme.android;

import android.os.Bundle;
import android.view.KeyEvent;
import android.view.MotionEvent;
import androidx.core.view.WindowCompat;
import androidx.core.view.WindowInsetsCompat;
import androidx.core.view.WindowInsetsControllerCompat;
import com.getcapacitor.BridgeActivity;

/**
 * LaunchME runs full screen like a console: the status and navigation bars stay hidden until swiped in.
 * Controller buttons and sticks go to the launcher as its pad:nav keys (LauncherPad), not to the WebView.
 */
public class MainActivity extends BridgeActivity {
    private LauncherPad pad;

    @Override
    public void onCreate(Bundle savedInstanceState) {
        registerPlugin(LaunchMePlugin.class);
        super.onCreate(savedInstanceState);
        hideSystemBars();
        pad = new LauncherPad(this, key -> { LaunchMePlugin.Companion.padNav(key); return kotlin.Unit.INSTANCE; },
            () -> { LaunchMePlugin.Companion.padsChanged(); return kotlin.Unit.INSTANCE; });
        LaunchMePlugin.Companion.setPad(pad);
    }

    @Override
    public void onResume() {
        super.onResume();
        pad.start();
    }

    @Override
    public void onPause() {
        super.onPause();
        pad.stop();
    }

    @Override
    public boolean dispatchKeyEvent(KeyEvent event) {
        return pad.onKey(event) || super.dispatchKeyEvent(event);
    }

    @Override
    public boolean dispatchGenericMotionEvent(MotionEvent event) {
        return pad.onMotion(event) || super.dispatchGenericMotionEvent(event);
    }

    @Override
    public void onWindowFocusChanged(boolean hasFocus) {
        super.onWindowFocusChanged(hasFocus);
        if (hasFocus) hideSystemBars();
    }

    private void hideSystemBars() {
        WindowCompat.setDecorFitsSystemWindows(getWindow(), false);
        WindowInsetsControllerCompat c = WindowCompat.getInsetsController(getWindow(), getWindow().getDecorView());
        c.hide(WindowInsetsCompat.Type.systemBars());
        c.setSystemBarsBehavior(WindowInsetsControllerCompat.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE);
    }
}
