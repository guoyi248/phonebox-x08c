package net.oxog.phonebox.panelwv66;

import android.app.Activity;
import android.app.Application;
import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.graphics.PixelFormat;
import android.graphics.drawable.GradientDrawable;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.provider.Settings;
import android.util.TypedValue;
import android.view.Gravity;
import android.view.MotionEvent;
import android.view.View;
import android.view.ViewGroup;
import android.view.WindowManager;
import android.webkit.WebView;
import android.widget.FrameLayout;
import android.widget.TextView;
import android.widget.Toast;

/**
 * The X08C return control follows the panel lifecycle, including HOME and
 * voice navigation. Only a user tap or swipe opens the dashboard.
 * The original Android Activity and APK classes.dex are unmodified.
 */
public final class MijiaApplication extends Application implements Application.ActivityLifecycleCallbacks {
    private static final String PANEL = "net.oxog.phonebox.deskpanel.MainActivity";
    private static final String XIAO_AI = "com.xiaomi.micolauncher";
    private static final String RETURN_CHANNEL = "x08c.return";
    private static final int RETURN_ID = 8066;
    private static final String HANDLE = "phonebox.x08c.mijia";
    private View tab;
    private boolean compact;
    private boolean panelVisible;
    private boolean quotaRequested;

    void offerReturn() {
        if (!panelVisible && !showTab()) addReturn();
    }

    // Address only the embedded PhoneBox page. Never navigate external WebViews.
    private boolean selectQuota(View view) {
        if (view instanceof WebView) {
            WebView web = (WebView)view;
            String url = web.getUrl();
            if (url == null || !url.startsWith("http://appassets.androidplatform.net/assets/www/index.html")) return false;
            web.evaluateJavascript("(function(){if(location.origin!=='http://appassets.androidplatform.net'||location.pathname!=='/assets/www/index.html')return;"
                + "var d=document.querySelector('#dots .dot[data-i=\"0\"]');"
                + "if(d&&!d.classList.contains('on'))d.click();})();", null);
            return true;
        }
        if (view instanceof ViewGroup) {
            ViewGroup group=(ViewGroup)view;
            for (int i=0; i<group.getChildCount(); ++i) {
                if (selectQuota(group.getChildAt(i))) return true;
            }
        }
        return false;
    }

    @Override public void onCreate() {
        super.onCreate();
        if ("X08C".equalsIgnoreCase(Build.MODEL)) registerActivityLifecycleCallbacks(this);
    }

    @Override public void onActivityResumed(final Activity activity) {
        if (!PANEL.equals(activity.getClass().getName())) return;
        panelVisible = true;
        removeTab();
        clearReturn(activity);
        final View decor = activity.getWindow().getDecorView();
        if (quotaRequested) {
            quotaRequested=false;
            decor.postDelayed(new Runnable() {
                @Override public void run() {
                    if (!panelVisible) return;
                    try { selectQuota(decor); } catch (RuntimeException ignored) { }
                }
            }, 200);
        }
        if (!(decor instanceof FrameLayout) || decor.findViewWithTag(HANDLE) != null) return;
        final FrameLayout edge = new FrameLayout(activity);
        edge.setTag(HANDLE);
        edge.setContentDescription("向左滑打开米家家庭");
        View hint = new View(activity);
        hint.setBackgroundColor(0x88a2b3be);
        FrameLayout.LayoutParams marker = new FrameLayout.LayoutParams(4, 76, Gravity.CENTER_VERTICAL | Gravity.RIGHT);
        marker.rightMargin = 29;
        edge.addView(hint, marker);
        edge.setOnTouchListener(new View.OnTouchListener() {
            private float x, y;
            private long began;
            private boolean tracking;

            @Override public boolean onTouch(View view, MotionEvent event) {
                switch (event.getActionMasked()) {
                    case MotionEvent.ACTION_DOWN:
                        x = event.getRawX();
                        y = event.getRawY();
                        began = event.getEventTime();
                        tracking = true;
                        break;
                    case MotionEvent.ACTION_UP:
                        float dx = x - event.getRawX();
                        float dy = Math.abs(y - event.getRawY());
                        boolean fire = tracking && dx > 82 && dx > dy * 1.35f && event.getEventTime() - began < 1300;
                        tracking = false;
                        if (fire) openHome(activity);
                        break;
                    case MotionEvent.ACTION_POINTER_DOWN:
                    case MotionEvent.ACTION_CANCEL:
                        tracking = false;
                        break;
                    default:
                        break;
                }
                return true;
            }
        });
        FrameLayout.LayoutParams strip = new FrameLayout.LayoutParams(60, -1, Gravity.RIGHT);
        strip.topMargin = 64;
        strip.bottomMargin = 64;
        ((FrameLayout)decor).addView(edge, strip);
    }

    private void openHome(Activity a) {
        Intent miot = new Intent(Intent.ACTION_VIEW, Uri.parse("mico://launcher/miot"))
            .setClassName(XIAO_AI, XIAO_AI + ".common.schema.SchemaActivity")
            .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
        try {
            // The routing Activity finishes immediately. Run it in the OEM home task.
            a.startActivity(miot);
        } catch (RuntimeException unavailable) {
            Toast.makeText(a, "未找到原厂米家入口", Toast.LENGTH_SHORT).show();
            return;
        }
        // The stopped callback provides the return control for this and all other exits.
    }

    private Intent backIntent() {
        return new Intent()
            .setClassName(getPackageName(), PANEL)
            .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_SINGLE_TOP);
    }

    private void removeTab() {
        View previous = tab;
        tab = null;
        if (previous == null) return;
        try {
            WindowManager wm = (WindowManager)getSystemService(Context.WINDOW_SERVICE);
            wm.removeViewImmediate(previous);
        } catch (RuntimeException ignored) { }
    }

    private boolean showTab() {
        if (Build.VERSION.SDK_INT < 26) return false;
        if (tab != null) return true;
        try {
            if (!Settings.canDrawOverlays(this)) return false;
            final WindowManager wm = (WindowManager)getSystemService(Context.WINDOW_SERVICE);
            final TextView button = new TextView(this);
            button.setContentDescription("打开额度与电脑，长按切换大小");
            button.setGravity(Gravity.CENTER);
            button.setIncludeFontPadding(false);
            button.setText(compact ? "›" : "额度 ›");
            button.setTextSize(TypedValue.COMPLEX_UNIT_PX, compact ? 40f : 24f);
            button.setTextColor(0xffabf6e8);
            GradientDrawable bg = new GradientDrawable();
            bg.setColor(0xe2213238);
            bg.setCornerRadii(new float[]{0,0,24,24,24,24,0,0});
            bg.setStroke(1,0x9953b5ac);
            button.setBackground(bg);
            button.setOnTouchListener(new View.OnTouchListener() {
                private float x, y;
                private boolean tracking;
                private final Runnable resize = new Runnable() {
                    @Override public void run() {
                        if (!tracking || tab != button) return;
                        tracking = false;
                        compact = !compact;
                        removeTab();
                        offerReturn();
                    }
                };

                @Override public boolean onTouch(View v, MotionEvent e) {
                    float dx = e.getRawX() - x;
                    float dy = Math.abs(e.getRawY() - y);
                    switch (e.getActionMasked()) {
                        case MotionEvent.ACTION_DOWN:
                            x = e.getRawX();
                            y = e.getRawY();
                            tracking = true;
                            v.postDelayed(resize, 650);
                            break;
                        case MotionEvent.ACTION_MOVE:
                            if (Math.abs(dx) > 14 || dy > 14) v.removeCallbacks(resize);
                            break;
                        case MotionEvent.ACTION_UP:
                            v.removeCallbacks(resize);
                            boolean tap = Math.abs(dx)<22 && dy<22;
                            boolean swipe = dx>=22 && dx>dy;
                            if (tracking && tab == v && (tap || swipe)) {
                                try {
                                    quotaRequested = true;
                                    startActivity(backIntent());
                                    // onActivityResumed removes the tab after the panel returns.
                                } catch (RuntimeException unavailable) {
                                    quotaRequested = false;
                                    addReturn();
                                }
                            }
                            tracking = false;
                            break;
                        case MotionEvent.ACTION_POINTER_DOWN:
                        case MotionEvent.ACTION_CANCEL:
                            tracking = false;
                            v.removeCallbacks(resize);
                            break;
                        default:
                            break;
                    }
                    return true;
                }
            });
            WindowManager.LayoutParams params = new WindowManager.LayoutParams(compact ? 48 : 102,56,
                WindowManager.LayoutParams.TYPE_APPLICATION_OVERLAY,
                WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE | WindowManager.LayoutParams.FLAG_NOT_TOUCH_MODAL,
                PixelFormat.TRANSLUCENT);
            params.gravity = Gravity.BOTTOM | Gravity.LEFT;
            params.y = 84;
            wm.addView(button,params);
            tab = button;
            return true;
        } catch (RuntimeException unavailable) {
            return false;
        }
    }

    private static void clearReturn(Activity a) {
        try {
            NotificationManager nm = (NotificationManager)a.getSystemService(Context.NOTIFICATION_SERVICE);
            nm.cancel(RETURN_ID);
        } catch (RuntimeException ignored) { }
    }

    private void addReturn() {
        if (Build.VERSION.SDK_INT < 26) return;
        try {
            NotificationManager nm = (NotificationManager)getSystemService(Context.NOTIFICATION_SERVICE);
            if (nm == null || !nm.areNotificationsEnabled()) return;
            nm.createNotificationChannel(new NotificationChannel(RETURN_CHANNEL, "返回 PhoneBox", NotificationManager.IMPORTANCE_LOW));
            PendingIntent tap = PendingIntent.getActivity(this, RETURN_ID, backIntent(),
                PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
            int icon = getResources().getIdentifier("ic_menu_revert", "drawable", "android");
            if (icon == 0) return;
            Notification notice = new Notification.Builder(this, RETURN_CHANNEL)
                .setSmallIcon(icon)
                .setContentTitle("返回 PhoneBox")
                .setContentText("点按恢复音箱面板")
                .setContentIntent(tap)
                .setAutoCancel(true)
                .setOnlyAlertOnce(true)
                .build();
            nm.notify(RETURN_ID, notice);
        } catch (RuntimeException unavailable) {
            // Some X08C firmware builds replace Android's notification area.
        }
    }

    @Override public void onActivityCreated(Activity a, Bundle state) { }
    @Override public void onActivityStarted(Activity a) {
        if (PANEL.equals(a.getClass().getName())) panelVisible = true;
    }
    @Override public void onActivityPaused(Activity a) { }
    @Override public void onActivityStopped(Activity a) {
        if (!PANEL.equals(a.getClass().getName())) return;
        panelVisible = false;
        compact = false;
        offerReturn();
    }
    @Override public void onActivitySaveInstanceState(Activity a, Bundle state) { }
    @Override public void onActivityDestroyed(Activity a) { }
}
