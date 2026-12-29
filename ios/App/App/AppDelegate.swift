import UIKit
import Capacitor

@UIApplicationMain
class AppDelegate: UIResponder, UIApplicationDelegate {

    var window: UIWindow?

    func application(_ application: UIApplication, didFinishLaunchingWithOptions launchOptions: [UIApplication.LaunchOptionsKey: Any]?) -> Bool {
        // Override point for customization after application launch.
        return true
    }

    func applicationWillResignActive(_ application: UIApplication) {
        // Sent when the application is about to move from active to inactive state. This can occur for certain types of temporary interruptions (such as an incoming phone call or SMS message) or when the user quits the application and it begins the transition to the background state.
        // Use this method to pause ongoing tasks, disable timers, and invalidate graphics rendering callbacks. Games should use this method to pause the game.
    }

    func applicationDidEnterBackground(_ application: UIApplication) {
        // Use this method to release shared resources, save user data, invalidate timers, and store enough application state information to restore your application to its current state in case it is terminated later.
        // If your application supports background execution, this method is called instead of applicationWillTerminate: when the user quits.
    }

    func applicationWillEnterForeground(_ application: UIApplication) {
        // Called as part of the transition from the background to the active state; here you can undo many of the changes made on entering the background.
    }

    func applicationDidBecomeActive(_ application: UIApplication) {
        // Restart any tasks that were paused (or not yet started) while the application was inactive. If the application was previously in the background, optionally refresh the user interface.
    }

    func applicationWillTerminate(_ application: UIApplication) {
        // Called when the application is about to terminate. Save data if appropriate. See also applicationDidEnterBackground:.
    }

    func application(_ app: UIApplication, open url: URL, options: [UIApplication.OpenURLOptionsKey: Any] = [:]) -> Bool {
        // Called when the app was launched with a url. Feel free to add additional processing here,
        // but if you want the App API to support tracking app url opens, make sure to keep this call
        return ApplicationDelegateProxy.shared.application(app, open: url, options: options)
    }

    func application(_ application: UIApplication, continue userActivity: NSUserActivity, restorationHandler: @escaping ([UIUserActivityRestoring]?) -> Void) -> Bool {
        // Called when the app was launched with an activity, including Universal Links.
        // Feel free to add additional processing here, but if you want the App API to support
        // tracking app url opens, make sure to keep this call
        return ApplicationDelegateProxy.shared.application(application, continue: userActivity, restorationHandler: restorationHandler)
    }

}

// Keep the custom bridge and plugin in the app target's existing compiled source.
import UserNotifications
import SwiftUI
#if canImport(AlarmKit)
import AlarmKit
#endif

class LifeFlowBridgeViewController: CAPBridgeViewController {
    override func capacitorDidLoad() {
        bridge?.registerPluginInstance(LifeFlowAlarmsPlugin())
    }
}

@objc(LifeFlowAlarmsPlugin)
public class LifeFlowAlarmsPlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "LifeFlowAlarmsPlugin"
    public let jsName = "LifeFlowAlarms"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "sync", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "diagnostics", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "requestAuthorization", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "openAppSettings", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "openExactAlarmSettings", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "openBatterySettings", returnType: CAPPluginReturnPromise)
    ]
    private let storageKey = "lifeflow.ios.alarmIDs"
    private let itemsKey = "lifeflow.ios.alarmItems"
    private let center = UNUserNotificationCenter.current()

    @objc func requestAuthorization(_ call: CAPPluginCall) {
        Task { @MainActor in
            do {
                #if canImport(AlarmKit)
                if #available(iOS 26.0, *) {
                    let state = try await AlarmManager.shared.requestAuthorization()
                    call.resolve(["status": state == .authorized ? "granted" : "denied"])
                    return
                }
                #endif
                call.resolve(["status": "unsupported"])
            } catch { call.reject("alarm_authorization_failed", nil, error) }
        }
    }

    @objc func sync(_ call: CAPPluginCall) {
        let items = call.getArray("alarms", JSObject.self) ?? []
        Task { @MainActor in
            do {
                let settings = await center.notificationSettings()
                let authorized = settings.authorizationStatus == .authorized || settings.authorizationStatus == .provisional || settings.authorizationStatus == .ephemeral
                var useAlarmKit = false
                #if canImport(AlarmKit)
                if #available(iOS 26.0, *) { useAlarmKit = AlarmManager.shared.authorizationState == .authorized }
                #endif
                let enabled = items.filter { $0["enabled"] as? Bool ?? true }
                var requests: [UNNotificationRequest] = []
                for item in enabled where !(useAlarmKit && item["kind"] as? String == "wake") {
                    requests.append(contentsOf: self.notificationRequests(item))
                }
                let pending = await center.pendingNotificationRequests()
                let unrelated = pending.filter { !$0.identifier.hasPrefix("lifeflow:") }
                guard requests.count + unrelated.count <= 64 else {
                    call.reject("ios_notification_capacity: reduce enabled reminders; no schedules were changed")
                    return
                }
                guard requests.isEmpty || authorized else {
                    call.reject("notification_permission_denied: enable notifications in iOS Settings")
                    return
                }
                // Add/update desired requests first; only remove obsolete owned identifiers afterwards.
                for request in requests { try await center.add(request) }
                let desired = Set(requests.map { $0.identifier })
                center.removePendingNotificationRequests(withIdentifiers: pending.filter { $0.identifier.hasPrefix("lifeflow:") && !desired.contains($0.identifier) }.map { $0.identifier })
                #if canImport(AlarmKit)
                if #available(iOS 26.0, *) { try await self.syncAlarmKit(enabled, authorized: useAlarmKit) }
                #endif
                UserDefaults.standard.set(items, forKey: self.itemsKey)
                call.resolve(["stored": items.count, "pending": requests.count + (useAlarmKit ? enabled.filter { $0["kind"] as? String == "wake" }.count : 0)])
            } catch { call.reject("ios_alarm_sync_failed", nil, error) }
        }
    }

    private func notificationRequests(_ item: JSObject) -> [UNNotificationRequest] {
        guard let id = item["id"] as? String else { return [] }
        let content = UNMutableNotificationContent()
        content.title = item["title"] as? String ?? "LifeFlow AI"
        content.body = item["body"] as? String ?? ""
        content.sound = .default
        content.userInfo = ["kind": item["kind"] as? String ?? "task", "id": id, "lifeflowManaged": true]
        let time = (item["time"] as? String ?? "").split(separator: ":").compactMap { Int($0) }
        let days = item["days"] as? [Int] ?? []
        let recurrence = item["repeat"] as? String ?? "none"
        if time.count == 2 && (!days.isEmpty || recurrence != "none") {
            var weekdays = days.map { $0 + 1 }
            if recurrence == "weekly", let dateString = item["date"] as? String {
                let formatter = DateFormatter(); formatter.dateFormat = "yyyy-MM-dd"; formatter.locale = Locale(identifier: "en_US_POSIX")
                if let date = formatter.date(from: dateString) { weekdays = [Calendar.current.component(.weekday, from: date)] }
            }
            if weekdays.isEmpty { weekdays = [0] }
            return weekdays.map { day in
                var components = DateComponents(); components.hour = time[0]; components.minute = time[1]
                if day != 0 { components.weekday = day }
                return UNNotificationRequest(identifier: "lifeflow:\(id):\(day)", content: content, trigger: UNCalendarNotificationTrigger(dateMatching: components, repeats: true))
            }
        }
        guard let epoch = item["epochMillis"] as? Double, epoch > Date().timeIntervalSince1970 * 1000 else { return [] }
        let date = Date(timeIntervalSince1970: epoch / 1000)
        let components = Calendar.current.dateComponents([.year,.month,.day,.hour,.minute,.second], from: date)
        return [UNNotificationRequest(identifier: "lifeflow:\(id)", content: content, trigger: UNCalendarNotificationTrigger(dateMatching: components, repeats: false))]
    }

    #if canImport(AlarmKit)
    @available(iOS 26.0, *)
    private struct WakeMetadata: AlarmMetadata { var sourceID: String }

    @available(iOS 26.0, *)
    @MainActor private func syncAlarmKit(_ items: [JSObject], authorized: Bool) async throws {
        var mapping = UserDefaults.standard.dictionary(forKey: storageKey) as? [String: String] ?? [:]
        let wake = authorized ? items.filter { $0["kind"] as? String == "wake" } : []
        let desired = Set(wake.compactMap { $0["id"] as? String })
        for item in wake {
            guard let sourceID = item["id"] as? String else { continue }
            let uuid = mapping[sourceID].flatMap(UUID.init(uuidString:)) ?? UUID()
            let schedule: Alarm.Schedule
            if let epoch = item["epochMillis"] as? Double { schedule = .fixed(Date(timeIntervalSince1970: epoch / 1000)) }
            else {
                let hm = (item["time"] as? String ?? "07:00").split(separator: ":").compactMap { Int($0) }
                guard hm.count == 2 else { continue }
                let weekdays: [Locale.Weekday] = [.sunday,.monday,.tuesday,.wednesday,.thursday,.friday,.saturday]
                let selected = (item["days"] as? [Int] ?? []).filter { (0...6).contains($0) }.map { weekdays[$0] }
                schedule = .relative(Alarm.Schedule.Relative(time: .init(hour: hm[0], minute: hm[1]), repeats: .weekly(selected)))
            }
            let title = LocalizedStringResource(stringLiteral: item["title"] as? String ?? "LifeFlow AI")
            let stop = AlarmButton(text: LocalizedStringResource(stringLiteral: item["stopLabel"] as? String ?? "Stop"), textColor: .white, systemImageName: "stop.circle")
            let presentation = AlarmPresentation(alert: AlarmPresentation.Alert(title: title, stopButton: stop))
            let attributes = AlarmAttributes<WakeMetadata>(presentation: presentation, metadata: WakeMetadata(sourceID: sourceID), tintColor: Color(red: 0.18, green: 0.55, blue: 0.55))
            // Alert-only configuration: snooze countdown requires a separate Live Activity extension.
            let configuration = AlarmManager.AlarmConfiguration<WakeMetadata>.alarm(schedule: schedule, attributes: attributes)
            _ = try await AlarmManager.shared.schedule(id: uuid, configuration: configuration)
            mapping[sourceID] = uuid.uuidString
            UserDefaults.standard.set(mapping, forKey: storageKey)
        }
        for (sourceID, value) in mapping where !desired.contains(sourceID) {
            if let id = UUID(uuidString: value) { try AlarmManager.shared.cancel(id: id) }
            mapping.removeValue(forKey: sourceID)
            UserDefaults.standard.set(mapping, forKey: storageKey)
        }
    }
    #endif

    @objc func diagnostics(_ call: CAPPluginCall) {
        Task { @MainActor in
            let settings = await center.notificationSettings()
            let pending = await center.pendingNotificationRequests()
            var alarmKit = false; var authorization = "unsupported"; var alarms = 0
            #if canImport(AlarmKit)
            if #available(iOS 26.0, *) {
                alarmKit = true
                authorization = String(describing: AlarmManager.shared.authorizationState)
                alarms = (try? AlarmManager.shared.alarms.count) ?? 0
            }
            #endif
            call.resolve([
                "platform": "ios", "manufacturer": "Apple", "model": UIDevice.current.model,
                "notifications": settings.authorizationStatus == .authorized,
                "alarmKit": alarmKit, "alarmAuthorization": authorization,
                "storedAlarms": (UserDefaults.standard.array(forKey: self.itemsKey) ?? []).count,
                "pendingAlarms": pending.filter { $0.identifier.hasPrefix("lifeflow:") }.count + alarms,
                "exactAlarm": false, "batteryOptimized": false, "bootReceiver": false,
                "foregroundService": false, "wakeLock": false, "fullScreenIntent": false, "channel": false,
                "oemGuide": "Enable Notifications and Alarms in iOS Settings. AlarmKit requires iOS 26+ and Xcode 26+.",
                "limitations": "Local-notification fallback is not a ringing alarm, does not bypass Focus or silent mode, and cannot launch a full-screen app from the lock screen. AlarmKit snooze and custom challenges are not yet implemented."
            ])
        }
    }

    @objc func openAppSettings(_ call: CAPPluginCall) {
        DispatchQueue.main.async {
            guard let url = URL(string: UIApplication.openSettingsURLString) else { call.reject("settings_unavailable"); return }
            UIApplication.shared.open(url) { opened in
                if opened { call.resolve() } else { call.reject("settings_unavailable") }
            }
        }
    }
    @objc func openExactAlarmSettings(_ call: CAPPluginCall) { openAppSettings(call) }
    @objc func openBatterySettings(_ call: CAPPluginCall) { openAppSettings(call) }
}
