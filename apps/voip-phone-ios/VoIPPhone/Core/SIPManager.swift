import Foundation
import AVFoundation
import CallKit
import linphonesw

enum RegistrationStatus: Equatable {
    case notConfigured, registering, registered, failed(String), offline
    var label: String {
        switch self {
        case .notConfigured: return "Not set up"
        case .registering:   return "Registering…"
        case .registered:    return "Registered"
        case .failed(let m): return "Failed: \(m)"
        case .offline:       return "Offline"
        }
    }
}

struct ActiveCallInfo: Equatable {
    var remote: String
    var state: String
    var isIncoming: Bool
    var isConnected: Bool
    var codec: String = "—"
    var quality: Float = 0      // 0–5 (Linphone call quality score)
    var startedAt: Date?
}

/// Owns the Linphone core, the SIP account, calls and CallKit.
@MainActor
final class SIPManager: NSObject, ObservableObject {
    static let shared = SIPManager()

    @Published private(set) var registration: RegistrationStatus = .notConfigured
    @Published private(set) var network: NetworkKind = .none
    @Published private(set) var codecProfileName = "—"
    @Published private(set) var offeredCodecs: [String] = []
    @Published private(set) var activeCall: ActiveCallInfo?
    @Published var isMuted = false { didSet { core?.micEnabled = !isMuted } }
    @Published var isSpeaker = false { didSet { routeAudio() } }

    private(set) var core: Core?
    private var coreDelegate: CoreDelegate?
    private let networkMonitor = NetworkMonitor()
    private var statsTimer: Timer?

    // CallKit
    private let provider: CXProvider
    private let callController = CXCallController()
    private var callUUIDs: [String: UUID] = [:]   // Linphone callId -> CallKit UUID
    private var pendingOutgoing: (uuid: UUID, address: Address)?

    private override init() {
        let config = CXProviderConfiguration()
        config.supportsVideo = false
        config.maximumCallsPerCallGroup = 1
        config.maximumCallGroups = 2
        config.supportedHandleTypes = [.phoneNumber, .generic]
        config.includesCallsInRecents = true
        provider = CXProvider(configuration: config)
        super.init()
        provider.setDelegate(self, queue: .main)
    }

    // MARK: - Lifecycle

    func start() {
        guard core == nil else { return }
        do {
            let factory = Factory.Instance
            let core = try factory.createCore(configPath: "", factoryConfigPath: "", systemContext: nil)
            core.callkitEnabled = true          // Linphone hands audio-session control to CallKit
            core.echoCancellationEnabled = true // uses iOS hardware voice processing
            core.videoCaptureEnabled = false
            core.videoDisplayEnabled = false
            core.ipv6Enabled = true
            // Keeps NAT bindings alive so the provider can reach you while the app is open.
            core.keepAliveEnabled = true

            let delegate = CoreDelegateStub(
                onCallStateChanged: { [weak self] core, call, state, message in
                    Task { @MainActor in self?.handleCallState(call: call, state: state, message: message) }
                },
                onAccountRegistrationStateChanged: { [weak self] core, account, state, message in
                    Task { @MainActor in self?.handleRegistration(state: state, message: message) }
                })
            core.addDelegate(delegate: delegate)
            coreDelegate = delegate

            try core.start()
            self.core = core

            networkMonitor.onChange = { [weak self] kind, expensive in
                self?.networkChanged(kind, expensive: expensive)
            }
            networkMonitor.start()

            if let creds = KeychainStore.load(), creds.isComplete {
                try register(creds)
            }
        } catch {
            registration = .failed(error.localizedDescription)
        }
    }

    // MARK: - Account

    func register(_ creds: SIPCredentials) throws {
        guard let core else { return }
        KeychainStore.save(creds)
        unregisterAll()

        let factory = Factory.Instance
        let auth = try factory.createAuthInfo(
            username: creds.username,
            userid: creds.authUsername.isEmpty ? nil : creds.authUsername,
            passwd: creds.password, ha1: nil, realm: nil, domain: creds.domain)
        core.addAuthInfo(info: auth)

        let params = try core.createAccountParams()
        let identity = try factory.createAddress(addr: "sip:\(creds.username)@\(creds.domain)")
        if !creds.displayName.isEmpty { try identity.setDisplayname(newValue: creds.displayName) }
        try params.setIdentityaddress(newValue: identity)

        let serverHost = creds.proxy.isEmpty ? creds.domain : creds.proxy
        let server = try factory.createAddress(addr: "sip:\(serverHost)")
        try server.setTransport(newValue: {
            switch creds.transport {
            case .udp: return .Udp
            case .tcp: return .Tcp
            case .tls: return .Tls
            }
        }())
        try params.setServeraddress(newValue: server)
        params.registerEnabled = true
        params.expires = 600

        try core.setMediaencryption(newValue: creds.useSRTP ? .SRTP : .None)
        core.mediaEncryptionMandatory = false

        let account = try core.createAccount(params: params)
        try core.addAccount(account: account)
        core.defaultAccount = account
        registration = .registering
    }

    func signOut() {
        unregisterAll()
        KeychainStore.delete()
        registration = .notConfigured
    }

    private func unregisterAll() {
        guard let core else { return }
        core.clearAccounts()
        core.clearAllAuthInfo()
    }

    private func handleRegistration(state: RegistrationState, message: String) {
        switch state {
        case .Ok:                 registration = .registered
        case .Progress:           registration = .registering
        case .Failed:             registration = .failed(message.isEmpty ? "check credentials" : message)
        case .Cleared, .None:     registration = KeychainStore.load() == nil ? .notConfigured : .offline
        default: break
        }
    }

    // MARK: - Network / codecs

    private func networkChanged(_ kind: NetworkKind, expensive: Bool) {
        network = kind
        guard let core else { return }
        let profile = CodecProfile.forNetwork(kind, expensive: expensive)
        CodecPolicy.apply(profile, to: core)
        codecProfileName = profile.name
        offeredCodecs = CodecPolicy.summary(for: core)

        core.networkReachable = kind != .none
        if kind != .none { core.refreshRegisters() }

        // Re-offer codecs on an active call so a Wi-Fi -> 4G handover picks the mobile profile.
        if let call = core.currentCall, call.state == .StreamsRunning,
           let params = try? core.createCallParams(call: call) {
            try? call.update(params: params)
        }
    }

    // MARK: - Calls

    func dial(_ input: String) {
        guard let core, let domain = KeychainStore.load()?.domain else { return }
        let cleaned = input.trimmingCharacters(in: .whitespaces)
            .replacingOccurrences(of: " ", with: "")
            .replacingOccurrences(of: "-", with: "")
        guard !cleaned.isEmpty else { return }
        let uri = cleaned.hasPrefix("sip:") ? cleaned
                : cleaned.contains("@") ? "sip:\(cleaned)"
                : "sip:\(cleaned)@\(domain)"
        guard let address = try? Factory.Instance.createAddress(addr: uri) else { return }

        let uuid = UUID()
        pendingOutgoing = (uuid, address)
        let handle = CXHandle(type: .phoneNumber, value: cleaned)
        let action = CXStartCallAction(call: uuid, handle: handle)
        callController.request(CXTransaction(action: action)) { error in
            if let error { print("CallKit start failed: \(error)") }
        }
    }

    func hangUp() {
        guard let call = core?.currentCall ?? core?.calls.first,
              let uuid = uuid(for: call) else {
            try? core?.terminateAllCalls(); return
        }
        callController.request(CXTransaction(action: CXEndCallAction(call: uuid))) { _ in }
    }

    func answer() {
        guard let call = core?.currentCall ?? core?.calls.first, let uuid = uuid(for: call) else { return }
        callController.request(CXTransaction(action: CXAnswerCallAction(call: uuid))) { _ in }
    }

    func sendDTMF(_ digit: Character) {
        guard let call = core?.currentCall, let c = digit.asciiValue else { return }
        try? call.sendDtmf(dtmf: CChar(c))
    }

    private func uuid(for call: Call) -> UUID? {
        guard let id = call.callLog?.callId else { return nil }
        return callUUIDs[id]
    }

    private func handleCallState(call: Call, state: Call.State, message: String) {
        let remote = call.remoteAddress?.username ?? call.remoteAddress?.asStringUriOnly() ?? "Unknown"
        let callId = call.callLog?.callId ?? ""

        switch state {
        case .IncomingReceived:
            let uuid = UUID()
            callUUIDs[callId] = uuid
            let update = CXCallUpdate()
            update.remoteHandle = CXHandle(type: .phoneNumber, value: remote)
            update.localizedCallerName = call.remoteAddress?.displayName
            update.hasVideo = false
            provider.reportNewIncomingCall(with: uuid, update: update) { error in
                if error != nil { try? call.decline(reason: .Busy) }
            }
            activeCall = ActiveCallInfo(remote: remote, state: "Incoming", isIncoming: true, isConnected: false)

        case .OutgoingInit, .OutgoingProgress, .OutgoingRinging:
            if let uuid = callUUIDs[callId] {
                if state == .OutgoingProgress { provider.reportOutgoingCall(with: uuid, startedConnectingAt: Date()) }
            }
            activeCall = ActiveCallInfo(remote: remote, state: state == .OutgoingRinging ? "Ringing…" : "Calling…",
                                        isIncoming: false, isConnected: false)

        case .Connected:
            if let uuid = callUUIDs[callId], !call.dir.isIncoming {
                provider.reportOutgoingCall(with: uuid, connectedAt: Date())
            }
            activeCall?.isConnected = true
            activeCall?.state = "Connected"
            activeCall?.startedAt = Date()
            startStats()

        case .StreamsRunning:
            activeCall?.isConnected = true
            activeCall?.state = "Connected"
            if activeCall?.startedAt == nil { activeCall?.startedAt = Date() }
            updateStats()
            routeAudio()

        case .Paused, .PausedByRemote:
            activeCall?.state = "On hold"

        case .Error, .End:
            if let uuid = callUUIDs[callId] {
                provider.reportCall(with: uuid, endedAt: Date(),
                                    reason: state == .Error ? .failed : .remoteEnded)
            }
            endLocalState(callId: callId)

        case .Released:
            endLocalState(callId: callId)

        default: break
        }
    }

    private func endLocalState(callId: String) {
        callUUIDs[callId] = nil
        if core?.callsNb ?? 0 == 0 {
            activeCall = nil
            isMuted = false
            isSpeaker = false
            statsTimer?.invalidate(); statsTimer = nil
        }
    }

    private func startStats() {
        statsTimer?.invalidate()
        statsTimer = Timer.scheduledTimer(withTimeInterval: 2, repeats: true) { [weak self] _ in
            Task { @MainActor in self?.updateStats() }
        }
    }

    private func updateStats() {
        guard let call = core?.currentCall else { return }
        if let pt = call.currentParams?.usedAudioPayloadType {
            activeCall?.codec = pt.mimeType.lowercased() == "opus"
                ? "Opus \(pt.clockRate / 1000) kHz"
                : "\(pt.mimeType) \(pt.clockRate / 1000) kHz"
        }
        activeCall?.quality = call.currentQuality
    }

    private func routeAudio() {
        guard let core else { return }
        // On iOS Linphone exposes the earpiece as the .Microphone device type.
        let wanted: AudioDevice.Kind = isSpeaker ? .Speaker : .Microphone
        if let device = core.audioDevices.first(where: { $0.type == wanted }) {
            core.outputAudioDevice = device
        }
    }
}

// MARK: - CallKit

extension SIPManager: CXProviderDelegate {
    nonisolated func providerDidReset(_ provider: CXProvider) {
        Task { @MainActor in try? self.core?.terminateAllCalls() }
    }

    nonisolated func provider(_ provider: CXProvider, perform action: CXStartCallAction) {
        Task { @MainActor in
            guard let core = self.core, let pending = self.pendingOutgoing, pending.uuid == action.callUUID else {
                action.fail(); return
            }
            core.configureAudioSession()
            if let call = core.inviteAddress(addr: pending.address), let id = call.callLog?.callId {
                self.callUUIDs[id] = action.callUUID
                action.fulfill()
            } else {
                action.fail()
            }
            self.pendingOutgoing = nil
        }
    }

    nonisolated func provider(_ provider: CXProvider, perform action: CXAnswerCallAction) {
        Task { @MainActor in
            guard let call = self.call(for: action.callUUID) else { action.fail(); return }
            self.core?.configureAudioSession()
            do { try call.accept(); action.fulfill() } catch { action.fail() }
        }
    }

    nonisolated func provider(_ provider: CXProvider, perform action: CXEndCallAction) {
        Task { @MainActor in
            if let call = self.call(for: action.callUUID) {
                if call.state == .IncomingReceived { try? call.decline(reason: .Declined) }
                else { try? call.terminate() }
            }
            action.fulfill()
        }
    }

    nonisolated func provider(_ provider: CXProvider, perform action: CXSetMutedCallAction) {
        Task { @MainActor in self.isMuted = action.isMuted; action.fulfill() }
    }

    nonisolated func provider(_ provider: CXProvider, perform action: CXSetHeldCallAction) {
        Task { @MainActor in
            if let call = self.call(for: action.callUUID) {
                if action.isOnHold { try? call.pause() } else { try? call.resume() }
            }
            action.fulfill()
        }
    }

    nonisolated func provider(_ provider: CXProvider, perform action: CXPlayDTMFCallAction) {
        Task { @MainActor in
            action.digits.forEach { self.sendDTMF($0) }
            action.fulfill()
        }
    }

    nonisolated func provider(_ provider: CXProvider, didActivate audioSession: AVAudioSession) {
        Task { @MainActor in self.core?.activateAudioSession(actived: true) }
    }

    nonisolated func provider(_ provider: CXProvider, didDeactivate audioSession: AVAudioSession) {
        Task { @MainActor in self.core?.activateAudioSession(actived: false) }
    }

    private func call(for uuid: UUID) -> Call? {
        guard let id = callUUIDs.first(where: { $0.value == uuid })?.key else { return nil }
        return core?.calls.first(where: { $0.callLog?.callId == id })
    }
}

private extension Call.Dir {
    var isIncoming: Bool { self == .Incoming }
}
