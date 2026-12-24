import { MARKETPLACE_BOOKING_COPY, marketplaceDashboardAction } from "@shared/marketplaceBookingCopy";
import HomeProfessionalCard from "@/components/HomeProfessionalCard";
import AppointmentSchedule from "@/components/AppointmentSchedule";
import { formatJobBudget } from "@shared/jobBudget";
import { useAuth } from "@/_core/hooks/useAuth";
import { AppLayout } from "@/components/AppLayout";
import { StatusBadge } from "@/components/StatusBadge";
import { Button } from "@/components/ui/button";
import { trpc } from "@/lib/trpc";
import { formatJobTiming } from "@shared/constants";
import {
  ArrowRight,
  Briefcase,
  CheckCircle,
  Clock,
  Hammer,
  Lightbulb,
  Loader2,
  Plus,
  Share2,
  ShieldCheck,
  Star,
} from "lucide-react";
import { useEffect, useMemo } from "react";
import { Link, useLocation } from "wouter";
import { formatDistanceToNow } from "date-fns";
import { toast } from "sonner";

function StatCard({
  label,
  value,
  icon: Icon,
  color,
}: {
  label: string;
  value: string | number;
  icon: React.ElementType;
  color: string;
}) {
  return (
    <div className="flex items-center gap-4 rounded-xl border border-border/60 bg-white p-5">
      <div className={`flex h-11 w-11 items-center justify-center rounded-lg ${color}`}>
        <Icon className="h-5 w-5" />
      </div>
      <div>
        <p className="text-2xl font-bold text-foreground">{value}</p>
        <p className="text-xs text-muted-foreground">{label}</p>
      </div>
    </div>
  );
}

const homeownerNotes = [
  "Small jobs are easier to handle before they turn into bigger repairs.",
  "Clear details and photos help professionals prepare accurate quotes.",
  "Compare quotes, review profiles and choose the professional who suits your job.",
  "A quick post today can move one home task off your list this week.",
  "Local help works best when the job is clear, specific, and easy to understand.",
];

const jobIdeas = [
  "TV mounting",
  "Furniture assembly",
  "Yard cleanup",
  "Small plumbing fixes",
  "Drywall patching",
  "Painting touch-ups",
  "Door or cabinet repairs",
  "General home help",
];

function getDailyNote(name?: string | null) {
  const todayKey = new Date().toISOString().slice(0, 10);
  const seed = `${todayKey}-${name ?? "homeowner"}`;

  let total = 0;
  for (let i = 0; i < seed.length; i += 1) {
    total += seed.charCodeAt(i);
  }

  return homeownerNotes[total % homeownerNotes.length];
}

function postJobHref(idea: string) {
  return `/post-job?idea=${encodeURIComponent(idea)}`;
}

export default function HomeownerDashboard() {
  const { user, isAuthenticated, loading } = useAuth();
  const homeTools = trpc.myHome.overview.useQuery(undefined,{enabled:isAuthenticated&&user?.userType==="homeowner",retry:false});
  const [, navigate] = useLocation();

  const { data: jobs, isLoading } = trpc.jobs.getByHomeowner.useQuery(undefined, {
    enabled: isAuthenticated,
  });

  useEffect(() => {
    if (!loading && !isAuthenticated) {
      navigate("/");
      return;
    }

    if (!loading && isAuthenticated && user?.userType !== "homeowner" && user?.role !== "admin") {
      navigate("/role-select");
    }
  }, [loading, isAuthenticated, user, navigate]);

  const openJobs = jobs?.filter((j) => j.status === "open") ?? [];
  const activeJobs = jobs?.filter((j) => j.status === "in_progress") ?? [];
  const completedJobs = jobs?.filter((j) => j.status === "completed") ?? [];
  const hasJobs = (jobs?.length ?? 0) > 0;
  // Unpaid bookings need a homeowner action; put them first without changing other job order.
  const orderedJobs = [...(jobs ?? [])].sort(
    (a, b) => Number(b.status === "awaiting_payment") - Number(a.status === "awaiting_payment"),
  );

  const dailyNote = useMemo(() => getDailyNote(user?.name), [user?.name]);

  const handleShare = async () => {
    const shareData = {
      title: "SaskHandy",
      text: "Need help with a small home job? Post it on SaskHandy and get quotes from local professionals.",
      url: "https://saskhandy.com",
    };

    try {
      if (typeof navigator !== "undefined" && navigator.share) {
        await navigator.share(shareData);
        return;
      }

      if (typeof navigator !== "undefined" && navigator.clipboard) {
        await navigator.clipboard.writeText(shareData.url);
        toast.success("SaskHandy link copied.");
        return;
      }

      toast.info("Share this link: https://saskhandy.com");
    } catch (error) {
      console.error("Share failed:", error);
    }
  };

  if (loading || isLoading) {
    return (
      <AppLayout>
        <div className="flex items-center justify-center py-20">
          <Loader2 className="h-8 w-8 animate-spin text-primary" />
        </div>
      </AppLayout>
    );
  }

  return (
    <AppLayout>
      <div className="space-y-6 md:space-y-8">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
          <div>
            <h1 className="text-2xl font-serif text-foreground">
              Good{" "}
              {new Date().getHours() < 12
                ? "morning"
                : new Date().getHours() < 17
                  ? "afternoon"
                  : "evening"}
              , {user?.name?.split(" ")[0]}
            </h1>
            <p className="mt-0.5 text-sm text-muted-foreground">
              {hasJobs ? "Here’s what’s happening with your jobs." : "What can we help you get done?"}
            </p>
          </div>

          {hasJobs && (
            <div className="flex flex-col gap-2 sm:flex-row">
              <Button variant="outline" onClick={handleShare}>
                <Share2 className="mr-2 h-4 w-4" />
                Share SaskHandy
              </Button>

              <Button asChild>
                <Link href="/post-job">
                  <Plus className="mr-2 h-4 w-4" />
                  Request help
                </Link>
              </Button>
            </div>
          )}
        </div>

        {homeTools.data?.enabled && (
          <section className="space-y-3 rounded-2xl border border-primary/20 bg-primary/5 p-4 sm:p-5">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div>
                <h2 className="text-lg font-semibold">My Home</h2>
                <p className="text-sm text-muted-foreground">Your handymen, maintenance reminders and project history in one place.</p>
              </div>
              <Button asChild size="sm" variant="outline"><Link href="/my-home">Manage my home <ArrowRight className="ml-1 h-4 w-4"/></Link></Button>
            </div>
            {homeTools.data.professionals.length > 0 && (
              <div className="grid gap-3 md:grid-cols-2">
                {homeTools.data.professionals.slice(0, 2).map(p => <HomeProfessionalCard key={p.id} professional={p}/>)}
              </div>
            )}
            {homeTools.data.maintenance.some(t => !t.completed) && <Link href="/my-home" className="block text-sm font-medium text-primary hover:underline">{homeTools.data.maintenance.filter(t => !t.completed).length} open maintenance task(s) · View reminders</Link>}
          </section>
        )}
        <Button asChild variant="outline" className="max-w-full"><Link href="/book">Book a fixed-price service</Link></Button>
        {!hasJobs ? (
          <>
            <div className="overflow-hidden rounded-3xl border border-primary/20 bg-gradient-to-br from-primary/10 via-white to-emerald-50 shadow-sm">
              <div className="grid gap-8 p-6 sm:p-8 lg:grid-cols-[minmax(0,1.15fr)_minmax(320px,0.85fr)] lg:items-center lg:gap-10 lg:p-10">
                <div>
                  <div className="mb-5 flex h-12 w-12 items-center justify-center rounded-2xl bg-primary text-primary-foreground shadow-sm">
                    <Hammer className="h-6 w-6" />
                  </div>

                  <h2 className="max-w-xl text-2xl font-semibold tracking-tight text-foreground sm:text-3xl lg:text-4xl lg:leading-tight">
                    Get one home task off your list today.
                  </h2>
                  <p className="mt-3 max-w-2xl text-sm leading-relaxed text-muted-foreground sm:text-base">
                    Pick a common job below or describe your own. Posting is free. Review quotes, choose your handyman and continue to secure payment when ready.
                  </p>

                  <div className="mt-6 flex max-w-3xl flex-wrap gap-2">
                    {jobIdeas.map((idea) => (
                      <Link key={idea} href={postJobHref(idea)}>
                        <div className="cursor-pointer rounded-full border border-border/70 bg-white px-3.5 py-2 text-sm font-medium text-foreground shadow-sm transition-all hover:-translate-y-0.5 hover:border-primary/30 hover:text-primary hover:shadow-md active:translate-y-0">
                          {idea}
                        </div>
                      </Link>
                    ))}
                  </div>

                  <Button asChild size="lg" className="mt-7 w-full sm:w-auto">
                    <Link href="/post-job">
                      Post a job
                      <ArrowRight className="ml-2 h-4 w-4" />
                    </Link>
                  </Button>
                </div>

                <div className="hidden lg:block">
                  <div className="rounded-3xl border border-white/80 bg-white/80 p-6 shadow-sm backdrop-blur-sm">
                    <div className="mb-5">
                      <p className="text-xs font-semibold uppercase tracking-[0.18em] text-primary">How it works</p>
                      <h3 className="mt-2 text-xl font-semibold text-foreground">From task to trusted help in three steps.</h3>
                    </div>

                    <div className="space-y-4">
                      {[
                        {
                          icon: Plus,
                          title: "Describe the job",
                          text: "Tell us what you need in plain language.",
                        },
                        {
                          icon: Briefcase,
                          title: "Compare local quotes",
                          text: "Review price, profile, availability and messages.",
                        },
                        {
                          icon: ShieldCheck,
                          title: "Choose and book securely",
                          text: "Choose your handyman, continue to payment and confirm the work before funds are released.",
                        },
                      ].map(({ icon: Icon, title, text }, index) => (
                        <div key={title} className="flex items-start gap-4 rounded-2xl border border-border/50 bg-white/80 p-4">
                          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary">
                            <Icon className="h-4 w-4" />
                          </div>
                          <div className="min-w-0">
                            <p className="text-sm font-semibold text-foreground">{index + 1}. {title}</p>
                            <p className="mt-1 text-xs leading-relaxed text-muted-foreground">{text}</p>
                          </div>
                        </div>
                      ))}
                    </div>

                    <div className="mt-5 flex items-center gap-2 rounded-2xl bg-primary/5 px-4 py-3 text-xs text-primary">
                      <ShieldCheck className="h-4 w-4 shrink-0" />
                      <span className="font-medium">Free to post. You choose who to hire.</span>
                    </div>
                  </div>
                </div>
              </div>
            </div>

            <div className="grid gap-3 md:grid-cols-3 lg:hidden">
              {[
                {
                  icon: Plus,
                  title: "1. Describe the job",
                  text: "Tell us what you need in plain language. SaskHandy can help clean up the post.",
                },
                {
                  icon: Briefcase,
                  title: "2. Compare quotes",
                  text: "Review price, profile, trust signals, availability and messages in one place.",
                },
                {
                  icon: ShieldCheck,
                  title: "3. Choose and book securely",
                  text: "Choose your handyman, continue to payment and confirm the work before funds are released.",
                },
              ].map(({ icon: Icon, title, text }) => (
                <div key={title} className="rounded-2xl border border-border/60 bg-white p-5">
                  <div className="mb-3 flex h-9 w-9 items-center justify-center rounded-xl bg-primary/10 text-primary">
                    <Icon className="h-4 w-4" />
                  </div>
                  <p className="text-sm font-semibold text-foreground">{title}</p>
                  <p className="mt-1 text-xs leading-relaxed text-muted-foreground">{text}</p>
                </div>
              ))}
            </div>
          </>
        ) : (
          <>
            <div className="flex items-start gap-3 rounded-2xl border border-primary/20 bg-primary/5 p-5">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary">
                <Lightbulb className="h-5 w-5" />
              </div>
              <div>
                <p className="text-sm font-semibold text-foreground">Today’s homeowner note</p>
                <p className="mt-1 text-sm leading-relaxed text-muted-foreground">{dailyNote}</p>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
              <StatCard label="Open Jobs" value={openJobs.length} icon={Briefcase} color="bg-emerald-50 text-emerald-600" />
              <StatCard label="In Progress" value={activeJobs.length} icon={Clock} color="bg-blue-50 text-blue-600" />
              <StatCard label="Completed" value={completedJobs.length} icon={Star} color="bg-amber-50 text-amber-600" />
              <StatCard label="Total Jobs" value={jobs?.length ?? 0} icon={Briefcase} color="bg-purple-50 text-purple-600" />
            </div>

            <AppointmentSchedule />
            <div className="space-y-3">
              <div>
                <h2 className="text-base font-semibold text-foreground">Your jobs</h2>
                <p className="mt-0.5 text-xs text-muted-foreground">
                  Review quotes when they come in. Choose a handyman and continue to payment to secure your booking.
                </p>
              </div>

              {orderedJobs.map((job) => (
                <Link key={job.id} href={`/jobs/${job.id}`}>
                  <div className={`cursor-pointer rounded-xl border bg-white p-5 transition-all hover:border-primary/30 hover:shadow-sm active:scale-[0.995] ${job.status === "awaiting_payment" ? "border-amber-300" : "border-border/60"}`}>
                    <div className="flex items-start justify-between gap-4">
                      <div className="min-w-0 flex-1">
                        <div className="mb-1 flex flex-wrap items-center gap-2">
                          <h3 className="truncate font-semibold text-foreground">{job.title}</h3>
                          <StatusBadge status={job.status} />
                        </div>

                        <p className="line-clamp-1 text-sm text-muted-foreground">{job.description}</p>

                        <div className="mt-2 flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                          <span className="rounded-full bg-secondary px-2 py-0.5">{job.category}</span>
                          <span>{job.location}</span>
                          <span>{formatDistanceToNow(new Date(job.createdAt), { addSuffix: true })}</span>
                          {formatJobTiming(job.timingPreference, job.preferredStartDate, job.preferredEndDate) && (
                            <span className="inline-flex items-center gap-1 font-medium text-primary">
                              <Clock className="h-3 w-3" />
                              {formatJobTiming(job.timingPreference, job.preferredStartDate, job.preferredEndDate)}
                            </span>
                          )}
                        </div>
                      </div>

                      <div className="shrink-0 text-right">
                        <div className="text-sm font-semibold text-foreground">{formatJobBudget(job.budgetMin, job.budgetMax)}</div>
                        <div className="mt-0.5 text-xs text-muted-foreground">budget</div>

                        {job.status === "open" && (
                          <div className="mt-2 inline-flex items-center gap-1 rounded-full border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-[11px] text-emerald-700">
                            <CheckCircle className="h-3 w-3" />
                            Live
                          </div>
                        )}
                      </div>
                    </div>
                    {marketplaceDashboardAction(job.status) && (
                      <div className={`mt-4 flex flex-col gap-2 rounded-lg px-3 py-2.5 sm:flex-row sm:items-center sm:justify-between ${job.status === "awaiting_payment" ? "bg-amber-50 text-amber-950" : "bg-primary/5 text-primary"}`}>
                        {job.status === "awaiting_payment" && (
                          <p className="text-xs">Your booking is not secured yet. {MARKETPLACE_BOOKING_COPY.paymentHold}</p>
                        )}
                        <span className="flex shrink-0 items-center gap-1.5 text-sm font-semibold">
                          {marketplaceDashboardAction(job.status)} <ArrowRight className="h-4 w-4" />
                        </span>
                      </div>
                    )}
                  </div>
                </Link>
              ))}
            </div>
          </>
        )}
      </div>
    </AppLayout>
  );
}
