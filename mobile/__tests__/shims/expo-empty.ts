// Minimal stand-in for native Expo modules in unit tests (pure logic only).
export const getNetworkStateAsync = async () => ({ isConnected: false, isInternetReachable: false });
export const useNetworkState = () => ({ isConnected: false });
export const addNetworkStateListener = () => ({ remove() {} });
export const getItemAsync = async () => null;
export const setItemAsync = async () => undefined;
export const deleteItemAsync = async () => undefined;
export const WHEN_UNLOCKED_THIS_DEVICE_ONLY = 0;
