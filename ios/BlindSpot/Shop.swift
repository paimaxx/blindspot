import Foundation
import StoreKit

/// The Full Basket in-app purchase (StoreKit 2): one non-consumable that unlocks bags 6 to 15 and every bag added later.
/// The game asks through window.BlindSpotApp (storeRefresh / buy / restore) and hears back through window.BS_STORE,
/// the same contract as the Google Play build (see js/shop.js).
///
/// App Store Connect: create a Non-Consumable in-app purchase with this product id, price tier USD 2.99.
@MainActor
final class Shop {
  static let productId = "com.paimaxx.blindspot.fullbasket"
  nonisolated init() {}

  /// Sends a state object to the game: available, owned (when known), price (the store's own text), state.
  var send: (([String: Any]) -> Void)?
  private var product: Product?
  private var owned: Bool?
  private var listener: Task<Void, Never>?

  /// Start listening for purchases that finish outside the app's own flow (Ask to Buy approvals, refunds, other devices).
  func start() {
    listener = Task { [weak self] in
      for await result in Transaction.updates {
        await self?.handle(result)
      }
    }
  }

  /// What the store says now. currentEntitlements is answered from the device, so this works offline too.
  func refresh(_ state: String = "ready") async {
    await loadProduct()
    var has = false
    for await result in Transaction.currentEntitlements {
      if case .verified(let t) = result, t.productID == Self.productId, t.revocationDate == nil { has = true }
    }
    owned = has
    report(state)
  }

  func buy() async {
    await loadProduct()
    guard let p = product else { report("failed"); return }
    do {
      switch try await p.purchase() {
      case .success(let result): await handle(result)
      case .pending: report("pending")              // Ask to Buy, or a payment that needs the bank's approval
      case .userCancelled: report("cancelled")
      @unknown default: report("failed")
      }
    } catch {
      report("failed")
    }
  }

  /// Restore Purchases: asks the App Store to resend this Apple ID's purchases (it may ask the player to sign in).
  func restore() async {
    do { try await AppStore.sync() } catch { report("cancelled"); return }
    await refresh()
    if owned != true { report("restored-none") }
  }

  private func handle(_ result: VerificationResult<Transaction>) async {
    guard case .verified(let t) = result else { report("failed"); return }   // never unlock on a transaction Apple can't vouch for
    if t.productID == Self.productId { owned = t.revocationDate == nil }
    await t.finish()
    report("ready")
  }

  private func loadProduct() async {
    if product == nil { product = try? await Product.products(for: [Self.productId]).first }
  }

  private func report(_ state: String) {
    var o: [String: Any] = ["available": true, "state": state]
    if let p = product { o["price"] = p.displayPrice }
    if let ow = owned { o["owned"] = ow }
    send?(o)
  }
}
