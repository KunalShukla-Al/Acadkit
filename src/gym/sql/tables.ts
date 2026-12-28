/** The names of a set's tables, in the order they are described. */
export const tableNames = (key: string) => [...TABLES[key].about.matchAll(/(\w+)\(/g)].map((m) => m[1]);

/** The tables a problem starts with, most of them as the past papers give them. */
export const TABLES: Record<string, { about: string; sql: string }> = {
  company: {
    about: "emp(eno, ename, title, salary, dno), dept(dno, dname, mgreno), proj(pno, pname, budget, dno), workson(eno, pno, resp, hours)",
    sql: `CREATE TABLE dept (dno INT PRIMARY KEY, dname VARCHAR(20), mgreno INT);
CREATE TABLE emp (eno INT PRIMARY KEY, ename VARCHAR(20), title VARCHAR(20), salary NUMERIC(8,2), dno INT REFERENCES dept(dno));
CREATE TABLE proj (pno INT PRIMARY KEY, pname VARCHAR(20), budget INT, dno INT REFERENCES dept(dno));
CREATE TABLE workson (eno INT REFERENCES emp(eno), pno INT REFERENCES proj(pno), resp VARCHAR(20), hours INT, PRIMARY KEY (eno, pno));
INSERT INTO dept VALUES (10, 'Accounts', 2), (20, 'Research', 4), (30, 'Sales', 6), (40, 'Legal', NULL);
INSERT INTO emp VALUES (1, 'Anil', 'Clerk', 30000, 10), (2, 'Bina', 'Manager', 60000, 10), (3, 'Chetan', 'Analyst', 52000, 20), (4, 'Divya', 'Manager', 75000, 20), (5, 'Esha', 'Analyst', 52000, 20), (6, 'Farhan', 'Manager', 58000, 30), (7, 'Gita', 'Clerk', 28000, 30), (8, 'Hari', 'Trainee', 20000, NULL);
INSERT INTO proj VALUES (101, 'Billing', 150000, 10), (102, 'Robotics', 500000, 20), (103, 'Survey', 90000, 20), (104, 'Website', 120000, 30);
INSERT INTO workson VALUES (1, 101, 'Entry', 12), (2, 101, 'Lead', 8), (3, 102, 'Model', 25), (3, 103, 'Data', 6), (4, 102, 'Lead', 15), (5, 103, 'Data', 20), (6, 104, 'Lead', 9), (7, 104, 'Entry', 30), (3, 101, 'Audit', 4);`,
  },
  students: {
    about: "students(studentid, name, age, department), marks(studentid, subject, marks)",
    sql: `CREATE TABLE students (studentid INT PRIMARY KEY, name VARCHAR(20), age INT, department VARCHAR(10));
CREATE TABLE marks (studentid INT REFERENCES students(studentid), subject VARCHAR(10), marks INT, PRIMARY KEY (studentid, subject));
INSERT INTO students VALUES (101, 'Alice', 20, 'CS'), (102, 'Bob', 22, 'IT'), (103, 'Charlie', 21, 'CS'), (104, 'David', 23, 'EC'), (105, 'Esha', 20, 'IT');
INSERT INTO marks VALUES (101, 'DBMS', 85), (102, 'DBMS', 78), (103, 'DBMS', 92), (104, 'DBMS', 70), (101, 'OS', 88), (102, 'OS', 74);`,
  },
  orders: {
    about: "orders(orderid, customername, product, quantity, price)",
    sql: `CREATE TABLE orders (orderid INT PRIMARY KEY, customername VARCHAR(20), product VARCHAR(20), quantity INT, price INT);
INSERT INTO orders VALUES (1, 'Alice', 'Laptop', 1, 800), (2, 'Bob', 'Mouse', 2, 25), (3, 'Alice', 'Keyboard', 1, 40), (4, 'Charlie', 'Monitor', 2, 150), (5, 'Bob', 'Laptop', 1, 750);`,
  },
  bank: {
    about: "account(accno, holder, balance), txn(txnid, accno, kind, amount)",
    sql: `CREATE TABLE account (accno INT PRIMARY KEY, holder VARCHAR(20), balance NUMERIC(10,2));
CREATE TABLE txn (txnid INT PRIMARY KEY, accno INT REFERENCES account(accno), kind VARCHAR(10), amount NUMERIC(10,2));
INSERT INTO account VALUES (501, 'Asha', 12000), (502, 'Ravi', 3500), (503, 'Meera', 800);
INSERT INTO txn VALUES (1, 501, 'deposit', 5000), (2, 501, 'withdraw', 1000), (3, 502, 'deposit', 3500), (4, 503, 'deposit', 800);`,
  },
  pump: {
    about: "fuel(fuelid, name, price), nozzle(nozzleid, fuelid), sale(saleid, nozzleid, saledate, litres, paidby)",
    sql: `CREATE TABLE fuel (fuelid INT PRIMARY KEY, name VARCHAR(10), price NUMERIC(6,2));
CREATE TABLE nozzle (nozzleid INT PRIMARY KEY, fuelid INT REFERENCES fuel(fuelid));
CREATE TABLE sale (saleid INT PRIMARY KEY, nozzleid INT REFERENCES nozzle(nozzleid), saledate DATE, litres NUMERIC(6,2), paidby VARCHAR(10));
INSERT INTO fuel VALUES (1, 'Petrol', 105), (2, 'Diesel', 92), (3, 'Premium', 118);
INSERT INTO nozzle VALUES (11, 1), (12, 1), (21, 2), (31, 3);
INSERT INTO sale VALUES (1, 11, DATE '2027-01-04', 10, 'Cash'), (2, 21, DATE '2027-01-04', 40, 'UPI'), (3, 12, DATE '2027-01-05', 5, 'UPI'), (4, 21, DATE '2027-01-05', 60, 'Cash'), (5, 11, DATE '2027-01-05', 20, 'Card'), (6, 21, DATE '2027-01-06', 30, 'UPI');`,
  },
  items: {
    about: "items(itemid, itemname, price, quantity, expiry)",
    sql: `CREATE TABLE items (itemid INT PRIMARY KEY, itemname VARCHAR(20), price NUMERIC(6,2), quantity INT, expiry DATE);
INSERT INTO items VALUES (1, 'Milk', 30, 50, DATE '2026-12-01'), (2, 'Rice', 60, 200, DATE '2027-12-01'), (3, 'Honey', 250, 15, DATE '2028-06-01'), (4, 'Butter', 55, 25, DATE '2026-11-15'), (5, 'Ghee', 600, 35, DATE '2027-09-01');`,
  },
};
