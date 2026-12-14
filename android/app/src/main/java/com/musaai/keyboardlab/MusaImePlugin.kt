package com.musaai.keyboardlab

import android.animation.Animator
import android.animation.AnimatorListenerAdapter
import android.animation.ValueAnimator
import android.graphics.Insets
import android.os.CancellationSignal
import android.view.View
import android.view.WindowInsets
import android.view.WindowInsetsAnimation
import android.view.WindowInsetsAnimationControlListener
import android.view.WindowInsetsAnimationController
import android.view.WindowManager
import android.view.animation.PathInterpolator
import com.getcapacitor.JSObject
import com.getcapacitor.Plugin
import com.getcapacitor.PluginCall
import com.getcapacitor.PluginMethod
import com.getcapacitor.annotation.CapacitorPlugin

@CapacitorPlugin(name = "MusaIme")
class MusaImePlugin : Plugin() {
    private val ime = WindowInsets.Type.ime()
    private val bars = WindowInsets.Type.systemBars() or WindowInsets.Type.displayCutout()
    private val webView get() = bridge.webView
    private val decor get() = activity.window.decorView
    private lateinit var host: View
    private var current: Gesture? = null
    private var platformAnimating = false
    private var lastInset = 0
    private var frameScheduled = false
    private var lastPublished: Frame? = null
    private var animationBounds: WindowInsetsAnimation.Bounds? = null
    private val rootLocation = IntArray(2)
    private val webLocation = IntArray(2)

    private data class Frame(val overlap: Int, val width: Int, val progress: Float?)

    private class Gesture(val id: Int, val opening: Boolean, val reducedMotion: Boolean) {
        val signal = CancellationSignal()
        var control: WindowInsetsAnimationController? = null
        var animator: ValueAnimator? = null
        var start = 0
        var travel = 0f
        var scale = 1f
        var denied = false
        var end: End? = null
    }

    private data class End(val velocity: Float, val cancelled: Boolean)

    override fun load() {
        activity.window.setSoftInputMode(WindowManager.LayoutParams.SOFT_INPUT_ADJUST_NOTHING)
        host = webView.parent as View
        // Keep the WebView below system bars. Only this plugin supplies keyboard overlap.
        host.setOnApplyWindowInsetsListener { view, insets ->
            val safe = insets.getInsets(bars)
            if (view.paddingLeft != safe.left || view.paddingTop != safe.top ||
                view.paddingRight != safe.right || view.paddingBottom != safe.bottom) {
                view.setPadding(safe.left, safe.top, safe.right, safe.bottom)
            }
            if (!platformAnimating && current?.control == null) {
                lastInset = insets.getInsets(ime).bottom
                scheduleFrame()
            }
            withoutInsets(insets)
        }
        host.setWindowInsetsAnimationCallback(object : WindowInsetsAnimation.Callback(WindowInsetsAnimation.Callback.DISPATCH_MODE_CONTINUE_ON_SUBTREE) {
            override fun onPrepare(animation: WindowInsetsAnimation) {
                if (animation.typeMask and ime != 0) platformAnimating = true
            }

            override fun onStart(animation: WindowInsetsAnimation, bounds: WindowInsetsAnimation.Bounds): WindowInsetsAnimation.Bounds {
                if (animation.typeMask and ime != 0) animationBounds = bounds
                return bounds
            }

            override fun onProgress(insets: WindowInsets, animations: List<WindowInsetsAnimation>): WindowInsets {
                if (current?.control == null && animations.any { it.typeMask and ime != 0 }) {
                    lastInset = insets.getInsets(ime).bottom
                    publishFrame()
                }
                return withoutInsets(insets)
            }

            override fun onEnd(animation: WindowInsetsAnimation) {
                if (animation.typeMask and ime != 0) {
                    platformAnimating = false
                    animationBounds = null
                    refreshFrame()
                }
            }
        })
        webView.addOnLayoutChangeListener { _, _, _, _, _, _, _, _, _ -> scheduleFrame() }
        host.requestApplyInsets()
    }

    private fun withoutInsets(insets: WindowInsets): WindowInsets =
        WindowInsets.Builder(insets)
            .setDisplayCutout(null)
            .setInsetsIgnoringVisibility(bars, Insets.NONE)
            .setInsets(ime or bars, Insets.NONE)
            .setVisible(ime, false)
            .build()

    private fun currentFrame(): Frame {
        decor.getLocationOnScreen(rootLocation)
        webView.getLocationOnScreen(webLocation)
        val windowBottom = rootLocation[1] + decor.height
        val webBottom = webLocation[1] + webView.height
        val overlap = if (lastInset > 0) (webBottom - (windowBottom - lastInset)).coerceIn(0, webView.height) else 0
        val control = current?.control?.takeIf { it.isReady }
        val hidden = control?.hiddenStateInsets?.bottom ?: animationBounds?.lowerBound?.bottom
        val shown = control?.shownStateInsets?.bottom ?: animationBounds?.upperBound?.bottom
        val progress = if (hidden != null && shown != null && shown > hidden) {
            ImeMotion.fraction(lastInset, hidden, shown)
        } else null
        return Frame(overlap, webView.width, progress)
    }

    private fun frameData(frame: Frame) = JSObject()
        .put("overlapPx", frame.overlap).put("webWidthPx", frame.width)
        .put("interactive", true).put("progress", frame.progress?.toDouble() ?: -1.0)

    private fun publishFrame() {
        val frame = currentFrame()
        if (frame == lastPublished) return
        lastPublished = frame
        notifyListeners("frame", frameData(frame))
    }

    private fun scheduleFrame() {
        if (frameScheduled) return
        frameScheduled = true
        webView.postOnAnimation {
            frameScheduled = false
            publishFrame()
        }
    }

    private fun refreshFrame() {
        webView.postOnAnimation {
            if (current?.control == null) lastInset = decor.rootWindowInsets?.getInsets(ime)?.bottom ?: 0
            scheduleFrame()
        }
    }

    @PluginMethod
    fun initialize(call: PluginCall) = activity.runOnUiThread { call.resolve(frameData(currentFrame())) }

    @PluginMethod
    fun beginGesture(call: PluginCall) = activity.runOnUiThread {
        val id = call.getInt("id")
        val opening = call.getBoolean("opening")
        if (id == null || opening == null) {
            call.reject("A gesture ID and direction are required")
            return@runOnUiThread
        }
        val previous = current
        if (previous != null && previous.control?.isReady == true) {
            val control = previous.control!!
            val request = Gesture(id, opening, call.getBoolean("reducedMotion", false) == true)
            current = request
            previous.animator?.cancel()
            request.control = control
            request.start = control.currentInsets.bottom
            call.resolve()
            return@runOnUiThread
        }
        cancelGesture()
        val request = Gesture(id, opening, call.getBoolean("reducedMotion", false) == true)
        // Seed scale from the real web/client ratio so the first gesture frame
        // doesn't jump from a 1:1 assumption to the measured ratio.
        decor.getLocationOnScreen(rootLocation)
        webView.getLocationOnScreen(webLocation)
        val clientWidth = decor.width
        val webWidth = webView.width
        request.scale = if (clientWidth > 0) webWidth.toFloat() / clientWidth else 1f
        current = request
        val controller = decor.windowInsetsController
        if (controller == null) request.denied = true
        else controller.controlWindowInsetsAnimation(ime, -1, null, request.signal, object : WindowInsetsAnimationControlListener {
            override fun onReady(control: WindowInsetsAnimationController, types: Int) {
                if (current !== request) {
                    control.finish(!opening)
                    return
                }
                request.control = control
                request.start = control.currentInsets.bottom
                update(request)
                completeIfReady(request)
            }

            override fun onFinished(control: WindowInsetsAnimationController) {
                if (current?.control === control) current = null
                refreshFrame()
            }

            override fun onCancelled(control: WindowInsetsAnimationController?) {
                val affected = current?.takeIf { it === request || (control != null && it.control === control) } ?: return
                affected.control = null
                affected.animator?.cancel()
                affected.denied = true
                refreshFrame()
                completeIfReady(affected)
            }
        })
        webView.postDelayed({
            if (current === request && request.control == null && !request.denied) {
                request.denied = true
                request.signal.cancel()
                completeIfReady(request)
            }
        }, 450)
        call.resolve()
    }

    @PluginMethod
    fun updateGesture(call: PluginCall) = activity.runOnUiThread {
        val gesture = current?.takeIf { it.id == call.getInt("id") && it.end == null }
        val distance = call.getDouble("distance")?.toFloat()
        val scale = call.getDouble("scale")?.toFloat()
        if (gesture != null && distance != null && distance.isFinite() && scale != null && scale.isFinite() && scale > 0) {
            gesture.travel = distance
            gesture.scale = scale
            update(gesture)
        }
        call.resolve()
    }

    @PluginMethod
    fun endGesture(call: PluginCall) = activity.runOnUiThread {
        current?.takeIf { it.id == call.getInt("id") && it.end == null }?.let {
            it.end = End(call.getDouble("velocity", 0.0)?.toFloat() ?: 0f, call.getBoolean("cancelled", false) == true)
            completeIfReady(it)
        }
        call.resolve()
    }

    @PluginMethod
    fun hide(call: PluginCall) = activity.runOnUiThread {
        cancelGesture(false)
        decor.windowInsetsController?.hide(ime)
        call.resolve()
    }

    private fun update(gesture: Gesture) {
        val control = gesture.control?.takeIf { it.isReady } ?: return
        write(control, ImeMotion.inset(gesture.start, gesture.travel * gesture.scale,
            control.hiddenStateInsets.bottom, control.shownStateInsets.bottom))
    }

    private fun write(control: WindowInsetsAnimationController, inset: Int) {
        if (!control.isReady) return
        val shown = control.shownStateInsets
        val fraction = ImeMotion.fraction(inset, control.hiddenStateInsets.bottom, shown.bottom)
        // Fade the inset area in with the gesture so there is no hard dark strip
        // at the keyboard edge while dragging open or closed.
        control.setInsetsAndAlpha(Insets.of(shown.left, shown.top, shown.right, inset), fraction,
            fraction)
        lastInset = inset
        publishFrame()
    }

    private fun completeIfReady(gesture: Gesture) {
        if (current !== gesture) return
        val end = gesture.end ?: return
        val control = gesture.control?.takeIf { it.isReady }
        if (control == null) {
            if (!gesture.denied && !end.cancelled) return
            current = null
            gesture.signal.cancel()
            val fallback = ImeMotion.shouldShow(end.cancelled, !gesture.opening,
                if (gesture.opening) -gesture.travel / 112f else 1f - gesture.travel / 112f, end.velocity)
            if (fallback) decor.windowInsetsController?.show(ime) else decor.windowInsetsController?.hide(ime)
            return
        }
        val hidden = control.hiddenStateInsets.bottom
        val shown = control.shownStateInsets.bottom
        val start = control.currentInsets.bottom
        val keepOpen = ImeMotion.shouldShow(end.cancelled, !gesture.opening,
            ImeMotion.fraction(start, hidden, shown), end.velocity)
        val target = if (keepOpen) shown else hidden
        val finish = {
            if (current === gesture && gesture.control === control && control.isReady) {
                write(control, target)
                control.finish(keepOpen)
                if (!keepOpen) webView.evaluateJavascript("document.getElementById('inp')?.blur()", null)
            }
        }
        if (gesture.reducedMotion || start == target) {
            finish()
            return
        }
        gesture.animator = ValueAnimator.ofInt(start, target).apply {
            duration = ImeMotion.settleDuration(
                travel = kotlin.math.abs(target - start) / gesture.scale,
                total = (shown - hidden) / gesture.scale,
                velocity = end.velocity,
            )
            interpolator = PathInterpolator(0.21f, 0.75f, 0.27f, 1f)
            addUpdateListener { if (current === gesture) write(control, it.animatedValue as Int) }
            addListener(object : AnimatorListenerAdapter() {
                override fun onAnimationEnd(animation: Animator) { finish() }
            })
            this.start()
        }
    }

    private fun cancelGesture(keepOpen: Boolean? = null) {
        val gesture = current ?: return
        current = null
        gesture.animator?.cancel()
        val control = gesture.control
        if (control?.isReady == true) control.finish(keepOpen ?: !gesture.opening)
        else gesture.signal.cancel()
        refreshFrame()
    }

    override fun handleOnPause() { cancelGesture(false) }
    override fun handleOnDestroy() { cancelGesture(false) }
}
