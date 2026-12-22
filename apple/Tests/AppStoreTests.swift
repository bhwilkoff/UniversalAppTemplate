import SwiftUI
import Testing

/// Example tests of a feature's rules. docs/TESTING.md explains the card above each one.
/// The AppNameTests target compiles apple/Core/ straight into the bundle, so Core types need
/// no `@testable import`. Run: sh tools/test_apple.sh
@MainActor
struct AppStoreTests {
    // MEASURES (feature): a link to a tab opens that tab at its top, not on the screen left open there
    // IF RED (2): hold the merge; links and widgets land people on the wrong screen
    // SEEN RED: apple/Core/Store/AppStore.swift: `selectedTab = tab` -> `_ = tab`
    @Test func aLinkToATabOpensThatTab() {
        let store = AppStore()
        store.navigationPath.append("an item left open")
        store.post(.tab("library"))
        store.drainInbox()
        #expect(store.selectedTab == "library")
        #expect(store.navigationPath.isEmpty)
    }

    // MEASURES (feature): a link followed once opens one screen, not the same screen again later
    // IF RED (2): hold the merge; Back would return people to a screen they already closed
    // SEEN RED: apple/Core/Store/AppStore.swift: `inbox.removeAll()` -> `_ = inbox`
    @Test func aLinkOpensItsItemOnce() {
        let store = AppStore()
        store.post(.item("item-42"))
        store.drainInbox()
        store.drainInbox()
        #expect(store.navigationPath.count == 1)
    }
}
