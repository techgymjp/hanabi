package jp.techgym.hanabi;

import android.app.Activity;
import android.content.ContentValues;
import android.content.Intent;
import android.content.pm.ApplicationInfo;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Environment;
import android.provider.MediaStore;
import android.util.Base64;
import android.view.WindowManager;
import android.webkit.JavascriptInterface;
import android.webkit.RenderProcessGoneDetail;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.FrameLayout;
import android.widget.Toast;
import androidx.core.content.FileProvider;
import androidx.core.graphics.Insets;
import androidx.core.view.ViewCompat;
import androidx.core.view.WindowCompat;
import androidx.core.view.WindowInsetsCompat;
import androidx.core.view.WindowInsetsControllerCompat;
import androidx.webkit.WebViewAssetLoader;
import java.io.File;
import java.io.FileOutputStream;
import java.io.OutputStream;

/** 端末に入れたゲーム（ウェブ版と同じもの）を全画面で表示する。 */
public class MainActivity extends Activity {
    private static final String HOST = "appassets.androidplatform.net";
    private WebView web;

    @Override
    protected void onCreate(Bundle state) {
        super.onCreate(state);
        WindowCompat.setDecorFitsSystemWindows(getWindow(), false);
        if (Build.VERSION.SDK_INT >= 28) {
            WindowManager.LayoutParams p = getWindow().getAttributes();
            p.layoutInDisplayCutoutMode = WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_SHORT_EDGES;
            getWindow().setAttributes(p);
        }
        if ((getApplicationInfo().flags & ApplicationInfo.FLAG_DEBUGGABLE) != 0) WebView.setWebContentsDebuggingEnabled(true);
        start();
    }

    private void start() {
        WebViewAssetLoader loader = new WebViewAssetLoader.Builder()
                .setDomain(HOST)
                .addPathHandler("/", new WebViewAssetLoader.AssetsPathHandler(this))
                .build();
        web = new WebView(this);
        web.setBackgroundColor(getColor(R.color.night));
        web.getSettings().setJavaScriptEnabled(true);
        web.getSettings().setDomStorageEnabled(true);
        web.getSettings().setMediaPlaybackRequiresUserGesture(false);
        web.getSettings().setAllowFileAccess(false);
        web.getSettings().setAllowContentAccess(false);
        web.getSettings().setTextZoom(100);
        web.setHapticFeedbackEnabled(false);
        web.addJavascriptInterface(new Bridge(), "HanabiApp");
        web.setWebViewClient(new WebViewClient() {
            @Override
            public WebResourceResponse shouldInterceptRequest(WebView v, WebResourceRequest r) {
                return loader.shouldInterceptRequest(r.getUrl());
            }

            @Override
            public boolean shouldOverrideUrlLoading(WebView v, WebResourceRequest r) {
                return !HOST.equals(r.getUrl().getHost());
            }

            // メモリ不足で表示が止められたときは、作り直して続ける
            @Override
            public boolean onRenderProcessGone(WebView v, RenderProcessGoneDetail d) {
                if (v == web) {
                    web.destroy();
                    start();
                }
                return true;
            }
        });
        // 下の操作バーと重ならないよう、その分だけ画面を上げる
        FrameLayout box = new FrameLayout(this);
        box.setBackgroundColor(getColor(R.color.night));
        box.addView(web);
        ViewCompat.setOnApplyWindowInsetsListener(box, (v, in) -> {
            Insets bar = in.getInsets(WindowInsetsCompat.Type.navigationBars());
            v.setPadding(bar.left, 0, bar.right, bar.bottom);
            return new WindowInsetsCompat.Builder(in).setInsets(WindowInsetsCompat.Type.navigationBars(), Insets.NONE).build();
        });
        setContentView(box);
        web.loadUrl("https://" + HOST + "/index.html");
    }

    @Override
    public void onWindowFocusChanged(boolean focus) {
        super.onWindowFocusChanged(focus);
        if (!focus) return;
        WindowInsetsControllerCompat c = WindowCompat.getInsetsController(getWindow(), web);
        c.setSystemBarsBehavior(WindowInsetsControllerCompat.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE);
        // 操作バーまで隠すと、初回にAndroidの案内がゲームをふさぐ。隠すのは時計の欄だけにする
        c.hide(WindowInsetsCompat.Type.statusBars());
    }

    @Override
    protected void onPause() {
        web.onPause();
        super.onPause();
    }

    @Override
    protected void onResume() {
        super.onResume();
        web.onResume();
    }

    @Override
    protected void onDestroy() {
        web.destroy();
        super.onDestroy();
    }

    // 戻る：説明を閉じる → タイトルへ → 終了
    @Override
    @SuppressWarnings("deprecation")
    public void onBackPressed() {
        web.evaluateJavascript("!!(window.hanabiBack && window.hanabiBack())", handled -> {
            if (!"true".equals(handled)) finish();
        });
    }

    private class Bridge {
        @JavascriptInterface
        public void share(String text, String jpeg) {
            byte[] photo = jpeg.isEmpty() ? null : Base64.decode(jpeg, Base64.DEFAULT);
            runOnUiThread(() -> sendTo(text, photo));
        }

        @JavascriptInterface
        public void save(String jpeg, String done) {
            byte[] photo = Base64.decode(jpeg, Base64.DEFAULT);
            // 古い端末では保存に権限が要るため、保存先を選べる共有画面を出す
            boolean ok = Build.VERSION.SDK_INT >= 29 && store(photo);
            runOnUiThread(() -> {
                if (ok) Toast.makeText(MainActivity.this, done, Toast.LENGTH_SHORT).show();
                else sendTo("", photo);
            });
        }
    }

    private boolean store(byte[] photo) {
        if (Build.VERSION.SDK_INT < 29) return false;
        ContentValues v = new ContentValues();
        v.put(MediaStore.Images.Media.DISPLAY_NAME, "hanabi-" + System.currentTimeMillis() + ".jpg");
        v.put(MediaStore.Images.Media.MIME_TYPE, "image/jpeg");
        v.put(MediaStore.Images.Media.RELATIVE_PATH, Environment.DIRECTORY_PICTURES + "/Hanabi");
        Uri uri = null;
        try {
            uri = getContentResolver().insert(MediaStore.Images.Media.EXTERNAL_CONTENT_URI, v);
            if (uri == null) return false;
            try (OutputStream o = getContentResolver().openOutputStream(uri)) {
                o.write(photo);
            }
            return true;
        } catch (Exception e) {
            if (uri != null) getContentResolver().delete(uri, null, null);
            return false;
        }
    }

    private void sendTo(String text, byte[] photo) {
        Intent i = new Intent(Intent.ACTION_SEND).setType("text/plain");
        if (!text.isEmpty()) i.putExtra(Intent.EXTRA_TEXT, text);
        if (photo != null) {
            try {
                File dir = new File(getCacheDir(), "photo");
                dir.mkdirs();
                File f = new File(dir, "hanabi.jpg");
                try (FileOutputStream o = new FileOutputStream(f)) {
                    o.write(photo);
                }
                Uri uri = FileProvider.getUriForFile(this, getPackageName() + ".files", f);
                i.setType("image/jpeg").putExtra(Intent.EXTRA_STREAM, uri).addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
                i.setClipData(android.content.ClipData.newRawUri("", uri));
            } catch (java.io.IOException e) {
                // 写真を書き出せなければ、文だけ送る
            }
        }
        startActivity(Intent.createChooser(i, null));
    }
}
