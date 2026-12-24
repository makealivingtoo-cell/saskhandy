import HomeProfessionalCard from "@/components/HomeProfessionalCard";
import { MARKETPLACE_BOOKING_COPY } from "@shared/marketplaceBookingCopy";
import { trackGrowth, trackObservedMilestone } from "@/lib/growthAnalytics";
import { parseJobRouteId } from "@shared/jobRouteId";
import JobServiceTools from "@/components/JobServiceTools";
import RefundSettlement from "@/components/RefundSettlement";
import BookingHold from "@/components/BookingHold";
import JobAppointment from "@/components/JobAppointment";
import { formatJobBudget } from "@shared/jobBudget";
import { useAuth } from "@/_core/hooks/useAuth";
import { StripePaymentModal } from "@/components/StripePaymentModal";
import { JobChat } from "@/components/JobChat";
import { AppLayout } from "@/components/AppLayout";
import MapView from "@/components/Map";
import { StarRatingDisplay, StarRatingInput } from "@/components/StarRating";
import { StatusBadge } from "@/components/StatusBadge";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { trpc } from "@/lib/trpc";
import { formatDistanceToNow } from "date-fns";
import { formatJobTiming } from "@shared/constants";
import {
  AlertTriangle,
  ArrowLeft,
  CheckCircle,
  Clock,
  ExternalLink,
  Flag,
  Image as ImageIcon,
  Loader2,
  MapPin,
  MessageSquare,
  Pencil,
  Shield,
  Star,
  Trash2,
  User,
  X,
  XCircle,
} from "lucide-react";
import { Link, useLocation, useParams } from "wouter";
import { toast } from "sonner";
import { useEffect, useMemo, useState } from "react";

const cancellationReasons = [
  {
    value: "dont_trust_profile",
    label: "I don’t trust the handyman/profile",
  },
  {
    value: "bids_too_expensive",
    label: "Quotes were too expensive",
  },
  {
    value: "no_longer_needed",
    label: "I no longer need the job done",
  },
  {
    value: "hired_outside_saskhandy",
    label: "I hired someone outside SaskHandy",
  },
  {
    value: "not_enough_bidder_info",
    label: "I didn’t get enough information from bidders",
  },
  {
    value: "timing_didnt_work",
    label: "Timing or availability didn’t work",
  },
  {
    value: "other",
    label: "Other",
  },
] as const;

type CancellationReason = (typeof cancellationReasons)[number]["value"];

function getBidInsuranceVerified(bid: any) {
  return bid?.handymanInsuranceVerified === true;
}

function getBidCompletedJobs(bid: any) {
  if (typeof bid?.handymanTotalJobs === "number") return bid.handymanTotalJobs;
  if (typeof bid?.handymanCompletedJobs === "number")
    return bid.handymanCompletedJobs;
  return 0;
}

function getBidReviewCount(bid: any) {
  if (typeof bid?.handymanReviewCount === "number")
    return bid.handymanReviewCount;
  if (typeof bid?.handymanTotalReviews === "number")
    return bid.handymanTotalReviews;
  return 0;
}

function getBidBio(bid: any) {
  return bid?.handymanBio ?? bid?.handymanProfileBio ?? bid?.bio ?? null;
}

function getBidSkills(bid: any): string[] {
  const rawSkills =
    bid?.handymanSkills ?? bid?.skills ?? bid?.handymanServices ?? [];

  if (Array.isArray(rawSkills)) {
    return rawSkills.filter(Boolean).map(String);
  }

  if (typeof rawSkills === "string") {
    try {
      const parsed = JSON.parse(rawSkills);
      if (Array.isArray(parsed)) return parsed.filter(Boolean).map(String);
    } catch {
      return rawSkills
        .split(",")
        .map((skill) => skill.trim())
        .filter(Boolean);
    }
  }

  return [];
}

function getBidIdentityChecked(bid: any) {
  return (
    bid?.handymanIdentityChecked === true || bid?.handymanIdNameMatched === true
  );
}

function getBidCriminalRecordCheckReviewed(bid: any) {
  return bid?.handymanCriminalRecordCheckReviewed === true;
}

function getBidTradeLicenseVerified(bid: any) {
  return bid?.handymanTradeLicenseVerified === true;
}

function getBidGoldShieldVerified(bid: any) {
  return (
    bid?.handymanGoldShieldVerified === true ||
    (getBidIdentityChecked(bid) && getBidCriminalRecordCheckReviewed(bid))
  );
}

function getBidServiceArea(bid: any) {
  return bid?.handymanServiceArea ?? bid?.serviceArea ?? null;
}

function getBidExternalReviewLinks(bid: any) {
  return [
    {
      label: "Google reviews",
      url: bid?.handymanExternalGoogleReviewsUrl,
    },
    {
      label: "Facebook reviews",
      url: bid?.handymanExternalFacebookReviewsUrl,
    },
    {
      label: "Website / portfolio",
      url: bid?.handymanExternalWebsiteUrl,
    },
  ].filter((item) => Boolean(item.url));
}

function HandymanTrustSummary({
  bid,
  compact = false,
}: {
  bid: any;
  compact?: boolean;
}) {
  const completedJobs = getBidCompletedJobs(bid);
  const reviewCount = getBidReviewCount(bid);
  const bio = getBidBio(bid);
  const skills = getBidSkills(bid).slice(0, compact ? 3 : 5);
  const hasRating = !!bid?.handymanRating;
  const serviceArea = getBidServiceArea(bid);
  const externalReviewLinks = getBidExternalReviewLinks(bid);
  const isNew = completedJobs === 0;
  const hasNoReviews = reviewCount === 0 && !hasRating;
  const goldShield = getBidGoldShieldVerified(bid);

  return (
    <div className={compact ? "mt-2 space-y-2" : "mt-3 space-y-3"}>
      <div className="flex flex-wrap gap-1.5">
        {goldShield ? (
          <span className="inline-flex items-center gap-1 rounded-full border border-amber-200 bg-amber-50 px-2 py-0.5 text-[11px] font-semibold text-amber-800">
            <Shield className="h-3 w-3" />
            Gold Shield
          </span>
        ) : (
          <>
            {getBidIdentityChecked(bid) && (
              <span className="inline-flex items-center gap-1 rounded-full border border-blue-200 bg-blue-50 px-2 py-0.5 text-[11px] font-medium text-blue-700">
                <Shield className="h-3 w-3" />
                ID name matched
              </span>
            )}
            {getBidCriminalRecordCheckReviewed(bid) && (
              <span className="inline-flex items-center gap-1 rounded-full border border-purple-200 bg-purple-50 px-2 py-0.5 text-[11px] font-medium text-purple-700">
                <Shield className="h-3 w-3" />
                Criminal check reviewed
              </span>
            )}
          </>
        )}

        {getBidTradeLicenseVerified(bid) && (
          <span className="inline-flex items-center gap-1 rounded-full border border-sky-200 bg-sky-50 px-2 py-0.5 text-[11px] font-medium text-sky-700">
            <Shield className="h-3 w-3" />
            {bid?.handymanTradeLicenseType
              ? `${bid.handymanTradeLicenseType} verified`
              : "Licence verified"}
          </span>
        )}

        {getBidInsuranceVerified(bid) && (
          <span className="inline-flex items-center gap-1 rounded-full border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-[11px] font-medium text-emerald-700">
            <Shield className="h-3 w-3" />
            Insurance reviewed
          </span>
        )}

        {isNew && (
          <span className="rounded-full border border-slate-200 bg-slate-50 px-2 py-0.5 text-[11px] font-medium text-slate-700">
            New to SaskHandy
          </span>
        )}
      </div>

      {serviceArea && (
        <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
          <MapPin className="w-3.5 h-3.5 shrink-0" />
          <span>{serviceArea}</span>
        </div>
      )}

      {bio && (
        <p
          className={`text-muted-foreground leading-relaxed ${compact ? "text-xs line-clamp-2" : "text-sm"}`}
        >
          {bio}
        </p>
      )}

      {skills.length > 0 && (
        <div className="flex flex-wrap gap-1.5">
          {skills.map((skill) => (
            <span
              key={skill}
              className="rounded-full bg-muted px-2 py-0.5 text-[11px] font-medium text-muted-foreground"
            >
              {skill}
            </span>
          ))}
        </div>
      )}

      {externalReviewLinks.length > 0 && (
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <span className="text-muted-foreground">Past work:</span>
          {externalReviewLinks.map((link) => (
            <a
              key={link.label}
              href={link.url}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1 text-primary hover:underline"
            >
              {link.label}
              <ExternalLink className="w-3 h-3" />
            </a>
          ))}
        </div>
      )}

      {hasNoReviews && !compact && (
        <p className="text-xs leading-relaxed text-muted-foreground">
          No SaskHandy reviews yet. This may simply mean they are new here; use chat and any linked past work to decide whether they are a fit.
        </p>
      )}
    </div>
  );
}

function HandymanAvatar({
  imageUrl,
  name,
  size = "sm",
}: {
  imageUrl?: string | null;
  name?: string | null;
  size?: "sm" | "md";
}) {
  const sizeClass = size === "md" ? "w-11 h-11" : "w-8 h-8";
  const iconSizeClass = size === "md" ? "w-5 h-5" : "w-4 h-4";
  const initialSizeClass = size === "md" ? "text-base" : "text-sm";

  return (
    <div
      className={`${sizeClass} bg-primary/10 rounded-full flex items-center justify-center overflow-hidden border border-border/60 shrink-0`}
    >
      {imageUrl ? (
        <img
          src={imageUrl}
          alt={`${name ?? "Handyman"} profile`}
          className="w-full h-full object-cover"
        />
      ) : name ? (
        <span className={`font-semibold text-primary ${initialSizeClass}`}>
          {name.charAt(0).toUpperCase()}
        </span>
      ) : (
        <User className={`${iconSizeClass} text-primary`} />
      )}
    </div>
  );
}

function BidChatDrawer({
  bid,
  jobId,
  isOpen,
  onClose,
  onAccept,
  onReject,
  onReport,
  acceptPending,
  rejectPending,
}: {
  bid: any | null;
  jobId: number;
  isOpen: boolean;
  onClose: () => void;
  onAccept: (bid: any) => void;
  onReject: (bidId: number) => void;
  onReport: (bid: any) => void;
  acceptPending: boolean;
  rejectPending: boolean;
}) {
  if (!isOpen || !bid) return null;

  return (
    <div className="fixed inset-0 z-[70]">
      <button
        type="button"
        aria-label="Close chat overlay"
        className="absolute inset-0 bg-black/35"
        onClick={onClose}
      />

      <div className="absolute right-0 top-0 h-[100dvh] w-full sm:w-[460px] bg-white shadow-2xl flex flex-col overflow-hidden pb-[env(safe-area-inset-bottom)] sm:pb-0">
        <div className="flex-1 overflow-y-auto">
          <div className="border-b border-border/60 px-4 py-3">
            <div className="flex items-start justify-between gap-4">
              <div className="flex items-start gap-3 min-w-0">
                <HandymanAvatar
                  imageUrl={(bid as any).handymanProfileImageUrl}
                  name={bid.handymanName}
                  size="md"
                />

                <div className="min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <p className="font-semibold text-foreground truncate">
                      {bid.handymanName ?? "Handyman"}
                    </p>

                    {getBidGoldShieldVerified(bid) && (
                      <span className="text-[11px] bg-amber-50 text-amber-700 border border-amber-200 px-2 py-0.5 rounded-full font-medium flex items-center gap-1">
                        <Shield className="w-3 h-3" />
                        Gold Shield
                      </span>
                    )}
                  </div>

                  <div className="flex items-center gap-2 flex-wrap mt-0.5">
                    {bid.handymanRating ? (
                      <StarRatingDisplay
                        rating={parseFloat(bid.handymanRating)}
                        size="sm"
                        showValue
                      />
                    ) : (
                      <span className="text-xs text-muted-foreground">
                        No rating yet
                      </span>
                    )}

                    <span className="text-xs text-muted-foreground">
                      {getBidReviewCount(bid)} {getBidReviewCount(bid) === 1 ? "review" : "reviews"}
                    </span>
                    <span className="text-xs text-muted-foreground">
                      {getBidCompletedJobs(bid)} jobs completed
                    </span>
                  </div>

                  <HandymanTrustSummary bid={bid} compact />
                </div>
              </div>

              <button
                type="button"
                onClick={onClose}
                className="w-9 h-9 rounded-full border border-border/60 flex items-center justify-center hover:bg-muted shrink-0"
                aria-label="Close chat"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>

          <div className="px-4 py-3 border-b border-border/60 bg-muted/20">
            <div className="flex items-start justify-between gap-4">
              <div className="min-w-0">
                <p className="text-xs text-muted-foreground">Quote amount</p>
                <p className="text-2xl font-bold text-foreground">
                  ${bid.bidAmount}
                </p>
              </div>

              <Link href={`/profile/${bid.handymanId}`}>
                <span className="text-sm text-primary hover:underline cursor-pointer shrink-0">
                  Full profile & reviews
                </span>
              </Link>
            </div>

            {bid.message && (
              <p className="text-sm text-muted-foreground mt-3 leading-relaxed">
                {bid.message}
              </p>
            )}

            {bid.availability && (
              <div className="flex items-center gap-1.5 mt-2">
                <Clock className="w-3.5 h-3.5 text-muted-foreground" />
                <span className="text-xs text-muted-foreground">
                  Availability: {bid.availability}
                </span>
              </div>
            )}

            <div className="mt-3 rounded-xl border border-border/60 bg-white p-3">
              <p className="text-xs font-semibold text-foreground">Before you choose</p>
              <div className="mt-2 grid gap-1.5 text-xs text-muted-foreground">
                <p>• Review their profile, trust signals and past work.</p>
                <p>• Ask anything you need in the chat below.</p>
                <p>• Confirm payment through SaskHandy to secure your booking.</p>
              </div>
            </div>

            <div className="flex flex-col gap-1.5 mt-3">
              <Button className="h-auto min-h-10 whitespace-normal text-center" onClick={() => onAccept(bid)} disabled={acceptPending}>
                {acceptPending ? (
                  <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                ) : (
                  <Shield className="w-4 h-4 mr-2" />
                )}
                {MARKETPLACE_BOOKING_COPY.chooseCta}
              </Button>

              <p className="text-center text-[11px] text-muted-foreground">
                {MARKETPLACE_BOOKING_COPY.selectionNotice}
              </p>

              <Button
                variant="outline"
                className="border-destructive/30 text-destructive hover:bg-destructive/5"
                onClick={() => onReject(bid.id)}
                disabled={rejectPending}
              >
                {rejectPending ? (
                  <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                ) : (
                  <XCircle className="w-4 h-4 mr-2" />
                )}
                Reject Bid
              </Button>

              <Button
                type="button"
                variant="ghost"
                className="text-muted-foreground hover:text-destructive"
                onClick={() => onReport(bid)}
              >
                <Flag className="w-4 h-4 mr-2" />
                Report a concern
              </Button>
            </div>

          </div>
        </div>

        <div className="h-[320px] min-h-[300px] max-h-[340px] p-2.5 bg-muted/30 border-t border-border/60 shrink-0">
          <JobChat
            jobId={jobId}
            bidId={bid.id}
            otherPartyLabel={bid.handymanName ?? "this handyman"}
            title="Quote conversation"
            description={`Message ${bid.handymanName ?? "this handyman"} before choosing. Ask about experience, availability, and what they need for the job.`}
            compact
            className="h-full min-h-0 mt-0"
          />
        </div>
      </div>
    </div>
  );
}

export default function JobDetails() {
  const { id } = useParams();
  const jobId = parseJobRouteId(id);
  const { user } = useAuth();
  const [, navigate] = useLocation();
  const utils = trpc.useUtils();

  const [disputeReason, setDisputeReason] = useState("");
  const [showDisputeForm, setShowDisputeForm] = useState(false);
  const [reviewRating, setReviewRating] = useState(0);
  const [reviewComment, setReviewComment] = useState("");
  const [showReviewForm, setShowReviewForm] = useState(false);
  const [showPaymentModal, setShowPaymentModal] = useState(false);
  const [showCompleteConfirm, setShowCompleteConfirm] = useState(false);
  const [selectedBidId, setSelectedBidId] = useState<number | null>(null);
  const [paymentBid, setPaymentBid] = useState<any | null>(null);
  const [showCancelReasonForm, setShowCancelReasonForm] = useState(false);
  const [cancelReason, setCancelReason] = useState<CancellationReason | "">("");
  const [cancelDetails, setCancelDetails] = useState("");
  const [reportingBidId, setReportingBidId] = useState<number | null>(null);

  const { data: job, isLoading: jobLoading } = trpc.jobs.getById.useQuery(
    { jobId },
    { enabled: !!jobId },
  );

  const homeTools = trpc.myHome.overview.useQuery(undefined, {
    enabled: !!job && job.status === "completed" && job.homeownerId === user?.id && user?.userType === "homeowner",
    retry: false,
  });
  const repeatProfessional = homeTools.data?.professionals.find(p => p.id === job?.selectedHandymanId);

  const matching = trpc.jobs.matchingStatus.useQuery({jobId},{enabled:!!jobId&&job?.homeownerId===user?.id&&job?.status==="open",refetchInterval:60000,retry:false});

  const { data: bids, isLoading: bidsLoading } = trpc.bids.getForJob.useQuery(
    { jobId },
    { enabled: !!jobId },
  );

  const { data: payment } = trpc.payments.getByJob.useQuery(
    { jobId },
    { enabled: !!jobId && !!job?.selectedBidId },
  );

  const analyticsEligible = user?.userType === "homeowner" && user.role !== "admin" && job?.homeownerId === user.id;
  useEffect(() => {
    if (!analyticsEligible || !jobId || !job) return;
    if (bids && bids.length > 0) trackObservedMilestone("quote_received_view", jobId);
    if (payment && (job.status === "in_progress" || job.status === "completed")) trackObservedMilestone("payment_confirmed_view", jobId);
  }, [analyticsEligible, jobId, job, bids, payment]);

  const { data: workReview } = trpc.workReviews.getForJob.useQuery(
    { jobId },
    {
      enabled:
        !!jobId &&
        !!job &&
        job.status === "in_progress" &&
        !!job.selectedHandymanId &&
        (job.homeownerId === user?.id || user?.role === "admin"),
    },
  );

  const { data: dispute } = trpc.disputes.getByJob.useQuery(
    { jobId },
    { enabled: !!jobId && job?.status === "disputed" },
  );

  const { data: myReview } = trpc.reviews.getMyReview.useQuery(
    { jobId },
    { enabled: !!jobId && job?.status === "completed" },
  );

  const acceptBid = trpc.bids.accept.useMutation({
    onSuccess: async () => {
      if (analyticsEligible) trackGrowth("quote_accepted", "homeowner");
      setShowPaymentModal(true);
      setSelectedBidId(null);
      await utils.jobs.getById.invalidate({ jobId });
      await utils.bids.getForJob.invalidate({ jobId });
      await utils.payments.getByJob.invalidate({ jobId });
    },
    onError: (err) => toast.error(err.message),
  });

  const rejectBid = trpc.bids.reject.useMutation({
    onSuccess: async () => {
      toast.success("Quote declined.");
      setSelectedBidId(null);
      await utils.bids.getForJob.invalidate({ jobId });
    },
    onError: (err) => toast.error(err.message),
  });

  const markComplete = trpc.jobs.updateStatus.useMutation({
    onSuccess: async () => {
      if (analyticsEligible) trackGrowth("job_completed", "homeowner");
      toast.success("Job marked complete. Check the payment status for details.");
      setShowCompleteConfirm(false);
      await utils.jobs.getById.invalidate({ jobId });
      await utils.jobs.getByHomeowner.invalidate();
      await utils.myHome.overview.invalidate();
      await utils.payments.getByJob.invalidate({ jobId });
    },
    onError: (err) => toast.error(err.message),
  });

  const requestChanges = trpc.workReviews.requestChanges.useMutation({
    onSuccess: async () => {
      toast.success(
        "Changes requested. Add the details in chat so your handyman knows what to adjust.",
      );
      setShowCompleteConfirm(false);
      await utils.workReviews.getForJob.invalidate({ jobId });
      await utils.messages.getForJob.invalidate();
    },
    onError: (err) => toast.error(err.message),
  });

  const createDispute = trpc.disputes.create.useMutation({
    onSuccess: async () => {
      toast.success("Your problem has been reported.");
      setShowDisputeForm(false);
      await utils.jobs.getById.invalidate({ jobId });
      await utils.disputes.getByJob.invalidate({ jobId });
    },
    onError: (err) => toast.error(err.message),
  });

  const createReview = trpc.reviews.create.useMutation({
    onSuccess: async () => {
      toast.success("Review submitted.");
      setShowReviewForm(false);
      await utils.reviews.getMyReview.invalidate({ jobId });
    },
    onError: (err) => toast.error(err.message),
  });

  const deleteJob = trpc.jobs.remove.useMutation({
    onSuccess: async () => {
      toast.success("Job deleted.");
      await utils.jobs.getByHomeowner.invalidate();
      navigate("/dashboard");
    },
    onError: (err) => toast.error(err.message),
  });

  const cancelJob = trpc.jobs.cancel.useMutation({
    onSuccess: async () => {
      toast.success(
        "Job cancelled. Thanks for sharing why — this helps improve SaskHandy.",
      );
      setShowCancelReasonForm(false);
      setCancelReason("");
      setCancelDetails("");
      await utils.jobs.getById.invalidate({ jobId });
      await utils.jobs.getByHomeowner.invalidate();
    },
    onError: (err) => toast.error(err.message),
  });

  const createReport = trpc.reports.create.useMutation({
    onSuccess: async () => {
      toast.success("Report submitted. SaskHandy will review this concern.");
      setReportingBidId(null);
    },
    onError: (err) => toast.error(err.message),
  });

  const jobPhotos = useMemo(() => {
    if (!job?.photos) return [];
    return Array.isArray(job.photos) ? job.photos : [];
  }, [job?.photos]);

  if (jobLoading) {
    return (
      <AppLayout>
        <div className="flex items-center justify-center py-20">
          <Loader2 className="w-8 h-8 animate-spin text-primary" />
        </div>
      </AppLayout>
    );
  }

  if (!job) {
    return (
      <AppLayout>
        <div className="text-center py-20">
          <p className="text-muted-foreground">Job not found.</p>
        </div>
      </AppLayout>
    );
  }

  const isOwner = job.homeownerId === user?.id;
  const pendingBids = bids?.filter((b) => b.status === "pending") ?? [];
  const acceptedBid = bids?.find((b) => b.status === "accepted");
  const selectedBid =
    pendingBids.find((bid) => bid.id === selectedBidId) ?? null;
  const modalBid = paymentBid ?? acceptedBid;

  const canEdit =
    isOwner &&
    job.status === "open" &&
    !job.selectedBidId &&
    !job.selectedHandymanId;
  const canDelete = canEdit && pendingBids.length === 0 && !payment;
  const canCancel = canEdit && pendingBids.length > 0;
  const isAwaitingPayment = job.status === "awaiting_payment";
  const isInProgress = job.status === "in_progress";
  const isCompleted = job.status === "completed";
  const isWorkReady = workReview?.status === "ready";
  const changesRequested = workReview?.status === "changes_requested";
  const canRetryPayment = isOwner && isAwaitingPayment && !!acceptedBid;

  const workflowSteps = [
    { label: "Handyman selected", done: !!job.selectedHandymanId },
    { label: "Payment secured", done: isInProgress || isCompleted },
    { label: "Ready for review", done: isWorkReady || isCompleted },
    { label: "Complete", done: isCompleted },
  ];

  const handleAcceptBid = (bid: any) => {
    setPaymentBid(bid);
    acceptBid.mutate({ bidId: bid.id });
  };

  const handleCancelJob = () => {
    if (!cancelReason) {
      toast.error("Please choose a cancellation reason.");
      return;
    }

    cancelJob.mutate({
      jobId,
      reason: cancelReason,
      details: cancelDetails.trim() || undefined,
    });
  };

  const handleReportBid = (bid: any) => {
    setReportingBidId(bid.id);

    createReport.mutate({
      jobId,
      bidId: bid.id,
      reportedUserId: bid.handymanId,
      reason: "unsafe",
      details:
        "Homeowner reported a concern from the bid drawer. Follow up with the homeowner for details.",
    });
  };

  return (
    <AppLayout>
      <div className="max-w-3xl mx-auto">
        <Link href="/dashboard">
          <div className="flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground transition-colors mb-6 cursor-pointer w-fit">
            <ArrowLeft className="w-4 h-4" />
            Back to Dashboard
          </div>
        </Link>

        <div className="bg-white rounded-2xl border border-border/60 shadow-sm p-6 mb-6">
          <div className="flex items-start justify-between gap-4 mb-4">
            <div>
              <div className="flex items-center gap-2 mb-2">
                <h1 className="text-xl font-serif text-foreground">
                  {job.title}
                </h1>
                <StatusBadge status={job.status} />
              </div>
              <p className="text-muted-foreground text-sm leading-relaxed">
                {job.description}
              </p>
            </div>
          </div>

          {formatJobTiming(job.timingPreference, job.preferredStartDate, job.preferredEndDate) && (
            <div className="mb-5 flex items-start gap-2 rounded-lg border border-primary/15 bg-primary/5 px-3 py-2.5">
              <Clock className="mt-0.5 h-4 w-4 shrink-0 text-primary" />
              <div>
                <p className="text-xs font-medium text-muted-foreground">Your requested timing</p>
                <p className="text-sm font-semibold text-foreground">
                  {formatJobTiming(job.timingPreference, job.preferredStartDate, job.preferredEndDate)}
                </p>
              </div>
            </div>
          )}

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 pt-4 border-t border-border/40">
            <div>
              <p className="text-xs text-muted-foreground mb-0.5">Category</p>
              <p className="text-sm font-medium">{job.category}</p>
            </div>

            <div>
              <p className="text-xs text-muted-foreground mb-0.5">Location</p>
              <div className="flex items-center gap-1">
                <MapPin className="w-3 h-3 text-muted-foreground" />
                <p className="text-sm font-medium truncate">{job.location}</p>
              </div>
            </div>

            <div>
              <p className="text-xs text-muted-foreground mb-0.5">Budget</p>
              <p className="text-sm font-medium">
                {formatJobBudget(job.budgetMin, job.budgetMax)}
              </p>
            </div>

            <div>
              <p className="text-xs text-muted-foreground mb-0.5">Posted</p>
              <p className="text-sm font-medium">
                {formatDistanceToNow(new Date(job.createdAt), {
                  addSuffix: true,
                })}
              </p>
            </div>
          </div>
        </div>

        {isOwner && isAwaitingPayment && <BookingHold jobId={jobId}/>}
        {isOwner && isAwaitingPayment && acceptedBid && (
          <div className="bg-amber-50 border border-amber-200 rounded-2xl p-5 mb-6 shadow-sm">
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
              <div className="min-w-0">
                <div className="flex items-center gap-2 mb-1">
                  <Clock className="w-4 h-4 text-amber-700" />
                  <h3 className="font-semibold text-amber-950">
                    {MARKETPLACE_BOOKING_COPY.pendingTitle}
                  </h3>
                </div>
                <p className="text-sm text-amber-800 leading-relaxed">
                  You accepted the quote from {acceptedBid.handymanName ?? "this handyman"} for $
                  {acceptedBid.bidAmount}. {MARKETPLACE_BOOKING_COPY.pendingBody}
                </p>
              </div>

              <Button
                size="lg"
                className="sm:shrink-0"
                onClick={() => {
                  setPaymentBid(acceptedBid);
                  setShowPaymentModal(true);
                }}
              >
                {MARKETPLACE_BOOKING_COPY.continueCta}
              </Button>
            </div>
            <div className="mt-3 flex items-start gap-2 text-xs text-amber-800">
              <Shield className="w-3.5 h-3.5 mt-0.5 shrink-0" />
              <p>
                {MARKETPLACE_BOOKING_COPY.paymentHold}
              </p>
            </div>
          </div>
        )}

        {isOwner && user && job.status==="in_progress" && <JobAppointment jobId={jobId} userId={user.id}/>}
        {isOwner&&user&&["in_progress","disputed","completed","cancelled"].includes(job.status)&&<RefundSettlement jobId={jobId} userId={user.id}/>}
        {isOwner&&user&&["in_progress","disputed","completed","cancelled"].includes(job.status)&&<JobServiceTools jobId={jobId} professional={false} active={job.status==="in_progress"}/>}
        {acceptedBid && job.status !== "cancelled" && (
          <div className="bg-white rounded-2xl border border-border/60 shadow-sm p-5 mb-6">
            <div className="flex items-center justify-between gap-3 mb-4">
              <div>
                <p className="text-sm font-semibold text-foreground">
                  Job progress
                </p>
                <p className="text-xs text-muted-foreground mt-0.5">
                  {isAwaitingPayment
                    ? "Your quote is accepted, but the booking is not secured yet. Complete payment before work starts."
                    : isInProgress
                      ? "Payment is secured. Confirm the visit time and share necessary access details privately with your chosen handyman."
                      : isCompleted
                        ? "This job is complete."
                        : "Keep everything for this job in one place."}
                </p>
              </div>
              <StatusBadge status={job.status} />
            </div>

            <div className="grid grid-cols-4 gap-2">
              {workflowSteps.map((step, index) => {
                const active =
                  (!step.done && isAwaitingPayment && index === 1) ||
                  (!step.done && isInProgress && index === 2);

                return (
                  <div key={step.label} className="min-w-0">
                    <div
                      className={`h-1.5 rounded-full ${
                        step.done
                          ? "bg-emerald-500"
                          : active
                            ? "bg-primary"
                            : "bg-muted"
                      }`}
                    />
                    <p
                      className={`mt-2 text-[10px] sm:text-[11px] leading-tight ${
                        step.done || active
                          ? "font-medium text-foreground"
                          : "text-muted-foreground"
                      }`}
                    >
                      {step.label}
                    </p>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {isInProgress && acceptedBid && (
          <div className="bg-emerald-50 border border-emerald-200 rounded-2xl p-5 mb-6">
            <div className="flex items-start gap-3">
              <CheckCircle className="w-5 h-5 text-emerald-700 mt-0.5 shrink-0" />
              <div className="min-w-0">
                <p className="font-semibold text-emerald-950">
                  You’re booked with{" "}
                  {acceptedBid.handymanName ?? "your handyman"}
                </p>
                <p className="text-sm text-emerald-800 mt-1 leading-relaxed">
                  Payment is secured. Use the job chat below to confirm timing,
                  access, materials, and any final details.
                </p>
              </div>
            </div>
          </div>
        )}

        {jobPhotos.length > 0 && (
          <div className="bg-white rounded-2xl border border-border/60 shadow-sm p-5 mb-6">
            <div className="flex items-center gap-2 mb-4">
              <ImageIcon className="w-4 h-4 text-primary" />
              <h2 className="text-sm font-semibold text-foreground">
                Job Photos
              </h2>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
              {jobPhotos.map((photoUrl, index) => (
                <a
                  key={`${photoUrl}-${index}`}
                  href={photoUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="block rounded-xl overflow-hidden border border-border/60 bg-muted hover:opacity-95 transition"
                >
                  <img
                    src={photoUrl}
                    alt={`Job photo ${index + 1}`}
                    className="w-full h-32 sm:h-40 object-cover"
                  />
                </a>
              ))}
            </div>
          </div>
        )}

        <details className="bg-white rounded-xl border border-border/60 mb-6 overflow-hidden group">
          <summary className="cursor-pointer list-none px-4 py-3.5 flex items-center justify-between gap-3">
            <div className="flex items-center gap-2 min-w-0">
              <MapPin className="w-4 h-4 text-primary shrink-0" />
              <div className="min-w-0">
                <p className="text-sm font-medium text-foreground">
                  Job location
                </p>
                <p className="text-xs text-muted-foreground truncate">
                  {job.location}
                </p>
              </div>
            </div>
            <span className="text-xs font-medium text-primary">View map</span>
          </summary>
          <div className="px-4 pb-4">
            <MapView
              locationQuery={job.location}
              title="Job Location"
              heightClassName="h-[240px]"
            />
          </div>
        </details>

        {(canEdit || canDelete || canCancel) && (
          <div className="bg-white rounded-xl border border-border/60 p-5 mb-6">
            <div className="flex flex-col sm:flex-row gap-3">
              {canEdit && (
                <Button asChild variant="outline" className="flex-1">
                  <Link href={`/jobs/${jobId}/edit`}>
                    <Pencil className="w-4 h-4 mr-2" />
                    Edit Job
                  </Link>
                </Button>
              )}

              {canDelete && (
                <Button
                  variant="destructive"
                  className="flex-1"
                  onClick={() => deleteJob.mutate({ jobId })}
                  disabled={deleteJob.isPending}
                >
                  {deleteJob.isPending ? (
                    <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                  ) : (
                    <Trash2 className="w-4 h-4 mr-2" />
                  )}
                  Delete Job
                </Button>
              )}

              {canCancel && (
                <Button
                  variant="outline"
                  className="flex-1 border-destructive/30 text-destructive hover:bg-destructive/5"
                  onClick={() => setShowCancelReasonForm(true)}
                  disabled={cancelJob.isPending}
                >
                  {cancelJob.isPending ? (
                    <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                  ) : (
                    <XCircle className="w-4 h-4 mr-2" />
                  )}
                  Cancel Job
                </Button>
              )}
            </div>
          </div>
        )}

        {showCancelReasonForm && (
          <div className="bg-amber-50 border border-amber-200 rounded-xl p-5 mb-6">
            <div className="flex items-start gap-2 mb-4">
              <AlertTriangle className="w-4 h-4 text-amber-700 mt-0.5 shrink-0" />
              <div>
                <h3 className="font-semibold text-amber-900">
                  Why are you cancelling this job?
                </h3>
                <p className="text-xs text-amber-800 mt-1 leading-relaxed">
                  This helps SaskHandy understand why homeowners don’t move
                  forward after receiving bids, so we can improve trust and the
                  hiring process.
                </p>
              </div>
            </div>

            <div className="space-y-2">
              {cancellationReasons.map((reason) => (
                <button
                  key={reason.value}
                  type="button"
                  onClick={() => setCancelReason(reason.value)}
                  className={`w-full rounded-xl border px-4 py-3 text-left text-sm transition ${
                    cancelReason === reason.value
                      ? "border-amber-500 bg-white text-amber-950"
                      : "border-amber-200 bg-white/60 text-amber-900 hover:bg-white"
                  }`}
                >
                  {reason.label}
                </button>
              ))}
            </div>

            <div className="mt-4">
              <Textarea
                placeholder="Optional: share any extra context..."
                value={cancelDetails}
                onChange={(e) => setCancelDetails(e.target.value)}
                rows={3}
                className="bg-white"
              />
            </div>

            <div className="mt-4 flex flex-col sm:flex-row gap-2">
              <Button
                variant="destructive"
                onClick={handleCancelJob}
                disabled={!cancelReason || cancelJob.isPending}
                className="flex-1"
              >
                {cancelJob.isPending ? (
                  <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                ) : (
                  <XCircle className="w-4 h-4 mr-2" />
                )}
                Confirm Cancellation
              </Button>

              <Button
                variant="outline"
                onClick={() => {
                  setShowCancelReasonForm(false);
                  setCancelReason("");
                  setCancelDetails("");
                }}
                disabled={cancelJob.isPending}
                className="flex-1"
              >
                Keep Job Open
              </Button>
            </div>
          </div>
        )}

        {payment && (
          <div className="bg-primary/5 border border-primary/20 rounded-xl p-5 mb-6">
            <div className="flex items-start justify-between gap-4">
              <div className="flex items-start gap-3 min-w-0">
                <Shield className="w-5 h-5 text-primary mt-0.5 shrink-0" />
                <div>
                  <h3 className="font-semibold text-foreground text-sm">
                    Payment
                  </h3>
                  <p className="text-xs text-muted-foreground mt-1 leading-relaxed">
                    {isAwaitingPayment
                      ? "Payment still needs to be completed before work starts."
                      : isCompleted
                        ? "Payment has been released after job completion."
                        : "Payment is secured and held by SaskHandy until you confirm completion."}
                  </p>
                </div>
              </div>

              <div className="text-right shrink-0">
                <p className="text-xl font-bold text-foreground">
                  ${payment.amount}
                </p>
                <span
                  className={`inline-flex mt-1 rounded-full border px-2 py-0.5 text-[11px] font-medium ${
                    isAwaitingPayment
                      ? "border-amber-200 bg-amber-50 text-amber-700"
                      : isCompleted
                        ? "border-emerald-200 bg-emerald-50 text-emerald-700"
                        : "border-blue-200 bg-blue-50 text-blue-700"
                  }`}
                >
                  {isAwaitingPayment
                    ? "Payment needed"
                    : isCompleted
                      ? "Released"
                      : "Held"}
                </span>
              </div>
            </div>

            <div className="mt-4 pt-3 border-t border-primary/10 text-xs text-muted-foreground">
              Handyman payout:{" "}
              <strong className="text-foreground">
                ${payment.handymanPayout}
              </strong>{" "}
              · SaskHandy fee:{" "}
              <strong className="text-foreground">
                ${payment.platformFee}
              </strong>
            </div>
          </div>
        )}

        {job.status === "in_progress" && isOwner && (
          <div className="bg-white rounded-2xl border border-border/60 p-5 mb-6 shadow-sm">
            {!showCompleteConfirm ? (
              <>
                {isWorkReady ? (
                  <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-4">
                    <div className="flex items-start gap-3">
                      <div className="w-10 h-10 rounded-xl bg-emerald-100 text-emerald-700 flex items-center justify-center shrink-0">
                        <CheckCircle className="w-5 h-5" />
                      </div>
                      <div className="min-w-0 flex-1">
                        <p className="font-semibold text-emerald-950">
                          Work ready for your review
                        </p>
                        <p className="text-sm text-emerald-800 mt-1 leading-relaxed">
                          Your handyman says the agreed work is finished. Check
                          the work before approving it and releasing payment.
                        </p>
                      </div>
                    </div>

                    <div className="mt-4 flex flex-col sm:flex-row gap-2">
                      <Button
                        className="flex-1"
                        onClick={() => setShowCompleteConfirm(true)}
                      >
                        <CheckCircle className="w-4 h-4 mr-2" />
                        Approve Work
                      </Button>
                      <Button
                        variant="outline"
                        className="flex-1 bg-white"
                        onClick={() => requestChanges.mutate({ jobId })}
                        disabled={requestChanges.isPending}
                      >
                        {requestChanges.isPending ? (
                          <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                        ) : (
                          <XCircle className="w-4 h-4 mr-2" />
                        )}
                        Needs Changes
                      </Button>
                    </div>
                  </div>
                ) : changesRequested ? (
                  <div className="rounded-xl border border-amber-200 bg-amber-50 p-4">
                    <div className="flex items-start gap-3">
                      <Clock className="w-5 h-5 text-amber-700 mt-0.5 shrink-0" />
                      <div>
                        <p className="font-semibold text-amber-950">
                          Changes requested
                        </p>
                        <p className="text-sm text-amber-800 mt-1 leading-relaxed">
                          Add the specific changes in chat. When the handyman is
                          finished adjusting the work, they can submit it for
                          your review again.
                        </p>
                      </div>
                    </div>
                  </div>
                ) : (
                  <div className="rounded-xl border border-border/60 bg-muted/20 p-4">
                    <div className="flex items-start gap-3">
                      <Clock className="w-5 h-5 text-primary mt-0.5 shrink-0" />
                      <div>
                        <p className="font-semibold text-foreground">
                          Work in progress
                        </p>
                        <p className="text-sm text-muted-foreground mt-1 leading-relaxed">
                          Keep coordinating in chat. When the handyman is
                          finished, they’ll submit the work for your review
                          before you release payment.
                        </p>
                      </div>
                    </div>
                  </div>
                )}
              </>
            ) : (
              <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-4">
                <div className="flex items-start gap-3">
                  <Shield className="w-5 h-5 text-emerald-700 mt-0.5 shrink-0" />
                  <div>
                    <p className="font-semibold text-emerald-950">
                      Confirm completion and release payment
                    </p>
                    <p className="text-sm text-emerald-800 mt-1 leading-relaxed">
                      By confirming, you’re saying you checked the agreed work,
                      it is complete, and SaskHandy can release the held payment
                      to {acceptedBid?.handymanName ?? "the handyman"}.
                    </p>
                  </div>
                </div>

                <div className="mt-4 flex flex-col sm:flex-row gap-2">
                  <Button
                    className="flex-1"
                    onClick={() =>
                      markComplete.mutate({ jobId, status: "completed" })
                    }
                    disabled={markComplete.isPending}
                  >
                    {markComplete.isPending ? (
                      <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                    ) : (
                      <CheckCircle className="w-4 h-4 mr-2" />
                    )}
                    Confirm & Release Payment
                  </Button>
                  <Button
                    variant="outline"
                    className="flex-1 bg-white"
                    onClick={() => setShowCompleteConfirm(false)}
                    disabled={markComplete.isPending}
                  >
                    Not Yet
                  </Button>
                </div>
              </div>
            )}

            <div className="mt-4 pt-4 border-t border-border/40 flex items-center justify-between gap-3">
              <p className="text-xs text-muted-foreground">
                Something seriously wrong with the job?
              </p>
              <Button
                variant="ghost"
                size="sm"
                className="text-destructive hover:text-destructive hover:bg-destructive/5"
                onClick={() => setShowDisputeForm(true)}
              >
                <AlertTriangle className="w-3.5 h-3.5 mr-1.5" />
                Open Dispute
              </Button>
            </div>
          </div>
        )}

        {showDisputeForm && (
          <div className="bg-red-50 border border-red-200 rounded-xl p-5 mb-6">
            <h3 className="font-semibold text-red-800 mb-2">Open a Dispute</h3>
            <p className="text-xs text-red-700 mb-3">
              Describe the issue. Our team will review and help resolve it.
            </p>

            <Textarea
              placeholder="Explain what went wrong..."
              value={disputeReason}
              onChange={(e) => setDisputeReason(e.target.value)}
              rows={3}
              className="mb-3 bg-white"
            />

            <div className="flex gap-2">
              <Button
                size="sm"
                variant="destructive"
                onClick={() =>
                  createDispute.mutate({ jobId, reason: disputeReason })
                }
                disabled={disputeReason.length < 10 || createDispute.isPending}
              >
                {createDispute.isPending ? (
                  <Loader2 className="w-3.5 h-3.5 mr-1.5 animate-spin" />
                ) : null}
                Submit Dispute
              </Button>

              <Button
                size="sm"
                variant="outline"
                onClick={() => setShowDisputeForm(false)}
              >
                Cancel
              </Button>
            </div>
          </div>
        )}

        {dispute && (
          <div className="bg-red-50 border border-red-200 rounded-xl p-5 mb-6">
            <div className="flex items-center gap-2 mb-2">
              <AlertTriangle className="w-4 h-4 text-red-600" />
              <h3 className="font-semibold text-red-800">Dispute Open</h3>
              <StatusBadge status={dispute.status} />
            </div>

            <p className="text-sm text-red-700">{dispute.reason}</p>

            {dispute.adminNotes && (
              <div className="mt-3 pt-3 border-t border-red-200">
                <p className="text-xs font-medium text-red-800">
                  Admin Resolution:
                </p>
                <p className="text-sm text-red-700 mt-1">
                  {dispute.adminNotes}
                </p>
              </div>
            )}
          </div>
        )}

        {isCompleted && isOwner && homeTools.data?.enabled && (
          <section className="mb-6 space-y-3 rounded-2xl border border-primary/20 bg-primary/5 p-5">
            <h3 className="font-semibold">Your next home project</h3>
            <p className="text-sm text-muted-foreground">This completed job is in your My Home history. Need more work done? Request help from your handyman again without starting over.</p>
            {repeatProfessional && <HomeProfessionalCard professional={repeatProfessional} showSave />}
            <Button asChild variant="outline" size="sm"><Link href="/my-home">View My Home</Link></Button>
          </section>
        )}

        {job.status === "completed" && isOwner && job.selectedHandymanId && (
          <div className="bg-white rounded-xl border border-border/60 p-5 mb-6">
            <div className="flex items-center gap-2 mb-3">
              <Star className="w-4 h-4 text-amber-500" />
              <h3 className="font-semibold text-foreground">
                Rate the Handyman
              </h3>
            </div>

            {myReview ? (
              <div className="flex items-center gap-3">
                <StarRatingDisplay rating={myReview.rating} showValue />
                <p className="text-sm text-muted-foreground">
                  {myReview.comment}
                </p>
              </div>
            ) : showReviewForm ? (
              <div className="space-y-3">
                <StarRatingInput
                  value={reviewRating}
                  onChange={setReviewRating}
                />
                <Textarea
                  placeholder="Share your experience with this handyman..."
                  value={reviewComment}
                  onChange={(e) => setReviewComment(e.target.value)}
                  rows={3}
                  className="resize-none"
                />

                <div className="flex gap-2">
                  <Button
                    size="sm"
                    onClick={() =>
                      createReview.mutate({
                        jobId,
                        revieweeId: job.selectedHandymanId!,
                        rating: reviewRating,
                        comment: reviewComment,
                      })
                    }
                    disabled={reviewRating === 0 || createReview.isPending}
                  >
                    {createReview.isPending ? (
                      <Loader2 className="w-3.5 h-3.5 mr-1.5 animate-spin" />
                    ) : null}
                    Submit Review
                  </Button>

                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => setShowReviewForm(false)}
                  >
                    Cancel
                  </Button>
                </div>
              </div>
            ) : (
              <Button
                size="sm"
                variant="outline"
                onClick={() => setShowReviewForm(true)}
              >
                <Star className="w-3.5 h-3.5 mr-1.5" />
                Leave a Review
              </Button>
            )}
          </div>
        )}

        {acceptedBid && (
          <div className="bg-white rounded-xl border border-emerald-200 p-5 mb-6">
            <div className="flex items-center gap-2 mb-3">
              <CheckCircle className="w-4 h-4 text-emerald-600" />
              <h3 className="font-semibold text-foreground">
                {isAwaitingPayment
                  ? "Accepted quote — payment required"
                  : "Accepted quote"}
              </h3>
            </div>

            <div className="flex items-center justify-between gap-4">
              <div className="flex items-start gap-3 min-w-0">
                <HandymanAvatar
                  imageUrl={(acceptedBid as any).handymanProfileImageUrl}
                  name={acceptedBid.handymanName}
                  size="md"
                />

                <div className="min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <p className="font-medium text-foreground">
                      {acceptedBid.handymanName}
                    </p>

                    {getBidInsuranceVerified(acceptedBid) && (
                      <span className="text-[11px] bg-emerald-50 text-emerald-700 border border-emerald-200 px-2 py-0.5 rounded-full font-medium flex items-center gap-1">
                        <Shield className="w-3 h-3" />
                        Insurance Reviewed
                      </span>
                    )}
                  </div>

                  <div className="flex items-center gap-2 mt-0.5 flex-wrap">
                    {acceptedBid.handymanRating && (
                      <StarRatingDisplay
                        rating={parseFloat(acceptedBid.handymanRating)}
                        size="sm"
                        showValue
                      />
                    )}

                    {acceptedBid.handymanTotalJobs !== undefined && (
                      <span className="text-xs text-muted-foreground">
                        {acceptedBid.handymanTotalJobs} jobs completed
                      </span>
                    )}
                  </div>

                  {acceptedBid.availability && (
                    <div className="flex items-center gap-1 mt-1">
                      <Clock className="w-3 h-3 text-muted-foreground" />
                      <span className="text-xs text-muted-foreground">
                        {acceptedBid.availability}
                      </span>
                    </div>
                  )}
                </div>
              </div>

              <div className="text-right shrink-0">
                <p className="text-xl font-bold text-foreground">
                  ${acceptedBid.bidAmount}
                </p>

                <Link href={`/profile/${acceptedBid.handymanId}`}>
                  <span className="text-xs text-primary hover:underline cursor-pointer">
                    View Profile
                  </span>
                </Link>
              </div>
            </div>

            {acceptedBid.message && (
              <div className="mt-3 pt-3 border-t border-border/40">
                <p className="text-xs text-muted-foreground">
                  {acceptedBid.message}
                </p>
              </div>
            )}

            {canRetryPayment && (
              <div className="mt-4 pt-4 border-t border-border/40">
                <Button
                  onClick={() => {
                    setPaymentBid(acceptedBid);
                    setShowPaymentModal(true);
                  }}
                >
                  {MARKETPLACE_BOOKING_COPY.continueCta}
                </Button>

                <div className="mt-3 flex items-start gap-2 text-xs text-muted-foreground">
                  <Shield className="w-3.5 h-3.5 text-primary mt-0.5 shrink-0" />
                  <p>
                    {MARKETPLACE_BOOKING_COPY.paymentHold}
                  </p>
                </div>
              </div>
            )}
          </div>
        )}

        {job.selectedHandymanId && job.status !== "cancelled" && (
          <JobChat
            jobId={jobId}
            bidId={job.selectedBidId ?? acceptedBid?.id}
            includeJobThread
            paymentPending={job.status === "awaiting_payment"}
            jobStatus={job.status}
            otherPartyLabel={acceptedBid?.handymanName ?? "your handyman"}
            description={
              job.status === "awaiting_payment"
                ? `Message ${acceptedBid?.handymanName ?? "your handyman"} while payment is being completed.`
                : undefined
            }
          />
        )}

        {job.status === "open" && (
          <div>
            {matching.data && <section className="mb-5 rounded-2xl border border-border/60 bg-white p-5"><h2 className="font-semibold text-foreground">Request progress</h2><p className="mt-2 text-sm text-muted-foreground">{matching.data.status==="quote_received"||pendingBids.length>0?"A quote is ready for you to review.":matching.data.status==="no_quote"?"No quote has arrived yet. Your job is still open. You can update or cancel your request.":matching.data.status==="searching"?(matching.data.invited>0?"We have notified suitable professionals. You’ll see quotes here when they respond.":"Your request is queued for matching."):"Matching has ended for this request."}</p><p className="mt-2 text-sm font-medium">{matching.data.invited} professional{matching.data.invited===1?"":"s"} notified in SaskHandy</p></section>}
            <div className="flex items-start justify-between gap-4 mb-3">
              <div>
                <h2 className="text-base font-semibold text-foreground">
                  Quotes ({pendingBids.length})
                </h2>

                {pendingBids.length > 0 && (
                  <p className="text-xs text-muted-foreground mt-0.5">
                    Review each quote and ask questions in chat. Choose your preferred handyman when ready.
                  </p>
                )}
              </div>
            </div>

            {pendingBids.length > 0 && (
              <div className="bg-primary/5 border border-primary/20 rounded-xl p-4 mb-4">
                <div className="flex items-start gap-2">
                  <Shield className="w-4 h-4 text-primary mt-0.5 shrink-0" />
                  <div>
                    <p className="text-sm font-medium text-foreground">
                      Book with confidence
                    </p>
                    <p className="text-xs text-muted-foreground mt-1 leading-relaxed">
                      Review the quote and profile, agree on scope and availability, then choose your handyman and continue to payment through SaskHandy. {MARKETPLACE_BOOKING_COPY.paymentHold}
                    </p>
                  </div>
                </div>
              </div>
            )}

            {bidsLoading ? (
              <div className="flex justify-center py-8">
                <Loader2 className="w-6 h-6 animate-spin text-primary" />
              </div>
            ) : pendingBids.length === 0 ? (
              <div className="bg-white rounded-xl border border-border/60 p-8 text-center">
                <MessageSquare className="w-8 h-8 text-muted-foreground mx-auto mb-2" />

                <h3 className="font-semibold text-foreground mb-2">
                  No quotes yet
                </h3>

                <p className="text-sm text-muted-foreground max-w-md mx-auto leading-relaxed">
                  Your job is live. Quotes will appear here when handymen respond. Review them, choose your preferred handyman and continue to payment when you are ready to book.
                </p>

                {canEdit && (
                  <Button asChild variant="outline" size="sm" className="mt-5">
                    <Link href={`/jobs/${jobId}/edit`}>
                      <Pencil className="w-3.5 h-3.5 mr-1.5" />
                      Update request
                    </Link>
                  </Button>
                )}
              </div>
            ) : (
              <div className="space-y-3">
                {pendingBids.length>1&&<section className="rounded-2xl border bg-white p-4"><h3 className="font-semibold">Compare your quotes</h3><p className="mt-1 text-sm text-muted-foreground">Compare the work offered, price and availability. The lowest quote may not include the same work.</p><div className="mt-3 overflow-x-auto"><table className="w-full min-w-[480px] text-left text-sm"><thead><tr className="border-b"><th className="p-2">Professional</th><th className="p-2">Quote</th><th className="p-2">Availability</th><th className="p-2">Work details</th></tr></thead><tbody>{pendingBids.map(b=><tr key={b.id} className="border-b last:border-0"><td className="p-2 align-top font-medium"><Link href={`/profile/${b.handymanId}`} className="text-primary underline">{b.handymanName??"Professional"}</Link></td><td className="p-2 align-top whitespace-nowrap">${Number(b.bidAmount).toFixed(2)}</td><td className="p-2 align-top">{b.availability||"Not specified"}</td><td className="p-2 align-top whitespace-pre-wrap break-words">{b.message||"Not specified"}</td></tr>)}</tbody></table></div></section>}
                {pendingBids.map((bid) => (
                  <div
                    key={bid.id}
                    className={`bg-white rounded-xl border p-5 ${
                      selectedBidId === bid.id
                        ? "border-primary/40 shadow-sm"
                        : "border-border/60"
                    }`}
                  >
                    <div className="flex items-start justify-between gap-4">
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center gap-2 mb-1 flex-wrap">
                          <HandymanAvatar
                            imageUrl={(bid as any).handymanProfileImageUrl}
                            name={bid.handymanName}
                          />

                          <div className="min-w-0">
                            <div className="flex items-center gap-2 flex-wrap">
                              <p className="font-medium text-foreground text-sm">
                                {bid.handymanName ?? "Handyman"}
                              </p>

                              {getBidGoldShieldVerified(bid) && (
                                <span className="text-[11px] bg-amber-50 text-amber-700 border border-amber-200 px-2 py-0.5 rounded-full font-medium flex items-center gap-1">
                                  <Shield className="w-3 h-3" />
                                  Gold Shield
                                </span>
                              )}

                              {getBidIdentityChecked(bid) &&
                                !getBidGoldShieldVerified(bid) && (
                                  <span className="text-[11px] bg-blue-50 text-blue-700 border border-blue-200 px-2 py-0.5 rounded-full font-medium flex items-center gap-1">
                                    <Shield className="w-3 h-3" />
                                    ID Name Matched
                                  </span>
                                )}

                              {getBidInsuranceVerified(bid) && (
                                <span className="text-[11px] bg-emerald-50 text-emerald-700 border border-emerald-200 px-2 py-0.5 rounded-full font-medium flex items-center gap-1">
                                  <Shield className="w-3 h-3" />
                                  Insurance Reviewed
                                </span>
                              )}
                            </div>

                            <div className="flex items-center gap-2 flex-wrap">
                              {bid.handymanRating ? (
                                <StarRatingDisplay
                                  rating={parseFloat(bid.handymanRating)}
                                  size="sm"
                                  showValue
                                />
                              ) : (
                                <span className="text-xs text-muted-foreground">
                                  No rating yet
                                </span>
                              )}

                              <span className="text-xs text-muted-foreground">
                                {getBidCompletedJobs(bid)} jobs completed
                              </span>
                            </div>
                          </div>
                        </div>

                        <div className="ml-10">
                          <HandymanTrustSummary bid={bid} compact />
                        </div>

                        {bid.message && (
                          <p className="text-sm text-muted-foreground mt-2 ml-10 line-clamp-2">
                            {bid.message}
                          </p>
                        )}

                        {bid.availability && (
                          <div className="flex items-center gap-1 mt-1.5 ml-10">
                            <Clock className="w-3 h-3 text-muted-foreground" />
                            <span className="text-xs text-muted-foreground">
                              {bid.availability}
                            </span>
                          </div>
                        )}
                      </div>

                      <div className="text-right shrink-0">
                        <p className="text-xl font-bold text-foreground">
                          ${bid.bidAmount}
                        </p>

                        <div className="flex flex-col gap-2 mt-2 items-end">
                          <Button
                            size="sm"
                            onClick={() => setSelectedBidId(bid.id)}
                            variant={
                              selectedBidId === bid.id ? "outline" : "default"
                            }
                          >
                            <MessageSquare className="w-3.5 h-3.5 mr-1.5" />
                            {selectedBidId === bid.id
                              ? "Quote open"
                              : MARKETPLACE_BOOKING_COPY.reviewCta}
                          </Button>

                          <Link href={`/profile/${bid.handymanId}`}>
                            <span className="text-xs text-primary hover:underline cursor-pointer block">
                              View Profile
                            </span>
                          </Link>
                        </div>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </div>

      <BidChatDrawer
        bid={selectedBid}
        jobId={jobId}
        isOpen={!!selectedBid}
        onClose={() => setSelectedBidId(null)}
        onAccept={handleAcceptBid}
        onReject={(bidId) => rejectBid.mutate({ bidId })}
        onReport={handleReportBid}
        acceptPending={acceptBid.isPending}
        rejectPending={
          rejectBid.isPending ||
          createReport.isPending ||
          reportingBidId === selectedBid?.id
        }
      />

      {showPaymentModal && modalBid && (
        <StripePaymentModal
          jobId={jobId}
          amount={parseFloat(modalBid.bidAmount)}
          jobTitle={job.title}
          handymanName={modalBid.handymanName ?? undefined}
          onSuccess={async () => {
            setShowPaymentModal(false);
            setPaymentBid(null);
            toast.success(
              "Payment submitted. Your booking will be secured once payment is confirmed.",
            );
            await utils.jobs.getById.invalidate({ jobId });
            await utils.payments.getByJob.invalidate({ jobId });
          }}
          onClose={() => setShowPaymentModal(false)}
        />
      )}
    </AppLayout>
  );
}
