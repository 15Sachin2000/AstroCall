package com.astrocall.webrtc

import android.os.Handler
import android.os.Looper
import android.util.Log
import org.webrtc.EglBase
import org.webrtc.RendererCommon
import org.webrtc.SurfaceViewRenderer
import org.webrtc.VideoTrack

/**
 * Coordinates the shared EglBase and binds native SurfaceViewRenderers to
 * "local" and "remote" VideoTracks without recreating EGL contexts or flickering on PiP swap.
 */
object SurfaceRendererRegistry {
    private const val TAG = "SurfaceRendererRegistry"

    private val mainHandler = Handler(Looper.getMainLooper())
    private val lock = Any()

    private var eglBase: EglBase? = null
    private var localTrack: VideoTrack? = null
    private var remoteTrack: VideoTrack? = null

    private val localRenderers = mutableSetOf<SurfaceViewRenderer>()
    private val remoteRenderers = mutableSetOf<SurfaceViewRenderer>()
    private val initializedRenderers = mutableSetOf<SurfaceViewRenderer>()

    fun getEglContext(): EglBase.Context = synchronized(lock) {
        if (eglBase == null) {
            eglBase = EglBase.create()
        }
        eglBase!!.eglBaseContext
    }

    fun initRenderer(
        renderer: SurfaceViewRenderer,
        mirror: Boolean,
        scaleType: RendererCommon.ScalingType,
    ) {
        val context = getEglContext()
        runOnMain {
            synchronized(lock) {
                if (!initializedRenderers.contains(renderer)) {
                    try {
                        renderer.init(context, null)
                        renderer.setEnableHardwareScaler(true)
                        initializedRenderers.add(renderer)
                    } catch (e: Exception) {
                        Log.w(TAG, "SurfaceViewRenderer init warning: ${e.message}")
                    }
                }
                renderer.setMirror(mirror)
                renderer.setScalingType(scaleType)
            }
        }
    }

    fun bindRenderer(renderer: SurfaceViewRenderer, role: String) {
        runOnMain {
            synchronized(lock) {
                // Detach from whichever slot currently holds this renderer
                if (localRenderers.remove(renderer)) {
                    safeRemoveSink(localTrack, renderer)
                }
                if (remoteRenderers.remove(renderer)) {
                    safeRemoveSink(remoteTrack, renderer)
                }

                try {
                    renderer.clearImage()
                } catch (_: Exception) {
                }

                if (role == "local") {
                    localRenderers.add(renderer)
                    safeAddSink(localTrack, renderer)
                } else {
                    remoteRenderers.add(renderer)
                    safeAddSink(remoteTrack, renderer)
                }
            }
        }
    }

    fun unbindAndReleaseRenderer(renderer: SurfaceViewRenderer) {
        runOnMain {
            synchronized(lock) {
                if (localRenderers.remove(renderer)) {
                    safeRemoveSink(localTrack, renderer)
                }
                if (remoteRenderers.remove(renderer)) {
                    safeRemoveSink(remoteTrack, renderer)
                }
                if (initializedRenderers.remove(renderer)) {
                    try {
                        renderer.clearImage()
                        renderer.release()
                    } catch (e: Exception) {
                        Log.w(TAG, "SurfaceViewRenderer release warning: ${e.message}")
                    }
                }
            }
        }
    }

    fun setTrack(role: String, track: VideoTrack?) {
        runOnMain {
            synchronized(lock) {
                val previous = if (role == "local") localTrack else remoteTrack
                val targets = if (role == "local") localRenderers else remoteRenderers

                if (previous === track) return@runOnMain

                if (previous != null) {
                    for (renderer in targets) {
                        safeRemoveSink(previous, renderer)
                    }
                }

                if (role == "local") {
                    localTrack = track
                } else {
                    remoteTrack = track
                }

                for (renderer in targets) {
                    if (track == null) {
                        try {
                            renderer.clearImage()
                        } catch (_: Exception) {
                        }
                    } else {
                        safeAddSink(track, renderer)
                    }
                }
            }
        }
    }

    fun clearAllTracks() {
        setTrack("local", null)
        setTrack("remote", null)
    }

    private fun safeAddSink(track: VideoTrack?, renderer: SurfaceViewRenderer) {
        if (track == null) return
        try {
            track.addSink(renderer)
        } catch (e: Exception) {
            Log.w(TAG, "addSink warning: ${e.message}")
        }
    }

    private fun safeRemoveSink(track: VideoTrack?, renderer: SurfaceViewRenderer) {
        if (track == null) return
        try {
            track.removeSink(renderer)
        } catch (_: Exception) {
        }
    }

    private fun runOnMain(block: () -> Unit) {
        if (Looper.myLooper() == Looper.getMainLooper()) {
            block()
        } else {
            mainHandler.post(block)
        }
    }
}
