package com.moying.encryption;

import android.app.Activity;
import android.content.ContentResolver;
import android.content.ContentValues;
import android.content.Intent;
import android.database.Cursor;
import android.graphics.Bitmap;
import android.graphics.Color;
import android.net.Uri;
import android.os.Bundle;
import android.os.Environment;
import android.provider.MediaStore;
import android.util.Base64;
import android.view.Window;
import android.view.WindowManager;
import android.webkit.JavascriptInterface;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;

import org.json.JSONObject;

import java.io.OutputStream;
import java.util.ArrayList;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.ConcurrentHashMap;

/**
 * 末影·Encryption Android 外壳。
 * 加解密逻辑全部位于 assets/www/moying-encryption.js（WebCrypto），本类只负责：
 *   1. 展示本地页面；
 *   2. 让 <input type="file"> 能打开系统文件选择器；
 *   3. 通过分块 JS Bridge 把结果保存到公共「下载/moying-encryption」目录。
 */
public class MainActivity extends Activity {
    private static final int REQ_FILE = 1001;
    private static final String TRUSTED_URL = "file:///android_asset/www/index.html";

    private WebView webView;
    private volatile boolean pageTrusted = false;
    private ValueCallback<Uri[]> filePathCallback;
    private WebChromeClient.FileChooserParams fileChooserParams;
    private final Map<String, SaveTask> saves = new ConcurrentHashMap<>();

    private static final class SaveTask {
        final Uri uri;
        final OutputStream out;
        final String name;

        SaveTask(Uri uri, OutputStream out, String name) {
            this.uri = uri;
            this.out = out;
            this.name = name;
        }
    }

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);

        WebView.setWebContentsDebuggingEnabled(false);

        Window window = getWindow();
        window.addFlags(WindowManager.LayoutParams.FLAG_DRAWS_SYSTEM_BAR_BACKGROUNDS);
        window.setStatusBarColor(Color.parseColor("#06040D"));
        window.setNavigationBarColor(Color.parseColor("#06040D"));

        webView = new WebView(this);
        webView.setBackgroundColor(Color.parseColor("#06040D"));
        setContentView(webView);

        WebSettings settings = webView.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        settings.setAllowFileAccess(true);
        settings.setAllowContentAccess(true);
        settings.setAllowFileAccessFromFileURLs(false);
        settings.setAllowUniversalAccessFromFileURLs(false);
        settings.setJavaScriptCanOpenWindowsAutomatically(false);
        settings.setGeolocationEnabled(false);
        settings.setSaveFormData(false);
        settings.setMediaPlaybackRequiresUserGesture(true);
        settings.setSupportZoom(false);
        settings.setBuiltInZoomControls(false);
        settings.setDisplayZoomControls(false);
        settings.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);

        webView.addJavascriptInterface(new Bridge(), "AndroidBridge");
        // 页面无需文本长按选择（复制密码等操作由界面按钮完成），减少源码/内容被长按抓取的面。
        webView.setLongClickable(false);
        webView.setOnLongClickListener(v -> true);

        webView.setWebViewClient(new WebViewClient() {
            @Override
            public void onPageStarted(WebView view, String url, Bitmap favicon) {
                pageTrusted = isTrustedUrl(url);
            }

            @Override
            public void onPageFinished(WebView view, String url) {
                pageTrusted = isTrustedUrl(url);
            }

            @Override
            public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                Uri uri = request.getUrl();
                if (uri == null || !"file".equals(uri.getScheme()) || uri.getPath() == null) return true;
                return !uri.getPath().equals("/android_asset/www/index.html");
            }

            @Override
            @SuppressWarnings("deprecation")
            public boolean shouldOverrideUrlLoading(WebView view, String url) {
                return true;
            }
        });

        webView.setWebChromeClient(new WebChromeClient() {
            @Override
            public boolean onCreateWindow(WebView view, boolean isDialog, boolean isUserGesture, android.os.Message resultMsg) {
                return false;
            }

            @Override
            public boolean onShowFileChooser(WebView view, ValueCallback<Uri[]> callback, FileChooserParams params) {
                if (filePathCallback != null) {
                    filePathCallback.onReceiveValue(null);
                }
                filePathCallback = callback;
                fileChooserParams = params;
                Intent intent = new Intent(Intent.ACTION_OPEN_DOCUMENT);
                intent.addCategory(Intent.CATEGORY_OPENABLE);
                intent.setType("*/*");
                intent.putExtra(Intent.EXTRA_ALLOW_MULTIPLE, true);
                intent.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
                try {
                    startActivityForResult(intent, REQ_FILE);
                    return true;
                } catch (Exception e) {
                    filePathCallback = null;
                    fileChooserParams = null;
                    return false;
                }
            }
        });

        if (savedInstanceState != null && webView.restoreState(savedInstanceState) != null) {
            // 已恢复页面状态
        } else {
            webView.loadUrl(TRUSTED_URL);
        }
        webView.post(() -> {
            WebView view = webView;
            if (view != null) pageTrusted = isTrustedUrl(view.getUrl());
        });
    }

    @Override
    protected void onActivityResult(int requestCode, int resultCode, Intent data) {
        if (requestCode != REQ_FILE) {
            super.onActivityResult(requestCode, resultCode, data);
            return;
        }
        if (filePathCallback == null) return;
        Uri[] results = null;
        if (resultCode == RESULT_OK && data != null) {
            if (data.getClipData() != null) {
                int count = data.getClipData().getItemCount();
                ArrayList<Uri> uris = new ArrayList<>();
                for (int i = 0; i < count; i++) {
                    Uri uri = data.getClipData().getItemAt(i).getUri();
                    if (uri != null) uris.add(uri);
                }
                if (!uris.isEmpty()) results = uris.toArray(new Uri[0]);
            } else if (data.getData() != null) {
                results = new Uri[]{data.getData()};
            } else if (fileChooserParams != null) {
                results = WebChromeClient.FileChooserParams.parseResult(resultCode, data);
            }
        }
        filePathCallback.onReceiveValue(results);
        filePathCallback = null;
        fileChooserParams = null;
    }

    @Override
    protected void onSaveInstanceState(Bundle outState) {
        if (webView != null) webView.saveState(outState);
        super.onSaveInstanceState(outState);
    }

    @Override
    public void onBackPressed() {
        if (webView != null && webView.canGoBack()) {
            webView.goBack();
        } else {
            super.onBackPressed();
        }
    }

    @Override
    protected void onDestroy() {
        for (String token : new ArrayList<>(saves.keySet())) {
            abortTask(token);
        }
        pageTrusted = false;
        if (webView != null) {
            webView.removeJavascriptInterface("AndroidBridge");
            webView.destroy();
            webView = null;
        }
        super.onDestroy();
    }

    private static String sanitizeName(String name) {
        if (name == null) name = "file";
        name = name.replace('\\', '/');
        int slash = name.lastIndexOf('/');
        if (slash >= 0) name = name.substring(slash + 1);
        name = name.replaceAll("[\\x00-\\x1f\\x7f<>:\"|?*]", "_").trim();
        while (name.endsWith(".") || name.endsWith(" ")) {
            name = name.substring(0, name.length() - 1);
        }
        if (name.isEmpty() || name.equals(".") || name.equals("..")) name = "file";
        if (name.length() > 120) {
            int dot = name.lastIndexOf('.');
            if (dot > 0 && dot < name.length() - 1 && name.length() - dot <= 12) {
                String ext = name.substring(dot);
                name = name.substring(0, Math.min(dot, 120 - ext.length())) + ext;
            } else {
                name = name.substring(0, 120);
            }
        }
        return name;
    }

    private static String messageOf(Exception e) {
        String msg = e.getMessage();
        return (msg == null || msg.trim().isEmpty()) ? e.getClass().getSimpleName() : msg;
    }

    private void abortTask(String token) {
        SaveTask task = saves.remove(token);
        if (task == null) return;
        try {
            synchronized (task) {
                task.out.close();
            }
        } catch (Exception ignored) {
        }
        try {
            getContentResolver().delete(task.uri, null, null);
        } catch (Exception ignored) {
        }
    }

    private static boolean isTrustedUrl(String url) {
        return url != null && (url.equals(TRUSTED_URL) || url.startsWith(TRUSTED_URL + "#"));
    }

    /**
     * JS Bridge 运行在 JavaBridge 后台线程，不能在这里调用 WebView.getUrl() 等 UI 线程方法；
     * 页面信任状态由 WebViewClient 在 UI 线程维护，bridge 只读取 volatile 布尔值。
     */
    private boolean isTrustedPage() {
        return pageTrusted;
    }

    public final class Bridge {
        @JavascriptInterface
        public String beginSave(String name, String mime) {
            if (!isTrustedPage()) return "ERR:未授权的调用来源";
            Uri uri = null;
            OutputStream out = null;
            try {
                String safe = sanitizeName(name);
                if (mime == null || mime.trim().isEmpty() || mime.indexOf('/') < 0) {
                    mime = "application/octet-stream";
                }
                ContentValues values = new ContentValues();
                values.put(MediaStore.Downloads.DISPLAY_NAME, safe);
                values.put(MediaStore.Downloads.MIME_TYPE, mime);
                values.put(MediaStore.Downloads.RELATIVE_PATH, Environment.DIRECTORY_DOWNLOADS + "/moying-encryption");
                values.put(MediaStore.Downloads.IS_PENDING, 1);

                ContentResolver resolver = getContentResolver();
                uri = resolver.insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, values);
                if (uri == null) return "ERR:无法在下载目录创建文件";
                out = resolver.openOutputStream(uri);
                if (out == null) {
                    resolver.delete(uri, null, null);
                    return "ERR:无法写入下载目录";
                }
                String token = UUID.randomUUID().toString();
                saves.put(token, new SaveTask(uri, out, safe));
                return token;
            } catch (Exception e) {
                if (uri != null) {
                    try {
                        getContentResolver().delete(uri, null, null);
                    } catch (Exception ignored) {
                    }
                }
                if (out != null) {
                    try {
                        out.close();
                    } catch (Exception ignored) {
                    }
                }
                return "ERR:" + messageOf(e);
            }
        }

        @JavascriptInterface
        public boolean writeChunk(String token, String base64) {
            if (!isTrustedPage()) return false;
            SaveTask task = saves.get(token);
            if (task == null || base64 == null) return false;
            try {
                byte[] data = Base64.decode(base64, Base64.DEFAULT);
                synchronized (task) {
                    task.out.write(data);
                }
                return true;
            } catch (Exception e) {
                return false;
            }
        }

        @JavascriptInterface
        public String finishSave(String token) {
            if (!isTrustedPage()) return "{\"ok\":false,\"error\":\"未授权的调用来源\"}";
            SaveTask task = saves.remove(token);
            if (task == null) {
                return "{\"ok\":false,\"error\":\"保存会话不存在\"}";
            }
            try {
                synchronized (task) {
                    task.out.flush();
                    task.out.close();
                }
                ContentValues done = new ContentValues();
                done.put(MediaStore.Downloads.IS_PENDING, 0);
                getContentResolver().update(task.uri, done, null, null);

                String display = task.name;
                try (Cursor cursor = getContentResolver().query(
                        task.uri, new String[]{MediaStore.Downloads.DISPLAY_NAME}, null, null, null)) {
                    if (cursor != null && cursor.moveToFirst()) {
                        String actual = cursor.getString(0);
                        if (actual != null && !actual.isEmpty()) display = actual;
                    }
                } catch (Exception ignored) {
                }
                return new JSONObject().put("ok", true).put("name", display).toString();
            } catch (Exception e) {
                try {
                    getContentResolver().delete(task.uri, null, null);
                } catch (Exception ignored) {
                }
                try {
                    return new JSONObject().put("ok", false).put("error", messageOf(e)).toString();
                } catch (Exception jsonError) {
                    return "{\"ok\":false,\"error\":\"保存失败\"}";
                }
            }
        }

        @JavascriptInterface
        public void abortSave(String token) {
            if (!isTrustedPage()) return;
            abortTask(token);
        }
    }
}