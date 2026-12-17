# 末影·Encryption（moying-encryption）· Release 混淆规则
# WebView 通过反射调用 @JavascriptInterface 方法，必须保留其类名与方法签名
-keepattributes JavascriptInterface,Signature,InnerClasses,EnclosingMethod
-keep class com.moying.encryption.MainActivity$Bridge { *; }
-keepclassmembers class com.moying.encryption.MainActivity$Bridge {
    @android.webkit.JavascriptInterface <methods>;
}
# 保留 Activity 入口
-keep class com.moying.encryption.MainActivity { *; }
# 移除发布包中的日志调用
-assumenosideeffects class android.util.Log {
    public static *** d(...);
    public static *** v(...);
    public static *** i(...);
}
