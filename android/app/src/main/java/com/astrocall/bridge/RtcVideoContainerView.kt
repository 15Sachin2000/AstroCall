package com.astrocall.bridge

import android.content.Context
import android.view.View.MeasureSpec
import android.widget.FrameLayout
import com.astrocall.webrtc.SurfaceRendererRegistry
import org.webrtc.RendererCommon
import org.webrtc.SurfaceViewRenderer

/**
 * Leaf container wrapping WebRTC's SurfaceViewRenderer so Fabric Yoga layout
 * bounds stay deterministic when SurfaceViewRenderer requests frame re-layout.
 */
class RtcVideoContainerView(context: Context) : FrameLayout(context) {
    private var renderer: SurfaceViewRenderer = createRenderer(context)
    private var streamRole: String = "remote"
    private var mirror: Boolean = false
    private var scaleType: RendererCommon.ScalingType = RendererCommon.ScalingType.SCALE_ASPECT_FILL
    private var zOrderMediaOverlay: Boolean = false
    private var isActive: Boolean = true
    private var isInitialized = false

    init {
        addView(renderer, LayoutParams(LayoutParams.MATCH_PARENT, LayoutParams.MATCH_PARENT))
    }

    override fun onAttachedToWindow() {
        super.onAttachedToWindow()
        ensureInitializedAndBound()
    }

    override fun onMeasure(widthMeasureSpec: Int, heightMeasureSpec: Int) {
        val width = MeasureSpec.getSize(widthMeasureSpec)
        val height = MeasureSpec.getSize(heightMeasureSpec)
        setMeasuredDimension(width, height)
        val childW = MeasureSpec.makeMeasureSpec(width, MeasureSpec.EXACTLY)
        val childH = MeasureSpec.makeMeasureSpec(height, MeasureSpec.EXACTLY)
        renderer.measure(childW, childH)
    }

    override fun onLayout(changed: Boolean, left: Int, top: Int, right: Int, bottom: Int) {
        renderer.layout(0, 0, right - left, bottom - top)
    }

    fun setStreamRole(role: String?) {
        val normalized = if (role == "local") "local" else "remote"
        if (streamRole == normalized) return
        streamRole = normalized
        if (isInitialized && isActive) {
            SurfaceRendererRegistry.bindRenderer(renderer, streamRole)
        }
    }

    fun setMirror(value: Boolean) {
        mirror = value
        if (isInitialized) {
            renderer.setMirror(value)
        }
    }

    fun setScaleType(value: String?) {
        val next = if (value == "fit") {
            RendererCommon.ScalingType.SCALE_ASPECT_FIT
        } else {
            RendererCommon.ScalingType.SCALE_ASPECT_FILL
        }
        scaleType = next
        if (isInitialized) {
            renderer.setScalingType(next)
        }
    }

    fun setZOrderMediaOverlayFlag(value: Boolean) {
        if (zOrderMediaOverlay == value) return
        zOrderMediaOverlay = value
        if (!isAttachedToWindow) {
            renderer.setZOrderMediaOverlay(value)
            return
        }
        // SurfaceView Z-order must be set before window attachment; rebuild child cleanly if changed post-attach
        SurfaceRendererRegistry.unbindAndReleaseRenderer(renderer)
        removeView(renderer)
        isInitialized = false
        renderer = createRenderer(context).apply {
            setZOrderMediaOverlay(value)
        }
        addView(renderer, LayoutParams(LayoutParams.MATCH_PARENT, LayoutParams.MATCH_PARENT))
        ensureInitializedAndBound()
    }

    fun setActiveFlag(value: Boolean) {
        if (isActive == value) return
        isActive = value
        if (!isInitialized) return
        if (isActive) {
            SurfaceRendererRegistry.bindRenderer(renderer, streamRole)
        } else {
            SurfaceRendererRegistry.unbindAndReleaseRenderer(renderer)
            isInitialized = false
        }
    }

    fun release() {
        SurfaceRendererRegistry.unbindAndReleaseRenderer(renderer)
        isInitialized = false
    }

    private fun ensureInitializedAndBound() {
        if (!isActive) return
        if (!isInitialized) {
            renderer.setZOrderMediaOverlay(zOrderMediaOverlay)
            SurfaceRendererRegistry.initRenderer(renderer, mirror, scaleType)
            isInitialized = true
        }
        SurfaceRendererRegistry.bindRenderer(renderer, streamRole)
    }

    private fun createRenderer(ctx: Context): SurfaceViewRenderer {
        return SurfaceViewRenderer(ctx).apply {
            setZOrderMediaOverlay(zOrderMediaOverlay)
        }
    }
}
