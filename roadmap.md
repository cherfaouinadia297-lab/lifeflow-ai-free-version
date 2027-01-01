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

## Current scoped Android repairs

- [x] Separate silent prayer notification channel from selected complete adhan playback; retain pre-prayer reminders.
- [x] Pass task sound selection to private PCM/imported files and versioned content-URI notification channels without deleting existing channels.
- [x] Add native microphone recognition, review-before-send, and Android text-to-speech with web equivalents.
- [x] Add native audio document picker with cancellation, bounded reads and explicit errors; retain web upload.
- [x] Add ongoing Android countdown notification and paused/reset/finished updates using existing native deadline alarms.
- [x] Add and run sound/voice scheduling regression tests; inspect platform type/build checks.
- [ ] Production web synchronization and browser interaction checks remain unrun after the credit limit was reached.
- [ ] Compile APK via existing GitHub Actions workflow and test sound, speech, file picking and countdown on Android; no SDK/device is available here.
