import { Button } from "@/components/ui/button";
import SaveProfessional from "@/components/SaveProfessional";
import { Link } from "wouter";
import { Hammer, ShieldCheck } from "lucide-react";
import type { HomeProject } from "@shared/homeRetention";

export type HomeProfessional = {
  id: number;
  name: string | null;
  serviceArea: string | null;
  identityStatus: string;
  saved: boolean;
  lastProject: HomeProject | null;
  canRequest: boolean;
  canBook: boolean;
};

export default function HomeProfessionalCard({
  professional: p,
  showSave = false,
}: {
  professional: HomeProfessional;
  showSave?: boolean;
}) {
  return (
    <article className="space-y-3 rounded-xl border border-border/60 bg-white p-4">
      <div className="flex items-start gap-3">
        <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary">
          <Hammer className="h-5 w-5" />
        </div>
        <div className="min-w-0 flex-1">
          <Link
            href={`/profile/${p.id}`}
            className="break-words font-semibold text-primary hover:underline"
          >
            {p.name || "Professional"}
          </Link>
          <p className="text-xs text-muted-foreground">
            {p.lastProject ? "Previously hired" : "Saved professional"}
            {p.saved && p.lastProject ? " · Saved" : ""}
          </p>
          {p.lastProject && (
            <Link
              href={`/jobs/${p.lastProject.id}`}
              className="mt-1 block break-words text-sm text-muted-foreground hover:underline"
            >
              Last project: {p.lastProject.title}
            </Link>
          )}
        </div>
      </div>
      <div className="flex flex-wrap gap-2">
        {p.canRequest && (
          <Button asChild size="sm">
            <Link href={`/post-job?professional=${p.id}`}>
              {p.lastProject ? "Request again" : "Request a quote"}
            </Link>
          </Button>
        )}
        {p.canBook && (
          <Button asChild size="sm" variant="outline">
            <Link href={`/book?professional=${p.id}`}>
              Check available times
            </Link>
          </Button>
        )}
        {!p.canRequest && !p.canBook && (
          <Button asChild size="sm" variant="outline">
            <Link href="/post-job">Find other help</Link>
          </Button>
        )}
        {showSave && (p.identityStatus === "approved" || p.saved) && (
          <SaveProfessional handymanId={p.id} />
        )}
      </div>
      {p.canRequest || p.canBook ? (
        <p className="flex items-start gap-1.5 text-xs text-muted-foreground">
          <ShieldCheck className="mt-0.5 h-3.5 w-3.5 shrink-0 text-primary" />
          Review the quote, pay securely and keep the project record on
          SaskHandy.
        </p>
      ) : (
        <p className="text-xs text-muted-foreground">
          Direct booking or requests aren't currently available for this
          professional.
        </p>
      )}
    </article>
  );
}
