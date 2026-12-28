import { describe, expect, it } from "vitest";
import { runC } from "./index";

const main = (body: string, top = "") => `#include <stdio.h>\n#include <stdlib.h>\n#include <string.h>\n${top}\nint main() {\n${body}\nreturn 0;\n}`;
const out = (body: string, stdin = "", top = "") => {
  const r = runC(main(body, top), stdin);
  expect(r.error).toBeUndefined();
  return r.output;
};
const fault = (body: string, top = "") => runC(main(body, top), "", 300).error;

describe("running C", () => {
  it("works out numbers the way C does", () => {
    expect(out('printf("%d %d %d", 7 / 2, -7 / 2, -7 % 3);')).toBe("3 -3 -1");
    expect(out('int x = 2147483647; unsigned u = x; printf("%u", u + 1);')).toBe("2147483648");
    expect(out('long long f = 1; for (int i = 1; i <= 20; i++) f *= i; printf("%lld", f);')).toBe("2432902008176640000");
    expect(out('char c = 200; unsigned char d = 200; printf("%d %d", c, d);')).toBe("-56 200");
    expect(out('printf("%.2f %5d|%-5d|%05d %c %s %x", 3.14159, 42, 42, 42, 65, "ok", 255);')).toBe("3.14    42|42   |00042 A ok ff");
  });

  it("reads what is typed in", () => {
    expect(out('int n; char s[20]; float f; scanf("%d %s %f", &n, s, &f); printf("%d %s %.1f", n, s, f);', "5 hello 2.5")).toBe("5 hello 2.5");
    expect(out('char line[50]; scanf(" %[^\\n]", line); printf("%s", line);', "two words\n")).toBe("two words");
  });

  it("has pointers, structs, 2-D arrays and memory from malloc", () => {
    expect(
      out(
        'struct node *head = NULL; for (int i = 0; i < 3; i++) { struct node *n = malloc(sizeof(struct node)); n->x = i; n->next = head; head = n; } for (struct node *p = head; p; p = p->next) printf("%d ", p->x);',
        "",
        "struct node { int x; struct node *next; };"
      )
    ).toBe("2 1 0 ");
    expect(out('int g[2][3] = {{1, 2, 3}, {4, 5, 6}}; int *p = &g[0][0]; printf("%d %d", g[1][2], *(p + 3));')).toBe("6 4");
  });
});

describe("C's mistakes, in words", () => {
  it("names the line of a mistake in the writing", () => {
    expect(runC("#include <stdio.h>\nint main() {\n  int x = 5\n  return 0;\n}").error).toMatchObject({ line: 3, kind: "compile" });
    expect(fault("int count = 1; cuont++;")?.text).toContain("count");
  });

  it("catches what a real computer may let pass", () => {
    expect(fault("int a[3]; a[3] = 1;")?.line).toBe(6);
    expect(fault('int x; printf("%d", x);')).toBeDefined();
    expect(fault("int *p = NULL; *p = 1;")).toBeDefined();
    expect(fault("int *p = malloc(4); free(p); *p = 1;")).toBeDefined();
    expect(fault("int z = 0; int y = 1 / z;")).toBeDefined();
  });

  it("stops what never ends", () => {
    expect(fault("while (1) {}")?.text).toContain("Still running");
    expect(fault("f(1);", "void f(int n) { f(n); }")?.text).toContain("deep");
  });
});
