package com.musaai.keyboardlab

import kotlin.math.abs
import kotlin.math.roundToInt

internal object ImeMotion {
    fun inset(start: Int, travel: Float, hidden: Int, shown: Int): Int =
        (start - travel).roundToInt().coerceIn(hidden, shown)

    fun fraction(current: Int, hidden: Int, shown: Int): Float =
        if (shown == hidden) 0f else ((current - hidden).toFloat() / (shown - hidden)).coerceIn(0f, 1f)

    fun settleDuration(travel: Float, total: Float, velocity: Float): Long {
        val fraction = (travel / total.coerceAtLeast(1f)).coerceIn(0f, 1f)
        val duration = 110f + 140f * fraction
        val speed = abs(velocity)
        return (if (speed > 0.45f) minOf(duration, travel / speed) else duration)
            .roundToInt().coerceIn(100, 250).toLong()
    }

    fun shouldShow(cancelled: Boolean, wasShown: Boolean, progress: Float, velocity: Float): Boolean =
        when {
            cancelled -> wasShown
            abs(velocity) > .45f -> velocity < 0
            else -> progress >= .5f
        }
}
