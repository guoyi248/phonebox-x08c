package net.oxog.phonebox.panelwv66;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.os.Build;
import android.util.Log;

/** One normal activity launch on the speaker's completed boot. No HOME role, service or retry loop. */
public final class Boot66 extends BroadcastReceiver {
    private static final String PANEL = "net.oxog.phonebox.deskpanel.MainActivity";

    @Override public void onReceive(Context context, Intent event) {
        if (event == null || !Intent.ACTION_BOOT_COMPLETED.equals(event.getAction())
                || !"X08C".equalsIgnoreCase(Build.MODEL)) return;
        // Leave an entry point even if the OS keeps the OEM launcher in front.
        Context app = context.getApplicationContext();
        if (app instanceof MijiaApplication) ((MijiaApplication)app).offerReturn();
        Intent launch = new Intent()
                .setClassName(context.getPackageName(), PANEL)
                .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_SINGLE_TOP);
        try {
            context.startActivity(launch);
            Log.i("PB66Boot", "Requested panel at boot");
        } catch (RuntimeException blocked) {
            Log.w("PB66Boot", "Panel launch refused at boot");
        }
    }
}
