import SwiftUI
import AppKit
import Security
import UserNotifications

// MARK: - Keychain Helper for Secure Token Storage

private enum MFPKeychain {
    private static let service = "id.web.jtrends.mediaflowpro.widget"

    static func save(_ value: String, account: String) {
        guard !value.isEmpty, let data = value.data(using: .utf8) else {
            delete(account: account)
            return
        }
        delete(account: account)
        let query: [String: Any] = [
            kSecClass as String: kSecClassGenericPassword,
            kSecAttrService as String: service,
            kSecAttrAccount as String: account,
            kSecValueData as String: data,
            kSecAttrAccessible as String: kSecAttrAccessibleAfterFirstUnlock
        ]
        SecItemAdd(query as CFDictionary, nil)
    }

    static func load(account: String) -> String? {
        let query: [String: Any] = [
            kSecClass as String: kSecClassGenericPassword,
            kSecAttrService as String: service,
            kSecAttrAccount as String: account,
            kSecReturnData as String: true,
            kSecMatchLimit as String: kSecMatchLimitOne
        ]
        var item: CFTypeRef?
        let status = SecItemCopyMatching(query as CFDictionary, &item)
        guard status == errSecSuccess, let data = item as? Data else { return nil }
        return String(data: data, encoding: .utf8)
    }

    static func delete(account: String) {
        let query: [String: Any] = [
            kSecClass as String: kSecClassGenericPassword,
            kSecAttrService as String: service,
            kSecAttrAccount as String: account
        ]
        SecItemDelete(query as CFDictionary)
    }
}

// MARK: - Models

struct WidgetTask: Identifiable, Codable, Equatable {
    let id: String
    var title: String
    var status: String
    var priority: String?
    var due_date: String?
    var channel: String?
    var content_type: String?
    var campaign_id: String?
    var workspace_id: String?

    var isDone: Bool { status == "Published" }

    var parsedDueDate: Date? {
        guard let raw = due_date, !raw.isEmpty else { return nil }
        let prefix = String(raw.prefix(10))
        return WidgetDateHelper.ymdFormatter.date(from: prefix)
    }

    var isOverdue: Bool {
        guard !isDone, let d = parsedDueDate else { return false }
        return Calendar.current.startOfDay(for: d) < Calendar.current.startOfDay(for: Date())
    }

    var isDueToday: Bool {
        guard !isDone, let d = parsedDueDate else { return false }
        return Calendar.current.isDateInToday(d)
    }
}

struct WidgetCampaign: Identifiable, Codable, Hashable {
    let id: String
    let name: String
    let status: String?
    let archived: Bool?
}

struct WidgetSection: Codable {
    let id: String
    let name: String
}

enum WidgetDateHelper {
    static let ymdFormatter: DateFormatter = {
        let f = DateFormatter()
        f.dateFormat = "yyyy-MM-dd"
        f.locale = Locale(identifier: "en_US_POSIX")
        return f
    }()

    static let headerDateFormatter: DateFormatter = {
        let f = DateFormatter()
        f.dateFormat = "EEE, MMM d, yyyy"
        return f
    }()

    static let shortDateFormatter: DateFormatter = {
        let f = DateFormatter()
        f.dateFormat = "MMM d"
        return f
    }()
}

// MARK: - Native Supabase Widget Store

@MainActor
final class DailyTasksStore: ObservableObject {
    @Published var isSignedIn: Bool = false
    @Published var isLoading: Bool = false
    @Published var isRefreshing: Bool = false
    @Published var isCreating: Bool = false
    @Published var tasks: [WidgetTask] = []
    @Published var campaigns: [WidgetCampaign] = []
    @Published var errorMessage: String?
    @Published var toastMessage: String?
    @Published var workspaceName: String = "Media Flow Pro"

    // Quick create fields
    @Published var newTitle: String = ""
    @Published var selectedCampaignId: String = ""
    @Published var selectedPriority: String = "Medium"
    @Published var selectedDueDate: Date = Date()
    @Published var showCreateOptions: Bool = false

    // Filter tab
    enum Tab: String, CaseIterable {
        case daily = "Daily"
        case active = "Active"
        case done = "Done"
    }
    @Published var activeTab: Tab = .daily

    // Inline login fields (fallback if user hasn't signed in via main window yet)
    @Published var loginEmail: String = ""
    @Published var loginPassword: String = ""
    @Published var loginLoading: Bool = false
    @Published var loginError: String?

    var onBadgeCountChanged: ((Int) -> Void)?
    var onOpenMainApp: (() -> Void)?
    var onOpenTask: ((WidgetTask) -> Void)?
    var onTogglePin: (() -> Void)?
    var onTaskMutated: (() -> Void)?

    private var supabaseURL: String = ""
    private var supabaseAnonKey: String = ""

    private var accessToken: String = ""
    private var refreshToken: String = ""
    private var userId: String = ""
    private var workspaceId: String = ""

    private var refreshTimer: Timer?

    static let statusOptions = [
        "Idea", "Draft", "In Design", "In Review",
        "Needs Revision", "Approved", "Scheduled", "Published"
    ]
    static let priorityOptions = ["Urgent", "High", "Medium", "Low"]

    init() {
        loadRuntimeConfig()
        restorePersistedSession()
        startAutoRefresh()
    }

    private func loadRuntimeConfig() {
        guard let resourceURL = Bundle.main.resourceURL else { return }
        let configURL = resourceURL.appendingPathComponent("web/config/runtime-config.json")
        guard let data = try? Data(contentsOf: configURL),
              let json = try? JSONSerialization.jsonObject(with: data) as? [String: Any] else { return }
        supabaseURL = (json["SUPABASE_URL"] as? String ?? "").trimmingCharacters(in: CharacterSet(charactersIn: "/"))
        supabaseAnonKey = (json["SUPABASE_ANON_KEY"] as? String ?? "")
    }

    private func restorePersistedSession() {
        let defaults = UserDefaults.standard
        let savedUrl = defaults.string(forKey: "mfp.widget.supabaseUrl") ?? ""
        if !savedUrl.isEmpty && savedUrl != supabaseURL {
            clearPersistedSession()
            return
        }
        // Load tokens from macOS Keychain, with seamless one-time migration from legacy UserDefaults
        if let kcAccess = MFPKeychain.load(account: "accessToken"), !kcAccess.isEmpty {
            accessToken = kcAccess
            refreshToken = MFPKeychain.load(account: "refreshToken") ?? ""
        } else if let legacyAccess = defaults.string(forKey: "mfp.widget.accessToken"), !legacyAccess.isEmpty {
            accessToken = legacyAccess
            refreshToken = defaults.string(forKey: "mfp.widget.refreshToken") ?? ""
            MFPKeychain.save(accessToken, account: "accessToken")
            MFPKeychain.save(refreshToken, account: "refreshToken")
            defaults.removeObject(forKey: "mfp.widget.accessToken")
            defaults.removeObject(forKey: "mfp.widget.refreshToken")
        }
        userId = defaults.string(forKey: "mfp.widget.userId") ?? ""
        workspaceId = defaults.string(forKey: "mfp.widget.workspaceId") ?? ""
        let savedWsName = defaults.string(forKey: "mfp.widget.workspaceName") ?? ""
        if !savedWsName.isEmpty { workspaceName = savedWsName }
        isSignedIn = !accessToken.isEmpty && !workspaceId.isEmpty

        if isSignedIn {
            Task { await refresh(silent: false) }
        }
    }

    private func persistSession() {
        let defaults = UserDefaults.standard
        defaults.set(supabaseURL, forKey: "mfp.widget.supabaseUrl")
        MFPKeychain.save(accessToken, account: "accessToken")
        MFPKeychain.save(refreshToken, account: "refreshToken")
        defaults.removeObject(forKey: "mfp.widget.accessToken")
        defaults.removeObject(forKey: "mfp.widget.refreshToken")
        defaults.set(userId, forKey: "mfp.widget.userId")
        defaults.set(workspaceId, forKey: "mfp.widget.workspaceId")
        defaults.set(workspaceName, forKey: "mfp.widget.workspaceName")
    }

    private func clearPersistedSession() {
        let defaults = UserDefaults.standard
        MFPKeychain.delete(account: "accessToken")
        MFPKeychain.delete(account: "refreshToken")
        defaults.removeObject(forKey: "mfp.widget.accessToken")
        defaults.removeObject(forKey: "mfp.widget.refreshToken")
        defaults.removeObject(forKey: "mfp.widget.userId")
        defaults.removeObject(forKey: "mfp.widget.workspaceId")
        defaults.removeObject(forKey: "mfp.widget.workspaceName")
    }

    private func startAutoRefresh() {
        refreshTimer?.invalidate()
        refreshTimer = Timer.scheduledTimer(withTimeInterval: 60, repeats: true) { [weak self] _ in
            Task { @MainActor [weak self] in
                guard let self, self.isSignedIn else { return }
                await self.refresh(silent: true)
            }
        }
    }

    // Called from WKWebView macAuth bridge whenever main app auth/workspace changes
    func syncAuthFromWebView(payload: [String: Any]) {
        let signedIn = (payload["signedIn"] as? Bool) ?? false
        if !signedIn {
            accessToken = ""
            refreshToken = ""
            userId = ""
            workspaceId = ""
            tasks = []
            campaigns = []
            isSignedIn = false
            clearPersistedSession()
            onBadgeCountChanged?(0)
            return
        }

        let newToken = payload["accessToken"] as? String ?? ""
        let newRefresh = payload["refreshToken"] as? String ?? ""
        let newUser = payload["userId"] as? String ?? ""
        let newWs = payload["workspaceId"] as? String ?? ""
        let newWsName = payload["workspaceName"] as? String ?? ""

        let changed = (newToken != accessToken) || (newWs != workspaceId)
        accessToken = newToken
        refreshToken = newRefresh
        userId = newUser
        if !newWs.isEmpty { workspaceId = newWs }
        if !newWsName.isEmpty { workspaceName = newWsName }
        isSignedIn = !accessToken.isEmpty && !workspaceId.isEmpty
        persistSession()

        if isSignedIn && (changed || tasks.isEmpty) {
            Task { await refresh(silent: !tasks.isEmpty) }
        }
    }

    // MARK: - Computed Counts & Filtering

    var dueTodayCount: Int { tasks.filter(\.isDueToday).count }
    var overdueCount: Int { tasks.filter(\.isOverdue).count }
    var dailyCount: Int { dueTodayCount + overdueCount }
    var openCount: Int { tasks.filter { !$0.isDone }.count }
    var doneCount: Int { tasks.filter(\.isDone).count }

    var filteredTasks: [WidgetTask] {
        var list: [WidgetTask]
        switch activeTab {
        case .daily:
            list = tasks.filter { $0.isOverdue || $0.isDueToday }
            if list.isEmpty {
                list = Array(tasks.filter { !$0.isDone }.prefix(12))
            }
        case .active:
            list = tasks.filter { !$0.isDone }
        case .done:
            list = tasks.filter(\.isDone)
        }

        return list.sorted { a, b in
            let aRank = a.isOverdue ? 0 : (a.isDueToday ? 1 : 2)
            let bRank = b.isOverdue ? 0 : (b.isDueToday ? 1 : 2)
            if aRank != bRank { return aRank < bRank }
            let aTime = a.parsedDueDate?.timeIntervalSince1970 ?? .greatestFiniteMagnitude
            let bTime = b.parsedDueDate?.timeIntervalSince1970 ?? .greatestFiniteMagnitude
            return aTime < bTime
        }
    }

    func campaignName(for id: String?) -> String {
        guard let id, let match = campaigns.first(where: { $0.id == id }) else {
            return "Campaign"
        }
        return match.name
    }

    // MARK: - Networking Helpers

    private func authorizedRequest(path: String, method: String = "GET", body: Data? = nil, prefer: String? = nil) -> URLRequest? {
        guard !supabaseURL.isEmpty, let url = URL(string: supabaseURL + path) else { return nil }
        var req = URLRequest(url: url)
        req.httpMethod = method
        req.timeoutInterval = 20
        req.setValue(supabaseAnonKey, forHTTPHeaderField: "apikey")
        req.setValue("Bearer \(accessToken)", forHTTPHeaderField: "Authorization")
        req.setValue("application/json", forHTTPHeaderField: "Content-Type")
        if let prefer { req.setValue(prefer, forHTTPHeaderField: "Prefer") }
        req.httpBody = body
        return req
    }

    private func performAuthorized(path: String, method: String = "GET", body: Data? = nil, prefer: String? = nil) async throws -> (Data, Int) {
        guard let req = authorizedRequest(path: path, method: method, body: body, prefer: prefer) else {
            throw URLError(.badURL)
        }
        let (data, resp) = try await URLSession.shared.data(for: req)
        let code = (resp as? HTTPURLResponse)?.statusCode ?? 0
        if code == 401, !refreshToken.isEmpty {
            let refreshed = await tryRefreshSession()
            if refreshed, let retryReq = authorizedRequest(path: path, method: method, body: body, prefer: prefer) {
                let (retryData, retryResp) = try await URLSession.shared.data(for: retryReq)
                return (retryData, (retryResp as? HTTPURLResponse)?.statusCode ?? 0)
            }
        }
        return (data, code)
    }

    private func tryRefreshSession() async -> Bool {
        guard !supabaseURL.isEmpty, !refreshToken.isEmpty,
              let url = URL(string: "\(supabaseURL)/auth/v1/token?grant_type=refresh_token") else { return false }
        var req = URLRequest(url: url)
        req.httpMethod = "POST"
        req.setValue(supabaseAnonKey, forHTTPHeaderField: "apikey")
        req.setValue("application/json", forHTTPHeaderField: "Content-Type")
        req.httpBody = try? JSONSerialization.data(withJSONObject: ["refresh_token": refreshToken])

        guard let (data, resp) = try? await URLSession.shared.data(for: req),
              (resp as? HTTPURLResponse)?.statusCode == 200,
              let json = try? JSONSerialization.jsonObject(with: data) as? [String: Any],
              let newAccess = json["access_token"] as? String else { return false }

        accessToken = newAccess
        if let newRef = json["refresh_token"] as? String { refreshToken = newRef }
        persistSession()
        return true
    }

    // MARK: - Public Actions

    func signIn() async {
        let email = loginEmail.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !email.isEmpty, !loginPassword.isEmpty, !supabaseURL.isEmpty else { return }
        loginLoading = true
        loginError = nil
        defer { loginLoading = false }

        guard let url = URL(string: "\(supabaseURL)/auth/v1/token?grant_type=password") else { return }
        var req = URLRequest(url: url)
        req.httpMethod = "POST"
        req.setValue(supabaseAnonKey, forHTTPHeaderField: "apikey")
        req.setValue("application/json", forHTTPHeaderField: "Content-Type")
        req.httpBody = try? JSONSerialization.data(withJSONObject: ["email": email, "password": loginPassword])

        do {
            let (data, resp) = try await URLSession.shared.data(for: req)
            let code = (resp as? HTTPURLResponse)?.statusCode ?? 0
            let json = (try? JSONSerialization.jsonObject(with: data) as? [String: Any]) ?? [:]
            if code != 200 {
                loginError = (json["error_description"] as? String) ?? (json["msg"] as? String) ?? "Invalid login credentials"
                return
            }

            accessToken = json["access_token"] as? String ?? ""
            refreshToken = json["refresh_token"] as? String ?? ""
            if let user = json["user"] as? [String: Any] {
                userId = user["id"] as? String ?? ""
            }

            // Resolve active workspace via RPC
            let (wsData, wsCode) = try await performAuthorized(path: "/rest/v1/rpc/get_or_create_my_workspace", method: "POST", body: Data("{}".utf8))
            if wsCode == 200, let wsJson = try? JSONSerialization.jsonObject(with: wsData) as? [String: Any],
               let wsId = wsJson["id"] as? String {
                workspaceId = wsId
                if let name = wsJson["name"] as? String { workspaceName = name }
            }

            isSignedIn = !accessToken.isEmpty && !workspaceId.isEmpty
            loginPassword = ""
            persistSession()
            await refresh(silent: false)
        } catch {
            loginError = error.localizedDescription
        }
    }

    func refresh(silent: Bool = false) async {
        guard isSignedIn, !workspaceId.isEmpty else { return }
        if silent { isRefreshing = true } else { isLoading = true }
        defer {
            isLoading = false
            isRefreshing = false
        }

        do {
            let taskPath = "/rest/v1/content_tasks?select=id,title,status,priority,due_date,channel,content_type,campaign_id,workspace_id&workspace_id=eq.\(workspaceId)&parent_task_id=is.null&order=position.asc&limit=200"
            let campBody = try JSONSerialization.data(withJSONObject: ["p_workspace_id": workspaceId])

            async let tasksResp = performAuthorized(path: taskPath)
            async let campsResp = performAuthorized(path: "/rest/v1/rpc/get_my_campaigns", method: "POST", body: campBody)

            let (tData, tCode) = try await tasksResp
            let (cData, cCode) = try await campsResp

            if tCode == 200 {
                let decoded = try JSONDecoder().decode([WidgetTask].self, from: tData)
                tasks = decoded
                errorMessage = nil
            } else if tCode == 401 {
                errorMessage = "Sesi berakhir. Buka aplikasi utama untuk login ulang."
            } else {
                errorMessage = "Gagal memuat tugas (HTTP \(tCode))."
            }

            if cCode == 200, let decodedCamps = try? JSONDecoder().decode([WidgetCampaign].self, from: cData) {
                let active = decodedCamps.filter { ($0.archived ?? false) == false && $0.status != "Archived" }
                campaigns = active
                if selectedCampaignId.isEmpty || !active.contains(where: { $0.id == selectedCampaignId }) {
                    selectedCampaignId = active.first?.id ?? ""
                }
            }

            let badge = dailyCount > 0 ? dailyCount : openCount
            onBadgeCountChanged?(badge)
            notifyDailyDigestIfNeeded()
        } catch {
            errorMessage = error.localizedDescription
        }
    }

    private func notifyDailyDigestIfNeeded() {
        guard overdueCount > 0 || dueTodayCount > 0 else { return }
        let todayStr = WidgetDateHelper.ymdFormatter.string(from: Date())
        let signature = "\(todayStr):\(overdueCount):\(dueTodayCount)"
        if UserDefaults.standard.string(forKey: "mfp.widget.lastNotifSignature") == signature { return }

        let overdue = overdueCount
        let dueToday = dueTodayCount
        Task { @MainActor in
            let center = UNUserNotificationCenter.current()
            let settings = await center.notificationSettings()
            var allowed = settings.authorizationStatus == .authorized || settings.authorizationStatus == .provisional
            if settings.authorizationStatus == .notDetermined {
                allowed = (try? await center.requestAuthorization(options: [.alert, .sound])) ?? false
            }
            guard allowed else { return }

            let content = UNMutableNotificationContent()
            content.title = "Media Flow Pro — Daily Tasks"
            var parts: [String] = []
            if overdue > 0 { parts.append("\(overdue) overdue") }
            if dueToday > 0 { parts.append("\(dueToday) due today") }
            content.body = "You have " + parts.joined(separator: " and ") + "."
            content.sound = .default
            let req = UNNotificationRequest(identifier: "mfp.daily.\(todayStr)", content: content, trigger: nil)
            try? await center.add(req)
            UserDefaults.standard.set(signature, forKey: "mfp.widget.lastNotifSignature")
        }
    }

    func toggleDone(_ task: WidgetTask) async {
        let nextStatus = task.isDone ? "In Design" : "Published"
        await updateStatus(task, to: nextStatus)
    }

    func updateStatus(_ task: WidgetTask, to newStatus: String) async {
        if let idx = tasks.firstIndex(where: { $0.id == task.id }) {
            tasks[idx].status = newStatus
        }
        onBadgeCountChanged?(dailyCount > 0 ? dailyCount : openCount)

        do {
            let body = try JSONSerialization.data(withJSONObject: ["status": newStatus])
            let (_, code) = try await performAuthorized(
                path: "/rest/v1/content_tasks?id=eq.\(task.id)",
                method: "PATCH",
                body: body,
                prefer: "return=minimal"
            )
            if code >= 200 && code < 300 {
                showToast(newStatus == "Published" ? "Marked Published" : "Status → \(newStatus)")
                onTaskMutated?()
            } else {
                await refresh(silent: true)
            }
        } catch {
            await refresh(silent: true)
        }
    }

    func createTask() async {
        let cleanTitle = newTitle.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !cleanTitle.isEmpty, !workspaceId.isEmpty else { return }
        let targetCamp = selectedCampaignId.isEmpty ? (campaigns.first?.id ?? "") : selectedCampaignId
        guard !targetCamp.isEmpty else {
            errorMessage = "Belum ada campaign aktif."
            return
        }

        isCreating = true
        errorMessage = nil
        defer { isCreating = false }

        do {
            var sectionId: String?
            if let (sData, sCode) = try? await performAuthorized(
                path: "/rest/v1/sections?select=id,name&campaign_id=eq.\(targetCamp)&order=position.asc"
            ), sCode == 200,
               let sections = try? JSONDecoder().decode([WidgetSection].self, from: sData),
               !sections.isEmpty {
                sectionId = sections.first(where: { $0.name.lowercased() == "draft" })?.id ?? sections[0].id
            }

            var payload: [String: Any] = [
                "workspace_id": workspaceId,
                "campaign_id": targetCamp,
                "title": cleanTitle,
                "status": "Draft",
                "priority": selectedPriority,
                "due_date": WidgetDateHelper.ymdFormatter.string(from: selectedDueDate),
                "position": 0
            ]
            if let sectionId { payload["section_id"] = sectionId }
            if !userId.isEmpty {
                payload["assignee_id"] = userId
                payload["creator_id"] = userId
            }

            let body = try JSONSerialization.data(withJSONObject: payload)
            let (data, code) = try await performAuthorized(
                path: "/rest/v1/content_tasks",
                method: "POST",
                body: body,
                prefer: "return=representation"
            )
            if code >= 200 && code < 300 {
                if let created = try? JSONDecoder().decode([WidgetTask].self, from: data), let first = created.first {
                    tasks.insert(first, at: 0)
                } else {
                    await refresh(silent: true)
                }
                newTitle = ""
                showCreateOptions = false
                onBadgeCountChanged?(dailyCount > 0 ? dailyCount : openCount)
                showToast("Task created")
                onTaskMutated?()
            } else {
                errorMessage = "Gagal membuat tugas (HTTP \(code))."
            }
        } catch {
            errorMessage = error.localizedDescription
        }
    }

    private func showToast(_ msg: String) {
        toastMessage = msg
        Task {
            try? await Task.sleep(nanoseconds: 2_000_000_000)
            if toastMessage == msg {
                toastMessage = nil
            }
        }
    }
}

// MARK: - Design Tokens matching Media Flow.pen (kOkZJ)

private extension Color {
    static let mfpCanvas = Color(nsColor: NSColor(name: nil) { $0.bestMatch(from: [.darkAqua, .aqua]) == .darkAqua ? NSColor(srgbRed: 0.06, green: 0.09, blue: 0.16, alpha: 1) : NSColor.white })
    static let mfpSurface = Color(nsColor: NSColor(name: nil) { $0.bestMatch(from: [.darkAqua, .aqua]) == .darkAqua ? NSColor(srgbRed: 0.04, green: 0.07, blue: 0.12, alpha: 1) : NSColor(srgbRed: 0.973, green: 0.976, blue: 0.984, alpha: 1) })
    static let mfpSubtle = Color(nsColor: NSColor(name: nil) { $0.bestMatch(from: [.darkAqua, .aqua]) == .darkAqua ? NSColor(srgbRed: 0.12, green: 0.16, blue: 0.23, alpha: 1) : NSColor(srgbRed: 0.957, green: 0.961, blue: 0.969, alpha: 1) })
    static let mfpBorder = Color(nsColor: NSColor(name: nil) { $0.bestMatch(from: [.darkAqua, .aqua]) == .darkAqua ? NSColor(srgbRed: 0.15, green: 0.20, blue: 0.29, alpha: 1) : NSColor(srgbRed: 0.918, green: 0.925, blue: 0.937, alpha: 1) })
    static let mfpTextPrimary = Color(nsColor: NSColor(name: nil) { $0.bestMatch(from: [.darkAqua, .aqua]) == .darkAqua ? NSColor(srgbRed: 0.97, green: 0.98, blue: 0.99, alpha: 1) : NSColor(srgbRed: 0.078, green: 0.082, blue: 0.102, alpha: 1) })
    static let mfpTextSecondary = Color(nsColor: NSColor(name: nil) { $0.bestMatch(from: [.darkAqua, .aqua]) == .darkAqua ? NSColor(srgbRed: 0.58, green: 0.64, blue: 0.72, alpha: 1) : NSColor(srgbRed: 0.40, green: 0.427, blue: 0.486, alpha: 1) })
    static let mfpTextMuted = Color(nsColor: NSColor(name: nil) { $0.bestMatch(from: [.darkAqua, .aqua]) == .darkAqua ? NSColor(srgbRed: 0.45, green: 0.51, blue: 0.60, alpha: 1) : NSColor(srgbRed: 0.58, green: 0.608, blue: 0.659, alpha: 1) })
    static let mfpDarkAccent = Color(red: 24/255, green: 24/255, blue: 27/255)
    static let mfpViolet = Color(red: 124/255, green: 106/255, blue: 242/255)
    static let mfpVioletBg = Color(red: 244/255, green: 241/255, blue: 254/255)
    static let mfpUrgentBg = Color(red: 254/255, green: 226/255, blue: 226/255)
    static let mfpUrgentFg = Color(red: 220/255, green: 38/255, blue: 38/255)
    static let mfpNormalBg = Color(red: 255/255, green: 237/255, blue: 213/255)
    static let mfpNormalFg = Color(red: 234/255, green: 88/255, blue: 12/255)
    static let mfpLowBg = Color(red: 220/255, green: 252/255, blue: 231/255)
    static let mfpLowFg = Color(red: 22/255, green: 163/255, blue: 74/255)
}

// MARK: - Main SwiftUI Daily Tasks Widget View

struct DailyTasksWidgetView: View {
    @ObservedObject var store: DailyTasksStore

    var body: some View {
        ZStack(alignment: .bottom) {
            VStack(spacing: 0) {
                headerBar
                Divider().overlay(Color.mfpBorder)

                if !store.isSignedIn {
                    signInBody
                } else {
                    mainBody
                }
            }
            .background(Color.mfpSurface)

            if let toast = store.toastMessage {
                Text(toast)
                    .font(.system(size: 11, weight: .semibold))
                    .foregroundColor(.white)
                    .padding(.horizontal, 12)
                    .padding(.vertical, 6)
                    .background(Capsule().fill(Color.mfpDarkAccent))
                    .shadow(color: .black.opacity(0.18), radius: 8, y: 3)
                    .padding(.bottom, 12)
                    .transition(.opacity.combined(with: .move(edge: .bottom)))
            }
        }
        .animation(.easeOut(duration: 0.18), value: store.toastMessage)
        .frame(minWidth: 340, idealWidth: 380, maxWidth: .infinity, minHeight: 460, idealHeight: 580, maxHeight: .infinity)
    }

    // MARK: Header

    private var headerBar: some View {
        HStack(spacing: 10) {
            ZStack {
                RoundedRectangle(cornerRadius: 8, style: .continuous)
                    .fill(
                        LinearGradient(
                            colors: [Color(red: 0.39, green: 0.40, blue: 0.95), Color(red: 0.93, green: 0.28, blue: 0.60), Color(red: 0.96, green: 0.62, blue: 0.04)],
                            startPoint: .topLeading,
                            endPoint: .bottomTrailing
                        )
                    )
                    .frame(width: 28, height: 28)
                Image(systemName: "bolt.fill")
                    .font(.system(size: 13, weight: .bold))
                    .foregroundColor(.white)
            }

            VStack(alignment: .leading, spacing: 1) {
                Text("Daily Tasks")
                    .font(.system(size: 13.5, weight: .bold))
                    .foregroundColor(.mfpTextPrimary)
                Text(WidgetDateHelper.headerDateFormatter.string(from: Date()))
                    .font(.system(size: 10.5, weight: .medium))
                    .foregroundColor(.mfpTextMuted)
            }

            Spacer()

            // kOkZJ Card Action Controls pill
            HStack(spacing: 2) {
                Button {
                    Task { await store.refresh(silent: true) }
                } label: {
                    Image(systemName: "arrow.clockwise")
                        .font(.system(size: 11, weight: .semibold))
                        .foregroundColor(store.isRefreshing ? .mfpViolet : .mfpTextSecondary)
                        .frame(width: 24, height: 24)
                        .contentShape(Rectangle())
                }
                .buttonStyle(.plain)
                .help("Refresh tasks")

                Button {
                    store.onTogglePin?()
                } label: {
                    Image(systemName: "pin")
                        .font(.system(size: 11, weight: .semibold))
                        .foregroundColor(.mfpTextSecondary)
                        .frame(width: 24, height: 24)
                        .contentShape(Rectangle())
                }
                .buttonStyle(.plain)
                .help("Pin / Float on Desktop")

                Button {
                    store.onOpenMainApp?()
                } label: {
                    Image(systemName: "arrow.up.right.square")
                        .font(.system(size: 11, weight: .semibold))
                        .foregroundColor(.mfpTextSecondary)
                        .frame(width: 24, height: 24)
                        .contentShape(Rectangle())
                }
                .buttonStyle(.plain)
                .help("Open Media Flow Pro")
            }
            .padding(3)
            .background(RoundedRectangle(cornerRadius: 8, style: .continuous).fill(Color.mfpCanvas))
            .overlay(RoundedRectangle(cornerRadius: 8, style: .continuous).stroke(Color.mfpBorder, lineWidth: 1))
        }
        .padding(.horizontal, 14)
        .padding(.vertical, 11)
        .background(Color.mfpCanvas)
    }

    // MARK: Inline Sign In

    private var signInBody: some View {
        VStack {
            Spacer()
            VStack(alignment: .leading, spacing: 12) {
                VStack(alignment: .leading, spacing: 3) {
                    Text("Sign in to Workspace")
                        .font(.system(size: 14, weight: .bold))
                        .foregroundColor(.mfpTextPrimary)
                    Text("Sign in once or open Media Flow Pro to sync your daily tasks natively.")
                        .font(.system(size: 11.5))
                        .foregroundColor(.mfpTextSecondary)
                }

                if let err = store.loginError {
                    Text(err)
                        .font(.system(size: 11, weight: .medium))
                        .foregroundColor(.mfpUrgentFg)
                        .padding(8)
                        .frame(maxWidth: .infinity, alignment: .leading)
                        .background(RoundedRectangle(cornerRadius: 8).fill(Color.mfpUrgentBg))
                }

                TextField("Email address", text: $store.loginEmail)
                    .textFieldStyle(.plain)
                    .font(.system(size: 12.5))
                    .padding(.horizontal, 10)
                    .frame(height: 34)
                    .background(RoundedRectangle(cornerRadius: 8).fill(Color.mfpSurface))
                    .overlay(RoundedRectangle(cornerRadius: 8).stroke(Color.mfpBorder, lineWidth: 1))

                SecureField("Password", text: $store.loginPassword)
                    .textFieldStyle(.plain)
                    .font(.system(size: 12.5))
                    .padding(.horizontal, 10)
                    .frame(height: 34)
                    .background(RoundedRectangle(cornerRadius: 8).fill(Color.mfpSurface))
                    .overlay(RoundedRectangle(cornerRadius: 8).stroke(Color.mfpBorder, lineWidth: 1))
                    .onSubmit { Task { await store.signIn() } }

                Button {
                    Task { await store.signIn() }
                } label: {
                    HStack(spacing: 6) {
                        if store.loginLoading {
                            ProgressView().controlSize(.small)
                        }
                        Text(store.loginLoading ? "Signing in..." : "Sign In")
                            .font(.system(size: 12.5, weight: .semibold))
                    }
                    .foregroundColor(.white)
                    .frame(maxWidth: .infinity)
                    .frame(height: 34)
                    .background(RoundedRectangle(cornerRadius: 8).fill(Color.mfpDarkAccent))
                }
                .buttonStyle(.plain)
                .disabled(store.loginLoading)
            }
            .padding(16)
            .background(RoundedRectangle(cornerRadius: 14, style: .continuous).fill(Color.mfpCanvas))
            .overlay(RoundedRectangle(cornerRadius: 14, style: .continuous).stroke(Color.mfpBorder, lineWidth: 1))
            .padding(16)
            Spacer()
        }
    }

    // MARK: Main Widget Body

    private var mainBody: some View {
        ScrollView(.vertical, showsIndicators: false) {
            VStack(spacing: 12) {
                kpiStrip
                quickCreateCard
                filterTabs

                if let err = store.errorMessage {
                    HStack(spacing: 6) {
                        Image(systemName: "exclamationmark.circle.fill")
                            .font(.system(size: 11))
                        Text(err)
                            .font(.system(size: 11, weight: .medium))
                            .lineLimit(2)
                        Spacer()
                    }
                    .foregroundColor(.mfpUrgentFg)
                    .padding(.horizontal, 10)
                    .padding(.vertical, 8)
                    .background(RoundedRectangle(cornerRadius: 8).fill(Color.mfpUrgentBg))
                }

                if store.isLoading {
                    VStack(spacing: 8) {
                        ProgressView().controlSize(.small)
                        Text("Loading tasks...")
                            .font(.system(size: 11.5))
                            .foregroundColor(.mfpTextMuted)
                    }
                    .frame(maxWidth: .infinity)
                    .padding(.vertical, 36)
                } else if store.filteredTasks.isEmpty {
                    VStack(spacing: 6) {
                        Image(systemName: "checkmark.circle")
                            .font(.system(size: 22))
                            .foregroundColor(.mfpTextMuted)
                        Text("All caught up")
                            .font(.system(size: 12.5, weight: .semibold))
                            .foregroundColor(.mfpTextSecondary)
                        Text("Type above to create a new task.")
                            .font(.system(size: 11))
                            .foregroundColor(.mfpTextMuted)
                    }
                    .frame(maxWidth: .infinity)
                    .padding(.vertical, 32)
                    .background(RoundedRectangle(cornerRadius: 12, style: .continuous).fill(Color.mfpCanvas))
                    .overlay(RoundedRectangle(cornerRadius: 12, style: .continuous).stroke(Color.mfpBorder, lineWidth: 1))
                } else {
                    LazyVStack(spacing: 8) {
                        ForEach(store.filteredTasks) { task in
                            taskCard(task)
                        }
                    }
                }
            }
            .padding(14)
        }
    }

    // MARK: Bento KPI Strip (kOkZJ)

    private var kpiStrip: some View {
        HStack(spacing: 8) {
            kpiCard(title: "Due Today", value: store.dueTodayCount, icon: "calendar", iconColor: .mfpViolet, valueColor: .mfpTextPrimary)
            kpiCard(title: "Overdue", value: store.overdueCount, icon: "clock", iconColor: store.overdueCount > 0 ? .mfpUrgentFg : .mfpTextMuted, valueColor: store.overdueCount > 0 ? .mfpUrgentFg : .mfpTextPrimary)
            kpiCard(title: "Published", value: store.doneCount, icon: "checkmark.circle", iconColor: .mfpLowFg, valueColor: .mfpTextPrimary)
        }
    }

    private func kpiCard(title: String, value: Int, icon: String, iconColor: Color, valueColor: Color) -> some View {
        VStack(alignment: .leading, spacing: 6) {
            HStack {
                Text(title)
                    .font(.system(size: 10.5, weight: .medium))
                    .foregroundColor(.mfpTextSecondary)
                    .lineLimit(1)
                Spacer(minLength: 2)
                Image(systemName: icon)
                    .font(.system(size: 10.5, weight: .semibold))
                    .foregroundColor(iconColor)
            }
            Text("\(value)")
                .font(.system(size: 19, weight: .bold).monospacedDigit())
                .foregroundColor(valueColor)
        }
        .padding(.horizontal, 11)
        .padding(.vertical, 10)
        .frame(maxWidth: .infinity, alignment: .leading)
        .background(RoundedRectangle(cornerRadius: 12, style: .continuous).fill(Color.mfpCanvas))
        .overlay(RoundedRectangle(cornerRadius: 12, style: .continuous).stroke(Color.mfpBorder, lineWidth: 1))
    }

    // MARK: Quick Create Card

    private var quickCreateCard: some View {
        VStack(spacing: 8) {
            HStack(spacing: 6) {
                TextField("New task title...", text: $store.newTitle, onEditingChanged: { editing in
                    if editing { store.showCreateOptions = true }
                })
                .textFieldStyle(.plain)
                .font(.system(size: 12, weight: .medium))
                .foregroundColor(.mfpTextPrimary)
                .padding(.horizontal, 10)
                .frame(height: 32)
                .background(RoundedRectangle(cornerRadius: 8, style: .continuous).fill(Color.mfpSurface))
                .overlay(RoundedRectangle(cornerRadius: 8, style: .continuous).stroke(Color.mfpBorder, lineWidth: 1))
                .onSubmit { Task { await store.createTask() } }

                Button {
                    Task { await store.createTask() }
                } label: {
                    HStack(spacing: 4) {
                        if store.isCreating {
                            ProgressView().controlSize(.mini)
                        } else {
                            Image(systemName: "plus")
                                .font(.system(size: 11, weight: .bold))
                        }
                        Text("Create")
                            .font(.system(size: 11.5, weight: .semibold))
                    }
                    .foregroundColor(.white)
                    .padding(.horizontal, 11)
                    .frame(height: 32)
                    .background(RoundedRectangle(cornerRadius: 8, style: .continuous).fill(Color.mfpDarkAccent))
                    .opacity(store.newTitle.trimmingCharacters(in: .whitespaces).isEmpty ? 0.45 : 1)
                }
                .buttonStyle(.plain)
                .disabled(store.isCreating || store.newTitle.trimmingCharacters(in: .whitespaces).isEmpty)
            }

            if store.showCreateOptions || !store.newTitle.isEmpty {
                Divider().overlay(Color.mfpSubtle)

                HStack(spacing: 6) {
                    Picker("", selection: $store.selectedCampaignId) {
                        ForEach(store.campaigns) { c in
                            Text(c.name).tag(c.id)
                        }
                    }
                    .labelsHidden()
                    .controlSize(.small)
                    .frame(maxWidth: .infinity)

                    Picker("", selection: $store.selectedPriority) {
                        ForEach(DailyTasksStore.priorityOptions, id: \.self) { p in
                            Text("Priority: \(p)").tag(p)
                        }
                    }
                    .labelsHidden()
                    .controlSize(.small)
                    .frame(width: 126)
                }

                HStack(spacing: 6) {
                    DatePicker("", selection: $store.selectedDueDate, displayedComponents: .date)
                        .labelsHidden()
                        .datePickerStyle(.compact)
                        .controlSize(.small)

                    Spacer()

                    Button("Today") {
                        store.selectedDueDate = Date()
                    }
                    .buttonStyle(.plain)
                    .font(.system(size: 10.5, weight: .semibold))
                    .foregroundColor(.mfpTextSecondary)
                    .padding(.horizontal, 8)
                    .frame(height: 24)
                    .background(RoundedRectangle(cornerRadius: 6).fill(Color.mfpSurface))
                    .overlay(RoundedRectangle(cornerRadius: 6).stroke(Color.mfpBorder, lineWidth: 1))

                    Button("Tomorrow") {
                        store.selectedDueDate = Calendar.current.date(byAdding: .day, value: 1, to: Date()) ?? Date()
                    }
                    .buttonStyle(.plain)
                    .font(.system(size: 10.5, weight: .semibold))
                    .foregroundColor(.mfpTextSecondary)
                    .padding(.horizontal, 8)
                    .frame(height: 24)
                    .background(RoundedRectangle(cornerRadius: 6).fill(Color.mfpSurface))
                    .overlay(RoundedRectangle(cornerRadius: 6).stroke(Color.mfpBorder, lineWidth: 1))
                }
            }
        }
        .padding(10)
        .background(RoundedRectangle(cornerRadius: 12, style: .continuous).fill(Color.mfpCanvas))
        .overlay(RoundedRectangle(cornerRadius: 12, style: .continuous).stroke(Color.mfpBorder, lineWidth: 1))
        .shadow(color: .black.opacity(0.03), radius: 4, y: 2)
    }

    // MARK: Segmented Tabs (kOkZJ JPoRK)

    private var filterTabs: some View {
        HStack(spacing: 2) {
            tabButton(.daily, label: "Daily (\(store.dailyCount))")
            tabButton(.active, label: "Active (\(store.openCount))")
            tabButton(.done, label: "Done (\(store.doneCount))")
        }
        .padding(3)
        .background(RoundedRectangle(cornerRadius: 9, style: .continuous).fill(Color.mfpSubtle))
    }

    private func tabButton(_ tab: DailyTasksStore.Tab, label: String) -> some View {
        let active = store.activeTab == tab
        return Button {
            store.activeTab = tab
        } label: {
            Text(label)
                .font(.system(size: 11.5, weight: active ? .semibold : .medium))
                .foregroundColor(active ? .mfpTextPrimary : .mfpTextSecondary)
                .frame(maxWidth: .infinity)
                .padding(.vertical, 5)
                .background(
                    RoundedRectangle(cornerRadius: 7, style: .continuous)
                        .fill(active ? Color.mfpCanvas : Color.clear)
                        .shadow(color: active ? .black.opacity(0.05) : .clear, radius: 2, y: 1)
                )
                .overlay(
                    RoundedRectangle(cornerRadius: 7, style: .continuous)
                        .stroke(active ? Color.mfpBorder : Color.clear, lineWidth: 1)
                )
                .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
    }

    // MARK: Kanban Task Card (kOkZJ r9ZBt)

    private func taskCard(_ task: WidgetTask) -> some View {
        let prio = task.priority ?? "Medium"
        let (pBg, pFg): (Color, Color) = {
            switch prio {
            case "Urgent", "High": return (.mfpUrgentBg, .mfpUrgentFg)
            case "Low": return (.mfpLowBg, .mfpLowFg)
            default: return (.mfpNormalBg, .mfpNormalFg)
            }
        }()

        return VStack(alignment: .leading, spacing: 9) {
            // Meta Row
            HStack(spacing: 8) {
                Button {
                    Task { await store.toggleDone(task) }
                } label: {
                    ZStack {
                        RoundedRectangle(cornerRadius: 4, style: .continuous)
                            .fill(task.isDone ? Color.mfpLowFg : Color.mfpCanvas)
                            .frame(width: 15, height: 15)
                        RoundedRectangle(cornerRadius: 4, style: .continuous)
                            .stroke(task.isDone ? Color.mfpLowFg : Color.mfpBorder, lineWidth: 1.5)
                            .frame(width: 15, height: 15)
                        if task.isDone {
                            Image(systemName: "checkmark")
                                .font(.system(size: 9, weight: .bold))
                                .foregroundColor(.white)
                        }
                    }
                }
                .buttonStyle(.plain)

                HStack(spacing: 4) {
                    Image(systemName: "folder")
                        .font(.system(size: 9.5))
                        .foregroundColor(.mfpTextMuted)
                    Text(store.campaignName(for: task.campaign_id))
                        .font(.system(size: 10.5, weight: .medium))
                        .foregroundColor(.mfpTextSecondary)
                        .lineLimit(1)
                }

                Spacer(minLength: 4)

                HStack(spacing: 3) {
                    Image(systemName: "flag.fill")
                        .font(.system(size: 8.5))
                    Text(prio)
                        .font(.system(size: 10.5, weight: .semibold))
                }
                .foregroundColor(pFg)
                .padding(.horizontal, 7)
                .padding(.vertical, 2.5)
                .background(RoundedRectangle(cornerRadius: 6, style: .continuous).fill(pBg))
            }

            // Title & Channel Subtitle (tap to open directly in main Media Flow Pro window)
            Button {
                store.onOpenTask?(task)
            } label: {
                VStack(alignment: .leading, spacing: 3) {
                    Text(task.title)
                        .font(.system(size: 13, weight: .semibold))
                        .foregroundColor(task.isDone ? .mfpTextMuted : .mfpTextPrimary)
                        .strikethrough(task.isDone)
                        .multilineTextAlignment(.leading)
                        .fixedSize(horizontal: false, vertical: true)

                    if let ch = task.channel, !ch.isEmpty {
                        let sub = (task.content_type?.isEmpty == false) ? "↳ \(ch) • \(task.content_type!)" : "↳ \(ch)"
                        Text(sub)
                            .font(.system(size: 11, weight: .medium))
                            .foregroundColor(.mfpTextSecondary)
                            .lineLimit(1)
                    }
                }
                .frame(maxWidth: .infinity, alignment: .leading)
                .contentShape(Rectangle())
            }
            .buttonStyle(.plain)
            .help("Open task in Media Flow Pro")

            // Footer Row (Due Pill + Compact Native Status Menu)
            HStack {
                if let due = task.parsedDueDate {
                    let dueBg: Color = task.isOverdue ? .mfpUrgentBg : (task.isDueToday ? .mfpVioletBg : .mfpSubtle)
                    let dueFg: Color = task.isOverdue ? .mfpUrgentFg : (task.isDueToday ? .mfpViolet : .mfpTextPrimary)
                    let dueLabel = task.isDueToday ? "Due: Today" : "Due: \(WidgetDateHelper.shortDateFormatter.string(from: due))"

                    HStack(spacing: 4) {
                        Image(systemName: "calendar")
                            .font(.system(size: 9.5))
                        Text(dueLabel)
                            .font(.system(size: 10.5, weight: .semibold))
                    }
                    .foregroundColor(dueFg)
                    .padding(.horizontal, 7)
                    .padding(.vertical, 4)
                    .background(RoundedRectangle(cornerRadius: 6, style: .continuous).fill(dueBg))
                } else {
                    Text("No due date")
                        .font(.system(size: 10.5, weight: .medium))
                        .foregroundColor(.mfpTextMuted)
                }

                Spacer()

                Menu {
                    ForEach(DailyTasksStore.statusOptions, id: \.self) { opt in
                        Button {
                            Task { await store.updateStatus(task, to: opt) }
                        } label: {
                            if opt == task.status {
                                Label(opt, systemImage: "checkmark")
                            } else {
                                Text(opt)
                            }
                        }
                    }
                } label: {
                    HStack(spacing: 4) {
                        Text(task.status)
                            .font(.system(size: 10.5, weight: .semibold))
                            .foregroundColor(.mfpTextPrimary)
                        Image(systemName: "chevron.down")
                            .font(.system(size: 8.5, weight: .semibold))
                            .foregroundColor(.mfpTextSecondary)
                    }
                    .padding(.horizontal, 8)
                    .padding(.vertical, 4)
                    .background(RoundedRectangle(cornerRadius: 6, style: .continuous).fill(Color.mfpSurface))
                    .overlay(RoundedRectangle(cornerRadius: 6, style: .continuous).stroke(Color.mfpBorder, lineWidth: 1))
                }
                .menuStyle(.borderlessButton)
                .fixedSize()
            }
        }
        .padding(12)
        .background(RoundedRectangle(cornerRadius: 12, style: .continuous).fill(Color.mfpCanvas))
        .overlay(RoundedRectangle(cornerRadius: 12, style: .continuous).stroke(Color.mfpBorder, lineWidth: 1))
        .shadow(color: .black.opacity(0.035), radius: 5, y: 2)
    }
}
