import UIKit
import Capacitor
import PhotosUI
import UniformTypeIdentifiers

/// Root view controller: Capacitor's bridge plus the app's own plugins.
class AppViewController: CAPBridgeViewController {
    override open func capacitorDidLoad() {
        bridge?.registerPluginInstance(PhotoPickerPlugin())
    }
}

/// Picks one existing image for verification — photo library or Files only, never the camera
/// (a photo taken just now has no watermark to check).
/// Returns the original file bytes (PNG stays PNG, so the pixel layer survives) via a web-readable path.
@objc(PhotoPickerPlugin)
public class PhotoPickerPlugin: CAPPlugin, CAPBridgedPlugin, PHPickerViewControllerDelegate, UIDocumentPickerDelegate {
    public let identifier = "PhotoPickerPlugin"
    public let jsName = "PhotoPicker"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "pick", returnType: CAPPluginReturnPromise),
    ]

    private var call: CAPPluginCall?

    @objc func pick(_ call: CAPPluginCall) {
        finish(nil) // a still-open earlier pick (double tap) ends as cancelled
        self.call = call
        let library = call.getString("library") ?? "Photo Library"
        let files = call.getString("files") ?? "Choose File"
        let cancel = call.getString("cancel") ?? "Cancel"
        // The tapped button in web-view viewport points (contentInset "never": viewport = web view frame).
        let anchor = call.getObject("anchor").map {
            CGRect(x: ($0["x"] as? Double) ?? 0, y: ($0["y"] as? Double) ?? 0,
                   width: ($0["width"] as? Double) ?? 0, height: ($0["height"] as? Double) ?? 0)
        }
        DispatchQueue.main.async {
            guard let vc = self.bridge?.viewController else { return self.finish(nil) }
            let sheet = UIAlertController(title: nil, message: nil, preferredStyle: .actionSheet)
            sheet.addAction(UIAlertAction(title: library, style: .default) { _ in self.openLibrary(from: vc) })
            sheet.addAction(UIAlertAction(title: files, style: .default) { _ in self.openFiles(from: vc) })
            sheet.addAction(UIAlertAction(title: cancel, style: .cancel) { _ in self.finish(nil) })
            // iOS 26+ (and iPad) open the menu from this rect; older iPhones ignore it and show the bottom sheet.
            if let pop = sheet.popoverPresentationController {
                if let anchor, let web = self.bridge?.webView {
                    pop.sourceView = web
                    pop.sourceRect = anchor
                } else {
                    pop.sourceView = vc.view
                    pop.sourceRect = CGRect(x: vc.view.bounds.midX, y: vc.view.bounds.maxY - 80, width: 0, height: 0)
                    pop.permittedArrowDirections = []
                }
            }
            vc.present(sheet, animated: true)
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

    // MARK: Files

    private func openFiles(from vc: UIViewController) {
        let picker = UIDocumentPickerViewController(forOpeningContentTypes: [.image], asCopy: true)
        picker.delegate = self
        picker.allowsMultipleSelection = false
        vc.present(picker, animated: true)
    }

    public func documentPicker(_ controller: UIDocumentPickerViewController, didPickDocumentsAt urls: [URL]) {
        guard let url = urls.first else { return finish(nil) }
        deliver(copyOf: url)
    }

    public func documentPickerWasCancelled(_ controller: UIDocumentPickerViewController) {
        finish(nil)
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
