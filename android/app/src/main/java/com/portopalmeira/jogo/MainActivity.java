package com.portopalmeira.jogo;

import android.app.Activity;
import android.content.res.AssetManager;
import android.net.Uri;
import android.os.Bundle;
import android.view.InputDevice;
import android.view.KeyEvent;
import android.view.MotionEvent;
import android.view.View;
import android.view.WindowManager;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;

import java.io.ByteArrayInputStream;
import java.io.IOException;

/**
 * Tela única: um WebView em tela cheia que roda o jogo a partir de assets/www.
 * Os arquivos são servidos em https://appassets.androidplatform.net/ para que módulos ES e fetch funcionem.
 */
public class MainActivity extends Activity {
    private static final String HOST = "appassets.androidplatform.net";
    private WebView web;

    // ---- Controle Bluetooth (PS4 etc.): estado no layout "standard" do Gamepad API ----
    private final float[] axes = new float[4];
    private final float[] buttons = new float[17];
    private long lastPush = 0;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON | WindowManager.LayoutParams.FLAG_FULLSCREEN);

        web = new WebView(this);
        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setMediaPlaybackRequiresUserGesture(false);

        final AssetManager assets = getAssets();
        web.setWebViewClient(new WebViewClient() {
            @Override
            public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
                Uri url = request.getUrl();
                if (!HOST.equals(url.getHost())) return null;
                String path = url.getPath();
                if (path == null || path.equals("/")) path = "/index.html";
                try {
                    return new WebResourceResponse(mime(path), "utf-8", assets.open("www" + path));
                } catch (IOException e) {
                    WebResourceResponse notFound = new WebResourceResponse("text/plain", "utf-8", new ByteArrayInputStream(new byte[0]));
                    notFound.setStatusCodeAndReasonPhrase(404, "Not Found");
                    return notFound;
                }
            }
        });

        // botão SAIR do menu do jogo chama window.AndroidApp.exit()
        web.addJavascriptInterface(new Object() {
            @android.webkit.JavascriptInterface
            public void exit() { runOnUiThread(() -> finishAndRemoveTask()); }
        }, "AndroidApp");

        setContentView(web);
        web.loadUrl("https://" + HOST + "/index.html");
        hideBars();
    }

    private static String mime(String path) {
        if (path.endsWith(".js")) return "text/javascript";
        if (path.endsWith(".html")) return "text/html";
        if (path.endsWith(".css")) return "text/css";
        if (path.endsWith(".json")) return "application/json";
        if (path.endsWith(".glb")) return "model/gltf-binary";
        if (path.endsWith(".png")) return "image/png";
        return "application/octet-stream";
    }

    @SuppressWarnings("deprecation")
    private void hideBars() {
        getWindow().getDecorView().setSystemUiVisibility(
                View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY | View.SYSTEM_UI_FLAG_FULLSCREEN | View.SYSTEM_UI_FLAG_HIDE_NAVIGATION
                        | View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN | View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION | View.SYSTEM_UI_FLAG_LAYOUT_STABLE);
    }

    private static boolean fromPad(int source) {
        return (source & InputDevice.SOURCE_GAMEPAD) == InputDevice.SOURCE_GAMEPAD
                || (source & InputDevice.SOURCE_JOYSTICK) == InputDevice.SOURCE_JOYSTICK;
    }

    private static int buttonIndex(int keyCode) {
        switch (keyCode) {
            case KeyEvent.KEYCODE_BUTTON_A: return 0;       // X (Cross)
            case KeyEvent.KEYCODE_BUTTON_B: return 1;       // Bolinha
            case KeyEvent.KEYCODE_BUTTON_X: return 2;       // Quadrado
            case KeyEvent.KEYCODE_BUTTON_Y: return 3;       // Triângulo
            case KeyEvent.KEYCODE_BUTTON_L1: return 4;
            case KeyEvent.KEYCODE_BUTTON_R1: return 5;
            case KeyEvent.KEYCODE_BUTTON_L2: return 6;
            case KeyEvent.KEYCODE_BUTTON_R2: return 7;
            case KeyEvent.KEYCODE_BUTTON_SELECT: return 8;  // Share
            case KeyEvent.KEYCODE_BUTTON_START: return 9;   // Options
            case KeyEvent.KEYCODE_BUTTON_THUMBL: return 10;
            case KeyEvent.KEYCODE_BUTTON_THUMBR: return 11;
            case KeyEvent.KEYCODE_DPAD_UP: return 12;
            case KeyEvent.KEYCODE_DPAD_DOWN: return 13;
            case KeyEvent.KEYCODE_DPAD_LEFT: return 14;
            case KeyEvent.KEYCODE_DPAD_RIGHT: return 15;
            case KeyEvent.KEYCODE_BUTTON_MODE: return 16;   // PS
            default: return -1;
        }
    }

    @Override
    public boolean dispatchKeyEvent(KeyEvent event) {
        int idx = buttonIndex(event.getKeyCode());
        if (idx >= 0 && (fromPad(event.getSource()) || KeyEvent.isGamepadButton(event.getKeyCode()))) {
            if (event.getAction() == KeyEvent.ACTION_DOWN) buttons[idx] = 1f;
            else if (event.getAction() == KeyEvent.ACTION_UP) buttons[idx] = 0f;
            push(true);
            return true;
        }
        return super.dispatchKeyEvent(event);
    }

    @Override
    public boolean dispatchGenericMotionEvent(MotionEvent ev) {
        if (fromPad(ev.getSource()) && ev.getAction() == MotionEvent.ACTION_MOVE) {
            axes[0] = ev.getAxisValue(MotionEvent.AXIS_X);
            axes[1] = ev.getAxisValue(MotionEvent.AXIS_Y);
            axes[2] = ev.getAxisValue(MotionEvent.AXIS_Z);
            axes[3] = ev.getAxisValue(MotionEvent.AXIS_RZ);
            float lt = Math.max(ev.getAxisValue(MotionEvent.AXIS_LTRIGGER), ev.getAxisValue(MotionEvent.AXIS_BRAKE));
            float rt = Math.max(ev.getAxisValue(MotionEvent.AXIS_RTRIGGER), ev.getAxisValue(MotionEvent.AXIS_GAS));
            buttons[6] = lt; buttons[7] = rt;
            float hx = ev.getAxisValue(MotionEvent.AXIS_HAT_X), hy = ev.getAxisValue(MotionEvent.AXIS_HAT_Y);
            buttons[12] = hy < -0.5f ? 1f : 0f; buttons[13] = hy > 0.5f ? 1f : 0f;
            buttons[14] = hx < -0.5f ? 1f : 0f; buttons[15] = hx > 0.5f ? 1f : 0f;
            push(false);
            return true;
        }
        return super.dispatchGenericMotionEvent(ev);
    }

    private void push(boolean force) {
        long now = System.currentTimeMillis();
        if (!force && now - lastPush < 8) return;
        lastPush = now;
        if (web == null) return;
        StringBuilder sb = new StringBuilder("window.__nativePad&&window.__nativePad([");
        for (int i = 0; i < axes.length; i++) { if (i > 0) sb.append(','); sb.append(axes[i]); }
        sb.append("],[");
        for (int i = 0; i < buttons.length; i++) { if (i > 0) sb.append(','); sb.append(buttons[i]); }
        sb.append("])");
        web.evaluateJavascript(sb.toString(), null);
    }

    @Override
    public void onWindowFocusChanged(boolean hasFocus) {
        super.onWindowFocusChanged(hasFocus);
        if (hasFocus) hideBars();
    }

    @Override
    protected void onPause() {
        super.onPause();
        if (web != null) web.onPause();
    }

    @Override
    protected void onResume() {
        super.onResume();
        if (web != null) web.onResume();
    }
}
