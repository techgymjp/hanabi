package jp.techgym.hanabi;

import android.content.ContentResolver;
import android.content.ContentValues;
import android.net.Uri;
import android.os.Build;
import android.os.Environment;
import android.provider.MediaStore;
import android.util.Base64;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.File;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.OutputStream;

/** 結果画面の写真（JPEG）を、写真フォルダか、共有用の一時ファイルに書き出す。 */
@CapacitorPlugin(name = "Photo")
public class PhotoPlugin extends Plugin {

    // 写真フォルダに保存する。Android 9 以前は権限が要るので断り、画面側で共有に切り替える
    @PluginMethod
    public void save(PluginCall call) {
        byte[] jpeg = read(call);
        if (jpeg == null) return;
        if (Build.VERSION.SDK_INT < 29) {
            call.reject("unsupported");
            return;
        }
        ContentValues v = new ContentValues();
        v.put(MediaStore.Images.Media.DISPLAY_NAME, "hanabi-" + System.currentTimeMillis() + ".jpg");
        v.put(MediaStore.Images.Media.MIME_TYPE, "image/jpeg");
        v.put(MediaStore.Images.Media.RELATIVE_PATH, Environment.DIRECTORY_PICTURES + "/Hanabi");
        ContentResolver resolver = getContext().getContentResolver();
        Uri uri = null;
        try {
            uri = resolver.insert(MediaStore.Images.Media.EXTERNAL_CONTENT_URI, v);
            if (uri == null) throw new IOException("no uri");
            try (OutputStream o = resolver.openOutputStream(uri)) {
                o.write(jpeg);
            }
            call.resolve();
        } catch (Exception e) {
            if (uri != null) resolver.delete(uri, null, null);
            call.reject("save failed", e);
        }
    }

    // 共有する写真を一時ファイルに書き、その場所を返す
    @PluginMethod
    public void cache(PluginCall call) {
        byte[] jpeg = read(call);
        if (jpeg == null) return;
        File file = new File(getContext().getCacheDir(), "hanabi.jpg");
        try (FileOutputStream o = new FileOutputStream(file)) {
            o.write(jpeg);
            call.resolve(new JSObject().put("uri", Uri.fromFile(file).toString()));
        } catch (IOException e) {
            call.reject("write failed", e);
        }
    }

    private byte[] read(PluginCall call) {
        String data = call.getString("data", "");
        if (data == null || data.isEmpty()) {
            call.reject("no photo");
            return null;
        }
        return Base64.decode(data, Base64.DEFAULT);
    }
}
