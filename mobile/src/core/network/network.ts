/** Network availability (expo-network). "Online" means connected AND internet reachable. */
import * as Network from 'expo-network';

export async function isOnline(): Promise<boolean> {
  try {
    const s = await Network.getNetworkStateAsync();
    return !!s.isConnected && s.isInternetReachable !== false;
  } catch {
    return false;
  }
}

export function useIsOnline(): boolean {
  const s = Network.useNetworkState();
  return !!s.isConnected && s.isInternetReachable !== false;
}

export { addNetworkStateListener } from 'expo-network';
