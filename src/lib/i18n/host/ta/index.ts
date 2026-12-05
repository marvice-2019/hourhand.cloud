// The host dashboard in Tamil: every namespace file in this folder, merged. Draft: needs native-speaker review.
import type { HostCatalog } from "../index";
import { analytics } from "./analytics";
import { availability } from "./availability";
import { bookings } from "./bookings";
import { calendars } from "./calendars";
import { clients } from "./clients";
import { common } from "./common";
import { domain } from "./domain";
import { earnings } from "./earnings";
import { eventTypes } from "./eventTypes";
import { feedback } from "./feedback";
import { getBooked } from "./getBooked";
import { intake } from "./intake";
import { integrations } from "./integrations";
import { invoices } from "./invoices";
import { links } from "./links";
import { mail } from "./mail";
import { memberships } from "./memberships";
import { nav } from "./nav";
import { offers } from "./offers";
import { referrals } from "./referrals";
import { routing } from "./routing";
import { push } from "./push";
import { products } from "./products";
import { cohorts } from "./cohorts";
import { questions } from "./questions";
import { campaigns } from "./campaigns";
import { intReq } from "./intReq";
import { byo } from "./byo";
import { market } from "./market";
import { packages } from "./packages";
import { plan } from "./plan";
import { polls } from "./polls";
import { profile } from "./profile";
import { seat } from "./seat";
import { settings } from "./settings";
import { voice } from "./voice";

export const ta: HostCatalog = {
  ...analytics, ...availability, ...campaigns, ...bookings, ...calendars, ...clients, ...common, ...domain, ...earnings, ...eventTypes, ...feedback, ...getBooked, ...intake, ...integrations, ...intReq, ...byo, ...market, ...invoices, ...links, ...mail, ...memberships, ...nav, ...offers, ...packages, ...plan, ...polls, ...profile, ...products, ...cohorts, ...push, ...questions, ...referrals, ...routing, ...seat, ...settings, ...voice,
};
