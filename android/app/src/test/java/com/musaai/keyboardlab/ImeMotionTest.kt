package com.musaai.keyboardlab

import org.junit.Assert.*
import org.junit.Test

class ImeMotionTest {
    @Test fun tracksPauseReverseAndBounds() {
        assertEquals(140, ImeMotion.inset(0, -140f, 0, 320))
        assertEquals(140, ImeMotion.inset(0, -140f, 0, 320))
        assertEquals(75, ImeMotion.inset(0, -75f, 0, 320))
        assertEquals(0, ImeMotion.inset(320, 500f, 0, 320))
        assertEquals(320, ImeMotion.inset(0, -500f, 0, 320))
        assertEquals(.5f, ImeMotion.fraction(190, 30, 350), 0f)
    }

    @Test fun releaseDurationScalesWithTravelAndSpeed() {
        assertTrue(ImeMotion.settleDuration(180f, 250f, 0f) > ImeMotion.settleDuration(30f, 250f, 0f))
        assertTrue(ImeMotion.settleDuration(180f, 250f, 1.6f) < ImeMotion.settleDuration(180f, 250f, 0f))
        assertEquals(100L, ImeMotion.settleDuration(1f, 250f, 3f))
    }

    @Test fun settlesFromPositionVelocityOrCancellation() {
        assertTrue(ImeMotion.shouldShow(false, false, .8f, 0f))
        assertFalse(ImeMotion.shouldShow(false, true, .8f, .6f))
        assertTrue(ImeMotion.shouldShow(false, false, .2f, -.6f))
        assertTrue(ImeMotion.shouldShow(true, true, .1f, .6f))
        assertFalse(ImeMotion.shouldShow(true, false, .9f, -.6f))
    }
}
