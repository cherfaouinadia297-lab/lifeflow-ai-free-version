# Current reliability scope

- [x] Preserve the existing Capacitor 8 application and Android native implementation.
- [x] Fix missing notification resources and add the Android exact-alarm permission step.
- [x] Produce a static client entry point and synchronize the existing Android project.
- [ ] Compile and sign Android locally; this environment has no Java, Android SDK, ADB, or connected device.
- [ ] Verify task reminders, wake alarms, locked-screen delivery, reboot rescheduling, and Doze behavior on a physical Android device.

## Deferred for this scope

- Account/profile screens, avatar uploads, cross-device synchronization, cloud enhancements, social sign-in, and push infrastructure.
- Additional iOS completion and device verification.
- Optional UI polish and unrelated features.

## Current APK fixes

- [x] Route bundled Capacitor RPCs to published HTTPS using native HTTP; keep secrets on the server.
- [x] Pass existing wake/adhan selections into native playback and persist imported audio privately.
- [x] Schedule/cancel Pomodoro through the existing native scheduler; avoid browser/native duplicates.
- [x] Improve only adhan overlay contrast and native prayer stop control.
- [ ] Publish web transport configuration and rebuild/reinstall APK; verify AI/news, selected audio and timer on a phone.
- [ ] Verify Android compilation on a machine with JDK 21 and SDK 36.
