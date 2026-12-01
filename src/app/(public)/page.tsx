import { Hero } from "@/components/features/landing/hero";
import { HowItWorks } from "@/components/features/landing/how-it-works";
import { NoticeStrip } from "@/components/features/landing/notice-strip";
import { RolePicker } from "@/components/features/landing/role-picker";

/**
 * Landing page ("/"). Deliberately short: what the tool does, how to use it,
 * and where to start.
 *
 * A Server Component with no data fetching, so Next.js renders it to static
 * HTML at build time and serves it instantly.
 */
export default function LandingPage() {
  return (
    <>
      <Hero />
      <NoticeStrip />
      <HowItWorks />
      <RolePicker />
    </>
  );
}
