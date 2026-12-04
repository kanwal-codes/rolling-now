"use client";

import Link from "next/link";
import { useEffect, useRef, useState, type ComponentType, type ReactNode } from "react";
import { loadMe, saveSocial } from "@/app/social-actions";
import type { SocialPatch } from "@/lib/social-types";
import { toast } from "@/lib/toast";
import { useLoad } from "@/lib/use-load";
import { Switch } from "./controls";
import { HandleForm } from "./handle-form";
import { Failed, LinkRow, Loading, panel } from "./social";

type Flag = "requiresApproval" | "shareActivity" | "showWatchingNow";

const SWITCHES: { key: Flag; label: string; hint: string }[] = [
  { key: "requiresApproval", label: "Approve followers", hint: "People ask before they can see anything. Off, anyone signed in sees what a follower would." },
  { key: "shareActivity", label: "Share my activity", hint: "Followers see what you watch and rate." },
  { key: "showWatchingNow", label: "Show what I'm watching now", hint: "Off until you turn it on." },
];

/** How others find you and what they see. Saved straight to the account, so a refusal (a taken handle) is said out loud. */
export function PrivacySection({ Section, Row }: { Section: ComponentType<{ id?: string; title: string; children: ReactNode }>; Row: ComponentType<{ label: string; hint?: string; children: ReactNode }> }) {
  const me = useLoad("me", loadMe);
  const [pending, setPending] = useState<SocialPatch>({}); // shown at once, taken back if the save fails
  const [round, setRound] = useState(0);
  const arrived = useRef(false);
  const loaded = !!me.result?.ok;

  useEffect(() => {
    if (!loaded || arrived.current) return;
    arrived.current = true;
    if (location.hash === "#privacy") document.getElementById("privacy")?.scrollIntoView();
  }, [loaded]);

  const flip = async (key: Flag, on: boolean) => {
    setPending((p) => ({ ...p, [key]: on }));
    const res = await saveSocial({ [key]: on });
    if (!res.ok) {
      setPending((p) => ({ ...p, [key]: !on }));
      toast({ key: "privacy", text: res.message || "That did not save. Try again" });
    }
  };

  return (
    <Section id="privacy" title="Privacy">
      {!me.result ? (
        <Loading />
      ) : !me.result.ok ? (
        <Failed message={me.result.message} retry={me.reload} />
      ) : (
        <>
          <div>
            <p className="text-lg text-white/90">How others find you</p>
            <p className="mb-4 mt-1 text-[15px] font-light text-white/50">Friends find you by your handle. Your email is never shown.</p>
            <div className="max-w-[440px]">
              <HandleForm
                key={`${me.result.data.handle}:${round}`}
                current={me.result.data.handle ?? ""}
                bio={me.result.data.bio ?? ""}
                cta="Save"
                onSaved={() => {
                  toast({ key: "privacy", text: "Saved" });
                  me.reload();
                  setRound((r) => r + 1);
                }}
              />
            </div>
          </div>
          {SWITCHES.map((s) => {
            const on = pending[s.key] ?? (me.result?.ok && me.result.data[s.key]);
            return (
              <Row key={s.key} label={s.label} hint={s.hint}>
                <Switch label={s.label} on={!!on} onChange={(v) => flip(s.key, v)} />
              </Row>
            );
          })}
          <p className="text-[15px] font-light text-white/50">Anything you mark private stays hidden whatever these say.</p>
          <div className={`${panel} divide-y divide-white/[0.07]`}>
            <LinkRow href="/friends/requests" label="Follow requests and followers" />
            <Link href="/friends/blocked" className="flex min-h-14 items-center px-4 py-3 text-[15px] hover:bg-white/[0.04]">Blocked accounts</Link>
          </div>
        </>
      )}
    </Section>
  );
}
