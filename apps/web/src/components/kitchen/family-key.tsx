"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { QrCode, QrScan } from "@/components/family/qr";
import { BackBar } from "@/components/ui/bars";
import { ButtonLink } from "@/components/ui/button";
import { PageLoader } from "@/components/ui/page-loader";
import { StatusNote } from "@/components/ui/status-note";
import { useMetaOrNull } from "@/lib/data/hooks";
import { useData } from "@/lib/data/provider";
import { SHARING_KEY, type Sharing } from "@/lib/data/share";
import { ensureListKey } from "@/lib/data/list";
import { engineFor } from "@/lib/data/sharing";
import { adoptKey, currentPairing, keyCode, readCode } from "@/lib/family/pairing";

/*
 * The family's key, phone to phone, for a field shared through an account: the kitchen list
 * reaches the server sealed with it (lib/data/sync.ts), so a family phone without it (one that
 * joined before the list, or signed in again) can't read the list until it's shown the key.
 * A phone with the key shows it as a code; one without scans it. The key never goes to a server.
 */
export function FamilyKey() {
  const { db } = useData();
  const router = useRouter();
  const sharing = useMetaOrNull<Sharing>(SHARING_KEY);
  const [code, setCode] = useState<string | null | undefined>(undefined);
  const [note, setNote] = useState<string | null>(null);
  const busy = useRef(false);

  useEffect(() => {
    let gone = false;
    // This phone's key, or the family's first (made now, only if no family phone has one yet).
    ensureListKey(db)
      .then(async (key) => (key ? keyCode((await currentPairing(db))!) : null))
      .then(
        (c) => !gone && setCode(c),
        () => !gone && setCode(null)
      );
    return () => {
      gone = true;
    };
  }, [db]);

  if (code === undefined || sharing === undefined) return <PageLoader back={{ href: "/list", label: "Kitchen list" }} />;
  const p = "body-copy";

  return (
    <div className="pb-10">
      <BackBar href="/list" label="Kitchen list" />
      <div className="rise flex flex-col gap-5 px-8 pt-3">
        <h1 className="font-mincho text-[32px] font-normal leading-[1.2]">The family&apos;s key</h1>
        {!sharing ? (
          <>
            <p className={p}>This field isn&apos;t shared through an account, so the list needs no key: it&apos;s on this phone, and on family phones you catch up with.</p>
            <ButtonLink href="/list" variant="outline">
              Back to the list
            </ButtonLink>
          </>
        ) : code ? (
          <>
            <p className={p}>On the phone that can&apos;t see the list, open Kitchen list › Bring the family&apos;s key, and scan this.</p>
            <QrCode text={code} label="The family's key, for a family phone to scan" />
            <p className="text-[16px] leading-normal text-ink-soft">Show it only to your own family&apos;s phones: with it, a phone can read the list. It goes from screen to camera, never through our server.</p>
          </>
        ) : (
          <>
            <p className={p}>On a family phone that shows the list, open Kitchen list › Who sees the list › Show it the family&apos;s key. Then scan the code it shows.</p>
            <QrScan
              label="The camera, to scan the family's key"
              onCode={async (text) => {
                // One code at a time (the camera and a paste can both arrive).
                if (busy.current) return false;
                const c = readCode(text);
                if (c?.kind !== "key" || c.field !== sharing.household) {
                  setNote("That isn't this family's key. Scan the code from Who sees the list on a family phone.");
                  return false;
                }
                busy.current = true;
                try {
                  await adoptKey(db, c.field, c.key);
                } catch {
                  busy.current = false;
                  setNote("We couldn't keep the key on this phone. Try again.");
                  return false;
                }
                // The key is here: the list comes with the next sync, now or once the phone is online.
                void engineFor(db)?.sync().catch(() => undefined);
                router.push("/list");
                return true;
              }}
            />
            <StatusNote>{note}</StatusNote>
          </>
        )}
      </div>
    </div>
  );
}
