package com.musaai.keyboardlab;

import android.os.Bundle;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    @Override
    public void onCreate(Bundle savedInstanceState) {
        registerPlugin(MusaImePlugin.class);
        super.onCreate(savedInstanceState);
    }
}
