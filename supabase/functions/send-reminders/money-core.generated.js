// GENERATED FILE - DO NOT EDIT.
// Written by scripts/gen-edge-money.mjs from packages/core/src/money.ts.

//#region packages/core/src/dates.ts
/** All app dates are local-time "YYYY-MM-DD" strings. */
function toISODate(d) {
	return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}
function parseISODate(iso) {
	const [y, m, d] = iso.split("-").map(Number);
	return new Date(y, m - 1, d);
}
function addDays(iso, days) {
	const d = parseISODate(iso);
	d.setDate(d.getDate() + days);
	return toISODate(d);
}
//#endregion
//#region packages/core/src/goals.ts
/**
* Money's savings goals: each sets its monthly amount aside on the 1st, like a monthly payment,
* until it reaches its target. Apart from money.ts so the data import can check goals without
* loading the rest of Money.
*/
var firstOf$1 = (day) => `${day.slice(0, 7)}-01`;
var monthsFrom = (from, to) => (Number(to.slice(0, 4)) - Number(from.slice(0, 4))) * 12 + Number(to.slice(5, 7)) - Number(from.slice(5, 7));
/** Saved before this month: each month since `from` at its monthly amount, up to the target. */
function savedBefore(goal, today) {
	return Math.min(goal.target_paise, goal.saved_paise + Math.max(0, monthsFrom(goal.from, today)) * goal.monthly_paise);
}
function goalMonth(goal, today) {
	const before = savedBefore(goal, today);
	const share = monthsFrom(goal.from, today) < 0 ? 0 : Math.min(goal.monthly_paise, goal.target_paise - before);
	return {
		goal,
		share,
		saved: before + share
	};
}
/** A new monthly amount from this month on, keeping what the old one saved. */
function retimeGoal(goal, monthly_paise, today) {
	return {
		...goal,
		monthly_paise,
		saved_paise: savedBefore(goal, today),
		from: firstOf$1(today)
	};
}
/** Goals as stored, keeping only the ones whole enough to count. */
function readGoals(raw) {
	if (!Array.isArray(raw)) return [];
	const whole = (n) => Number.isSafeInteger(n) && n >= 0;
	return raw.flatMap((g) => g && typeof g.id === "string" && typeof g.name === "string" && g.name.trim() && whole(g.target_paise) && g.target_paise > 0 && whole(g.monthly_paise) && g.monthly_paise > 0 && typeof g.from === "string" && /^\d{4}-\d{2}-01$/.test(g.from) && whole(g.saved_paise) ? [{
		id: g.id,
		name: g.name.trim().slice(0, 40),
		target_paise: g.target_paise,
		monthly_paise: g.monthly_paise,
		from: g.from,
		saved_paise: g.saved_paise
	}] : []);
}
//#endregion
//#region packages/core/src/party.ts
/**
* How ICICI's names compare. Kept apart from the parser (icici.ts), so Money's rules (money.ts)
* carry none of it into the push function's copy (scripts/gen-edge-money.mjs).
*/
/** A name with ICICI's noise taken off: the card prefix, a title, punctuation and case. */
function partyKey(party) {
	return party.toUpperCase().replace(/^V(IN|SI)\*/, "").replace(/[^A-Z0-9]+/g, " ").trim().replace(/^(MR|MRS|MS|DR|M S) /, "");
}
/**
* Whether two names are one party. ICICI cuts names to a different length in
* each place (10 letters on a statement, 15 in a text), so one being the start
* of the other is a match.
*/
function sameParty(a, b) {
	const x = partyKey(a);
	const y = partyKey(b);
	if (Math.min(x.length, y.length) < 4) return x === y;
	return x.startsWith(y) || y.startsWith(x);
}
//#endregion
//#region packages/core/src/money.ts
var DEFAULT_CATEGORIES = [
	"Food out",
	"Groceries",
	"Travel",
	"Shopping",
	"Bills & subscriptions",
	"Smokes & drinks",
	"People",
	"Study",
	"Other"
];
/** Where a spend no rule covers goes. */
var CATCH_ALL = "Other";
/** Where a payment to a person goes, unless it's filed elsewhere. */
var PEOPLE = "People";
/** Merchants every account starts with, matched on the start of a word. Instamart comes before Swiggy, whose name it shares. */
var SEEDED = [
	["INSTAMART", "Groceries"],
	["BLINKIT", "Groceries"],
	["ZEPTO", "Groceries"],
	["ZOMATO", "Food out"],
	["SWIGGY", "Food out"],
	["DISTRICT", "Food out"],
	["IRCTC", "Travel"],
	["CONFIRMTKT", "Travel"],
	["MAKEMYTRIP", "Travel"]
];
/** Money sent to an account, or cash taken out at a branch: a transfer until it's given a category. */
function isTransferKind(e) {
	return e.kind === "transfer" || e.kind === "cash" && e.account === "savings";
}
/** Money moved rather than spent: outside spent and the budget. A category of its own makes it a spend. */
function isTransfer(e) {
	return e.direction === "out" && isTransferKind(e) && e.category === null;
}
/** Spends sort into categories. Transfers, EMIs, charges and money in each have a line of their own. */
function hasCategory(e) {
	return e.direction === "out" && !isTransfer(e) && e.kind !== "emi" && e.kind !== "charge";
}
/** The rule that sets `field` for a party: this spelling's own, else the longest spelling that starts the same. */
function ruleFor(party, rules, field = "category") {
	const key = partyKey(party);
	let best = null;
	for (const r of rules) {
		if (r[field] == null || !sameParty(r.party_key, key)) continue;
		if (r.party_key === key) return r;
		if (!best || r.party_key.length > best.party_key.length) best = r;
	}
	return best;
}
function seeded(party) {
	const words = ` ${partyKey(party)}`;
	return SEEDED.find(([name]) => words.includes(` ${name}`))?.[1] ?? null;
}
/** The person a name belongs to, once a tap has said it's a person. */
function personOf(party, rules) {
	return ruleFor(party, rules, "person")?.person ?? null;
}
/** A spend's category: its own, else its name's rule, else People for a person, else a seeded merchant's, else Other. */
function categoryOf(entry, rules) {
	return entry.category ?? ruleFor(entry.party, rules)?.category ?? (personOf(entry.party, rules) ? PEOPLE : null) ?? seeded(entry.party) ?? "Other";
}
/**
* The rule rows one tap writes: this spelling's, and every spelling a rule already covers that
* starts the same, so no older rule for the merchant outranks the new one.
*/
function teach(party, lesson, rules) {
	const key = partyKey(party);
	return [.../* @__PURE__ */ new Set([key, ...rules.filter((r) => sameParty(r.party_key, key)).map((r) => r.party_key)])].map((party_key) => ({
		party_key,
		...lesson
	}));
}
/** Kinds that come back every month without being told: autopays, standing instructions, EMIs. */
var MONTHLY_KINDS = [
	"autopay",
	"standing",
	"emi"
];
/** A spend paid every month: as marked on it, else as its name's rule says, else by its kind. A one-off never is. */
function isMonthly(e, rules) {
	if (e.direction !== "out" || isTransfer(e) || e.one_off) return false;
	return e.monthly ?? ruleFor(e.party, rules, "monthly")?.monthly ?? MONTHLY_KINDS.includes(e.kind);
}
/** The savings account paying the credit card's bill (the parser names it). */
function isCardBill(e) {
	return e.account === "savings" && e.direction === "out" && e.kind === "emi" && partyKey(e.party).startsWith("CREDIT CARD BILL");
}
/**
* Each entry's role, by id. A credit from a name already paid is a refund from that merchant,
* unless a tap has said the name is a person. While the card isn't in use, its own entries count
* nowhere and its bill is the spend (an EMI); in use, its spends count and the bill is a transfer.
*/
function rolesOf(entries, rules, cardInUse = false) {
	const reversed = new Set(entries.flatMap((e) => e.reverses ? [e.reverses] : []));
	const paid = entries.filter((e) => e.direction === "out" && !reversed.has(e.key) && !isTransfer(e)).map((e) => e.party);
	const role = (e) => {
		if (e.account === "credit" && !cardInUse) return "card";
		if (cardInUse && isCardBill(e)) return reversed.has(e.key) ? "cancelled" : "transfer";
		if (e.direction === "out") return reversed.has(e.key) ? "cancelled" : isTransfer(e) ? "transfer" : "spend";
		if (e.reverses) return "reversal";
		if (e.settles) return "settles";
		if (personOf(e.party, rules)) return "person";
		if (e.kind === "refund" || e.kind === "upi" && paid.some((p) => sameParty(p, e.party))) return "refund";
		return "income";
	};
	return new Map(entries.map((e) => [e.id, role(e)]));
}
/** Spending, less what came back to it: refunds and paid-back payments. */
function spent(entries, roles) {
	return entries.reduce((sum, e) => {
		const role = roles.get(e.id);
		if (role === "spend") return sum + e.amount_paise;
		return role === "refund" || role === "settles" ? sum - e.amount_paise : sum;
	}, 0);
}
/** What credits have paid back of each payment, by the payment's id. */
function paidBack(entries, roles) {
	const back = /* @__PURE__ */ new Map();
	for (const e of entries) if (e.settles && roles.get(e.id) === "settles") back.set(e.settles, (back.get(e.settles) ?? 0) + e.amount_paise);
	return back;
}
/**
* Each person's running balance since install: paid to them (spends and transfers alike), less
* received from them. A credit that pays back one payment stays out of it.
*/
function people(entries, rules, roles) {
	const byName = /* @__PURE__ */ new Map();
	for (const e of entries) {
		const name = personOf(e.party, rules);
		const role = roles.get(e.id);
		if (!name || role === "cancelled") continue;
		const p = byName.get(name) ?? {
			name,
			paid: 0,
			received: 0
		};
		if (e.direction === "out") p.paid += e.amount_paise;
		else if (role === "person") p.received += e.amount_paise;
		byName.set(name, p);
	}
	return [...byName.values()].sort((a, b) => Math.abs(b.paid - b.received) - Math.abs(a.paid - a.received) || a.name.localeCompare(b.name));
}
var ymd = (d) => d.toISOString().slice(0, 10);
/** `n` months on from `day`, kept inside the month it lands in: 31 Jan + 1 is 28 Feb. */
function addMonths(day, n) {
	const [y, m, d] = day.split("-").map(Number);
	const last = new Date(Date.UTC(y, m - 1 + n + 1, 0)).getUTCDate();
	return ymd(new Date(Date.UTC(y, m - 1 + n, Math.min(d, last))));
}
var firstOf = (day) => `${day.slice(0, 7)}-01`;
var lastOf = (day) => ymd(new Date(Date.UTC(Number(day.slice(0, 4)), Number(day.slice(5, 7)), 0)));
var daysBetween = (a, b) => Math.round((Date.parse(b) - Date.parse(a)) / 864e5);
/** A payment counts as the announced one when it lands within this many days before the due day, or a few after. */
var EARLY_DAYS = 15;
var LATE_DAYS = 5;
/** Each announcement once, however many texts and emails carried it. */
function announcedOnce(upcoming) {
	const once = [];
	for (const u of upcoming) if (!once.some((o) => sameParty(o.party, u.party) && o.amount_paise === u.amount_paise && o.due === u.due)) once.push(u);
	return once;
}
/**
* Set aside on the 1st: each monthly payment not yet paid this month. An announced amount stands
* where the bank gave one ("to be debited", "is due on"); else last month's.
*/
function setAside(entries, upcoming, rules, today) {
	const start = firstOf(today);
	const end = lastOf(today);
	const lastStart = addMonths(start, -1);
	const out = (e) => e.direction === "out" && !isTransfer(e);
	const thisMonth = entries.filter((e) => out(e) && e.date >= start && e.date <= today);
	const items = [];
	for (const u of announcedOnce(upcoming)) {
		if (u.due < start || u.due > end) continue;
		if (!thisMonth.some((e) => sameParty(e.party, u.party) && daysBetween(e.date, u.due) <= EARLY_DAYS && daysBetween(u.due, e.date) <= LATE_DAYS)) items.push({
			party: u.party,
			paise: u.amount_paise,
			due: u.due,
			announced: true
		});
	}
	const payees = [];
	for (const e of entries) {
		if (e.date < lastStart || e.date >= start || !isMonthly(e, rules)) continue;
		const had = payees.find((p) => sameParty(p.party, e.party));
		if (!had) payees.push({
			party: e.party,
			paise: e.amount_paise,
			date: e.date
		});
		else {
			had.paise += e.amount_paise;
			if (e.date > had.date) had.date = e.date;
		}
	}
	for (const p of payees) {
		if (items.some((i) => sameParty(i.party, p.party))) continue;
		if (thisMonth.some((e) => sameParty(e.party, p.party) && isMonthly(e, rules))) continue;
		items.push({
			party: p.party,
			paise: p.paise,
			due: addMonths(p.date, 1),
			announced: false
		});
	}
	return items.sort((a, b) => a.due.localeCompare(b.due) || a.party.localeCompare(b.party));
}
function month(args) {
	const { entries, upcoming, rules, budget, today } = args;
	const roles = args.roles ?? rolesOf(entries, rules, args.cardInUse);
	const start = firstOf(today);
	const thisMonth = entries.filter((e) => e.date >= start && e.date <= today);
	const sum = (role) => thisMonth.reduce((total, e) => roles.get(e.id) === role ? total + e.amount_paise : total, 0);
	const total = spent(thisMonth, roles);
	const oneOffs = spent(thisMonth.filter((e) => e.one_off === true), roles);
	const aside = setAside(entries.filter((e) => roles.get(e.id) === "spend"), upcoming, rules, today);
	const goals = (args.goals ?? []).map((g) => goalMonth(g, today));
	const kept = aside.reduce((sum, a) => sum + a.paise, 0) + goals.reduce((sum, g) => sum + g.share, 0);
	const daysLeft = daysBetween(today, lastOf(today)) + 1;
	const left = budget === null ? null : budget - (total - oneOffs) - kept;
	const perDay = left === null ? null : left > 0 ? Math.floor(left / daysLeft / 100) * 100 : 0;
	const later = announcedOnce(upcoming).filter((u) => u.due > lastOf(today)).sort((a, b) => a.due.localeCompare(b.due)).map((u) => ({
		party: u.party,
		paise: u.amount_paise,
		due: u.due,
		announced: true
	}));
	return {
		spent: total,
		oneOffs,
		moneyIn: sum("income") + sum("person"),
		transfers: sum("transfer"),
		aside,
		goals,
		setAside: kept,
		later,
		left,
		perDay,
		daysLeft
	};
}
/** Kinds that never count against a day's pace, with monthly payments and one-offs. */
var OFF_PACE = ["emi", "charge"];
/**
* Today's spend, once it passes what "a day" allowed this morning: no monthly payments, EMIs,
* charges or one-offs, less what came back today. Null within pace, or without a budget.
*/
function overPace(args) {
	const { entries, upcoming, rules, budget, today, cardInUse, goals } = args;
	const allowed = month({
		entries: entries.filter((e) => e.date < today),
		upcoming,
		rules,
		budget,
		today,
		cardInUse,
		goals
	}).perDay;
	if (allowed === null) return null;
	const total = spent(entries.filter((e) => e.date === today && !e.one_off && !isMonthly(e, rules) && !OFF_PACE.includes(e.kind)), rolesOf(entries, rules, cardInUse));
	return total > allowed ? {
		spent: total,
		allowed
	} : null;
}
/** The category the habit tracker reads its spending from. */
var HABIT_CATEGORY = "Smokes & drinks";
/** Spending from one day to another, both included, less what came back: in all, and by category. */
function spendIn(entries, rules, roles, from, to) {
	const these = entries.filter((e) => e.date >= from && e.date <= to);
	const byCategory = /* @__PURE__ */ new Map();
	for (const e of these) {
		const role = roles.get(e.id);
		const sign = role === "spend" ? 1 : role === "refund" || role === "settles" ? -1 : 0;
		if (!sign) continue;
		const category = categoryOf(role === "settles" ? entries.find((p) => p.id === e.settles) ?? e : e, rules);
		byCategory.set(category, (byCategory.get(category) ?? 0) + sign * e.amount_paise);
	}
	return {
		total: spent(these, roles),
		byCategory
	};
}
/** The week to today against the week before, and where most of it went. */
function week(entries, rules, today, cardInUse = false) {
	const roles = rolesOf(entries, rules, cardInUse);
	const these = spendIn(entries, rules, roles, addDays(today, -6), today);
	const [top] = [...these.byCategory].filter(([, paise]) => paise > 0).sort((a, b) => b[1] - a[1]);
	return {
		spent: these.total,
		before: spendIn(entries, rules, roles, addDays(today, -13), addDays(today, -7)).total,
		top: top ? {
			category: top[0],
			paise: top[1]
		} : null
	};
}
/** Over this, a spend asks once whether it's a one-off. */
var ASK_OVER = 15e5;
/** A spend over ₹15,000 that isn't monthly and hasn't been answered yet. */
function asksOneOff(e, rules) {
	return e.direction === "out" && !isTransfer(e) && e.amount_paise > 15e5 && e.one_off === null && !isMonthly(e, rules);
}
/**
* Every standing instruction and mandate still running, and every payment marked monthly that
* no mandate covers, each with its monthly cost and next due day.
*/
function recurring(args) {
	const { subscriptions, entries, upcoming, rules, today } = args;
	const latest = (party, monthlyOnly) => entries.filter((e) => e.direction === "out" && sameParty(e.party, party) && (!monthlyOnly || isMonthly(e, rules))).reduce((a, e) => !a || e.date > a.date ? e : a, null);
	const announced = (party) => upcoming.filter((u) => u.due >= today && sameParty(u.party, party)).reduce((a, u) => !a || u.due < a ? u.due : a, null);
	/** After the last payment, the first due day from this month on: one this month stays, paid or not. */
	const after = (last, every) => {
		if (!last || !every) return null;
		let next = addMonths(last.date, every === "year" ? 12 : 1);
		while (next < firstOf(today)) next = addMonths(next, every === "year" ? 12 : 1);
		return next;
	};
	const lines = [];
	for (const s of subscriptions) {
		if (s.ended_on || s.ends && s.ends < today) continue;
		const last = latest(s.party, false);
		const every = s.frequency === "yearly" ? "year" : s.frequency === "monthly" ? "month" : null;
		const paid = last?.amount_paise ?? (s.currency === "INR" ? s.max_amount : null);
		lines.push({
			party: s.party,
			paid,
			every,
			perMonth: paid === null ? null : every === "year" ? Math.round(paid / 12) : paid,
			next: announced(s.party) ?? after(last, every) ?? (s.starts && s.starts >= today ? s.starts : null),
			ceiling: s.max_amount === null ? null : {
				currency: s.currency,
				amount: s.max_amount
			}
		});
	}
	for (const e of entries) {
		if (!isMonthly(e, rules) || lines.some((l) => sameParty(l.party, e.party))) continue;
		const last = latest(e.party, true);
		lines.push({
			party: e.party,
			paid: last.amount_paise,
			every: "month",
			perMonth: last.amount_paise,
			next: announced(e.party) ?? after(last, "month"),
			ceiling: null
		});
	}
	return lines.sort((a, b) => (a.next ?? "9999").localeCompare(b.next ?? "9999") || a.party.localeCompare(b.party));
}
/** "₹1,50,000", or "₹2,003.60" when there are paise. */
function rupees(paise) {
	const whole = paise % 100 === 0;
	return `₹${(paise / 100).toLocaleString("en-IN", {
		minimumFractionDigits: whole ? 0 : 2,
		maximumFractionDigits: 2
	})}`;
}
//#endregion
export { ASK_OVER, CATCH_ALL, DEFAULT_CATEGORIES, HABIT_CATEGORY, addMonths, asksOneOff, categoryOf, goalMonth, hasCategory, isCardBill, isMonthly, isTransfer, isTransferKind, month, overPace, paidBack, people, personOf, readGoals, recurring, retimeGoal, rolesOf, ruleFor, rupees, setAside, spendIn, spent, teach, week };
