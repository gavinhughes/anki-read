import Foundation
import Security

/// The OpenRouter key lives in the Mac's Keychain, never in a file.
enum Keychain {
    private static let base: [String: Any] = [kSecClass as String: kSecClassGenericPassword, kSecAttrService as String: "Anki Read", kSecAttrAccount as String: "openrouter"]

    static func read() -> String {
        var out: CFTypeRef?
        let q = base.merging([kSecReturnData as String: true]) { $1 }
        guard SecItemCopyMatching(q as CFDictionary, &out) == errSecSuccess, let d = out as? Data else { return "" }
        return String(decoding: d, as: UTF8.self)
    }
    static func write(_ key: String) throws {
        SecItemDelete(base as CFDictionary)
        if key.isEmpty { return }
        let s = SecItemAdd(base.merging([kSecValueData as String: Data(key.utf8)]) { $1 } as CFDictionary, nil)
        if s != errSecSuccess { throw EngineError("The key works, but the Keychain wouldn’t save it, so you’ll need to enter it again next time.") }
    }
}
