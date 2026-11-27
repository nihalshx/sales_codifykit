import { Redirect, Tabs } from 'expo-router';
import { useAuth } from '../../src/auth';
import { FloatingTabBar } from '../../src/ui/TabBar';

export default function TabsLayout() {
  const { ready, signedIn } = useAuth();
  if (ready && !signedIn) return <Redirect href="/login" />;
  return (
    <Tabs tabBar={(p) => <FloatingTabBar {...p} />} screenOptions={{ headerShown: false }}>
      <Tabs.Screen name="today" options={{ title: 'Today' }} />
      <Tabs.Screen name="leads" options={{ title: 'Leads' }} />
      <Tabs.Screen name="follow-ups" options={{ title: 'Follow-ups' }} />
      <Tabs.Screen name="stats" options={{ title: 'My stats' }} />
    </Tabs>
  );
}
