import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'com.musaai.keyboardlab',
  appName: 'Musa Keyboard Lab',
  webDir: 'dist-android-lab',
  plugins: { SystemBars: { insetsHandling: 'disable' } },
};

export default config;
