package app.lambert.tasks;
import android.app.Activity;
import android.app.AlertDialog;
import android.os.Bundle;
import android.webkit.*;
import androidx.webkit.WebViewAssetLoader;
import androidx.webkit.WebViewCompat;
import androidx.webkit.WebViewFeature;
import androidx.webkit.WebMessageCompat;
import java.io.ByteArrayInputStream;

public final class MainActivity extends Activity {
 private WebView web;
 private AudioBridge audioBridge;
 private ValueCallback<android.net.Uri[]> audioChooser;
 private boolean backPending;
 private CloudUpdater updater;
 private CalendarSyncManager calendarSync;
 private int bootChecks;
 private final android.os.Handler bootHandler=new android.os.Handler(android.os.Looper.getMainLooper());
 private static final String HOST="appassets.androidplatform.net";
 private boolean local(android.net.Uri u){
  if(!"https".equals(u.getScheme())||!HOST.equals(u.getHost())||u.getPath()==null)return false;
  String path=u.getPath();
  return path.startsWith("/assets/mobile/")||path.startsWith("/assets/shared-sync/")
   ||"/assets/memory-cards-ui.mjs".equals(path)||"/assets/memory-cards-core.mjs".equals(path)||"/assets/memory-cards.css".equals(path)
   ||path.startsWith("/assets/book-cards/")||path.startsWith("/assets/vendor/ts-fsrs-5.4.1/");
 }
 private boolean cloud(android.net.Uri u){
  if(!"https".equals(u.getScheme())||u.getUserInfo()!=null||(u.getPort()!=-1&&u.getPort()!=443))return false;
  String host=u.getHost(),path=u.getPath();if(host==null||path==null)return false;
  if("lambert-ai-os-dashboard.vercel.app".equals(host)&&("/api/account-config".equals(path)||"/api/feishu-review".equals(path)))return true;
  return host.matches("[a-z0-9-]+\\.supabase\\.co")&&(path.startsWith("/auth/v1/")||path.startsWith("/rest/v1/"));
 }
 @Override public void onCreate(Bundle state){
  super.onCreate(state);
  android.widget.FrameLayout root=new android.widget.FrameLayout(this);root.setBackgroundColor(0xff7357d7);
  try{updater=CloudUpdater.get(this);updater.start();}catch(Exception ignored){updater=null;}
  web=new WebView(this);root.addView(web,new android.widget.FrameLayout.LayoutParams(-1,-1));setContentView(root);
  if(android.os.Build.VERSION.SDK_INT>=30){
   getWindow().setDecorFitsSystemWindows(false);
   root.setOnApplyWindowInsetsListener((view,insets)->{
    int types=android.view.WindowInsets.Type.systemBars()|android.view.WindowInsets.Type.displayCutout()|android.view.WindowInsets.Type.ime();
    android.graphics.Insets safe=insets.getInsets(types);
    view.setPadding(safe.left,safe.top,safe.right,safe.bottom);
    // Resize the WebView itself; do not pad inside WebView or apply insets twice.
    return new android.view.WindowInsets.Builder(insets).setInsets(types,android.graphics.Insets.NONE).build();
   });
  }else root.setFitsSystemWindows(true);
  root.requestApplyInsets();
  getWindow().setStatusBarColor(0xff7357d7);getWindow().setNavigationBarColor(0xfff5f3ff);
  WebView.setWebContentsDebuggingEnabled(false);
  WebSettings s=web.getSettings();s.setJavaScriptEnabled(true);s.setDomStorageEnabled(true);
  s.setCacheMode(WebSettings.LOAD_NO_CACHE);s.setAllowFileAccess(false);s.setAllowContentAccess(true);s.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
  s.setJavaScriptCanOpenWindowsAutomatically(false);s.setSupportMultipleWindows(false);s.setGeolocationEnabled(false);
  final WebViewAssetLoader loader=new WebViewAssetLoader.Builder().addPathHandler("/assets/",new WebViewAssetLoader.AssetsPathHandler(this)).build();
  web.setWebViewClient(new WebViewClient(){
   @Override public void onPageFinished(WebView v,String url){if(updater!=null&&updater.probation()){bootChecks=0;checkBoot();}}
   @Override public boolean shouldOverrideUrlLoading(WebView v,WebResourceRequest r){
    android.net.Uri u=r.getUrl();
    if(r.hasGesture()&&r.isForMainFrame()&&"https".equals(u.getScheme())&&u.getUserInfo()==null&&(u.getPort()==-1||u.getPort()==443)&&u.getHost()!=null&&(u.getHost().equals("feishu.cn")||u.getHost().endsWith(".feishu.cn"))){try{startActivity(new android.content.Intent(android.content.Intent.ACTION_VIEW,u));}catch(android.content.ActivityNotFoundException ignored){}return true;}
    return !local(u);
   }
   @Override public WebResourceResponse shouldInterceptRequest(WebView v,WebResourceRequest r){
    if(local(r.getUrl())){if(updater!=null){String path=r.getUrl().getPath().substring("/assets/".length());WebResourceResponse response=updater.control(path);if(response==null)response=updater.asset(path);if(response!=null)return response;}WebResourceResponse a=loader.shouldInterceptRequest(r.getUrl());if(a!=null){if(r.getUrl().getPath().endsWith(".mjs"))a.setMimeType("text/javascript");return a;}}
    if(cloud(r.getUrl())&&!r.isForMainFrame())return null;
    return new WebResourceResponse("text/plain","UTF-8",403,"Blocked",java.util.Collections.emptyMap(),new ByteArrayInputStream(new byte[0]));
   }
  });
  calendarSync=new CalendarSyncManager(this);
  if(WebViewFeature.isFeatureSupported(WebViewFeature.WEB_MESSAGE_LISTENER)){
   WebViewCompat.addWebMessageListener(web,"LambertCalendarNative",
    java.util.Collections.singleton("https://"+HOST),
    (view,message,origin,mainFrame,reply)->{
     if(mainFrame&&message.getType()==WebMessageCompat.TYPE_STRING&&"https".equals(origin.getScheme())&&HOST.equals(origin.getHost())
       && ("https://"+HOST+"/assets/mobile/index.html").equals(view.getUrl())){
      CalendarEventEditor.open(this,message.getData());
     }
    });
  }
  if(WebViewFeature.isFeatureSupported(WebViewFeature.WEB_MESSAGE_LISTENER)){
   WebViewCompat.addWebMessageListener(web,"LambertCalendarSync",
    java.util.Collections.singleton("https://"+HOST),
    (view,message,origin,mainFrame,reply)->{
     if(mainFrame&&message.getType()==WebMessageCompat.TYPE_STRING&&"https".equals(origin.getScheme())&&HOST.equals(origin.getHost())
       && ("https://"+HOST+"/assets/mobile/index.html").equals(view.getUrl())){
      runOnUiThread(()->{if(calendarSync!=null)calendarSync.handle(message.getData());});
     }
    });
  }
  audioBridge=new AudioBridge(this);web.addJavascriptInterface(audioBridge,"LambertAudioNative");
  web.setWebChromeClient(new WebChromeClient(){
   @Override public boolean onShowFileChooser(WebView v,ValueCallback<android.net.Uri[]> callback,FileChooserParams params){
    if(audioChooser!=null)audioChooser.onReceiveValue(null);audioChooser=callback;
    android.content.Intent pick=FilePicker.create(params.getAcceptTypes(),params.getMode());
    try{startActivityForResult(pick,721);return true;}catch(android.content.ActivityNotFoundException e){audioChooser=null;callback.onReceiveValue(null);return true;}
   }
   @Override public boolean onJsAlert(WebView v,String url,String msg,JsResult result){new AlertDialog.Builder(MainActivity.this).setMessage(msg).setPositiveButton("确定",(d,w)->result.confirm()).setOnCancelListener(d->result.cancel()).show();return true;}
   @Override public void onPermissionRequest(PermissionRequest request){request.deny();}
  });
  if(android.os.Build.VERSION.SDK_INT>=33)getOnBackInvokedDispatcher().registerOnBackInvokedCallback(android.window.OnBackInvokedDispatcher.PRIORITY_DEFAULT,()->handleBack());
  web.loadUrl("https://"+HOST+"/assets/mobile/index.html");
  if(updater!=null){updater.check();if(updater.probation())bootHandler.postDelayed(()->failBoot(),20000);}
 }
 private void failBoot(){if(web==null||updater==null||!updater.probation())return;bootHandler.removeCallbacksAndMessages(null);updater.rollback();web.stopLoading();web.loadUrl("https://"+HOST+"/assets/mobile/index.html");}
 private void checkBoot(){if(web==null||updater==null||!updater.probation())return;web.evaluateJavascript("Boolean(window.MobileBootReady&&window.LambertData&&document.querySelectorAll('#tabs button').length>=3)",ready->{if(isDestroyed()||isFinishing()||web==null)return;if("true".equals(ready)){updater.healthy();bootHandler.removeCallbacksAndMessages(null);}else if(++bootChecks>=30){failBoot();}else bootHandler.postDelayed(()->checkBoot(),500);});}
 private void handleBack(){if(backPending)return;backPending=true;web.evaluateJavascript("Boolean(window.MobileNavigation&&window.MobileNavigation.back())", handled->{backPending=false;if(!"true".equals(handled)){if(web.canGoBack())web.goBack();else finish();}});}
 @Override public void onBackPressed(){handleBack();}
 @Override public void onRequestPermissionsResult(int request,String[] permissions,int[] grants){super.onRequestPermissionsResult(request,permissions,grants);if(calendarSync!=null)calendarSync.permissionResult(request,grants);}
 @Override protected void onActivityResult(int request,int result,android.content.Intent data){super.onActivityResult(request,result,data);if(request!=721||audioChooser==null)return;ValueCallback<android.net.Uri[]> callback=audioChooser;audioChooser=null;java.util.ArrayList<android.net.Uri> uris=new java.util.ArrayList<>();if(result==RESULT_OK&&data!=null){if(data.getClipData()!=null){if(data.getClipData().getItemCount()>200){android.widget.Toast.makeText(this,"一次最多选择200条音频",android.widget.Toast.LENGTH_LONG).show();callback.onReceiveValue(null);return;}for(int i=0;i<Math.min(200,data.getClipData().getItemCount());i++)uris.add(data.getClipData().getItemAt(i).getUri());}else if(data.getData()!=null)uris.add(data.getData());}callback.onReceiveValue(uris.isEmpty()?null:uris.toArray(new android.net.Uri[0]));}
 @Override protected void onDestroy(){bootHandler.removeCallbacksAndMessages(null);if(audioChooser!=null){audioChooser.onReceiveValue(null);audioChooser=null;}if(audioBridge!=null)audioBridge.close();if(web!=null){web.removeJavascriptInterface("LambertAudioNative");web.destroy();web=null;}super.onDestroy();}
}
