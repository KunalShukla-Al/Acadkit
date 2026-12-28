import { PGlite } from "@electric-sql/pglite";
import { beforeAll, describe, expect, it } from "vitest";
import { sqlRunner } from "../sql/runner";
import type { Runner, SqlProblem } from "../types";
import { problemFaults } from "./check";
import { DBMS } from "./dbms";

let sql: Runner;
beforeAll(async () => {
  sql = sqlRunner(await PGlite.create());
}, 30_000);
const problem = (id: string) => DBMS.find((p) => p.id === id) as SqlProblem;
const passes = async (id: string, code: string) => (await sql.check(problem(id), code)).cases.every((c) => c.pass);
const why = async (id: string, code: string) => {
  const c = (await sql.check(problem(id), code)).cases.find((x) => !x.pass);
  return c?.error?.text ?? c?.why;
};

describe("DBMS's SQL and PL/SQL", () => {
  it.each(DBMS.map((p) => [p.id, p] as const))("%s", async (_id, p) => {
    expect(await problemFaults(p, sql)).toEqual([]);
  });
});

describe("other right answers", () => {
  it.each([
    ["sql-second", "SELECT itemname, price FROM items i WHERE 1 = (SELECT COUNT(DISTINCT price) FROM items WHERE price > i.price)"],
    ["sql-above", "select ENAME, SALARY from EMP where SALARY > (select avg(SALARY) from EMP)"],
    ["sql-union", "SELECT eno FROM workson WHERE pno = 101 UNION SELECT eno FROM emp WHERE title = 'Manager';"],
    ["sql-minus", "SELECT eno FROM emp EXCEPT SELECT eno FROM workson"],
    ["sql-minus", "SELECT e.eno FROM emp e LEFT JOIN workson w ON e.eno = w.eno WHERE w.eno IS NULL;"],
    ["sql-in", "SELECT DISTINCT e.ename FROM emp e, workson w, proj p, dept d WHERE e.eno = w.eno AND w.pno = p.pno AND p.dno = d.dno AND d.dname = 'Research'"],
    ["sql-create", "create table EMPLOYEE (empid integer, name varchar2(25) not null, department varchar2(20), salary number check (salary > 0), constraint pk primary key (empid));"],
    ["sql-foreign", "CREATE TABLE department (dno INT, dname VARCHAR(20), PRIMARY KEY (dno));\nCREATE TABLE employee (eno INT PRIMARY KEY, ename VARCHAR(20), dno INT, FOREIGN KEY (dno) REFERENCES department (dno) ON DELETE CASCADE);"],
    // The same work in MySQL's way.
    ["pl-triggercheck", "DELIMITER //\nCREATE TRIGGER no_cut BEFORE UPDATE ON emp FOR EACH ROW\nBEGIN\n  IF NEW.salary < OLD.salary THEN\n    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'No cuts';\n  END IF;\nEND //\nDELIMITER ;"],
    ["pl-procedure", "DELIMITER $$\nCREATE PROCEDURE raise_salary(IN p_eno INT, IN p_percent INT)\nBEGIN\n  UPDATE emp SET salary = salary * (1 + p_percent / 100.0) WHERE eno = p_eno;\nEND $$\nDELIMITER ;"],
    ["pl-cursorfor", "DECLARE\n  CURSOR c IS SELECT dno, dname FROM dept ORDER BY dno;\n  n NUMBER;\nBEGIN\n  FOR r IN c LOOP\n    SELECT COUNT(*) INTO n FROM emp WHERE dno = r.dno;\n    dbms_output.put_line(r.dname || ' has ' || n);\n  END LOOP;\nEND;\n/"],
  ])("%s", async (id, code) => {
    expect(await why(id, code)).toBeUndefined();
  });
});

describe("PL/SQL's printing", () => {
  it("keeps quotes and semicolons inside the text", async () => {
    const { output, error } = await sql.run(problem("pl-cursorfor"), "BEGIN\n  dbms_output.put_line('it''s, ' || 'done');\n  dbms_output.put_line('''quoted''; twice');\nEND;\n/", "");
    expect(error).toBeUndefined();
    expect(output.trim()).toBe("it's, done\n'quoted'; twice");
  });
});

describe("wrong answers", () => {
  it("says what is different", async () => {
    expect(await why("sql-order", "SELECT ename, title, salary FROM emp ORDER BY ename")).toBe("The rows are right, and their order isn't. Check ORDER BY");
    expect(await why("sql-where", "SELECT ename FROM emp")).toBe("Your result has 1 column, and it should have 2: ename, salary");
    expect(await why("sql-where", "SELECT salary, ename FROM emp WHERE title IN ('Analyst', 'Manager') AND salary > 55000")).toContain("columns are in another order");
    expect(await why("sql-group", "SELECT dno, COUNT(*), AVG(salary) FROM emp GROUP BY dno")).toBe("Your result has 4 rows, and it should have 3");
    expect(await why("sql-update", "UPDATE emp SET salary = salary * 1.1")).toBe("Your code doesn't show a result. End with a SELECT");
  });

  it("catches an answer that fits only the rows shown", async () => {
    expect(await passes("sql-null", "SELECT ename FROM emp WHERE eno = 8")).toBe(false);
    expect(await passes("sql-second", "SELECT itemname, price FROM items WHERE price = 250")).toBe(false);
  });

  it("catches a rule that was left out", async () => {
    expect(await why("sql-create", "CREATE TABLE employee (empid INT PRIMARY KEY, name VARCHAR(30), department VARCHAR(20), salary INT CHECK (salary > 0))")).toBe("This should be refused, and it was allowed");
    expect(await passes("pl-trigger", "CREATE TABLE salary_log (eno INT, old_salary INT, new_salary INT);")).toBe(false);
  });

  it("puts an error on its line", async () => {
    const { error } = await sql.run(problem("sql-where"), "SELECT ename\nFROM emp\nWHERE salry > 5;", "");
    expect(error?.line).toBe(3);
    expect(error?.text).toContain("salry");
  });
});
