package com.scribblegolfclub.app;

import android.content.Intent;
import android.os.Bundle;
import androidx.activity.OnBackPressedCallback;
import com.getcapacitor.BridgeActivity;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

/** The app's web view, plus what src/lib/androidPhone.js needs from the phone. */
public class MainActivity extends BridgeActivity {

    @Override
    public void onCreate(Bundle savedInstanceState) {
        registerPlugin(AndroidPhonePlugin.class);
        super.onCreate(savedInstanceState);

        // Back button or back swipe: the app goes back a screen; with nothing
        // to go back to, it goes to the background (not closed, so a round
        // in progress is right there again).
        getOnBackPressedDispatcher()
            .addCallback(
                this,
                new OnBackPressedCallback(true) {
                    @Override
                    public void handleOnBackPressed() {
                        if (getBridge() == null || getBridge().getWebView() == null) {
                            moveTaskToBack(true);
                            return;
                        }
                        getBridge()
                            .getWebView()
                            .evaluateJavascript("window.scribbleBack ? window.scribbleBack() : false", (handled) -> {
                                if (!"true".equals(handled)) moveTaskToBack(true);
                            });
                    }
                }
            );
    }

    @CapacitorPlugin(name = "AndroidPhone")
    public static class AndroidPhonePlugin extends Plugin {

        /** The phone's share sheet. */
        @PluginMethod
        public void share(PluginCall call) {
            Intent send = new Intent(Intent.ACTION_SEND);
            send.setType("text/plain");
            send.putExtra(Intent.EXTRA_TEXT, call.getString("text", ""));
            String title = call.getString("title", "");
            if (!title.isEmpty()) send.putExtra(Intent.EXTRA_SUBJECT, title);
            getActivity().startActivity(Intent.createChooser(send, null));
            call.resolve();
        }
    }
}
