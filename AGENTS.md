# Project rules

- Preserve Capacitor 8 and extend the existing Android alarm plugin; replacing it would disrupt installed-app scheduling and local data.
- Bundled native server-function calls use the published HTTPS origin through the scoped Capacitor HTTP transport in `src/lib/native-rpc.ts`; never put provider secrets in the APK or change global browser fetch.
- Native timer deadlines and selected wake/prayer audio use the existing shared alarm scheduler; browser timers must not produce duplicate alerts on native platforms.

- Native speech, text-to-speech and document selection use the registered LifeFlowMedia Capacitor plugin; browser equivalents stay browser-only, to avoid WebView API gaps without extra dependencies.
