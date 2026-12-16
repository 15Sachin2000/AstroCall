package com.astrocall.bridge

import com.facebook.react.module.annotations.ReactModule
import com.facebook.react.uimanager.SimpleViewManager
import com.facebook.react.uimanager.ThemedReactContext
import com.facebook.react.uimanager.ViewManagerDelegate
import com.facebook.react.uimanager.annotations.ReactProp
import com.facebook.react.viewmanagers.RtcVideoViewManagerDelegate
import com.facebook.react.viewmanagers.RtcVideoViewManagerInterface

@ReactModule(name = RtcVideoViewManager.REACT_CLASS)
class RtcVideoViewManager :
    SimpleViewManager<RtcVideoContainerView>(),
    RtcVideoViewManagerInterface<RtcVideoContainerView> {

    private val delegate = RtcVideoViewManagerDelegate(this)

    override fun getDelegate(): ViewManagerDelegate<RtcVideoContainerView> = delegate

    override fun getName(): String = REACT_CLASS

    override fun createViewInstance(reactContext: ThemedReactContext): RtcVideoContainerView {
        return RtcVideoContainerView(reactContext)
    }

    override fun onDropViewInstance(view: RtcVideoContainerView) {
        view.release()
        super.onDropViewInstance(view)
    }

    @ReactProp(name = "streamRole")
    override fun setStreamRole(view: RtcVideoContainerView, value: String?) {
        view.setStreamRole(value)
    }

    @ReactProp(name = "mirror")
    override fun setMirror(view: RtcVideoContainerView, value: Boolean) {
        view.setMirror(value)
    }

    @ReactProp(name = "scaleType")
    override fun setScaleType(view: RtcVideoContainerView, value: String?) {
        view.setScaleType(value)
    }

    @ReactProp(name = "zOrderMediaOverlay")
    override fun setZOrderMediaOverlay(view: RtcVideoContainerView, value: Boolean) {
        view.setZOrderMediaOverlayFlag(value)
    }

    @ReactProp(name = "active")
    override fun setActive(view: RtcVideoContainerView, value: Boolean) {
        view.setActiveFlag(value)
    }

    companion object {
        const val REACT_CLASS = "RtcVideoView"
    }
}
