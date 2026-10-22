import { StatusLink, StatusPage } from "@/components/status-page";

export const metadata = { title: "Not found · Rolling Now" };

export default function NotFound() {
  return (
    <StatusPage title="This reel has run out." body="We could not find that page. It may have moved, or the film was never in our catalogue.">
      <StatusLink href="/">Back to Discover</StatusLink>
      <StatusLink href="/search" quiet>
        Search films
      </StatusLink>
    </StatusPage>
  );
}
