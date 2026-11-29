import Foundation
import Network

enum NetworkKind: String {
    case wifi = "Wi-Fi", cellular = "Mobile data", wired = "Wired", none = "Offline"
}

/// Watches the active network path so codecs can be retuned when you move
/// between Wi-Fi and mobile data.
final class NetworkMonitor {
    private let monitor = NWPathMonitor()
    private let queue = DispatchQueue(label: "NetworkMonitor")
    var onChange: ((NetworkKind, _ isExpensive: Bool) -> Void)?

    func start() {
        monitor.pathUpdateHandler = { [weak self] path in
            let kind: NetworkKind
            if path.status != .satisfied { kind = .none }
            else if path.usesInterfaceType(.wifi) { kind = .wifi }
            else if path.usesInterfaceType(.wiredEthernet) { kind = .wired }
            else if path.usesInterfaceType(.cellular) { kind = .cellular }
            else { kind = .wifi }
            // Personal hotspot / Low Data Mode show up as "expensive"/"constrained".
            let expensive = path.isExpensive || path.isConstrained
            DispatchQueue.main.async { self?.onChange?(kind, expensive) }
        }
        monitor.start(queue: queue)
    }

    func stop() { monitor.cancel() }
}
