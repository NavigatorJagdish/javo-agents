package com.javo.workspace;

import android.Manifest;
import android.app.Activity;
import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.view.Gravity;
import android.view.View;
import android.view.WindowInsets;
import android.webkit.CookieManager;
import android.webkit.PermissionRequest;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.Button;
import android.widget.FrameLayout;
import android.widget.LinearLayout;
import android.widget.TextView;

import java.util.Arrays;

public final class WorkspaceActivity extends Activity {
    private static final String DASHBOARD = "http://127.0.0.1:8796/dashboard/?mobile=usb";
    private static final int MIC_PERMISSION = 10;
    private static final int PICK_FILES = 11;
    private WebView workspace;
    private LinearLayout offline;
    private WorkspaceDownloads downloads;
    private PermissionRequest pendingMicrophone;
    private ValueCallback<Uri[]> pendingFiles;

    @Override public void onCreate(Bundle state) {
        super.onCreate(state);
        FrameLayout screen = new FrameLayout(this);
        screen.setOnApplyWindowInsetsListener((view, insets) -> fitSystemBars(view, insets));
        workspace = new WebView(this);
        downloads = new WorkspaceDownloads(this, Uri.parse("http://127.0.0.1:8796"));
        WebSettings settings = workspace.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        settings.setAllowFileAccess(false);
        settings.setAllowContentAccess(false);
        settings.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        settings.setMediaPlaybackRequiresUserGesture(false);
        CookieManager.getInstance().setAcceptCookie(false);
        WebView.setWebContentsDebuggingEnabled(BuildConfig.DEBUG);
        workspace.setWebViewClient(new WebViewClient() {
            @Override public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                Uri url = request.getUrl();
                if (isDashboard(url)) return false;
                if (request.isForMainFrame() && request.hasGesture() && "https".equals(url.getScheme())) {
                    try { startActivity(new Intent(Intent.ACTION_VIEW, url)); }
                    catch (ActivityNotFoundException ignored) { /* No external browser installed. */ }
                }
                return true;
            }

            @Override public void onReceivedError(WebView view, WebResourceRequest request, WebResourceError error) {
                if (request.isForMainFrame()) showOffline();
            }

            @Override public void onReceivedHttpError(WebView view, WebResourceRequest request, WebResourceResponse error) {
                if (request.isForMainFrame()) showOffline();
            }
        });
        workspace.setWebChromeClient(new WebChromeClient() {
            @Override public void onPermissionRequest(PermissionRequest request) {
                runOnUiThread(() -> requestMicrophone(request));
            }

            @Override public void onPermissionRequestCanceled(PermissionRequest request) {
                if (request == pendingMicrophone) pendingMicrophone = null;
            }

            @Override public boolean onShowFileChooser(WebView view, ValueCallback<Uri[]> callback, FileChooserParams options) {
                if (pendingFiles != null) pendingFiles.onReceiveValue(null);
                pendingFiles = callback;
                try { startActivityForResult(options.createIntent(), PICK_FILES); }
                catch (ActivityNotFoundException error) { pendingFiles = null; callback.onReceiveValue(null); }
                return true;
            }
        });
        workspace.setDownloadListener((url, agent, disposition, mime, bytes) -> {
            if (isDashboard(workspace.getUrl())) downloads.start(workspace, url, disposition, mime);
        });

        offline = new LinearLayout(this);
        offline.setPadding(36, 36, 36, 36);
        offline.setGravity(Gravity.CENTER);
        offline.setOrientation(LinearLayout.VERTICAL);
        TextView help = new TextView(this);
        help.setText("Connect to Javo on your PC\n\nStart Javo on Windows, connect your phone by USB, then run Connect-Javo-Android.ps1 on the PC.");
        help.setTextSize(18);
        help.setGravity(Gravity.CENTER);
        offline.addView(help);
        Button retry = new Button(this);
        retry.setText("Try again");
        retry.setOnClickListener(button -> openWorkspace());
        offline.addView(retry);
        screen.addView(workspace, new FrameLayout.LayoutParams(-1, -1));
        screen.addView(offline, new FrameLayout.LayoutParams(-1, -1));
        setContentView(screen);
        openWorkspace();
    }

    private static WindowInsets fitSystemBars(View view, WindowInsets insets) {
        if (Build.VERSION.SDK_INT >= 30) {
            android.graphics.Insets bars = insets.getInsets(WindowInsets.Type.systemBars() | WindowInsets.Type.ime());
            view.setPadding(bars.left, bars.top, bars.right, bars.bottom);
        } else {
            view.setPadding(insets.getSystemWindowInsetLeft(), insets.getSystemWindowInsetTop(),
                insets.getSystemWindowInsetRight(), insets.getSystemWindowInsetBottom());
        }
        return insets;
    }

    private void openWorkspace() {
        offline.setVisibility(View.GONE);
        workspace.setVisibility(View.VISIBLE);
        workspace.loadUrl(DASHBOARD);
    }

    private void showOffline() {
        workspace.setVisibility(View.GONE);
        offline.setVisibility(View.VISIBLE);
    }

    private static boolean isWorkspaceOrigin(Uri url) {
        return "http".equals(url.getScheme()) && "127.0.0.1".equals(url.getHost())
            && url.getPort() == 8796 && url.getUserInfo() == null;
    }

    private static boolean isDashboard(Uri url) {
        return isWorkspaceOrigin(url) && "/dashboard/".equals(url.getPath());
    }

    private static boolean isDashboard(String page) {
        return page != null && isDashboard(Uri.parse(page));
    }

    private void requestMicrophone(PermissionRequest request) {
        if (!isWorkspaceOrigin(request.getOrigin()) || !isDashboard(workspace.getUrl()) ||
                !Arrays.asList(request.getResources()).contains(PermissionRequest.RESOURCE_AUDIO_CAPTURE)) {
            request.deny();
        } else if (checkSelfPermission(Manifest.permission.RECORD_AUDIO) == PackageManager.PERMISSION_GRANTED) {
            request.grant(new String[]{PermissionRequest.RESOURCE_AUDIO_CAPTURE});
        } else if (pendingMicrophone == null) {
            pendingMicrophone = request;
            requestPermissions(new String[]{Manifest.permission.RECORD_AUDIO}, MIC_PERMISSION);
        } else request.deny();
    }

    @Override public void onRequestPermissionsResult(int requestCode, String[] permissions, int[] results) {
        super.onRequestPermissionsResult(requestCode, permissions, results);
        if (requestCode != MIC_PERMISSION || pendingMicrophone == null) return;
        PermissionRequest request = pendingMicrophone;
        pendingMicrophone = null;
        if (results.length > 0 && results[0] == PackageManager.PERMISSION_GRANTED) requestMicrophone(request);
        else request.deny();
    }

    @Override protected void onActivityResult(int requestCode, int resultCode, Intent data) {
        super.onActivityResult(requestCode, resultCode, data);
        if (requestCode == WorkspaceDownloads.SAVE_FILE) {
            downloads.save(resultCode == RESULT_OK && data != null ? data.getData() : null);
            return;
        }
        if (requestCode != PICK_FILES || pendingFiles == null) return;
        ValueCallback<Uri[]> callback = pendingFiles;
        pendingFiles = null;
        Uri[] files = WebChromeClient.FileChooserParams.parseResult(resultCode, data);
        callback.onReceiveValue(files == null ? null : Arrays.stream(files)
            .filter(uri -> "content".equals(uri.getScheme())).toArray(Uri[]::new));
    }

    @Override protected void onStop() {
        workspace.evaluateJavascript("window.dispatchEvent(new Event('javo-mobile-background'))", null);
        super.onStop();
    }

    @Override public void onBackPressed() {
        if (workspace.canGoBack()) workspace.goBack();
        else super.onBackPressed();
    }

    @Override protected void onDestroy() {
        if (pendingFiles != null) pendingFiles.onReceiveValue(null);
        if (pendingMicrophone != null) pendingMicrophone.deny();
        downloads.close();
        workspace.destroy();
        super.onDestroy();
    }
}
