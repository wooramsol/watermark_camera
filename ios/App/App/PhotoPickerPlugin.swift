import UIKit
import Capacitor
import PhotosUI
import UniformTypeIdentifiers

/// Root view controller: Capacitor's bridge plus the app's own plugins.
class AppViewController: CAPBridgeViewController {
    override open func capacitorDidLoad() {
        bridge?.registerPluginInstance(PhotoPickerPlugin())
        bridge?.registerPluginInstance(AppAttestPlugin())
        bridge?.registerPluginInstance(ShareLinkPlugin())
    }
}

/// Picks one existing image for verification from the photo library (never the camera:
/// a photo taken just now has no watermark to check).
/// Returns the original file bytes (PNG stays PNG, so the pixel layer survives) via a web-readable path.
@objc(PhotoPickerPlugin)
public class PhotoPickerPlugin: CAPPlugin, CAPBridgedPlugin, PHPickerViewControllerDelegate {
    public let identifier = "PhotoPickerPlugin"
    public let jsName = "PhotoPicker"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "pick", returnType: CAPPluginReturnPromise),
    ]

    private var call: CAPPluginCall?

    @objc func pick(_ call: CAPPluginCall) {
        finish(nil) // a still-open earlier pick (double tap) ends as cancelled
        self.call = call
        // Straight to the photo library: that's where the photos to verify are.
        DispatchQueue.main.async {
            guard let vc = self.bridge?.viewController else { return self.finish(nil) }
            self.openLibrary(from: vc)
        }
    }

    // MARK: Photo library

    private func openLibrary(from vc: UIViewController) {
        var config = PHPickerConfiguration()
        config.filter = .images
        config.selectionLimit = 1
        config.preferredAssetRepresentationMode = .compatible // HEIC → JPEG; PNG/JPEG kept as they are
        let picker = PHPickerViewController(configuration: config)
        picker.delegate = self
        vc.present(picker, animated: true)
    }

    public func picker(_ picker: PHPickerViewController, didFinishPicking results: [PHPickerResult]) {
        picker.dismiss(animated: true)
        guard let provider = results.first?.itemProvider else { return finish(nil) }
        // Prefer a lossless/original representation the web view can decode.
        let preferred = [UTType.png, .jpeg, .heic, .image].map(\.identifier)
        guard let type = preferred.first(where: { provider.hasItemConformingToTypeIdentifier($0) }) else {
            return fail("unsupported")
        }
        provider.loadFileRepresentation(forTypeIdentifier: type) { url, error in
            guard let url else { return self.fail(error?.localizedDescription ?? "load failed") }
            self.deliver(copyOf: url) // the provided URL is deleted when this handler returns
        }
    }

    // MARK: Result

    private func deliver(copyOf src: URL) {
        let dir = FileManager.default.temporaryDirectory.appendingPathComponent("verify", isDirectory: true)
        try? FileManager.default.removeItem(at: dir) // keep only the latest pick
        do {
            try FileManager.default.createDirectory(at: dir, withIntermediateDirectories: true)
            let dst = dir.appendingPathComponent(src.lastPathComponent)
            try FileManager.default.copyItem(at: src, to: dst)
            guard let web = bridge?.portablePath(fromLocalURL: dst) else { return fail("no path") }
            let mime = UTType(filenameExtension: dst.pathExtension)?.preferredMIMEType ?? "image/jpeg"
            finish(["path": web.absoluteString, "name": dst.lastPathComponent, "mimeType": mime])
        } catch {
            fail(error.localizedDescription)
        }
    }

    /// nil = cancelled.
    private func finish(_ data: [String: Any]?) {
        guard let call else { return }
        self.call = nil
        call.resolve(data ?? ["cancelled": true])
    }

    private func fail(_ message: String) {
        guard let call else { return }
        self.call = nil
        call.reject(message)
    }
}

/// Shares a link through the system share sheet and says how it went: "copied" (the sheet's Copy),
/// "shared" (any app or action) or "cancelled". navigator.share can't tell Copy apart, so the app note would be wrong.
@objc(ShareLinkPlugin)
public class ShareLinkPlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "ShareLinkPlugin"
    public let jsName = "ShareLink"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "share", returnType: CAPPluginReturnPromise),
    ]

    @objc func share(_ call: CAPPluginCall) {
        guard let s = call.getString("url"), let url = URL(string: s) else { return call.reject("bad url") }
        DispatchQueue.main.async {
            guard let vc = self.bridge?.viewController else { return call.reject("no view") }
            let sheet = UIActivityViewController(activityItems: [url], applicationActivities: nil)
            sheet.completionWithItemsHandler = { type, completed, _, _ in
                let result = !completed ? "cancelled" : type == .copyToPasteboard ? "copied" : "shared"
                call.resolve(["result": result])
            }
            // iPad: the sheet is a popover and needs an anchor.
            if let pop = sheet.popoverPresentationController {
                pop.sourceView = vc.view
                pop.sourceRect = CGRect(x: vc.view.bounds.midX, y: vc.view.bounds.maxY - 80, width: 0, height: 0)
                pop.permittedArrowDirections = []
            }
            vc.present(sheet, animated: true)
        }
    }
}
