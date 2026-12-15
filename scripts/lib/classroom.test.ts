import { describe, expect, it } from "vitest";
import { classroomMaterial, classroomSuggestion, codeOf, dueOf, postLink, readClassroom, testOf, CLASSROOM_SOURCE } from "./classroom.mjs";
import { deadlineKey } from "./suggestions.mjs";

const SENT = "2027-01-12T04:00:00.000Z"; // 9:30 AM in India
const NOW = new Date(SENT);
const subjects = [
  { code: "21CSC204J", name: "Design and Analysis of Algorithms", short_name: "DAA" },
  { code: "21MAB204T", name: "Probability and Queueing Theory", short_name: null },
];
const email = (subject: string, body: string) => ({ subject, at: SENT, messageId: "<1@classroom.google.com>", body });

describe("dueOf", () => {
  it("reads Classroom's due line, month first or day first, with or without a time", () => {
    expect(dueOf("Lab 3 Due Jan 15, 11:30 AM Submit the record", SENT)).toEqual({ due: "2027-01-15T11:30:00+05:30", said: "Due Jan 15, 11:30 AM" });
    expect(dueOf("Due: Fri, 15 Jan 2027", SENT)).toEqual({ due: "2027-01-15T23:59:00+05:30", said: "Due Fri, 15 Jan 2027" });
    expect(dueOf("Due tomorrow, 9 PM", SENT)).toEqual({ due: "2027-01-13T21:00:00+05:30", said: "Due tomorrow, 9 PM" });
    expect(dueOf("Due Jan 20 at 17:00", SENT)?.due).toBe("2027-01-20T17:00:00+05:30");
  });

  it("puts a January due date from a December email in the new year", () => {
    expect(dueOf("Due Jan 8", "2026-12-20T06:00:00.000Z")?.due).toBe("2027-01-08T23:59:00+05:30");
    expect(dueOf("Due Dec 28", "2026-12-20T06:00:00.000Z")?.due).toBe("2026-12-28T23:59:00+05:30");
  });

  it("skips a 'due' that isn't a date, and finds none in a post without one", () => {
    expect(dueOf("Postponed due to rain. Due Jan 18", SENT)?.due).toBe("2027-01-18T23:59:00+05:30");
    expect(dueOf("No due date", SENT)).toBeNull();
  });
});

describe("codeOf", () => {
  it("takes the code in the class name, else the one subject the name holds, else a code in the body", () => {
    expect(codeOf("DAA 21CSC204J: Sem-4 / A", "", subjects)).toBe("21CSC204J");
    expect(codeOf("DAA - Sem 4 - Section A", "", subjects)).toBe("21CSC204J");
    expect(codeOf("Probability and Queueing Theory (2027)", "", subjects)).toBe("21MAB204T");
    expect(codeOf("Sem 4 lab", "For 21MAB204T students", subjects)).toBe("21MAB204T");
    expect(codeOf("Sem 4 lab", "", subjects)).toBeNull();
  });
});

describe("readClassroom", () => {
  it("reads an assignment into a deadline suggestion that says where it came from", () => {
    const post = readClassroom(
      email(
        'New assignment: "Lab 3 record"',
        "Notification settings DAA 21CSC204J: Sem-4 / A NEW ASSIGNMENT Due Jan 15, 11:59 PM Lab 3 record Write up experiment 3. Open"
      ),
      subjects,
      NOW
    );
    expect(post).toMatchObject({ kind: "assignment", title: "Lab 3 record", className: "DAA 21CSC204J: Sem-4 / A", code: "21CSC204J", due: "2027-01-15T23:59:00+05:30" });
    const deadline = { subject_code: "21CSC204J", label: "Lab 3 record", type: "lab", due_date: "2027-01-15T23:59:00+05:30" };
    expect(classroomSuggestion(post, "0000")).toEqual({
      device_id: "0000",
      key: deadlineKey(deadline),
      kind: "deadline",
      payload: { ...deadline, max_marks: null, moved_from: null },
      source: `${CLASSROOM_SOURCE} · DAA 21CSC204J: Sem-4 · A`,
      evidence: "Due Jan 15, 11:59 PM",
    });
  });

  it("reads a test an announcement dates into an exam suggestion", () => {
    const said = readClassroom(email('New announcement: "CT-1 on Monday"', "Notification settings DAA NEW ANNOUNCEMENT CT-1 is on Monday, 2 PM."), subjects, NOW);
    expect(said).toMatchObject({ kind: "announcement", className: "DAA", code: "21CSC204J", due: null, test: { label: "CT-1", due: "2027-01-18T14:00:00+05:30" } });
    const deadline = { subject_code: "21CSC204J", label: "CT-1", type: "exam", due_date: "2027-01-18T14:00:00+05:30" };
    expect(classroomSuggestion(said, "0000")).toMatchObject({ key: deadlineKey(deadline), payload: deadline, evidence: "CT-1 is on Monday, 2 PM" });
  });

  it("keeps an announcement without a dated test, or work without a due date, as a post with no suggestion", () => {
    const said = readClassroom(email('New announcement: "Lab timings"', "Notification settings DAA NEW ANNOUNCEMENT Labs move to 2 PM from Monday."), subjects, NOW);
    expect(said).toMatchObject({ kind: "announcement", test: null });
    expect(classroomSuggestion(said, "0000")).toBeNull();
    const open = readClassroom(email('New assignment: "Reading"', "Notification settings DAA NEW ASSIGNMENT No due date Reading"), subjects, NOW);
    expect(classroomSuggestion(open, "0000")).toBeNull();
  });

  it("keeps an email in a shape it hasn't seen, unread", () => {
    expect(readClassroom(email("Your class summary", "Notification settings …"), subjects, NOW)).toMatchObject({ kind: "other", title: "Your class summary", due: null });
  });
});

describe("testOf", () => {
  it("names the test the way SRM does and dates it, 9:30 AM unless a time is given", () => {
    expect(testOf("CT-1 will be held on 25 Jan in the class hour.", SENT)).toEqual({ label: "CT-1", due: "2027-01-25T09:30:00+05:30", said: "CT-1 will be held on 25 Jan" });
    expect(testOf("Cycle Test 2 on 25/01 at 10.30 am", SENT)).toMatchObject({ label: "Cycle test 2", due: "2027-01-25T10:30:00+05:30" });
    expect(testOf("FT-II is scheduled for January 28th, 2027 at 2 PM", SENT)).toMatchObject({ label: "FT-II", due: "2027-01-28T14:00:00+05:30" });
    expect(testOf("Quiz 2 on 30.01.2027", SENT)).toMatchObject({ label: "Quiz 2", due: "2027-01-30T09:30:00+05:30" });
    expect(testOf("Model exam from 3rd of May", SENT)).toMatchObject({ label: "Model exam", due: "2027-05-03T09:30:00+05:30" });
  });

  it("counts a relative day or a weekday from the email's day", () => {
    expect(testOf("Quiz tomorrow on unit 1", SENT)?.due).toBe("2027-01-13T09:30:00+05:30");
    // 12 Jan 2027 is a Tuesday: a bare "Tuesday" is next week's.
    expect(testOf("Surprise test on Tuesday", SENT)?.due).toBe("2027-01-19T09:30:00+05:30");
  });

  it("skips a test that has passed, the date of its marks, a time that looks like a date, and a date with no test", () => {
    expect(testOf("CT-1 was on 5 Jan", SENT)).toBeNull();
    expect(testOf("CT-1 marks will be out on 20 Jan", SENT)).toBeNull();
    expect(testOf("Quiz 3 at 10.10 am", SENT)).toBeNull();
    expect(testOf("Submit by 25 Jan", SENT)).toBeNull();
  });
});

describe("postLink", () => {
  it("finds the post's page, as it is or inside a redirect, without its tracking", () => {
    expect(postLink(["https://classroom.google.com/c/AAA/m/BBB/details?hl=en&utm_source=email"])).toBe("https://classroom.google.com/c/AAA/m/BBB/details");
    expect(postLink([`https://notifications.google.com/g/p/x?url=${encodeURIComponent("https://classroom.google.com/c/AAA/m/BBB/details")}`])).toBe(
      "https://classroom.google.com/c/AAA/m/BBB/details"
    );
  });

  it("takes a post's page over the class's, and nothing outside Classroom", () => {
    expect(postLink(["https://classroom.google.com/c/AAA", "https://classroom.google.com/c/AAA/m/BBB/details"])).toBe("https://classroom.google.com/c/AAA/m/BBB/details");
    expect(postLink(["https://classroom.google.com/c/AAA"])).toBe("https://classroom.google.com/c/AAA");
    expect(postLink(["https://evil.test/classroom.google.com/c/AAA", "https://classroom.google.com/u/0/h"])).toBeNull();
    expect(postLink(undefined)).toBeNull();
  });
});

describe("classroomMaterial", () => {
  it("keeps a material as a row for its subject's page, with the link into Classroom", () => {
    const post = readClassroom(
      { ...email('New material: "Unit 2 notes"', "Notification settings DAA 21CSC204J: Sem-4 / A NEW MATERIAL Unit 2 notes Open"), links: ["https://classroom.google.com/c/AAA/m/BBB/details"] },
      subjects,
      NOW
    );
    expect(classroomMaterial(post, "0000")).toEqual({
      device_id: "0000",
      message_id: "<1@classroom.google.com>",
      kind: "material",
      subject_code: "21CSC204J",
      class_name: "DAA 21CSC204J: Sem-4 / A",
      title: "Unit 2 notes",
      link: "https://classroom.google.com/c/AAA/m/BBB/details",
      posted_at: SENT,
    });
  });

  it("keeps nothing for an assignment or an announcement", () => {
    const work = readClassroom(email('New assignment: "Lab 3"', "Notification settings DAA NEW ASSIGNMENT Due Jan 15 Lab 3"), subjects, NOW);
    expect(classroomMaterial(work, "0000")).toBeNull();
  });
});
