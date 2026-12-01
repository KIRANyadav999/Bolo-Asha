import { Redirect } from 'expo-router';
import { useApp } from '@/core/AppContext';

/** Entry gate: welcome → language → sign in → dashboard. */
export default function Index() {
  const { languageChosen, worker } = useApp();
  if (!languageChosen) return <Redirect href="/welcome" />;
  if (!worker) return <Redirect href="/login" />;
  return <Redirect href="/(tabs)" />;
}
