import { redirect } from 'next/navigation';

/** The web app is the admin console; the customer/worker experience is the mobile app. */
export default function HomePage() {
  redirect('/admin');
}
