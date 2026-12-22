package com.example.appname.navigation

import org.junit.Assert.assertEquals
import org.junit.Test

class LaunchDoorsTest {
    private val extras = mapOf<String, Any?>(
        LaunchDoors.EXTRA_START_TAB to "library",
        LaunchDoors.EXTRA_START_ITEM to "item-42",
        LaunchDoors.EXTRA_MUTE to true,
        LaunchDoors.EXTRA_DOOR_SECONDS to 180,
    )

    // MEASURES (feature): in a store build no other app can open screens or silence the sound through the test doors
    // IF RED (3): stop the release; the doors are for our own test runs only
    // SEEN RED: android/app/src/main/java/com/example/appname/navigation/LaunchDoors.kt: `if (!debug) return LaunchDoors()` -> `if (false) return LaunchDoors()`
    @Test
    fun releaseBuildIgnoresEveryDoor() {
        assertEquals(LaunchDoors(), LaunchDoors.from(extras, debug = false))
    }

    @Test
    fun debugBuildOpensTheDoors() {
        val doors = LaunchDoors.from(extras, debug = true)
        assertEquals(LaunchDoors("library", "item-42", mute = true, doorSeconds = 180), doors)
        assertEquals(
            listOf(InboxRequest.Tab("library"), InboxRequest.Item("item-42")),
            doors.requests(),
        )
    }

    @Test
    fun stringTypedExtrasAreAccepted() {
        val doors = LaunchDoors.from(
            mapOf(LaunchDoors.EXTRA_MUTE to "1", LaunchDoors.EXTRA_DOOR_SECONDS to "30"),
            debug = true,
        )
        assertEquals(LaunchDoors(mute = true, doorSeconds = 30), doors)
    }
}
