package com.astrocall.bridge

import com.astrocall.specs.NativeAstroCallSpec
import com.facebook.react.BaseReactPackage
import com.facebook.react.bridge.NativeModule
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.module.annotations.ReactModule
import com.facebook.react.module.model.ReactModuleInfo
import com.facebook.react.module.model.ReactModuleInfoProvider
import com.facebook.react.uimanager.ViewManager

class AstroCallPackage : BaseReactPackage() {

    override fun getModule(name: String, reactContext: ReactApplicationContext): NativeModule? {
        return when (name) {
            NativeAstroCallSpec.NAME -> AstroCallModule(reactContext)
            else -> null
        }
    }

    override fun getReactModuleInfoProvider(): ReactModuleInfoProvider {
        val reactModule = AstroCallModule::class.java.getAnnotation(ReactModule::class.java)
        val map = mutableMapOf<String, ReactModuleInfo>()
        if (reactModule != null) {
            map[reactModule.name] = ReactModuleInfo(
                reactModule.name,
                AstroCallModule::class.java.name,
                false,
                reactModule.needsEagerInit,
                reactModule.isCxxModule,
                true, // New Architecture TurboModule enabled
            )
        }
        return ReactModuleInfoProvider { map }
    }

    override fun createViewManagers(reactContext: ReactApplicationContext): List<ViewManager<*, *>> {
        return listOf(RtcVideoViewManager())
    }
}
