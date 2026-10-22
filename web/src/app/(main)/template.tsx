import type { ReactNode } from "react";
import { PageIn } from "@/components/page-in";

// A fresh copy of this wraps every page. The nav lives in the layout, so it never moves.
export default function Template({ children }: { children: ReactNode }) {
  return <PageIn>{children}</PageIn>;
}
