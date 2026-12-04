import { Anchor, CalendarHeart, ClipboardCheck, Crown, HandHelping, Ticket } from "lucide-react";
import { cn } from "@/lib/utils";
import YachtPaymentDialog from "@/components/yacht-payment-dialog";
import MieventoTicketDialog from "@/components/mievento-ticket-dialog";
import {
  type Activity,
  BASE_ACTIVITIES,
  type ClusterLead,
  DASHBOARD_HIDDEN_IDS,
  labelForTag,
  MIEVENTO_INTENT_LABEL,
  type MieventoTicketEntry,
  type Person,
  mieventoDays,
  mieventoShoppingEvents,
  mieventoTicketTally,
  ZELLE_PHONE,
  publicDinner,
} from "@/lib/reunion";

interface RollCallBarProps {
  people: Person[];
  isDemo: boolean;
  sessionEmail: string | null;
  myPerson: Person | null;
  onSendSignInLink: (email: string) => Promise<void>;
  onConfirmYachtPaid: (paid: boolean) => Promise<void>;
  onSaveMieventoTicketStatus: (status: Record<string, MieventoTicketEntry>) => Promise<void>;
  /** "header" sits directly under the main site header on the Group Dashboard.
   * "footer" is the compact duplicate shown on the My Application tab after sign-in + save. */
  variant?: "header" | "footer";
  /** Maintenance mode: list the names behind the volunteer counts. */
  showVolunteerNames?: boolean;
  activities?: Activity[];
  clusterLeads?: ClusterLead[];
  /** Signed-out "sign in to see how to pay" link target. */
  onSignIn?: () => void;
}

function activityLabel(id: string, activities: Activity[]): string {
  return activities.find((a) => a.id === id)?.label ?? BASE_ACTIVITIES.find((a) => a.id === id)?.label ?? labelForTag(id, activities);
}

/** Maintenance-only: who said yes to leading / helping, with the interests they picked. */
function VolunteerNames({ people, activities, clusterLeads }: { people: Person[]; activities: Activity[]; clusterLeads: ClusterLead[] }) {
  const byName = (a: Person, b: Person) => a.name.localeCompare(b.name);
  const leads = people.filter((p) => p.volunteer_lead).sort(byName);
  const helpers = people.filter((p) => p.volunteer_support).sort(byName);
  const organizers = clusterLeads
    .filter((l) => l.lead_name && !DASHBOARD_HIDDEN_IDS.includes(l.activity_id))
    .map((l) => ({ name: l.lead_name as string, event: activityLabel(l.activity_id, activities) }))
    .sort((a, b) => a.name.localeCompare(b.name));

  const Row = ({ person, note }: { person: Person; note?: string }) => {
    const interests = (person.interests ?? []).filter((id) => !DASHBOARD_HIDDEN_IDS.includes(id)).map((id) => activityLabel(id, activities));
    return (
      <li className="leading-snug" data-testid={`volunteer-name-${person.id ?? person.name}`}>
        <span className="font-medium text-foreground">{person.name}</span>
        {note && <span className="ml-1 text-[10px] text-muted-foreground">({note})</span>}
        {interests.length > 0 && <span className="text-muted-foreground"> — {interests.join(", ")}</span>}
      </li>
    );
  };

  return (
    <div className="mt-3 grid gap-3 border-t border-dashed pt-2.5 text-xs sm:grid-cols-2" data-testid="rollcall-volunteer-names">
      <div>
        <p className="mb-1 flex items-center gap-1.5 font-semibold">
          <Crown className="h-3.5 w-3.5 text-primary" /> Willing to lead ({leads.length})
        </p>
        {leads.length ? (
          <ul className="space-y-0.5">{leads.map((p) => <Row key={p.id ?? p.name} person={p} note={p.volunteer_support ? "also helping" : undefined} />)}</ul>
        ) : (
          <p className="text-muted-foreground">No one yet.</p>
        )}
      </div>
      <div>
        <p className="mb-1 flex items-center gap-1.5 font-semibold">
          <HandHelping className="h-3.5 w-3.5 text-primary" /> Willing to help the lead ({helpers.length})
        </p>
        {helpers.length ? (
          <ul className="space-y-0.5">{helpers.map((p) => <Row key={p.id ?? p.name} person={p} note={p.volunteer_lead ? "also willing to lead" : undefined} />)}</ul>
        ) : (
          <p className="text-muted-foreground">No one yet.</p>
        )}
      </div>
      {organizers.length > 0 && (
        <p className="text-muted-foreground sm:col-span-2" data-testid="rollcall-event-organizers">
          <span className="font-semibold text-foreground">Current Event Organizers:</span>{" "}
          {organizers.map((o) => `${o.name} (${o.event})`).join(" · ")}
        </p>
      )}
      <p className="text-[10px] text-muted-foreground sm:col-span-2">
        Maintenance view only. Interests shown are what each person picked; the yes/no was asked when they chose their first interest.
      </p>
    </div>
  );
}

/**
 * Compact, non-sticky Roll Call bar. Visible to every visitor — the three
 * action buttons (Yacht Club pay / MiEvento response / ticket status) each
 * show independently only when the viewer is signed in AND that specific
 * item is still outstanding for them.
 */
export default function RollCallBar({
  people,
  isDemo,
  sessionEmail,
  myPerson,
  onSendSignInLink,
  onConfirmYachtPaid,
  onSaveMieventoTicketStatus,
  variant = "header",
  showVolunteerNames = false,
  activities = [],
  clusterLeads = [],
  onSignIn,
}: RollCallBarProps) {
  const attending = people.filter((p) => p.attending === true);
  const notSure = people.filter((p) => p.attending === false);
  const unanswered = people.filter((p) => p.attending == null);
  const supportVolunteers = people.filter((p) => p.volunteer_support);
  const leadVolunteers = people.filter((p) => p.volunteer_lead);
  const yachtPaid = people.filter((p) => p.yacht_paid);

  const days = mieventoDays();
  const responded = people.filter((p) => p.mievento_intents && Object.keys(p.mievento_intents).length > 0);
  const veryCount = days.reduce(
    (sum, d) => sum + people.filter((p) => p.mievento_intents?.[d.iso] === "very").length,
    0,
  );

  const ticketEvents = mieventoShoppingEvents();
  const ticketTallies = ticketEvents.map((e) => mieventoTicketTally(people, e.id));
  const ticketsPurchased = ticketTallies.reduce((sum, t) => sum + t.purchased, 0);
  const ticketsResearching = ticketTallies.reduce((sum, t) => sum + t.researching, 0);

  const signedIn = Boolean(sessionEmail);
  const alreadyPaidYacht = Boolean(myPerson?.yacht_paid);
  const alreadyTicketed = Boolean(
    myPerson?.mievento_ticket_status && Object.keys(myPerson.mievento_ticket_status).length > 0,
  );

  const showYachtButton = signedIn && !alreadyPaidYacht;
  const showTicketButton = signedIn && !alreadyTicketed;

  // Signed-out visitors see only the Dinner/Dance line; the roll-call counts are for signed-in classmates.
  if (!signedIn) {
    return (
      <div
        className={cn("w-full bg-muted/30", variant === "header" ? "border-b" : "rounded-md border")}
        data-testid={variant === "header" ? "bar-roll-call-header" : "bar-roll-call-footer"}
      >
        <div className={cn(variant === "header" ? "mx-auto max-w-5xl px-4 py-2.5" : "px-3 py-2.5")}>
          <div className="flex flex-wrap items-start gap-1.5 text-xs" data-testid="rollcall-signed-out">
            <Anchor className="mt-0.5 h-3.5 w-3.5 shrink-0 text-primary" />
            <span className="text-muted-foreground">Jan 2027 - BHS '87 Dinner/Dance paid</span>
            <span className="text-[10px] text-muted-foreground" data-testid="text-yacht-payment-info-rollcall">
              ($50 / $40 plus-one ·{" "}
              {onSignIn ? (
                <button
                  type="button"
                  className="font-medium text-primary underline underline-offset-2"
                  onClick={onSignIn}
                  data-testid="button-rollcall-signin"
                >
                  sign in to see how to pay
                </button>
              ) : (
                "sign in to see how to pay"
              )}
              )
            </span>
          </div>
          {showVolunteerNames && <VolunteerNames people={people} activities={activities} clusterLeads={clusterLeads} />}
        </div>
      </div>
    );
  }

  return (
    <div
      className={cn(
        "w-full bg-muted/30",
        variant === "header" ? "border-b" : "rounded-md border",
      )}
      data-testid={variant === "header" ? "bar-roll-call-header" : "bar-roll-call-footer"}
    >
      <div className={cn(variant === "header" ? "mx-auto max-w-5xl px-4 py-2.5" : "px-3 py-2.5")}>
        <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
          <span className="flex items-center gap-1.5 text-sm font-semibold">
            <ClipboardCheck className="h-4 w-4" /> Roll call
          </span>
          <span className="text-xs text-muted-foreground">
            For those who have registered on this Planning App/Site, who's confirmed, who's helping, who's paid for
            the {publicDinner("Yacht Club dinner", Boolean(sessionEmail))}, and MiEvento interest so far.
          </span>
        </div>

        <div className="mt-2 flex flex-wrap items-center gap-x-6 gap-y-2 text-xs">
          <div className="flex items-center gap-1.5">
            <span className="text-base font-semibold text-primary">{attending.length}</span>
            <span className="text-muted-foreground">
              count me in <span className="text-[10px]">({notSure.length} not sure · {unanswered.length} unanswered)</span>
            </span>
          </div>

          <div className="flex items-center gap-1.5">
            <span className="text-base font-semibold text-primary">{leadVolunteers.length}</span>
            <span className="text-muted-foreground">
              volunteer leads <span className="text-[10px]">({supportVolunteers.length} helping)</span>
            </span>
          </div>

          <div className="flex flex-wrap items-start gap-1.5">
            <Anchor className="mt-0.5 h-3.5 w-3.5 shrink-0 text-primary" />
            <span className="text-base font-semibold text-primary">{yachtPaid.length}</span>
            <span className="text-muted-foreground">{publicDinner("Yacht Club", Boolean(sessionEmail))} paid</span>
            <span className="text-[10px] text-muted-foreground" data-testid="text-yacht-payment-info-rollcall">
              ($50 / $40 plus-one · {sessionEmail ? `Zelle ${ZELLE_PHONE}, or text to mail a check` : "sign in to see how to pay"})
            </span>
            {showYachtButton && (
              <YachtPaymentDialog
                isDemo={isDemo}
                sessionEmail={sessionEmail}
                myPerson={myPerson}
                onSendSignInLink={onSendSignInLink}
                onConfirmPaid={onConfirmYachtPaid}
              />
            )}
          </div>

          <div className="flex flex-wrap items-start gap-1.5">
            <CalendarHeart className="mt-0.5 h-3.5 w-3.5 shrink-0 text-primary" />
            <span className="text-base font-semibold text-primary">{responded.length}</span>
            <span className="text-muted-foreground">
              MiEvento responses <span className="text-[10px]">({veryCount} "{MIEVENTO_INTENT_LABEL.very.toLowerCase()}" picks)</span>
            </span>
          </div>

          <div className="flex flex-wrap items-start gap-1.5">
            <Ticket className="mt-0.5 h-3.5 w-3.5 shrink-0 text-primary" />
            <span className="text-base font-semibold text-primary">{ticketsPurchased}</span>
            <span className="text-muted-foreground">
              tickets purchased <span className="text-[10px]">({ticketsResearching} looking into it)</span>
            </span>
            {showTicketButton && (
              <MieventoTicketDialog
                isDemo={isDemo}
                sessionEmail={sessionEmail}
                myPerson={myPerson}
                onSendSignInLink={onSendSignInLink}
                onSaveTicketStatus={onSaveMieventoTicketStatus}
                compact
              />
            )}
          </div>
        </div>
        {showVolunteerNames && <VolunteerNames people={people} activities={activities} clusterLeads={clusterLeads} />}
      </div>
    </div>
  );
}
