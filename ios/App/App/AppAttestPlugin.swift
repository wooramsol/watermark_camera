import Foundation
import Capacitor
import DeviceCheck

/// Apple App Attest: a key in this phone's Secure Enclave that Apple certifies as belonging to this app.
/// The server only stores fingerprints as "attested" when they're signed with such a key, so a script that copied
/// the app's logic can't register photos the camera never took. The JS side (src/lib/registry.ts) keeps the key id
/// and decides when to attest; hashes come in base64, results go out in base64.
@objc(AppAttestPlugin)
public class AppAttestPlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "AppAttestPlugin"
    public let jsName = "AppAttest"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "isSupported", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "generateKey", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "attestKey", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "generateAssertion", returnType: CAPPluginReturnPromise),
    ]

    private let service = DCAppAttestService.shared

    /// False on the simulator and on devices without a Secure Enclave.
    @objc func isSupported(_ call: CAPPluginCall) {
        call.resolve(["supported": service.isSupported])
    }

    @objc func generateKey(_ call: CAPPluginCall) {
        service.generateKey { keyId, error in
            guard let keyId else { return self.reject(call, error) }
            call.resolve(["keyId": keyId])
        }
    }

    /// One-time: Apple certifies the key (needs the network; Apple rate-limits it, so it's done once per install).
    @objc func attestKey(_ call: CAPPluginCall) {
        guard let keyId = call.getString("keyId"), let hash = data(call, "clientDataHash") else {
            return call.reject("keyId and clientDataHash required")
        }
        service.attestKey(keyId, clientDataHash: hash) { attestation, error in
            guard let attestation else { return self.reject(call, error) }
            call.resolve(["attestation": attestation.base64EncodedString()])
        }
    }

    /// Per upload: a signature over the hash of what's being uploaded (local, no network).
    @objc func generateAssertion(_ call: CAPPluginCall) {
        guard let keyId = call.getString("keyId"), let hash = data(call, "clientDataHash") else {
            return call.reject("keyId and clientDataHash required")
        }
        service.generateAssertion(keyId, clientDataHash: hash) { assertion, error in
            guard let assertion else { return self.reject(call, error) }
            call.resolve(["assertion": assertion.base64EncodedString()])
        }
    }

    private func data(_ call: CAPPluginCall, _ name: String) -> Data? {
        call.getString(name).flatMap { Data(base64Encoded: $0) }
    }

    /// "invalidKey" tells the JS side to make a new key (the old one is gone, e.g. after a restore to another phone).
    private func reject(_ call: CAPPluginCall, _ error: Error?) {
        let code: String
        switch (error as? DCError)?.code {
        case .invalidKey?: code = "invalidKey"
        case .featureUnsupported?: code = "unsupported"
        case .serverUnavailable?: code = "serverUnavailable"
        default: code = "failed"
        }
        call.reject(error?.localizedDescription ?? code, code, error)
    }
}
