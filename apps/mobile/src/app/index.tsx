import { Redirect } from 'expo-router';

/** Session-aware routing (customer vs worker home) arrives with auth in Phase 4. */
export default function Index() {
  return <Redirect href="/welcome" />;
}
