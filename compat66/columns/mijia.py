"""Compile and register X08C's Mi Home gesture and boot receiver in a second DEX.

Inputs are the pinned stock binary manifest (after Compat66's normal changes),
the project JDK, and the already provided D8. No network access or ADB calls.
"""
from pathlib import Path
import hashlib
import struct
import subprocess
import tempfile
import zipfile

APP = 'net.oxog.phonebox.panelwv66.MijiaApplication'
BOOT = 'net.oxog.phonebox.panelwv66.Boot66'
BRIDGE_BOOT = 'net.oxog.phonebox.deskpanel.BridgeBootReceiver'
OVERLAY = 'android.permission.SYSTEM_ALERT_WINDOW'
HERE = Path(__file__).resolve().parent
D8 = HERE.parents[1] / 'Tools/d8/r8-8.7.18.jar'


def add_mijia_application(data):
    """Append the application class, optional overlay permission and boot receiver.

    The base apk has no custom Application. Resources and all old indices stay
    in place. Reject unsupported AXML forms to avoid producing a broken APK.
    """
    def u32(i):
        return struct.unpack_from('<I', data, i)[0]

    assert u32(0) == 0x80003 and u32(4) == len(data) and u32(8) == 0x1c0001
    size, count, styles, flags, base, style_base = struct.unpack_from('<6I', data, 12)
    assert (styles, flags, style_base) == (0, 0, 0) and base == 28 + 4*count
    end = 8+size
    def name(n):
        assert 0 <= n < count
        p = 8+base+u32(36+4*n)
        length = struct.unpack_from('<H',data,p)[0]
        assert length < 0x8000
        return data[p+2:p+2+2*length].decode('utf-16le')

    strings = [name(k) for k in range(count)]
    assert not {APP, OVERLAY, BOOT}.intersection(strings)
    android = strings.index('http://schemas.android.com/apk/res/android')
    attr_name = strings.index('name')
    assert u32(end) == 0x80180 and u32(end+8+4*attr_name) == 0x01010003
    def utf16(s):
        return struct.pack('<H',len(s)) + (s+'\0').encode('utf-16le')
    app_name, overlay = utf16(APP), utf16(OVERLAY)
    more = app_name + overlay + utf16(BOOT)
    more += bytes(-len(more) % 4)
    new = bytearray(data[:36])
    struct.pack_into('<II', new, 12, size+12+len(more), count+3)
    struct.pack_into('<I', new, 28, base+12)
    new.extend(data[36:8+base])
    new.extend(struct.pack('<III',size-base,size-base+len(app_name),size-base+len(app_name)+len(overlay)))
    new.extend(data[8+base:end])
    new.extend(more)

    # Keep the attribute list in resource-id order. No id/class/style indices
    # on the stock application tag need to be shifted.
    i = end
    found = permissions = boot_permissions = receivers = 0
    while i < len(data):
        kind, header, n = struct.unpack_from('<HHI', data, i)
        assert n >= 8 and i+n <= len(data)
        node = bytearray(data[i:i+n])
        if kind == 0x102 and name(u32(i+20)) == 'uses-permission' and n == 56 and name(u32(i+44)) == 'android.permission.INTERNET':
            # The stock base has a simple single-attribute permission element.
            # Duplicate it, changing both copies of the name value index.
            assert u32(i+36)==android and u32(i+40)==attr_name and u32(i+52)==u32(i+44)
            assert u32(i+n)==0x100103 and u32(i+n+4)==24 and u32(i+n+20)==u32(i+20)
            extra = bytearray(data[i:i+n+24])
            struct.pack_into('<I',extra,44,count+1)
            struct.pack_into('<I',extra,52,count+1)
            new.extend(extra)
            permissions += 1
        elif kind == 0x102 and name(u32(i+20)) == 'uses-permission' and n == 56 and name(u32(i+44)) == 'android.permission.RECEIVE_BOOT_COMPLETED':
            boot_permissions += 1
        elif kind == 0x102 and name(u32(i+20)) == 'receiver' and n == 96 and u32(i+44) == strings.index(BRIDGE_BOOT):
            # Copy the pinned receiver and its one filter. Keep the stock receiver
            # unchanged so BridgeEntryPoints can still toggle it independently.
            assert struct.unpack_from('<6H',data,i+24) == (20,20,3,0,0,0)
            assert [u32(i+k) for k in (36,56,76)] == [android]*3
            assert [name(u32(i+k)) for k in (40,60,80)] == ['name','enabled','exported']
            assert u32(i+52)==u32(i+44) and u32(i+72)==0 and u32(i+92)==0xffffffff
            assert data[i+51]==3 and data[i+71]==data[i+91]==18
            pos = i+n
            for typ, length, tag in ((0x102,36,'intent-filter'),(0x102,56,'action'),
                                      (0x103,24,'action'),(0x103,24,'intent-filter'),(0x103,24,'receiver')):
                assert u32(pos)==(0x100000 | typ) and u32(pos+4)==length and name(u32(pos+20))==tag
                if typ==0x102 and tag=='action':
                    assert u32(pos+40)==attr_name and name(u32(pos+52))=='android.intent.action.BOOT_COMPLETED'
                pos += length
            extra = bytearray(data[i:pos])
            struct.pack_into('<I',extra,44,count+2)
            struct.pack_into('<I',extra,52,count+2)
            struct.pack_into('<I',extra,72,0xffffffff)  # android:enabled
            struct.pack_into('<I',extra,92,0)           # android:exported
            new.extend(extra)
            receivers += 1
        elif kind == 0x102 and name(u32(i+20)) == 'application':
            found += 1
            start, width, attrs, iid, cls, style = struct.unpack_from('<6H', data, i+24)
            assert (header,start,width,iid,cls,style) == (16,20,20,0,0,0)
            keys = [u32(i+16+start+j*width+4) for j in range(attrs)]
            assert keys == sorted(keys) and attr_name not in keys
            index = 16+start+sum(k < attr_name for k in keys)*width
            node[index:index] = struct.pack('<IIIHBBI', android, attr_name, count, 8, 0, 3, count)
            struct.pack_into('<I', node, 4, n+width)
            struct.pack_into('<H', node, 28, attrs+1)
        new.extend(node)
        i += n
    assert found == permissions == boot_permissions == receivers == 1 and i == len(data)
    struct.pack_into('<I', new, 4, len(new))
    return bytes(new)


# Minimal Android API declarations used solely at javac compile time for the
# local JDK-only toolchain. No android.* stubs are passed as program code to D8.
_STUBS = {
    'os.Bundle':'class Bundle {}',
    'os.Build':'''class Build {
        public static String MODEL;
        public static class VERSION { public static int SDK_INT; }
    }''',
    'net.Uri':'class Uri { public static native Uri parse(String s); }',
    'content.res.Resources':'''class Resources {
        public native int getIdentifier(String name, String defType, String defPackage);
    }''',
    'content.Context':'''class Context {
        public static final String NOTIFICATION_SERVICE="notification";
        public static final String WINDOW_SERVICE="window";
        public native String getPackageName();
        public native Context getApplicationContext();
        public native Object getSystemService(String name);
        public native android.content.res.Resources getResources();
        public native void startActivity(android.content.Intent intent);
    }''',
    'content.Intent':'''class Intent {
        public static final String ACTION_VIEW="android.intent.action.VIEW";
        public static final String ACTION_BOOT_COMPLETED="android.intent.action.BOOT_COMPLETED";
        public static final int FLAG_ACTIVITY_NEW_TASK=0x10000000, FLAG_ACTIVITY_SINGLE_TOP=0x20000000;
        public Intent(String action, android.net.Uri uri) {}
        public Intent() {}
        public native String getAction();
        public native Intent setClassName(String pkg, String name);
        public native Intent addFlags(int flags);
    }''',
    'content.BroadcastReceiver':'''abstract class BroadcastReceiver {
        public abstract void onReceive(Context context, Intent event);
    }''',
    'util.Log':'''class Log {
        public static native int i(String tag,String message);
        public static native int w(String tag,String message);
    }''',
    'app.Application':'''class Application extends android.content.Context {
        public void onCreate(){}
        public native void registerActivityLifecycleCallbacks(ActivityLifecycleCallbacks callback);
        public interface ActivityLifecycleCallbacks {
            void onActivityCreated(Activity a, android.os.Bundle state);
            void onActivityStarted(Activity a);
            void onActivityResumed(Activity a);
            void onActivityPaused(Activity a);
            void onActivityStopped(Activity a);
            void onActivitySaveInstanceState(Activity a, android.os.Bundle state);
            void onActivityDestroyed(Activity a);
        }
    }''',
    'app.Activity':'class Activity extends android.content.Context { public native android.view.Window getWindow(); }',
    'app.PendingIntent':'''class PendingIntent {
        public static final int FLAG_UPDATE_CURRENT=0x08000000,FLAG_IMMUTABLE=0x04000000;
        public static native PendingIntent getActivity(android.content.Context a,int code,android.content.Intent intent,int flags);
    }''',
    'app.NotificationManager':'''class NotificationManager {
        public static final int IMPORTANCE_LOW=2;
        public native boolean areNotificationsEnabled();
        public native void createNotificationChannel(NotificationChannel channel);
        public native void cancel(int id);
        public native void notify(int id, Notification notice);
    }''',
    'app.NotificationChannel':'''class NotificationChannel {
        public NotificationChannel(String id, CharSequence name, int importance) {}
    }''',
    'app.Notification':'''class Notification {
        public static class Builder {
            public Builder(android.content.Context a, String channel) {}
            public native Builder setSmallIcon(int id);
            public native Builder setContentTitle(CharSequence title);
            public native Builder setContentText(CharSequence text);
            public native Builder setContentIntent(PendingIntent tap);
            public native Builder setAutoCancel(boolean flag);
            public native Builder setOnlyAlertOnce(boolean flag);
            public native Notification build();
        }
    }''',
    'graphics.PixelFormat':'class PixelFormat { public static final int TRANSLUCENT=-3; }',
    'graphics.drawable.Drawable':'abstract class Drawable {}',
    'graphics.drawable.GradientDrawable':'''class GradientDrawable extends Drawable {
        public native void setColor(int color);
        public native void setStroke(int width,int color);
        public native void setCornerRadii(float[] radii);
    }''',
    'provider.Settings':'class Settings { public static native boolean canDrawOverlays(android.content.Context a); }',
    'util.TypedValue':'class TypedValue { public static final int COMPLEX_UNIT_PX=0; }',
    'view.Window':'class Window { public native View getDecorView(); }',
    'view.Gravity':'class Gravity { public static final int CENTER_VERTICAL=16, RIGHT=5, BOTTOM=80, LEFT=3, CENTER=17; }',
    'view.WindowManager':'''interface WindowManager {
        void addView(View view, ViewGroup.LayoutParams attrs);
        void removeViewImmediate(View view);
        class LayoutParams extends ViewGroup.LayoutParams {
            public static final int TYPE_APPLICATION_OVERLAY=2038, FLAG_NOT_FOCUSABLE=8, FLAG_NOT_TOUCH_MODAL=32;
            public int gravity, y;
            public LayoutParams(int w,int h,int type,int flags,int format){}
        }
    }''',
    'view.MotionEvent':'''class MotionEvent {
        public static final int ACTION_DOWN=0,ACTION_UP=1,ACTION_MOVE=2,ACTION_POINTER_DOWN=5,ACTION_CANCEL=3;
        public native int getActionMasked();
        public native float getRawX();
        public native float getRawY();
        public native long getEventTime();
    }''',
    'view.View':'''class View {
        public View(android.content.Context c){}
        public native void setTag(Object tag);
        public native void setContentDescription(CharSequence name);
        public native View findViewWithTag(Object tag);
        public native void setBackgroundColor(int color);
        public native void setBackground(android.graphics.drawable.Drawable image);
        public native boolean postDelayed(Runnable action,long delay);
        public native boolean removeCallbacks(Runnable action);
        public interface OnTouchListener { boolean onTouch(View v,MotionEvent e); }
        public native void setOnTouchListener(OnTouchListener listener);
    }''',
    'view.ViewGroup':'''class ViewGroup extends View {
        public ViewGroup(android.content.Context c){super(c);}
        public native int getChildCount();
        public native View getChildAt(int index);
        public static class LayoutParams {}
        public static class MarginLayoutParams extends LayoutParams { public int topMargin, rightMargin, bottomMargin; }
        public native void addView(View v, LayoutParams params);
    }''',
    'webkit.ValueCallback':'''interface ValueCallback<T> { void onReceiveValue(T value); }''',
    'webkit.WebView':'''class WebView extends android.view.ViewGroup {
        public WebView(android.content.Context c){super(c);}
        public native String getUrl();
        public native void evaluateJavascript(String script, ValueCallback<String> callback);
    }''',
    'widget.FrameLayout':'''class FrameLayout extends android.view.ViewGroup {
        public FrameLayout(android.content.Context a){super(a);}
        public static class LayoutParams extends android.view.ViewGroup.MarginLayoutParams {
            public LayoutParams(int w,int h,int gravity){}
        }
    }''',
    'widget.TextView':'''class TextView extends android.view.View {
        public TextView(android.content.Context a){super(a);}
        public native void setText(CharSequence text);
        public native void setGravity(int gravity);
        public native void setTextColor(int color);
        public native void setTextSize(int unit,float px);
        public native void setIncludeFontPadding(boolean include);
    }''',
    'widget.Toast':'''class Toast {
        public static final int LENGTH_SHORT=0;
        public static native Toast makeText(android.content.Context a, CharSequence s, int duration);
        public native void show();
    }''',
}


def build_mijia(build_dir, extra_java=(), extra_stubs=None):
    """Return classes2.dex bytes. Keep generated sources out of the APK."""
    assert hashlib.sha256(D8.read_bytes()).hexdigest() == '58366f77067207c39a17d469de7b05701d2877212a9c55201bcb0af43e59e903'
    path = Path(build_dir).resolve()
    path.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory(dir=path) as tmp:
        src = Path(tmp)
        compiled = src / 'javac'
        compiled.mkdir()
        sources = []
        for fq, body in {**_STUBS, **(extra_stubs or {})}.items():
            package, name = fq.rsplit('.',1)
            target = src / 'android' / Path(*package.split('.')) / (name+'.java')
            target.parent.mkdir(parents=True,exist_ok=True)
            target.write_text('package android.'+package+'; public '+body,'utf8')
            sources.append(target)
        helper = src / 'MijiaApplication.java'
        helper.write_bytes((HERE/'mijia.java').read_bytes())
        subprocess.run(['javac','-encoding','UTF-8','--release','8','-g:none','-Xlint:-options',
                        '-d',compiled,*sources,helper,HERE/'Boot66.java',*extra_java],check=True)
        program = sorted((compiled / 'net/oxog/phonebox/panelwv66').glob('*.class'))
        assert {'MijiaApplication.class','Boot66.class'}.issubset(p.name for p in program)
        declarations = src / 'android-stubs.jar'
        with zipfile.ZipFile(declarations,'w') as z:
            for stub in sorted((compiled/'android').rglob('*.class')):
                z.write(stub,stub.relative_to(compiled).as_posix())
        dex = src / 'dex'
        dex.mkdir()
        # No lambdas or default methods, all classes are plain Java and Android.
        subprocess.run(['java','-cp',D8,'com.android.tools.r8.D8','--release','--min-api','21','--no-desugaring',
                        '--lib',declarations,'--output',dex,*program],check=True)
        out = (dex/'classes.dex').read_bytes()
        assert out.startswith(b'dex\n') and b'mico://launcher/miot' in out
        count, offset = struct.unpack_from('<II',out,96)
        assert count >= len(program)
        strings, types = struct.unpack_from('<I',out,60)[0], struct.unpack_from('<I',out,68)[0]
        for i in range(count):
            idx = struct.unpack_from('<I',out,offset+32*i)[0]
            name_idx = struct.unpack_from('<I',out,types+4*idx)[0]
            p = struct.unpack_from('<I',out,strings+4*name_idx)[0]
            assert out[p+1:].startswith(b'Lnet/oxog/phonebox/panelwv66/')
        assert b'Lnet/oxog/phonebox/panelwv66/Boot66;' in out
        return out
