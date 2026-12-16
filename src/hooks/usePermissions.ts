import { useCallback, useEffect } from 'react';
import { AppState, PermissionsAndroid, Platform } from 'react-native';
import { AstroCallNative } from '../native/AstroCallNative';
import { useCallStore } from '../store/useCallStore';

export function usePermissions() {
  const permissions = useCallStore(s => s.permissions);
  const refreshPermissions = useCallStore(s => s.refreshPermissions);
  const showPermissionSheet = useCallStore(s => s.showPermissionSheet);
  const hidePermissionSheet = useCallStore(s => s.hidePermissionSheet);

  useEffect(() => {
    refreshPermissions().catch(() => undefined);
    const sub = AppState.addEventListener('change', nextState => {
      if (nextState === 'active') {
        refreshPermissions()
          .then(updated => {
            if (updated.allCoreGranted) {
              hidePermissionSheet();
            }
          })
          .catch(() => undefined);
      }
    });
    return () => sub.remove();
  }, [hidePermissionSheet, refreshPermissions]);

  const requestCallPermissions = useCallback(
    async (reason = 'Camera and microphone access are needed for two-way video calling.'): Promise<boolean> => {
      if (Platform.OS !== 'android') return true;

      const toRequest: Array<
        (typeof PermissionsAndroid.PERMISSIONS)[keyof typeof PermissionsAndroid.PERMISSIONS]
      > = [
        PermissionsAndroid.PERMISSIONS.CAMERA,
        PermissionsAndroid.PERMISSIONS.RECORD_AUDIO,
      ];

      if (Platform.Version >= 33 && PermissionsAndroid.PERMISSIONS.POST_NOTIFICATIONS) {
        toRequest.push(PermissionsAndroid.PERMISSIONS.POST_NOTIFICATIONS);
      }

      const results = await PermissionsAndroid.requestMultiple(toRequest);
      const camGranted =
        results[PermissionsAndroid.PERMISSIONS.CAMERA] ===
        PermissionsAndroid.RESULTS.GRANTED;
      const micGranted =
        results[PermissionsAndroid.PERMISSIONS.RECORD_AUDIO] ===
        PermissionsAndroid.RESULTS.GRANTED;

      const updated = await refreshPermissions();
      if (camGranted && micGranted && updated.allCoreGranted) {
        hidePermissionSheet();
        return true;
      }

      showPermissionSheet(reason);
      return false;
    },
    [hidePermissionSheet, refreshPermissions, showPermissionSheet],
  );

  const openSettings = useCallback(async () => {
    await AstroCallNative.openAppSettings();
  }, []);

  return {
    permissions,
    requestCallPermissions,
    refreshPermissions,
    openSettings,
  };
}
