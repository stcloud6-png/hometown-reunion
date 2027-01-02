// Stub-only harness for "My week" (no database). Built by tests/build-week-qa.mjs. ?out=1 signed out, ?none=1 no entry yet.
// The class photo's time and place are made up unless passed in: ?ph=<hour>&pz=<place>.
import { createRoot } from "react-dom/client";
import { MyWeekDialog } from "@/components/my-week";
import { buildClassEvents } from "@/lib/class-events";
import { DEMO_PHOTO_DETAILS } from "@/lib/photo-shoot";
import { initSlots, type Person } from "@/lib/reunion";
import { clock } from "@/lib/week-plan";
import type { TicketWatchRow } from "@/lib/ticket-watch";

const q = new URLSearchParams(window.location.search);
const t = (event_date: string, name: string, time: string, price = 40) => ({ watch_key: name, event_date, name, price, time_text: `${name} ${time}`, status: "available", max_qty: 10 }) as unknown as TicketWatchRow;
const catalog = buildClassEvents([
  t("2027-01-18", "Gold Coast Bus Tour (Atlantic Side)", "8am-5pm"), t("2027-01-19", "Family Day Gatun Lake & Chagres River Cruise", "8am-12pm"), t("2027-01-20", "El Prado Walking Tour", "8:30am-10:30am"),
  t("2027-01-21", "Museums Bus Tour", "12:30pm-5pm"), t("2027-01-21", "Midnite Chicken Coop", "8pm-12am"), t("2027-01-22", "Panama Canal Railway Experience (Regular Car)", "- 9am"),
  t("2027-01-22", "CZR PÍN DÍNG", "8pm-1am"), t("2027-01-23", "CZR Jamboree", "10am-6pm"), t("2027-01-23", "Mega Bay Cruise", "7:30pm-11:30pm"), t("2027-01-24", "Taboga Island Cruise", "10am-4pm"),
]);
const a = q.get("from") ?? "2027-01-17", b = q.get("to") ?? "2027-01-24";
const slots = initSlots(a, b);
const person = { id: 1, name: "Demo Classmate", arrival: a, departure: b, slots, interests: [], yacht_status: "paid", event_answers: q.get("empty") ? {} : {
  "gold-coast-18": "purchased", "gatun-cruise-19": "purchased", "napoli-lunch-20": "planning", "class-photo-20": "planning", "museums-21": "purchased", "chicken-21": "purchased",
  "railway-22": "planning", "pin-ding-22": "purchased", "jamboree-23": "purchased", "taboga-24": "purchased" } } as unknown as Person;
const ph = Number(q.get("ph")), pz = q.get("pz");
const photo = ph && pz ? { ...DEMO_PHOTO_DETAILS, start_hour: ph, time_label: clock(ph), place: pz, place_long: pz, maps_query: pz } : DEMO_PHOTO_DETAILS;
createRoot(document.getElementById("root")!).render(
  <MyWeekDialog open onOpenChange={() => {}} person={q.get("none") || q.get("out") ? null : person} catalog={catalog} activities={[]} eventPlans={[]} photo={photo}
    signedIn={!q.get("out")} onSignIn={() => {}} onPlan={() => {}} />,
);
