// "My week" (2027-01-01). Photo details here are made up.
import assert from "node:assert/strict";
import { buildClassEvents } from "@/lib/class-events";
import { initSlots, type Person } from "@/lib/reunion";
import { DEMO_PHOTO_DETAILS } from "@/lib/photo-shoot";
import { LOGISTICS, buildWeek, clock, printDays, travelHours, weekIcs, zoneFromText, type OwnItem, type Stay } from "@/lib/week-plan";
import type { TicketWatchRow } from "@/lib/ticket-watch";

const t = (event_date: string, name: string, time: string, price = 40) => ({ watch_key: name + event_date, ticket_id: null, event_date, name, price, time_text: `(Day) ${name} ${time}`, status: "available", status_label: null, max_qty: 10, prev_status: null, prev_max_qty: null, first_seen: "", sold_out_since: null, last_seen: "", updated_at: "" }) as unknown as TicketWatchRow;
const catalog = buildClassEvents([t("2027-01-20", "El Prado Walking Tour", "8:30am-10:30am"), t("2027-01-20", "VIP Miraflores Locks Bus Tour", "11am-4pm"), t("2027-01-21", "CZR Ray Golf", "8am-2pm"),
  t("2027-01-21", "Midnite Chicken Coop", "8pm-12am"), t("2027-01-22", "CZR PÍN DÍNG", "8pm-1am"), t("2027-01-22", "Panama Canal Railway Experience", "- 9am"), t("2027-01-23", "Move & Mingle Down The Causeway", "8:30am-9:30am", 0), t("2027-01-18", "Brand New Thing", "10am-12pm")]);
const person = (answers: Record<string, string>, yacht: string | null = null) => ({ id: 1, name: "Demo Classmate", arrival: "2027-01-18", departure: "2027-01-24", slots: initSlots("2027-01-18", "2027-01-24"), interests: [], event_answers: answers, yacht_status: yacht }) as unknown as Person;
const week = (answers: Record<string, string>, stay: Stay | null, yacht: string | null = null, own: OwnItem[] = []) =>
  buildWeek({ person: person(answers, yacht), catalog, activities: [], eventPlans: [], photo: DEMO_PHOTO_DETAILS, stay, own });
const on = (w: ReturnType<typeof week>, d: string) => w.find((x) => x.iso === d)!;
const rad: Stay = { hotel: "radisson", zone: null, ride: "uber" }, town: Stay = { hotel: null, zone: "city", ride: "uber" };

assert.equal(clock(24.5), "12:30 AM"); assert.equal(clock(13.5), "1:30 PM"); assert.equal(clock(12), "12 PM");
assert.ok(travelHours("city", "amador", "2027-01-20", 17, "uber") > travelHours("city", "amador", "2027-01-20", 12, "uber"), "rush hour");
assert.equal(travelHours("city", "amador", "2027-01-23", 17, "uber"), travelHours("city", "amador", "2027-01-23", 12, "uber"), "no rush on Saturday");

// A bus from their own hotel: lobby 15 minutes before; the third stop is later than the first.
let e = on(week({ "golf-21": "purchased" }, rad), "2027-01-21").events[0];
assert.equal(e.leaveBy, 5.75); assert.match(e.how, /bus leaves 6 AM/); assert.equal(e.end, 16);
e = on(week({ "miraflores-20": "purchased" }, { ...rad, hotel: "holiday" }), "2027-01-20").events[0];
assert.match(e.how, /bus leaves about 11:30 AM/); assert.equal(e.start, 11.5); assert.equal(e.end, 16);
// Staying elsewhere: time to reach the nearest stop is added.
e = on(week({ "miraflores-20": "purchased" }, town), "2027-01-20").events[0];
assert.match(e.how, /^Get to the/); assert.ok(e.leaveBy < 10.5);
// Nothing said about the hotel: earlier still.
assert.ok(on(week({ "miraflores-20": "purchased" }, null), "2027-01-20").events[0].leaveBy < e.leaveBy);
// At the venue's own hotel.
assert.equal(on(week({ "chicken-21": "purchased" }, { ...rad, hotel: "marriott" }), "2027-01-21").events[0].how, "It's at your hotel");

// Wednesday: lunch, then the (made-up 2 PM) photo with no time to go back: dress first, go straight there.
const wed = on(week({ "napoli-lunch-20": "planning", "class-photo-20": "planning" }, town, "paid"), "2027-01-20");
assert.deepEqual(wed.events.map((x) => x.title), ["Napoli Lunch", "Class Photo", "BHS '87 Dinner/Dance"]);
assert.match(wed.events[0].notes[0], /^Dress for Class Photo before you leave/);
assert.match(wed.events[1].how, /^Go straight there/);
assert.ok(wed.events[2].about && /not confirmed/.test(wed.events[2].notes[0]));
assert.ok(wed.warnings.some((w) => /^Tight: leave Napoli Lunch/.test(w)), wed.warnings.join("|"));
assert.equal(wed.blocks.filter((b) => b.title === "Dress up").length, 0);
// Overlap, short night, own plans.
assert.ok(on(week({ "miraflores-20": "purchased", "napoli-lunch-20": "planning" }, town), "2027-01-20").warnings.some((w) => /overlap/.test(w)));
assert.ok(on(week({ "pin-ding-22": "purchased", "move-causeway-23": "planning" }, town), "2027-01-23").warnings.some((w) => /^Short night/.test(w)));
assert.ok(on(week({ "prado-20": "purchased" }, town, null, [{ id: "a", date: "2027-01-20", start: 9, end: 10, title: "Dentist" }]), "2027-01-20").warnings.some((w) => /Dentist/.test(w)));
// Tickets.
assert.ok(on(week({ "prado-20": "planning" }, town), "2027-01-20").events[0].notes.includes("You still need a ticket."));
// A listing we know nothing about still gets a place in the day, marked as not confirmed.
const nu = on(week({ "mv:Brand New Thing2027-01-18": "purchased" }, town), "2027-01-18").events[0];
assert.ok(nu.about && /check your ticket/.test(nu.place));
// Every block runs forward and no day is missing.
for (const d of week(Object.fromEntries(catalog.map((c) => [c.key, "purchased"])), null, "paid")) for (const b of d.blocks) assert.ok(b.end > b.start, `${d.iso} ${b.title} ${b.start}-${b.end}`);
assert.equal(printDays(week({}, town)).length, 7);
// Calendar file: Panama is UTC-5.
assert.match(weekIcs(week({ "pin-ding-22": "purchased" }, town)), /DTSTART:20270123T010000Z\r\nDTEND:20270123T060000Z/);
// Place names -> part of town; owner's rules about wording and the photo's details.
assert.equal(zoneFromText("Somewhere on Avenida Balboa"), "city"); assert.equal(zoneFromText("Nowhere"), null);
assert.doesNotMatch(JSON.stringify(LOGISTICS), /yacht club/i); assert.ok(!("class-photo-20" in LOGISTICS));
console.log("week-plan: all checks passed");
