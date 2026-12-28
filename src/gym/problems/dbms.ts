import type { SqlProblem } from "../types";

type Parts = Omit<SqlProblem, "lang" | "starter" | "judge"> & Partial<Pick<SqlProblem, "starter" | "judge">>;
const q = (p: Parts): SqlProblem => ({ starter: "-- Write your query here\n", judge: /order by/i.test(p.answer) ? "sorted" : "rows", ...p, lang: "sql" });

const MORE_COMPANY = `INSERT INTO dept VALUES (50, 'Stores', 9);
INSERT INTO emp VALUES (9, 'Imran', 'Manager', 75000, 50), (10, 'Jaya', 'Analyst', 41000, 30), (11, 'Kiran', 'Clerk', 30000, 50), (12, 'Lata', 'Trainee', 58000, 20);
INSERT INTO proj VALUES (105, 'Audit', 100000, 10), (106, 'Drone', 700000, 20);
INSERT INTO workson VALUES (9, 105, 'Lead', 11), (10, 104, 'Data', 7), (12, 106, 'Model', 40), (12, 102, 'Data', 10), (3, 106, 'Audit', 2);`;
const MORE_STUDENTS = `INSERT INTO students VALUES (106, 'Farah', 21, 'EC'), (107, 'Gopal', 22, 'CS'), (108, 'Hema', 24, 'ME');
INSERT INTO marks VALUES (105, 'OS', 95), (106, 'DBMS', 92), (107, 'DBMS', 60), (107, 'OS', 90), (106, 'OS', 81);`;
const MORE_ORDERS = `INSERT INTO orders VALUES (6, 'Deepa', 'Desk', 3, 400), (7, 'Charlie', 'Laptop', 1, 900), (8, 'Deepa', 'Mouse', 1, 25), (9, 'Alice', 'Mouse', 4, 20);`;
const MORE_ITEMS = `INSERT INTO items VALUES (6, 'Jam', 250, 10, DATE '2026-10-01'), (7, 'Tea', 480, 20, DATE '2028-01-01'), (8, 'Salt', 20, 30, DATE '2030-01-01'), (9, 'Saffron', 900, 2, DATE '2027-05-01');`;
const MORE_PUMP = `INSERT INTO nozzle VALUES (32, 3);
INSERT INTO sale VALUES (7, 12, DATE '2027-01-06', 35, 'Cash'), (8, 11, DATE '2027-01-07', 8, 'UPI'), (9, 21, DATE '2027-01-07', 90, 'Card');`;

export const DBMS: SqlProblem[] = [
  // Making tables
  q({
    id: "sql-create", unit: 3, title: "Create a table with constraints", papers: 3,
    ask: "Create employee(empid, name, department, salary). empid is the primary key, name can't be empty, department is at most 20 letters, and salary must be more than 0.",
    starter: "CREATE TABLE employee (\n  \n);\n",
    judge: "after",
    after: [
      "INSERT INTO employee VALUES (1, 'Asha', 'HR', 30000)",
      "INSERT INTO employee VALUES (1, 'Ravi', 'IT', 40000)",
      "INSERT INTO employee VALUES (2, NULL, 'IT', 40000)",
      "INSERT INTO employee VALUES (3, 'Meera', 'IT', 0)",
      "INSERT INTO employee VALUES (4, 'John', 'A department name much too long', 100)",
      "SELECT empid, name, department, salary FROM employee",
    ],
    answer: `CREATE TABLE employee (
  empid INT PRIMARY KEY,
  name VARCHAR(30) NOT NULL,
  department VARCHAR(20),
  salary NUMBER(10, 2) CHECK (salary > 0)
);
`,
    hints: ["Each column is name, type, then its rules: empid INT PRIMARY KEY.", "The rule for salary is CHECK (salary > 0). NOT NULL goes after the type of name.", "Commas go between the columns, and there is none after the last."],
    exam: "PRIMARY KEY already means unique and not null.",
  }),
  q({
    id: "sql-foreign", unit: 3, title: "Two tables joined by a foreign key", papers: 2,
    ask: "Create department(dno, dname) and employee(eno, ename, dno). The numbers are the primary keys, and employee.dno must be a department that exists. Deleting a department should delete its employees.",
    starter: "CREATE TABLE department (\n  \n);\n\nCREATE TABLE employee (\n  \n);\n",
    judge: "after",
    after: [
      "INSERT INTO department VALUES (10, 'HR'), (20, 'IT')",
      "INSERT INTO employee VALUES (1, 'Asha', 10), (2, 'Ravi', 20)",
      "INSERT INTO employee VALUES (3, 'Meera', 99)",
      "DELETE FROM department WHERE dno = 10",
      "SELECT eno, ename, dno FROM employee",
    ],
    answer: `CREATE TABLE department (
  dno INT PRIMARY KEY,
  dname VARCHAR(20)
);

CREATE TABLE employee (
  eno INT PRIMARY KEY,
  ename VARCHAR(20),
  dno INT REFERENCES department(dno) ON DELETE CASCADE
);
`,
    hints: ["Create department first, because employee points to it.", "dno INT REFERENCES department(dno) makes the foreign key.", "ON DELETE CASCADE at the end removes the employees along with their department."],
    exam: "Without ON DELETE CASCADE, deleting a department that has employees is refused.",
  }),
  q({
    id: "sql-insert", unit: 3, title: "Insert rows", papers: 4,
    ask: "Add two employees: 9, Imran, Clerk, 31000 in department 10, and 10, Jaya, Trainee, with no salary or department yet. Then show the number, name and salary of everyone, by number.",
    tables: "company",
    answer: `INSERT INTO emp VALUES (9, 'Imran', 'Clerk', 31000, 10);
INSERT INTO emp (eno, ename, title) VALUES (10, 'Jaya', 'Trainee');
SELECT eno, ename, salary FROM emp ORDER BY eno;
`,
    hints: ["INSERT INTO emp VALUES (…) needs every column, in order.", "To leave some out, name the ones you give: INSERT INTO emp (eno, ename, title) VALUES (…). The others become NULL.", "Text goes in single quotes."],
  }),
  q({
    id: "sql-update", unit: 3, title: "Update some rows",
    ask: "Give everyone in department 20 a 10% raise. Then show the number and salary of every employee, by number.",
    tables: "company", more: MORE_COMPANY,
    answer: `UPDATE emp SET salary = salary * 1.10 WHERE dno = 20;
SELECT eno, salary FROM emp ORDER BY eno;
`,
    hints: ["UPDATE emp SET salary = … WHERE …", "Without the WHERE, everyone gets the raise."],
  }),
  q({
    id: "sql-delete", unit: 3, title: "Delete what has expired", papers: 1,
    ask: "Delete the items that expired before 1 January 2027. Then show the names that are left, in alphabetical order.",
    tables: "items", more: MORE_ITEMS,
    answer: `DELETE FROM items WHERE expiry < DATE '2027-01-01';
SELECT itemname FROM items ORDER BY itemname;
`,
    hints: ["DELETE FROM items WHERE … has no column list.", "Write a date as DATE '2027-01-01' and compare it with <."],
    exam: "DELETE removes chosen rows and can be rolled back. TRUNCATE empties the table, and DROP removes the table itself.",
  }),
  q({
    id: "sql-alter", unit: 3, title: "Change a table",
    ask: "In items, add a column brand of up to 20 letters, make itemname up to 50 letters, and stop price from being below 0.",
    tables: "items", starter: "ALTER TABLE items ",
    judge: "after",
    after: [
      "INSERT INTO items (itemid, itemname, price, brand) VALUES (20, 'Cold pressed groundnut oil, one litre tin', 300, 'Farm')",
      "INSERT INTO items (itemid, itemname, price) VALUES (21, 'Soap', -5)",
      "SELECT itemid, brand FROM items WHERE itemid = 20",
    ],
    answer: `ALTER TABLE items ADD brand VARCHAR(20);
ALTER TABLE items MODIFY itemname VARCHAR(50);
ALTER TABLE items ADD CONSTRAINT price_ok CHECK (price >= 0);
`,
    hints: ["Three ALTER TABLE statements are the easiest way.", "ADD for a new column, MODIFY for a bigger one, ADD CONSTRAINT name CHECK (…) for the rule."],
  }),
  q({
    id: "sql-checkprice", unit: 3, title: "A rule across two columns", papers: 2,
    ask: "Create product(pid, name, mrp, price). pid is the primary key, no two products share a name, and price must be more than 0 and not more than mrp.",
    starter: "CREATE TABLE product (\n  \n);\n",
    judge: "after",
    after: ["INSERT INTO product VALUES (1, 'Pen', 20, 18)", "INSERT INTO product VALUES (2, 'Pen', 30, 25)", "INSERT INTO product VALUES (3, 'Book', 50, 60)", "INSERT INTO product VALUES (4, 'Bag', 50, 0)", "INSERT INTO product VALUES (5, 'Ink', 40, 40)", "SELECT pid, name FROM product ORDER BY pid"],
    answer: `CREATE TABLE product (
  pid INT PRIMARY KEY,
  name VARCHAR(30) UNIQUE,
  mrp NUMBER(8, 2),
  price NUMBER(8, 2),
  CHECK (price > 0 AND price <= mrp)
);
`,
    hints: ["UNIQUE after a column stops the same value twice.", "A rule that uses two columns goes on its own line at the end: CHECK (price > 0 AND price <= mrp)."],
  }),

  // One table
  q({
    id: "sql-where", unit: 3, title: "Choose rows and columns",
    ask: "Show the name and salary of every analyst or manager who earns more than 55000.",
    tables: "company", more: MORE_COMPANY,
    answer: "SELECT ename, salary FROM emp WHERE title IN ('Analyst', 'Manager') AND salary > 55000;\n",
    hints: ["SELECT the columns, FROM the table, WHERE the condition.", "title IN ('Analyst', 'Manager') is shorter than two ORs. If you do use OR, put brackets around it."],
  }),
  q({
    id: "sql-like", unit: 3, title: "Search by a pattern",
    ask: "Show the names of employees whose name has an i as the second letter, or ends in a.",
    tables: "company", more: MORE_COMPANY,
    answer: "SELECT ename FROM emp WHERE ename LIKE '_i%' OR ename LIKE '%a';\n",
    hints: ["In LIKE, _ is exactly one letter and % is any number of letters.", "The second letter is i: '_i%'."],
  }),
  q({
    id: "sql-null", unit: 3, title: "Find what is missing",
    ask: "Show the names of employees who have no department.",
    tables: "company", more: "INSERT INTO emp VALUES (13, 'Mohan', 'Clerk', 100, NULL);",
    answer: "SELECT ename FROM emp WHERE dno IS NULL;\n",
    hints: ["NULL is never equal to anything, so = NULL finds nothing.", "Use IS NULL."],
  }),
  q({
    id: "sql-order", unit: 3, title: "Sort by two things",
    ask: "Show the name, title and salary of every employee, by title from A to Z, and within a title the highest paid first. If the pay is equal, sort by name.",
    tables: "company", more: MORE_COMPANY,
    answer: "SELECT ename, title, salary FROM emp ORDER BY title, salary DESC, ename;\n",
    hints: ["ORDER BY takes several columns, separated by commas.", "DESC belongs only to the column in front of it."],
  }),
  q({
    id: "sql-aggregate", unit: 3, title: "Aggregate functions", papers: 2,
    ask: "In one row, show how many employees there are, their total salary, and the highest and the lowest salary.",
    tables: "company", more: MORE_COMPANY,
    answer: "SELECT COUNT(*), SUM(salary), MAX(salary), MIN(salary) FROM emp;\n",
    hints: ["COUNT, SUM, MAX and MIN each give one value for the whole table.", "COUNT(*) counts rows. COUNT(dno) would skip the rows where dno is NULL."],
    exam: "The five to list are COUNT, SUM, AVG, MIN and MAX.",
  }),
  q({
    id: "sql-group", unit: 3, title: "Group by",
    ask: "For each department number, show how many employees it has and their average salary. Leave out employees with no department.",
    tables: "company", more: MORE_COMPANY,
    answer: "SELECT dno, COUNT(*), AVG(salary) FROM emp WHERE dno IS NOT NULL GROUP BY dno;\n",
    hints: ["GROUP BY dno makes one row for each department.", "Filter out the empty ones with WHERE, before the grouping."],
    exam: "Every column in SELECT must be in GROUP BY or inside an aggregate function.",
  }),
  q({
    id: "sql-having", unit: 3, title: "Having",
    ask: "Show the titles held by at least two people, with the average salary of each.",
    tables: "company", more: MORE_COMPANY,
    answer: "SELECT title, AVG(salary) FROM emp GROUP BY title HAVING COUNT(*) >= 2;\n",
    hints: ["Group by title first.", "A condition on a whole group goes in HAVING, after GROUP BY."],
    exam: "WHERE picks rows before grouping, and HAVING picks groups after it.",
  }),
  q({
    id: "sql-totals", unit: 3, title: "Total value of the stock",
    ask: "Show each item's name and its stock value, price × quantity, under the heading stock_value. Highest first.",
    tables: "items", more: MORE_ITEMS,
    answer: "SELECT itemname, price * quantity AS stock_value FROM items ORDER BY stock_value DESC;\n",
    hints: ["You can do arithmetic in SELECT.", "AS gives the column a heading, and ORDER BY can use that heading."],
  }),
  q({
    id: "sql-case", unit: 3, title: "Grades with CASE",
    ask: "Show studentid, subject and a grade for every mark: 'O' for 90 or more, 'A' for 80 to 89, 'B' for 70 to 79, and 'C' below that.",
    tables: "students", more: MORE_STUDENTS,
    answer: `SELECT studentid, subject,
  CASE WHEN marks >= 90 THEN 'O'
       WHEN marks >= 80 THEN 'A'
       WHEN marks >= 70 THEN 'B'
       ELSE 'C' END AS grade
FROM marks;
`,
    hints: ["CASE WHEN … THEN … WHEN … THEN … ELSE … END is one column.", "The first condition that is true wins, so go from the top grade down."],
  }),

  // Joins
  q({
    id: "sql-join", unit: 3, title: "Inner join", papers: 5,
    ask: "Show each student's name with their subject and marks.",
    tables: "students", more: MORE_STUDENTS,
    answer: "SELECT s.name, m.subject, m.marks FROM students s JOIN marks m ON s.studentid = m.studentid;\n",
    hints: ["students s JOIN marks m ON … puts matching rows side by side.", "They match where s.studentid = m.studentid."],
    exam: "A student with no marks doesn't appear. That is what makes it an inner join.",
  }),
  q({
    id: "sql-left", unit: 3, title: "Left outer join", papers: 1,
    ask: "Show every student's name with their OS marks. A student with no OS marks should still appear, with an empty value.",
    tables: "students", more: MORE_STUDENTS,
    answer: "SELECT s.name, m.marks FROM students s LEFT JOIN marks m ON s.studentid = m.studentid AND m.subject = 'OS';\n",
    hints: ["LEFT JOIN keeps every row of the table on the left.", "Put m.subject = 'OS' in the ON part. In WHERE it would throw the empty rows away again."],
  }),
  q({
    id: "sql-full", unit: 3, title: "Full outer join", papers: 1,
    ask: "Show employee names beside their department names. Include employees with no department and departments with no employees.",
    tables: "company", more: MORE_COMPANY,
    answer: "SELECT e.ename, d.dname FROM emp e FULL OUTER JOIN dept d ON e.dno = d.dno;\n",
    hints: ["LEFT keeps all employees, RIGHT keeps all departments, and FULL keeps both."],
    exam: "MySQL has no FULL OUTER JOIN. There you write the left join, UNION, the right join.",
  }),
  q({
    id: "sql-three", unit: 3, title: "Join three tables", papers: 3,
    ask: "Show the employee name, project name and hours for everyone who works on a project.",
    tables: "company", more: MORE_COMPANY,
    answer: `SELECT e.ename, p.pname, w.hours
FROM workson w
JOIN emp e ON w.eno = e.eno
JOIN proj p ON w.pno = p.pno;
`,
    hints: ["workson sits between the other two, so start from it.", "Join emp on eno, then join proj on pno."],
  }),
  q({
    id: "sql-self", unit: 3, title: "Self join",
    ask: "Show pairs of employees in the same department, each pair once, with the smaller number first. Give both names.",
    tables: "company", more: MORE_COMPANY,
    answer: "SELECT a.ename AS first, b.ename AS second FROM emp a JOIN emp b ON a.dno = b.dno AND a.eno < b.eno;\n",
    hints: ["Use emp twice, with two short names, a and b.", "a.eno < b.eno stops a person pairing with themselves, and stops each pair coming twice."],
  }),
  q({
    id: "sql-manager", unit: 3, title: "Departments and their managers",
    ask: "Show each department's name and its manager's name. dept.mgreno holds the manager's employee number. Leave out departments with no manager.",
    tables: "company", more: MORE_COMPANY,
    answer: "SELECT d.dname, e.ename FROM dept d JOIN emp e ON d.mgreno = e.eno;\n",
    hints: ["The join isn't on dno this time.", "Match d.mgreno with e.eno."],
  }),
  q({
    id: "sql-joingroup", unit: 3, title: "Join, then group",
    ask: "For every department show its name and how many employees it has, including 0 for a department with none.",
    tables: "company", more: MORE_COMPANY,
    answer: "SELECT d.dname, COUNT(e.eno) FROM dept d LEFT JOIN emp e ON d.dno = e.dno GROUP BY d.dno, d.dname;\n",
    hints: ["Use a left join from dept, so that empty departments stay.", "COUNT(*) would give 1 for an empty department. COUNT(e.eno) gives 0, because it skips NULL."],
  }),
  q({
    id: "sql-topper", unit: 3, title: "Highest marks in each subject",
    ask: "For each subject show the name of the student with the highest marks, and those marks.",
    tables: "students", more: MORE_STUDENTS,
    answer: `SELECT m.subject, s.name, m.marks
FROM marks m JOIN students s ON s.studentid = m.studentid
WHERE m.marks = (SELECT MAX(marks) FROM marks x WHERE x.subject = m.subject);
`,
    hints: ["First think of the highest marks in one subject: SELECT MAX(marks) FROM marks WHERE subject = …", "Use that as a subquery, and tie its subject to the row outside: x.subject = m.subject."],
    exam: "This is a correlated subquery, because the inside uses a value from the row outside.",
  }),

  // Set operations
  q({
    id: "sql-union", unit: 3, title: "Union", papers: 1,
    ask: "In one list without repeats, show the numbers of employees who are managers by title or who work on project 101.",
    tables: "company", more: MORE_COMPANY,
    answer: "SELECT eno FROM emp WHERE title = 'Manager' UNION SELECT eno FROM workson WHERE pno = 101;\n",
    hints: ["Write the two queries, and put UNION between them.", "Both must give the same number of columns. UNION removes repeats, and UNION ALL keeps them."],
  }),
  q({
    id: "sql-intersect", unit: 3, title: "Intersect", papers: 1,
    ask: "With INTERSECT, show the numbers of employees who work on both project 101 and project 102.",
    tables: "company", more: "INSERT INTO workson VALUES (4, 101, 'Audit', 2), (1, 102, 'Data', 3);",
    answer: "SELECT eno FROM workson WHERE pno = 101 INTERSECT SELECT eno FROM workson WHERE pno = 102;\n",
    hints: ["WHERE pno = 101 AND pno = 102 finds nothing, because one row has one project.", "Find each group by itself, then take what is in both."],
  }),
  q({
    id: "sql-minus", unit: 3, title: "Minus", papers: 1,
    ask: "Show the numbers of employees who don't work on any project. Use MINUS (EXCEPT works too).",
    tables: "company", more: MORE_COMPANY,
    answer: "SELECT eno FROM emp MINUS SELECT eno FROM workson;\n",
    hints: ["All the employees, MINUS those who are in workson."],
    exam: "Oracle calls it MINUS, and standard SQL calls it EXCEPT.",
  }),

  // Subqueries
  q({
    id: "sql-above", unit: 3, title: "More than the average", papers: 3,
    ask: "Show the name and salary of employees who earn more than the average salary.",
    tables: "company", more: MORE_COMPANY,
    answer: "SELECT ename, salary FROM emp WHERE salary > (SELECT AVG(salary) FROM emp);\n",
    hints: ["WHERE salary > AVG(salary) isn't allowed.", "Work out the average in brackets: (SELECT AVG(salary) FROM emp)."],
  }),
  q({
    id: "sql-second", unit: 3, title: "Second highest", papers: 1,
    ask: "Show the name and price of the second most expensive item. If several share that price, show them all.",
    tables: "items", more: MORE_ITEMS,
    answer: `SELECT itemname, price FROM items
WHERE price = (SELECT MAX(price) FROM items WHERE price < (SELECT MAX(price) FROM items));
`,
    hints: ["The highest price is SELECT MAX(price) FROM items.", "The second highest is the highest of the prices below that.", "Then show the items at that price."],
  }),
  q({
    id: "sql-in", unit: 3, title: "Subquery with IN", papers: 3,
    ask: "Show the names of employees who work on a project of the Research department.",
    tables: "company", more: MORE_COMPANY,
    answer: `SELECT ename FROM emp WHERE eno IN (
  SELECT eno FROM workson WHERE pno IN (
    SELECT pno FROM proj WHERE dno = (SELECT dno FROM dept WHERE dname = 'Research')));
`,
    hints: ["Start at the inside: which department is Research, then which projects it has.", "Then find who is in workson for those projects.", "With a join you would need DISTINCT, because someone can work on two such projects."],
  }),
  q({
    id: "sql-correlated", unit: 3, title: "Correlated subquery", papers: 2,
    ask: "Show the name, department number and salary of employees who earn more than the average of their own department.",
    tables: "company", more: MORE_COMPANY,
    answer: `SELECT e.ename, e.dno, e.salary FROM emp e
WHERE e.salary > (SELECT AVG(x.salary) FROM emp x WHERE x.dno = e.dno);
`,
    hints: ["The average must change with each employee's department.", "Inside the brackets use another name, x, and tie it with x.dno = e.dno."],
    exam: "The inner query runs once for every row of the outer one.",
  }),
  q({
    id: "sql-exists", unit: 3, title: "Not exists",
    ask: "With NOT EXISTS, show the names of departments that have no projects.",
    tables: "company", more: MORE_COMPANY,
    answer: "SELECT d.dname FROM dept d WHERE NOT EXISTS (SELECT 1 FROM proj p WHERE p.dno = d.dno);\n",
    hints: ["EXISTS is true when the inner query finds at least one row.", "Inside, look for projects with the same dno as the department outside."],
  }),
  q({
    id: "sql-all", unit: 3, title: "Comparing with ALL",
    ask: "Show the names of employees who earn more than every clerk. Use ALL.",
    tables: "company", more: "INSERT INTO emp VALUES (14, 'Nita', 'Clerk', 56000, 10);",
    answer: "SELECT ename FROM emp WHERE salary > ALL (SELECT salary FROM emp WHERE title = 'Clerk');\n",
    hints: ["> ALL (…) means bigger than every value in the brackets. > ANY (…) means bigger than at least one."],
  }),
  q({
    id: "sql-division", unit: 3, title: "Works on every project",
    ask: "Show the names of employees who work on every project of department 20.",
    tables: "company", more: "INSERT INTO workson VALUES (5, 102, 'Data', 5);",
    answer: `SELECT e.ename FROM emp e WHERE NOT EXISTS (
  SELECT 1 FROM proj p WHERE p.dno = 20 AND NOT EXISTS (
    SELECT 1 FROM workson w WHERE w.eno = e.eno AND w.pno = p.pno));
`,
    hints: ["Turn it around: there is no project of department 20 that this person doesn't work on.", "That is two NOT EXISTS, one inside the other.", "Counting also works: the number of department 20 projects they are on equals the number there are."],
    exam: "This is the division operator of relational algebra.",
  }),

  // Views, transactions, permissions
  q({
    id: "sql-view", unit: 3, title: "A view of customer totals", papers: 1,
    ask: "Create a view customer_total with customername and total_amount, the sum of quantity × price of all their orders. Then show the customers whose total is over 700.",
    tables: "orders", more: MORE_ORDERS,
    starter: "CREATE VIEW customer_total AS\n  \n\n",
    answer: `CREATE VIEW customer_total AS
  SELECT customername, SUM(quantity * price) AS total_amount
  FROM orders GROUP BY customername;

SELECT * FROM customer_total WHERE total_amount > 700;
`,
    hints: ["CREATE VIEW name AS, then a normal SELECT.", "Give the sum a name with AS total_amount, so that the view has that column.", "After that, use the view like a table."],
    exam: "A view stores the query and not the rows, so it always shows the table as it is now.",
  }),
  q({
    id: "sql-viewupdate", unit: 3, title: "Change a table through a view",
    ask: "Create a view cs_students with the studentid, name and age of CS students. Through the view, change Alice's age to 21. Then show studentid and age from the students table, by studentid.",
    tables: "students",
    answer: `CREATE VIEW cs_students AS SELECT studentid, name, age FROM students WHERE department = 'CS';
UPDATE cs_students SET age = 21 WHERE name = 'Alice';
SELECT studentid, age FROM students ORDER BY studentid;
`,
    hints: ["UPDATE works on a view just as it does on a table.", "It works here because the view has one table, no GROUP BY and no DISTINCT."],
  }),
  q({
    id: "sql-savepoint", unit: 3, title: "Commit, rollback and savepoint", papers: 2,
    ask: "In one transaction: take 2000 from account 501, set a savepoint, add 2000 to account 502 by mistake, go back to the savepoint, add the 2000 to account 503, and commit. Then show every account's number and balance, by number.",
    tables: "bank", starter: "BEGIN;\n\n\nCOMMIT;\n\n",
    answer: `BEGIN;
UPDATE account SET balance = balance - 2000 WHERE accno = 501;
SAVEPOINT taken;
UPDATE account SET balance = balance + 2000 WHERE accno = 502;
ROLLBACK TO taken;
UPDATE account SET balance = balance + 2000 WHERE accno = 503;
COMMIT;
SELECT accno, balance FROM account ORDER BY accno;
`,
    hints: ["SAVEPOINT taken; marks a place in the transaction.", "ROLLBACK TO taken; undoes only what came after that place.", "COMMIT makes the rest permanent."],
    exam: "COMMIT, ROLLBACK and SAVEPOINT are TCL. Oracle starts a transaction by itself, and MySQL uses START TRANSACTION.",
  }),
  q({
    id: "sql-grant", unit: 3, title: "Grant and revoke", papers: 2,
    ask: "The user ravi already exists. Let him read and insert into items, then take back only the right to insert.",
    tables: "items",
    judge: "after",
    after: ["SELECT has_table_privilege('ravi', 'items', 'SELECT') AS can_read, has_table_privilege('ravi', 'items', 'INSERT') AS can_insert, has_table_privilege('ravi', 'items', 'DELETE') AS can_delete"],
    answer: "GRANT SELECT, INSERT ON items TO ravi;\nREVOKE INSERT ON items FROM ravi;\n",
    hints: ["GRANT the rights ON the table TO the user.", "REVOKE the rights ON the table FROM the user."],
    exam: "GRANT and REVOKE are DCL.",
  }),

  // The petrol pump
  q({
    id: "sql-pumpday", unit: 3, title: "Petrol pump: sales for each day",
    ask: "For each date show the total litres and the total amount (litres × price of that fuel), oldest date first.",
    tables: "pump", more: MORE_PUMP,
    answer: `SELECT s.saledate, SUM(s.litres), SUM(s.litres * f.price)
FROM sale s
JOIN nozzle n ON s.nozzleid = n.nozzleid
JOIN fuel f ON n.fuelid = f.fuelid
GROUP BY s.saledate
ORDER BY s.saledate;
`,
    hints: ["The price is in fuel, and a sale knows only its nozzle. So go from sale to nozzle to fuel.", "Group by the date, and add up litres * price."],
  }),
  q({
    id: "sql-pumpfuel", unit: 3, title: "Petrol pump: fuel that didn't sell",
    ask: "Show every fuel's name with the litres sold, and 0 for a fuel that sold nothing.",
    tables: "pump", more: MORE_PUMP,
    answer: `SELECT f.name, NVL(SUM(s.litres), 0)
FROM fuel f
LEFT JOIN nozzle n ON n.fuelid = f.fuelid
LEFT JOIN sale s ON s.nozzleid = n.nozzleid
GROUP BY f.fuelid, f.name;
`,
    hints: ["Start from fuel and use LEFT JOIN both times.", "The sum of nothing is NULL. NVL(x, 0), or COALESCE(x, 0), turns that into 0."],
  }),
  q({
    id: "sql-pumpshare", unit: 3, title: "Petrol pump: how people pay",
    ask: "For each way of paying show the number of sales and the total litres. Keep only those with at least two sales, most litres first.",
    tables: "pump", more: MORE_PUMP,
    answer: `SELECT paidby, COUNT(*), SUM(litres) FROM sale
GROUP BY paidby HAVING COUNT(*) >= 2
ORDER BY SUM(litres) DESC;
`,
    hints: ["Group by paidby.", "Filter the groups with HAVING, then sort by SUM(litres) DESC."],
  }),

  // PL/SQL
  q({
    id: "pl-block", unit: 3, title: "A PL/SQL block",
    ask: "Write a block that reads employee 3's name and salary into variables and prints: Chetan earns 52000",
    tables: "company", more: "UPDATE emp SET salary = 53000 WHERE eno = 3;", judge: "output",
    starter: "SET SERVEROUTPUT ON;\nDECLARE\n\nBEGIN\n\nEND;\n/\n",
    answer: `SET SERVEROUTPUT ON;
DECLARE
  v_name emp.ename%TYPE;
  v_salary emp.salary%TYPE;
BEGIN
  SELECT ename, salary INTO v_name, v_salary FROM emp WHERE eno = 3;
  DBMS_OUTPUT.PUT_LINE(v_name || ' earns ' || v_salary);
END;
/
`,
    hints: ["emp.ename%TYPE gives a variable the same type as that column.", "SELECT … INTO v_name, v_salary FROM emp WHERE eno = 3;", "|| joins text. Print it with DBMS_OUTPUT.PUT_LINE."],
    exam: "The parts are DECLARE, BEGIN, EXCEPTION and END. Only BEGIN and END are needed.",
  }),
  q({
    id: "pl-ifloop", unit: 3, title: "A loop and an IF",
    ask: "Print each number from 1 to 5 as \"1 is odd\", \"2 is even\" and so on.",
    judge: "output", starter: "SET SERVEROUTPUT ON;\nBEGIN\n\nEND;\n/\n",
    answer: `SET SERVEROUTPUT ON;
BEGIN
  FOR i IN 1..5 LOOP
    IF MOD(i, 2) = 0 THEN
      DBMS_OUTPUT.PUT_LINE(i || ' is even');
    ELSE
      DBMS_OUTPUT.PUT_LINE(i || ' is odd');
    END IF;
  END LOOP;
END;
/
`,
    hints: ["FOR i IN 1..5 LOOP … END LOOP; and you don't declare i.", "MOD(i, 2) = 0 means even. Close the IF with END IF;"],
  }),
  q({
    id: "pl-exception", unit: 3, title: "Handle an exception",
    ask: "Read the name of employee 99 into a variable and print it. If there is no such employee, print: No such employee",
    tables: "company", more: "INSERT INTO emp VALUES (99, 'Zoya', 'Clerk', 100, 10);", judge: "output",
    starter: "SET SERVEROUTPUT ON;\nDECLARE\n\nBEGIN\n\nEXCEPTION\n\nEND;\n/\n",
    answer: `SET SERVEROUTPUT ON;
DECLARE
  v_name emp.ename%TYPE;
BEGIN
  SELECT ename INTO v_name FROM emp WHERE eno = 99;
  DBMS_OUTPUT.PUT_LINE(v_name);
EXCEPTION
  WHEN NO_DATA_FOUND THEN
    DBMS_OUTPUT.PUT_LINE('No such employee');
END;
/
`,
    hints: ["When SELECT … INTO finds no row, it raises NO_DATA_FOUND.", "After EXCEPTION: WHEN NO_DATA_FOUND THEN …"],
  }),
  q({
    id: "pl-cursor", unit: 3, title: "A cursor, step by step", papers: 1,
    ask: "With an explicit cursor (OPEN, FETCH, CLOSE), print the name and salary of each employee of department 20, by number, like: Chetan 52000",
    tables: "company", more: MORE_COMPANY, judge: "output",
    starter: "SET SERVEROUTPUT ON;\nDECLARE\n  CURSOR c IS\n\nBEGIN\n\nEND;\n/\n",
    answer: `SET SERVEROUTPUT ON;
DECLARE
  CURSOR c IS SELECT ename, salary FROM emp WHERE dno = 20 ORDER BY eno;
  v_name emp.ename%TYPE;
  v_salary emp.salary%TYPE;
BEGIN
  OPEN c;
  LOOP
    FETCH c INTO v_name, v_salary;
    EXIT WHEN c%NOTFOUND;
    DBMS_OUTPUT.PUT_LINE(v_name || ' ' || v_salary);
  END LOOP;
  CLOSE c;
END;
/
`,
    hints: ["Declare it with CURSOR c IS SELECT …;", "OPEN c, then in a LOOP: FETCH c INTO the variables.", "EXIT WHEN c%NOTFOUND goes straight after the FETCH, before you print. Then END LOOP and CLOSE c."],
    exam: "The steps are declare, open, fetch and close. %FOUND, %NOTFOUND, %ROWCOUNT and %ISOPEN are the attributes.",
  }),
  q({
    id: "pl-cursorfor", unit: 3, title: "A cursor with a FOR loop", papers: 1,
    ask: "Print each department's name and how many employees it has, by department number, like: Accounts has 2",
    tables: "company", more: MORE_COMPANY, judge: "output",
    starter: "SET SERVEROUTPUT ON;\nBEGIN\n\nEND;\n/\n",
    answer: `SET SERVEROUTPUT ON;
BEGIN
  FOR r IN (SELECT d.dname, COUNT(e.eno) AS n
            FROM dept d LEFT JOIN emp e ON d.dno = e.dno
            GROUP BY d.dno, d.dname ORDER BY d.dno) LOOP
    DBMS_OUTPUT.PUT_LINE(r.dname || ' has ' || r.n);
  END LOOP;
END;
/
`,
    hints: ["FOR r IN (SELECT …) LOOP opens, fetches and closes by itself.", "Inside, use r.dname. A count needs a name, such as COUNT(e.eno) AS n, so that you can write r.n.", "Department 40 has nobody, so use a left join."],
  }),
  q({
    id: "pl-procedure", unit: 3, title: "A procedure", papers: 2,
    ask: "Write a procedure raise_salary(p_eno, p_percent) that raises one employee's salary by that percentage.",
    tables: "company", judge: "after",
    starter: "CREATE OR REPLACE PROCEDURE raise_salary(p_eno IN NUMBER, p_percent IN NUMBER) IS\nBEGIN\n\nEND;\n/\n",
    after: ["CALL raise_salary(1, 10)", "CALL raise_salary(4, 50)", "SELECT eno, salary FROM emp ORDER BY eno"],
    answer: `CREATE OR REPLACE PROCEDURE raise_salary(p_eno IN NUMBER, p_percent IN NUMBER) IS
BEGIN
  UPDATE emp SET salary = salary + salary * p_percent / 100 WHERE eno = p_eno;
END;
/
`,
    hints: ["The body is one UPDATE that uses the two parameters.", "WHERE eno = p_eno keeps it to one employee. That is why the parameter isn't called eno."],
    exam: "Run it with EXEC raise_salary(1, 10); or from a block. A procedure doesn't return a value, and a function does.",
  }),
  q({
    id: "pl-function", unit: 3, title: "A function", papers: 2,
    ask: "Write a function dept_total(p_dno) that returns the total salary of a department, and 0 if it has no employees.",
    tables: "company", judge: "after",
    starter: "CREATE OR REPLACE FUNCTION dept_total(p_dno IN NUMBER) RETURN NUMBER IS\n\nBEGIN\n\nEND;\n/\n",
    after: ["SELECT dno, dept_total(dno) AS total FROM dept ORDER BY dno"],
    answer: `CREATE OR REPLACE FUNCTION dept_total(p_dno IN NUMBER) RETURN NUMBER IS
  v_total NUMBER;
BEGIN
  SELECT NVL(SUM(salary), 0) INTO v_total FROM emp WHERE dno = p_dno;
  RETURN v_total;
END;
/
`,
    hints: ["Declare a variable between IS and BEGIN.", "SELECT NVL(SUM(salary), 0) INTO it, then RETURN it."],
    exam: "A function can be used inside a query: SELECT dept_total(10) FROM dual.",
  }),
  q({
    id: "pl-trigger", unit: 3, title: "A trigger that keeps a record", papers: 3,
    ask: "Create salary_log(eno, old_salary, new_salary). Then write a trigger that adds a row to it each time an employee's salary is changed.",
    tables: "company", judge: "after",
    starter: "CREATE TABLE salary_log (\n  \n);\n\nCREATE OR REPLACE TRIGGER log_salary\n\nBEGIN\n\nEND;\n/\n",
    after: ["UPDATE emp SET salary = 33000 WHERE eno = 1", "UPDATE emp SET salary = salary + 1000 WHERE dno = 30", "UPDATE emp SET title = 'Senior clerk' WHERE eno = 1", "SELECT eno, old_salary, new_salary FROM salary_log ORDER BY eno"],
    answer: `CREATE TABLE salary_log (
  eno INT,
  old_salary NUMBER(8, 2),
  new_salary NUMBER(8, 2)
);

CREATE OR REPLACE TRIGGER log_salary
AFTER UPDATE OF salary ON emp
FOR EACH ROW
BEGIN
  INSERT INTO salary_log VALUES (:OLD.eno, :OLD.salary, :NEW.salary);
END;
/
`,
    hints: ["AFTER UPDATE OF salary ON emp fires only when salary is in the update.", "FOR EACH ROW is needed, or :OLD and :NEW can't be used.", ":OLD.salary is the value before, and :NEW.salary the value after."],
    exam: "This is the most asked program in Unit 3. Be ready to say event, timing and level: UPDATE, AFTER, row.",
  }),
  q({
    id: "pl-triggercheck", unit: 3, title: "A trigger that refuses", papers: 3,
    ask: "Write a trigger that stops anyone from cutting an employee's salary. Raises are fine.",
    tables: "company", judge: "after",
    starter: "CREATE OR REPLACE TRIGGER no_cut\n\nBEGIN\n\nEND;\n/\n",
    after: ["UPDATE emp SET salary = 35000 WHERE eno = 1", "UPDATE emp SET salary = 100 WHERE eno = 2", "SELECT eno, salary FROM emp WHERE eno <= 2 ORDER BY eno"],
    answer: `CREATE OR REPLACE TRIGGER no_cut
BEFORE UPDATE OF salary ON emp
FOR EACH ROW
BEGIN
  IF :NEW.salary < :OLD.salary THEN
    RAISE_APPLICATION_ERROR(-20001, 'Salary cannot be reduced');
  END IF;
END;
/
`,
    hints: ["Use BEFORE, so that the change is stopped before it happens.", "Compare :NEW.salary with :OLD.salary.", "RAISE_APPLICATION_ERROR(-20001, 'message') cancels the update. The number must be from -20000 to -20999."],
  }),
  q({
    id: "pl-triggerbalance", unit: 3, title: "A trigger that keeps the balance", papers: 3,
    ask: "Write a trigger so that a new row in txn changes the account's balance: a 'deposit' adds the amount and a 'withdraw' takes it away.",
    tables: "bank", judge: "after",
    starter: "CREATE OR REPLACE TRIGGER update_balance\n\nBEGIN\n\nEND;\n/\n",
    after: ["INSERT INTO txn VALUES (5, 502, 'deposit', 1500)", "INSERT INTO txn VALUES (6, 501, 'withdraw', 2000)", "SELECT accno, balance FROM account ORDER BY accno"],
    answer: `CREATE OR REPLACE TRIGGER update_balance
AFTER INSERT ON txn
FOR EACH ROW
BEGIN
  IF :NEW.kind = 'deposit' THEN
    UPDATE account SET balance = balance + :NEW.amount WHERE accno = :NEW.accno;
  ELSE
    UPDATE account SET balance = balance - :NEW.amount WHERE accno = :NEW.accno;
  END IF;
END;
/
`,
    hints: ["The event is AFTER INSERT ON txn, for each row.", "The trigger is on txn, and the UPDATE inside it is on account.", "Find the right account with accno = :NEW.accno."],
  }),
];
